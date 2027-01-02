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

it('rejects cross-origin and cross-port mutations, unsupported methods, bad limits, and unknown embeds', async () => {
  const base = import.meta.env.VITE_SUPABASE_URL;
  const { host } = new URL(base);

  // Same-origin browser request matching the bound 127.0.0.1 host succeeds and slices rows.
  const sameOrigin = await fetch(`${base}/rest/v1/contacts?limit=2&offset=5`, {
    headers: { Origin: `http://${host}`, 'Sec-Fetch-Site': 'same-origin' },
  });
  expect(sameOrigin.status).toBe(200);
  expect(await sameOrigin.json()).toHaveLength(2);

  const forbiddenHeaders: Record<string, string>[] = [
    { Origin: 'https://evil.example', 'Content-Type': 'text/plain' },
    { Origin: 'http://localhost:9999', 'Sec-Fetch-Site': 'same-site', 'Content-Type': 'text/plain' },
    { Origin: 'http://127.0.0.1:9999', 'Content-Type': 'text/plain' },
    { 'Sec-Fetch-Site': 'CROSS-SITE', 'Content-Type': 'application/json' },
  ];
  for (const headers of forbiddenHeaders) {
    const res = await fetch(`${base}/rest/v1/rpc/delete_my_data`, { method: 'POST', headers, body: '{}' });
    expect(res.status).toBe(403);
  }

  for (const headers of [
    { 'Content-Type': 'text/plain' },
    { 'Content-Type': 'text/plain; x=application/json' },
    {} as Record<string, string>,
  ]) {
    const badContentType = await fetch(`${base}/rest/v1/rpc/delete_my_data`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    expect(badContentType.status).toBe(415);
  }

  expect((await fetch(`${base}/rest/v1/contacts`, { method: 'PUT', body: '{}' })).status).toBe(405);
  expect((await fetch(`${base}/auth/v1/signup`, { method: 'GET' })).status).toBe(405);
  expect((await fetch(`${base}/rest/v1/contacts?limit=notanumber`)).status).toBe(400);
  expect((await fetch(`${base}/rest/v1/contacts?limit=10001`)).status).toBe(400);
  expect((await fetch(`${base}/rest/v1/contacts?select=id,unknown_rel(id)`)).status).toBe(400);
  expect((await fetch(`${base}/rest/v1/contacts?select=`)).status).toBe(400);
  expect((await fetch(`${base}/rest/v1/contacts?order=full_name.desc.nullslast`)).status).toBe(400);

  const protoOp = await fetch(`${base}/rest/v1/contacts?id=toString.foo`);
  expect(protoOp.status).toBe(400);
  expect((await protoOp.json()).code).toBe('PGRST100');

  const tooBig = await fetch(`${base}/rest/v1/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: 'x'.repeat(1024 * 1024 + 10) }),
  });
  expect(tooBig.status).toBe(413);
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
