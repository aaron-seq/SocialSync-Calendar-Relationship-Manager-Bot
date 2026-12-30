/**
 * Account-wide operations that span every table the user owns.
 *
 * Export reads base tables only. The views in database/schema.sql run with the
 * caller's rights (security_invoker), so row level security applies to them
 * too, but they only repeat rows the base tables already give.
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

type Filter = { column: string; eq: string } | { column: string; in: string[] };

/**
 * Base tables to export. Every read is filtered in the query as well as by
 * RLS: `user` tables by `user_id`, `contact` tables by the ids of the user's
 * own contacts (which are read first, filtered by `user_id`).
 */
export const EXPORT_TABLES: readonly { key: ExportKey; table: string; scope: 'user' | 'contact' }[] = [
  { key: 'contacts', table: 'contacts', scope: 'user' },
  { key: 'events', table: 'events', scope: 'contact' },
  { key: 'interactions', table: 'interaction_logs', scope: 'contact' },
  { key: 'drafts', table: 'message_queue', scope: 'contact' },
  { key: 'assets', table: 'user_assets', scope: 'user' },
  { key: 'preferences', table: 'user_preferences', scope: 'user' },
];

/** Contact ids per `contact_id=in.(...)` request, to keep request URLs short. */
export const EXPORT_ID_CHUNK_SIZE = 100;

/**
 * Rows asked for per request. Matches the default PostgREST max-rows; a lower
 * server cap still works because each page starts after the last row returned.
 */
export const EXPORT_PAGE_SIZE = 1000;

export interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
}

export interface KeysetQuery<T> {
  gt(column: 'id', value: string): KeysetQuery<T>;
  order(column: 'id', options: { ascending: true }): KeysetQuery<T>;
  limit(count: number): PromiseLike<PageResult<T>>;
}

/**
 * Read every row returned by `buildQuery`, page by page. Each page starts
 * after the last id read rather than at an offset, so rows added or removed
 * meanwhile can't shift the others and make a page skip or repeat one.
 */
export async function readAllPages<T extends { id: string }>(
  table: string,
  buildQuery: () => KeysetQuery<T>,
  pageSize = EXPORT_PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  let lastId: string | null = null;

  for (;;) {
    const query: KeysetQuery<T> = buildQuery();
    const remaining: KeysetQuery<T> = lastId === null ? query : query.gt('id', lastId);
    const { data, error, count }: PageResult<T> = await remaining
      .order('id', { ascending: true })
      .limit(pageSize);

    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    if (!data) throw new Error(`Could not read ${table}: the server returned no data`);
    // count: 'exact' is always requested, so a missing count means the
    // truncation check below can't be trusted.
    if (count == null) throw new Error(`Could not read ${table}: the server did not report a row count`);

    // The count covers this page and everything after it. A page shorter
    // than that is normal: the server's max-rows may be below the page size.
    const total = rows.length + count;
    rows.push(...data);
    if (data.length >= count) return rows;
    if (data.length === 0) {
      throw new Error(`Could not read all of ${table}: got ${rows.length} of ${total} rows`);
    }
    const nextId: unknown = data[data.length - 1].id;
    if (typeof nextId !== 'string' || !nextId || (lastId !== null && nextId <= lastId)) {
      throw new Error(`Could not read all of ${table}: pagination cursor did not advance`);
    }
    lastId = nextId;
  }
}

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

        const userFilter: Filter = { column: 'user_id', eq: userId };
        const contacts = await this.readAll('contacts', userFilter);
        const contactIds = contacts.map(c => c.id as string);

        const results = await Promise.all(
          EXPORT_TABLES.filter(t => t.key !== 'contacts').map(async ({ key, table, scope }) =>
            [
              key,
              scope === 'user'
                ? await this.readAll(table, userFilter)
                : await this.readByContact(table, contactIds),
            ] as const
          )
        );
        const tables = { contacts, ...Object.fromEntries(results) } as Record<ExportKey, Row[]>;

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

  /**
   * Delete every row the signed-in user owns, in one database transaction.
   * Safe to call again after any failure. The error message says whether the
   * data is known to be untouched.
   */
  static async deleteAll(): Promise<SDKResponse<null>> {
    return telemetry.measure('AccountSDK.deleteAll', async () => {
      try {
        const userId = await getUserId().catch((err: Error) => {
          throw new Error(`Nothing was deleted: ${err.message}`);
        });
        if (!userId) throw new Error('Nothing was deleted: not signed in');

        const { data, error } = await this.client.rpc('delete_my_data');
        // An error code means the database or its API answered, and an error
        // there rolls everything back.
        if (error?.code) throw new Error(`Nothing was deleted: ${error.message}`);
        // Otherwise only the caller's own id confirms the delete. The answer
        // can get lost after the delete went through, and supabase-js reports
        // a proxy's empty 404 as a success.
        if (error || data !== userId) {
          throw new Error(
            `The server did not confirm, so your data may or may not have been deleted (${error?.message ?? 'unexpected answer'}). Trying again is safe.`
          );
        }
        return { success: true, data: null, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'AccountSDK.deleteAll');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  /**
   * Read the rows of a contact-scoped table for the given contacts, a chunk
   * of ids at a time. Rows for anyone else's contacts are never requested.
   */
  private static async readByContact(table: string, contactIds: string[]): Promise<Row[]> {
    const rows: Row[] = [];
    for (let i = 0; i < contactIds.length; i += EXPORT_ID_CHUNK_SIZE) {
      const ids = contactIds.slice(i, i + EXPORT_ID_CHUNK_SIZE);
      rows.push(...(await this.readAll(table, { column: 'contact_id', in: ids })));
    }
    return rows;
  }

  /**
   * Read every row matching `filter`, page by page. Each page starts after the
   * last id read rather than at an offset, so rows added or removed meanwhile
   * can't shift the others and make a page skip or repeat one.
   */
  private static async readAll(table: string, filter: Filter): Promise<Row[]> {
    return readAllPages<Row & { id: string }>(table, () => {
      const query = this.client.from(table).select('*', { count: 'exact' });
      return 'eq' in filter ? query.eq(filter.column, filter.eq) : query.in(filter.column, filter.in);
    });
  }
}
