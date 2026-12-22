/**
 * InteractionsSDK — the touchpoint log.
 *
 * Wraps the `interaction_logs` table and keeps `contacts.last_interaction_date`
 * in step with it, which is what the health score and cadence read.
 *
 * Rules:
 * - A NOTE is a memo, not a touchpoint: it never changes the last-contact date.
 * - Logging never moves the last-contact date backwards (a back-dated log keeps
 *   the later date; the update is also guarded in the WHERE clause).
 * - Removing a log only takes back a date that came from that log. It then
 *   recomputes the date from the remaining touchpoints, or clears it when none
 *   are left. A date from anywhere else is never moved back.
 * - Undoing a log (remove with `restoreTo`) puts back the newer of the
 *   remaining touchpoints and the date from before the log, so a date with no
 *   log behind it survives log + Undo.
 * - The contact is updated before the log is deleted, and put back if the
 *   delete fails, so a failed removal can simply be tried again.
 *
 * Summaries are personal notes. They are never added to LLM prompts:
 * llm.service.ts and messagesSDK.ts must not read this table.
 */

import { isAfter, isEqual, parseISO } from 'date-fns';
import { getSupabaseClient } from './supabase.service';
import { telemetry } from '@/utils/telemetry';
import type { SDKResponse } from './contactsSDK';
import type { InteractionLog, InteractionPlatform, InteractionType } from '@/types';

interface LogInteractionInput {
  contactId: string;
  interactionType: InteractionType;
  platform?: InteractionPlatform;
  summary?: string;
  /** Defaults to now. */
  interactionDate?: Date | string;
}

/** A saved log, plus what remove() needs to undo it. */
interface LoggedInteraction extends InteractionLog {
  /**
   * The contact's last_interaction_date just before this log was applied
   * (null when it had none). Undefined for a NOTE, or when it could not be read.
   */
  previousLastInteractionDate?: string | null;
}

interface RemoveInteractionOptions {
  /**
   * Undo: restore the newer of the remaining touchpoints and this date
   * (from LoggedInteraction.previousLastInteractionDate), instead of
   * recomputing from the remaining logs alone.
   */
  restoreTo?: string | null;
}

/** What was removed, so other undo entries that pointed at it can be corrected. */
type RemovedInteraction = Pick<InteractionLog, 'contactId' | 'interactionDate'>;

interface InteractionLogRow {
  id: string;
  contact_id: string;
  interaction_type: InteractionType;
  platform: InteractionPlatform | null;
  summary: string | null;
  topics?: string[] | null;
  sentiment_score?: number | null;
  emotional_tone?: string | null;
  interaction_date: string;
  /**
   * Set by "Mark as sent": the last-contact date the log replaced. The column
   * is missing until migration 0002 has run.
   */
  previous_last_interaction_date?: string | null;
  created_at: string;
}

const NOTE: InteractionType = 'NOTE';

/**
 * A log was saved but the contact's last-contact date could not be updated,
 * and the log could not be removed again. The log stays in the timeline.
 */
export class InteractionNotSyncedError extends Error {
  readonly logId: string;
  readonly contactId: string;

  /** Why the contact update failed. */
  readonly reason: unknown;

  constructor(logId: string, contactId: string, reason?: unknown) {
    super("The contact log was saved, but the contact's last-contact date was not updated.");
    this.name = 'InteractionNotSyncedError';
    this.logId = logId;
    this.contactId = contactId;
    this.reason = reason;
  }
}

export class InteractionsSDK {
  private static get client() {
    return getSupabaseClient();
  }

  /** The newest `limit` logs for one contact, newest first. */
  static async list(contactId: string, limit = 10): Promise<SDKResponse<InteractionLog[]>> {
    return telemetry.measure('InteractionsSDK.list', async () => {
      try {
        const { data, error } = await this.client
          .from('interaction_logs')
          .select('*')
          .eq('contact_id', contactId)
          .order('interaction_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(limit);

        if (error) throw error;
        const logs = ((data ?? []) as InteractionLogRow[]).map(mapRowToLog);
        return { success: true, data: logs, error: null };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.list');
        return { success: false, data: null, error };
      }
    });
  }

  /** Records a touchpoint (or a note) and advances the contact's last-contact date. */
  static async log(input: LogInteractionInput): Promise<SDKResponse<LoggedInteraction>> {
    return telemetry.measure('InteractionsSDK.log', async () => {
      try {
        const date = input.interactionDate ?? new Date();
        const interactionDate = typeof date === 'string' ? new Date(date).toISOString() : date.toISOString();

        const { data, error } = await this.client
          .from('interaction_logs')
          .insert({
            contact_id: input.contactId,
            interaction_type: input.interactionType,
            platform: input.platform ?? null,
            summary: input.summary?.trim() || null,
            interaction_date: interactionDate,
          })
          .select()
          .single();

        if (error) throw error;
        const log: LoggedInteraction = mapRowToLog(data as InteractionLogRow);

        if (input.interactionType !== NOTE) {
          log.previousLastInteractionDate = await this.readLastInteraction(input.contactId);
          try {
            await this.advanceLastInteraction(input.contactId);
          } catch (syncError) {
            // Keep the log and the contact consistent. The update may have gone
            // through with only its answer lost, so put the date back...
            if (log.previousLastInteractionDate !== undefined) {
              await this.replaceLastInteraction(input.contactId, log.interactionDate, log.previousLastInteractionDate)
                .catch((err: Error) => telemetry.trackError(err, 'InteractionsSDK.log.restoreDate'));
            }
            // ...and drop the log we just added.
            const { error: rollbackError } = await this.client.from('interaction_logs').delete().eq('id', log.id);
            if (rollbackError) {
              // The log is still there. Say so, so nobody logs the same contact twice.
              telemetry.trackError(rollbackError as Error, 'InteractionsSDK.log.rollback');
              throw new InteractionNotSyncedError(log.id, input.contactId, syncError);
            }
            throw syncError;
          }
        }

        telemetry.track('interaction.logged', { interactionType: input.interactionType });
        return { success: true, data: log, error: null };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.log');
        return { success: false, data: null, error };
      }
    });
  }

  /**
   * Takes the contact's last-contact date back, then deletes the log. Pass
   * `restoreTo` to undo a log just made; see RemoveInteractionOptions.
   *
   * ponytail: separate requests, not a transaction, so two devices removing
   * logs for one contact at once can race; a SQL function would close that.
   */
  static async remove(id: string, options: RemoveInteractionOptions = {}): Promise<SDKResponse<RemovedInteraction>> {
    return telemetry.measure('InteractionsSDK.remove', async () => {
      try {
        const log = await this.readLog(id);
        if (!log) throw new Error('Interaction not found');
        const { contact_id: contactId, interaction_type: type, interaction_date: removedDate } = log;

        /** The date this log replaced, as far as anyone recorded it. */
        const replaced = options.restoreTo !== undefined ? options.restoreTo : log.previous_last_interaction_date ?? null;
        let before: string | null = null;
        let after: string | null = null;
        if (type !== NOTE) {
          const current = await this.readLastInteraction(contactId);
          if (current === undefined) throw new Error("Could not read the contact's last-contact date");
          before = after = current;
          // A later date did not come from this log (another touchpoint or edit): leave it.
          if (current === null || !isAfter(parseISO(current), parseISO(removedDate))) {
            const fromThisLog = current !== null && isEqual(parseISO(current), parseISO(removedDate));
            const newest = await this.newestTouchpoint(contactId, id);
            after = later(fromThisLog ? replaced : current, newest);
          }
          // A later mark may have saved this log's date; hand it the older one, as
          // undo_mark_draft_sent does. Safe if the delete then fails: this log
          // still counts as a touchpoint.
          if (log.previous_last_interaction_date !== undefined) {
            const { error } = await this.client
              .from('interaction_logs')
              .update({ previous_last_interaction_date: replaced })
              .eq('contact_id', contactId)
              .eq('previous_last_interaction_date', removedDate);
            if (error) throw error;
          }
        }
        if (after !== before) await this.replaceLastInteraction(contactId, before, after);

        const { data: deleted, error } = await this.client.from('interaction_logs').delete().eq('id', id).select('id');
        if (error || deleted?.length !== 1) {
          // If the log is gone anyway (lost response, another tab) the date above is
          // right. Otherwise nothing was removed, so put the date back.
          const stillThere = await this.readLog(id).then(Boolean, () => true);
          if (stillThere) {
            if (after !== before) await this.replaceLastInteraction(contactId, after, before);
            throw error ?? new Error('The contact log could not be deleted');
          }
        }

        telemetry.track('interaction.removed', { interactionType: type });
        return { success: true, data: { contactId, interactionDate: removedDate }, error: null };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.remove');
        return { success: false, data: null, error };
      }
    });
  }

  // --- internals ---

  /** One log, or null when it does not exist. */
  private static async readLog(id: string): Promise<InteractionLogRow | null> {
    const { data, error } = await this.client
      .from('interaction_logs')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  /** Changes last_interaction_date, but only while it still is `from`. */
  private static async replaceLastInteraction(contactId: string, from: string | null, to: string | null): Promise<void> {
    const update = this.client.from('contacts').update({ last_interaction_date: to }).eq('id', contactId);
    const { error } = await (from === null
      ? update.is('last_interaction_date', null)
      : update.eq('last_interaction_date', from));
    if (error) throw error;
  }

  /**
   * The contact's last_interaction_date (null when unset), or undefined when it
   * cannot be read. Never throws: after a log, a failed read only means Undo
   * falls back to recomputing from the remaining logs.
   */
  private static async readLastInteraction(contactId: string): Promise<string | null | undefined> {
    try {
      const { data, error } = await this.client
        .from('contacts')
        .select('last_interaction_date')
        .eq('id', contactId)
        .single();
      if (error) throw error;
      if (!data) return undefined;
      return (data as { last_interaction_date: string | null }).last_interaction_date ?? null;
    } catch (err) {
      telemetry.trackError(err as Error, 'InteractionsSDK.readLastInteraction');
      return undefined;
    }
  }

  /** interaction_date of the newest non-NOTE log (other than `exceptId`), or null. */
  private static async newestTouchpoint(contactId: string, exceptId?: string): Promise<string | null> {
    const touchpoints = this.client
      .from('interaction_logs')
      .select('interaction_date')
      .eq('contact_id', contactId)
      .neq('interaction_type', NOTE);
    const { data, error } = await (exceptId ? touchpoints.neq('id', exceptId) : touchpoints)
      .order('interaction_date', { ascending: false })
      .limit(1);

    if (error) throw error;
    const rows = (data ?? []) as { interaction_date: string }[];
    return rows[0]?.interaction_date ?? null;
  }

  /** Moves last_interaction_date forward to the newest touchpoint, never back. */
  private static async advanceLastInteraction(contactId: string): Promise<void> {
    const newest = await this.newestTouchpoint(contactId);
    if (!newest) return;

    const { error } = await this.client
      .from('contacts')
      .update({ last_interaction_date: newest })
      .eq('id', contactId)
      .or(`last_interaction_date.is.null,last_interaction_date.lt."${newest}"`);

    if (error) throw error;
  }
}

/** The later of two timestamps; null only when both are null. */
function later(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return isAfter(parseISO(b), parseISO(a)) ? b : a;
}

function mapRowToLog(row: InteractionLogRow): InteractionLog {
  return {
    id: row.id,
    contactId: row.contact_id,
    interactionType: row.interaction_type,
    platform: row.platform ?? undefined,
    summary: row.summary ?? undefined,
    topics: row.topics ?? undefined,
    sentimentScore: row.sentiment_score ?? undefined,
    emotionalTone: row.emotional_tone ?? undefined,
    interactionDate: row.interaction_date,
    createdAt: row.created_at,
  };
}
