/**
 * Runs the app's own services against the demo, so a query the demo cannot
 * answer, or a schema change it does not match, fails here and not on a
 * newcomer's first run.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Result } from '@/types';

let server: Server;
let sdk: Awaited<ReturnType<typeof loadServices>>;

/** The services read the address when they load, so they load after the demo starts. */
async function loadServices() {
  const [session, contacts, events, messages, interactions, account] = await Promise.all([
    import('@/services/supabase.service'),
    import('@/services/contactsSDK'),
    import('@/services/eventsSDK'),
    import('@/services/messagesSDK'),
    import('@/services/interactionsSDK'),
    import('@/services/accountSDK'),
  ]);
  return { ...session, ...contacts, ...events, ...messages, ...interactions, ...account };
}

function ok<T>(result: Result<T> | { success: boolean; data: T | null; error: unknown }): T {
  if (!result.success) throw (result as { error: unknown }).error;
  return (result as { data: T }).data;
}

beforeAll(async () => {
  const { createDemoSupabase } = await import('./supabase');
  const handle = await createDemoSupabase();
  server = createServer(handle);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));

  vi.stubEnv('VITE_SUPABASE_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'demo');
  vi.stubEnv('VITE_GROQ_API_KEY', '');
  sdk = await loadServices();
  ok(await sdk.ensureSession());
}, 60_000);

afterAll(() => server.close());

it('starts with people who are overdue, on track and never contacted', async () => {
  const { getCadence } = await import('@/utils/cadence');
  const contacts = ok(await sdk.ContactsSDK.getContacts());
  const status = (name: string) => getCadence(contacts.find(c => c.fullName === name)!).status;

  expect(contacts).toHaveLength(8);
  expect(status('Maya Fernandes')).toBe('overdue');
  expect(status('Priya Nair')).toBe('due_soon');
  expect(status('Tom Becker')).toBe('on_track');
  expect(status('Samuel Green')).toBe('never_contacted');
});

it('shows sample events and drafts with the person they belong to', async () => {
  const events = ok(await sdk.EventsSDK.getEvents());
  const drafts = ok(await sdk.MessagesSDK.getPendingDrafts());

  expect(events.map(e => e.contactName)).toContain('Lucía Romero');
  expect(drafts.map(d => [d.contactName, d.eventType]).sort()).toEqual([
    ['Daniel Okafor', 'HOUSE_WARMING'], ['Maya Fernandes', 'BIRTHDAY'], ['Tom Becker', 'PROMOTION'],
  ]);
});

it('takes a new draft from a template through review, sent and undo', async () => {
  const [contact] = ok(await sdk.ContactsSDK.getContacts());
  const draft = ok(await sdk.MessagesSDK.generateDraft(contact.id));
  expect(draft.status).toBe('WAITING_FOR_REVIEW');

  const { updatedAt } = ok(await sdk.MessagesSDK.updateDraft(draft.id, 'Hello from the demo'));
  ok(await sdk.MessagesSDK.approveDraft(draft.id, updatedAt));
  ok(await sdk.MessagesSDK.markSent(draft.id));
  expect(ok(await sdk.InteractionsSDK.list(contact.id))[0].interactionType).toBe('MESSAGE_SENT');
  ok(await sdk.MessagesSDK.undoMarkSent(draft.id));
  ok(await sdk.MessagesSDK.rejectDraft(draft.id));
});

it('adds, changes and removes a contact with an event and a log', async () => {
  const contact = ok(await sdk.ContactsSDK.createContact({ fullName: "Ana O'Neil, Jr.", intimacyLevel: 5, tags: ['a, b'] }));
  expect(ok(await sdk.ContactsSDK.updateContact(contact.id, { nickname: 'Ana' })).tags).toEqual(['a, b']);

  const event = ok(await sdk.EventsSDK.createEvent({ contactId: contact.id, eventType: 'CUSTOM', eventName: 'Launch', eventDate: '2030-01-02' }));
  ok(await sdk.EventsSDK.deleteEvent(event.id));

  const older = ok(await sdk.InteractionsSDK.log({ contactId: contact.id, interactionType: 'CALL', interactionDate: '2024-01-01T10:00:00Z' }));
  const newer = ok(await sdk.InteractionsSDK.log({ contactId: contact.id, interactionType: 'MEETING' }));
  ok(await sdk.InteractionsSDK.remove(newer.id));
  const saved = ok(await sdk.ContactsSDK.getContacts()).find(c => c.id === contact.id)!;
  expect(new Date(saved.lastInteractionDate!)).toEqual(new Date(older.interactionDate));

  ok(await sdk.ContactsSDK.deleteContact(contact.id));
  expect(ok(await sdk.ContactsSDK.getContacts())).toHaveLength(8);
});

it('rejects unreasonable future interaction dates and trims blank NOTE summaries via SQL RPCs', async () => {
  const contact = ok(await sdk.ContactsSDK.createContact({ fullName: 'Future Test', intimacyLevel: 5 }));
  try {
    const tooFar = new Date(Date.now() + 10 * 60_000).toISOString();
    const rejected = await sdk.InteractionsSDK.log({
      contactId: contact.id,
      interactionType: 'CALL',
      interactionDate: tooFar,
    });
    expect(rejected.success).toBe(false);
    expect(rejected.error?.message).toMatch(/5 minutes/i);

    const note = ok(await sdk.InteractionsSDK.log({
      contactId: contact.id,
      interactionType: 'NOTE',
      summary: '   ',
    }));
    expect(note.summary).toBeUndefined();
    const afterNote = ok(await sdk.ContactsSDK.getContacts()).find(c => c.id === contact.id)!;
    expect(afterNote.lastInteractionDate).toBeNull();

    ok(await sdk.InteractionsSDK.remove(note.id));
    const doubleDelete = await sdk.InteractionsSDK.remove(note.id);
    expect(doubleDelete.success).toBe(false);
    expect(doubleDelete.error?.message).toMatch(/not found/i);
  } finally {
    ok(await sdk.ContactsSDK.deleteContact(contact.id));
  }
});

it('exports everything, then deletes everything', async () => {
  const exported = ok(await sdk.AccountSDK.exportAll());
  expect(exported.contacts).toHaveLength(8);

  ok(await sdk.AccountSDK.deleteAll());
  expect(ok(await sdk.ContactsSDK.getContacts())).toEqual([]);
});

it('refuses a request it does not understand instead of guessing', async () => {
  const base = import.meta.env.VITE_SUPABASE_URL;
  const answer = await fetch(`${base}/rest/v1/contacts?full_name=ilike.*a*`);
  expect(answer.status).toBe(400);
  expect((await answer.json()).message).toContain('ilike');
});
