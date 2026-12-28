/**
 * InteractionsSDK — the touchpoint log.
 *
 * Wraps the `interaction_logs` table and the atomic `log_interaction` /
 * `delete_interaction` SQL RPCs, which keep `contacts.last_interaction_date` in
 * step inside a single database transaction with canonical lock order.
 *
 * Rules (enforced in Postgres):
 * - A NOTE is a memo, not a touchpoint: it never changes the last-contact date.
 * - Logging never moves the last-contact date backwards (a back-dated log keeps
 *   the later date) and rejects non-finite dates or dates > 5 minutes ahead.
 * - Removing a log only takes back a date that came from that log, restoring
 *   the newer of the remaining touchpoints and the capped saved previous date
 *   (or null when none are left). Sibling logs pointing at the removed date
 *   inherit that capped previous date.
 * - Deleting a MESSAGE_SENT log created by "Mark as sent" leaves the draft SENT.
 *
 * Summaries are personal notes. They are never added to LLM prompts:
 * llm.service.ts and messagesSDK.ts must not read this table.
 */

import { getSupabaseClient } from './supabase.service';
import { telemetry } from '@/utils/telemetry';
import type { SDKResponse } from './contactsSDK';
import type { InteractionLog, InteractionPlatform, InteractionType } from '@/types';

interface LogInteractionInput {
  contactId: string;
  interactionType: InteractionType;
  platform?: InteractionPlatform;
  summary?: string;
  /** Defaults to now on the database server. */
  interactionDate?: Date | string;
}

/** What was removed from the server. */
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
  created_at: string;
}

interface RemovedInteractionRow {
  id: string;
  contact_id: string;
  interaction_date: string;
}

function isRemovedInteractionRow(value: unknown): value is RemovedInteractionRow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' && row.id.length > 0 &&
    typeof row.contact_id === 'string' && row.contact_id.length > 0 &&
    typeof row.interaction_date === 'string' && row.interaction_date.length > 0
  );
}

function isInteractionLogRow(value: unknown): value is InteractionLogRow {
  if (!isRemovedInteractionRow(value)) return false;
  const row = value as unknown as Record<string, unknown>;
  return (
    typeof row.interaction_type === 'string' && row.interaction_type.length > 0 &&
    typeof row.created_at === 'string' && row.created_at.length > 0
  );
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

  /** Records a touchpoint (or a note) and advances the contact's last-contact date atomically. */
  static async log(input: LogInteractionInput): Promise<SDKResponse<InteractionLog>> {
    return telemetry.measure('InteractionsSDK.log', async () => {
      try {
        const args: Record<string, string | null> = {
          p_contact_id: input.contactId,
          p_interaction_type: input.interactionType,
          p_platform: input.platform ?? null,
          p_summary: input.summary?.trim() || null,
        };
        if (input.interactionDate !== undefined) {
          args.p_interaction_date = typeof input.interactionDate === 'string'
            ? new Date(input.interactionDate).toISOString()
            : input.interactionDate.toISOString();
        }

        const { data, error } = await this.client.rpc('log_interaction', args);
        if (error) throw error;
        // supabase-js reports a proxy's empty 404 as a success.
        if (!isInteractionLogRow(data) || data.contact_id !== input.contactId) {
          throw new Error('The server did not confirm the contact log.');
        }

        telemetry.track('interaction.logged', { interactionType: input.interactionType });
        return { success: true, data: mapRowToLog(data), error: null };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.log');
        return { success: false, data: null, error };
      }
    });
  }

  /** Deletes the log and restores the contact's last-contact date atomically. */
  static async remove(id: string): Promise<SDKResponse<RemovedInteraction>> {
    return telemetry.measure('InteractionsSDK.remove', async () => {
      try {
        const { data, error } = await this.client.rpc('delete_interaction', {
          p_log_id: id,
        });
        if (error) throw error;
        // supabase-js reports a proxy's empty 404 as a success.
        if (!isRemovedInteractionRow(data) || data.id !== id) {
          throw new Error('The server did not confirm removing the contact log.');
        }

        telemetry.track('interaction.removed');
        return {
          success: true,
          data: { contactId: data.contact_id, interactionDate: data.interaction_date },
          error: null,
        };
      } catch (err) {
        const error = err as Error;
        telemetry.trackError(error, 'InteractionsSDK.remove');
        return { success: false, data: null, error };
      }
    });
  }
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
