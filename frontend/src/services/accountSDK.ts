/**
 * Account-wide operations that span every table the user owns.
 *
 * Export reads base tables only. The views in database/schema.sql run with
 * the owner's privileges and skip row level security, so reading them could
 * return other users' rows.
 */

import { getSupabaseClient, getUserId } from './supabase.service';
import { telemetry } from '@/utils/telemetry';
import type { SDKResponse } from './contactsSDK';

type Row = Record<string, unknown>;

export interface AccountExport {
  format: 'socialsync-export';
  version: 1;
  exportedAt: string;
  contacts: Row[];
  events: Row[];
  interactions: Row[];
  drafts: Row[];
  assets: Row[];
  preferences: Row[];
}

type ExportKey = Exclude<keyof AccountExport, 'format' | 'version' | 'exportedAt'>;

/**
 * Base tables to export. `hasUserId` adds an explicit `user_id` filter on top
 * of RLS; the other tables are scoped by RLS through their contact.
 */
export const EXPORT_TABLES: readonly { key: ExportKey; table: string; hasUserId: boolean }[] = [
  { key: 'contacts', table: 'contacts', hasUserId: true },
  { key: 'events', table: 'events', hasUserId: false },
  { key: 'interactions', table: 'interaction_logs', hasUserId: false },
  { key: 'drafts', table: 'message_queue', hasUserId: false },
  { key: 'assets', table: 'user_assets', hasUserId: true },
  { key: 'preferences', table: 'user_preferences', hasUserId: true },
];

/**
 * Rows asked for per request. Matches the default PostgREST max-rows; a lower
 * server cap still works because paging advances by the rows returned.
 */
export const EXPORT_PAGE_SIZE = 1000;

export class AccountSDK {
  private static get client() {
    return getSupabaseClient();
  }

  /**
   * Read every row the signed-in user owns. Any failed read, or a row count
   * that doesn't match what the server reports, fails the whole export so a
   * partial file is never produced.
   */
  static async exportAll(): Promise<SDKResponse<AccountExport>> {
    return telemetry.measure('AccountSDK.exportAll', async () => {
      try {
        const userId = await getUserId();
        if (!userId) throw new Error('Not signed in');

        const results = await Promise.all(
          EXPORT_TABLES.map(async ({ key, table, hasUserId }) =>
            [key, await this.readAll(table, hasUserId ? userId : null)] as const
          )
        );
        const tables = Object.fromEntries(results) as Record<ExportKey, Row[]>;

        return {
          success: true,
          data: {
            format: 'socialsync-export',
            version: 1,
            exportedAt: new Date().toISOString(),
            ...tables,
          },
          error: null,
        };
      } catch (err) {
        telemetry.trackError(err as Error, 'AccountSDK.exportAll');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  private static async readAll(table: string, userId: string | null): Promise<Row[]> {
    const rows: Row[] = [];
    let expected: number | null = null;

    // Advance by what actually came back, not by the page size asked for:
    // the server's max-rows may be lower. Stop once the reported count is
    // reached or a page comes back empty.
    while (expected === null || rows.length < expected) {
      const from = rows.length;
      let query = this.client.from(table).select('*', { count: 'exact' });
      if (userId) query = query.eq('user_id', userId);
      const { data, error, count } = await query
        .order('id', { ascending: true })
        .range(from, from + EXPORT_PAGE_SIZE - 1);

      if (error) throw new Error(`Could not read ${table}: ${error.message}`);
      if (!data) throw new Error(`Could not read ${table}: the server returned no data`);
      // count: 'exact' is always requested, so a missing count means the
      // truncation check below can't be trusted.
      if (count == null) throw new Error(`Could not read ${table}: the server did not report a row count`);
      if (expected === null) expected = count;
      if (data.length === 0) break;
      rows.push(...(data as Row[]));
    }

    if (rows.length !== expected) {
      throw new Error(`Could not read all of ${table}: got ${rows.length} of ${expected} rows`);
    }
    return rows;
  }
}
