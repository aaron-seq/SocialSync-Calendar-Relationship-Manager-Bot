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
 * - Removing a log recomputes the date from the remaining touchpoints, or
 *   clears it when none are left.
 * - Undoing a log (remove with `restoreTo`) puts back the newer of the
 *   remaining touchpoints and the date from before the log, so a date with no
 *   log behind it survives log + Undo. It is guarded too: it only applies while
 *   the contact's date is still no later than the removed log's.
 *
 * Summaries are personal notes. They are never added to LLM prompts:
 * llm.service.ts and messagesSDK.ts must not read this table.
 */

import { isAfter, parseISO } from 'date-fns';
import { getSupabaseClient } from './supabase.service';
import { telemetry } from '@/utils/telemetry';
import type { SDKResponse } from './contactsSDK';
import type { InteractionLog, InteractionPlatform, InteractionType } from '@/types';

export interface LogInteractionInput {
  contactId: string;
  interactionType: InteractionType;
  platform?: InteractionPlatform;
  summary?: string;
  /** Defaults to now. */
  interactionDate?: Date | string;
}

/** A saved log, plus what log() needs to undo it. */
export interface LoggedInteraction extends InteractionLog {
  /**
   * The contact's last_interaction_date just before this log was applied
   * (null when it had none). Undefined for a NOTE, or when it could not be read.
   */
  previousLastInteractionDate?: string | null;
}

export interface RemoveInteractionOptions {
  /**
   * Undo: restore the newer of the remaining touchpoints and this date
   * (from LoggedInteraction.previousLastInteractionDate), instead of
   * recomputing from the remaining logs alone.
   */
  restoreTo?: string | null;
}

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
            // Keep the log and the contact consistent: drop the log we just added.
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
   * Deletes one log and recomputes the contact's last-contact date. Pass
   * `restoreTo` to undo a log just made; see RemoveInteractionOptions.
   */
  static async remove(id: string, options: RemoveInteractionOptions = {}): Promise<SDKResponse<void>> {
    return telemetry.measure('InteractionsSDK.remove', async () => {
      try {
        const { data, error } = await this.client
          .from('interaction_logs')
          .delete()
          .eq('id', id)
          .select('contact_id, interaction_type, interaction_date');

        if (error) throw error;
        const deleted = (data ?? []) as Pick<InteractionLogRow, 'contact_id' | 'interaction_type' | 'interaction_date'>[];
        if (deleted.length !== 1) throw new Error('Interaction not found');

        const [{ contact_id: contactId, interaction_type: type, interaction_date: removedDate }] = deleted;
        if (type !== NOTE) {
          const newest = await this.newestTouchpoint(contactId);
          if (options.restoreTo === undefined) {
            const { error: updateError } = await this.client
              .from('contacts')
              .update({ last_interaction_date: newest })
              .eq('id', contactId);
            if (updateError) throw updateError;
          } else {
            // Only take back what this log did: if the date has since moved
            // past the removed log (another touchpoint or edit), leave it.
            const { error: updateError } = await this.client
              .from('contacts')
              .update({ last_interaction_date: later(newest, options.restoreTo) })
              .eq('id', contactId)
              .or(`last_interaction_date.is.null,last_interaction_date.lte."${removedDate}"`);
            if (updateError) throw updateError;
          }
        }

        telemetry.track('interaction.removed', { interactionType: type });
        return { success: true, data: undefined, error: null };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.remove');
        return { success: false, data: null, error };
      }
    });
  }

  // --- internals ---

  /**
   * The contact's last_interaction_date (null when unset), or undefined when it
   * cannot be read. Never throws: a failed read only means Undo falls back to
   * recomputing from the remaining logs.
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

  /** interaction_date of the newest non-NOTE log, or null. */
  private static async newestTouchpoint(contactId: string): Promise<string | null> {
    const { data, error } = await this.client
      .from('interaction_logs')
      .select('interaction_date')
      .eq('contact_id', contactId)
      .neq('interaction_type', NOTE)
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
