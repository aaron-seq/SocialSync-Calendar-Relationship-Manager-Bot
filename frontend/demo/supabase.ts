/**
 * A stand-in for Supabase on this computer, for `npm run demo` and its test.
 *
 * PGlite (Postgres compiled to WebAssembly) runs the real database/schema.sql
 * in memory, row-level security included. This file answers the HTTP requests
 * the app makes and refuses the rest. It does not check who is calling, has no
 * live updates, and is not a way to host the app.
 */
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { format } from 'date-fns';

/** One fixed user, so a browser that still has a session works after a restart. */
const USER_ID = '00000000-0000-4000-8000-000000000001';

interface Answer {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const readSql = (file: string) => readFileSync(path.join(import.meta.dirname, file), 'utf8');

async function createDatabase(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { uuid_ossp } });
  await db.exec(readSql('../../database/tests/supabase-stub.sql'));
  // The stub grants what older Supabase projects did. New projects grant nothing
  // on tables, so take that back: schema.sql has to work on its own.
  await db.exec(`alter default privileges for role schema_owner in schema public
    revoke all on tables from anon, authenticated`);
  await db.exec(`set role schema_owner; ${readSql('../../database/schema.sql')}; reset role;`);
  await db.exec(`set timezone = 'UTC'`);

  await db.query('insert into auth.users values ($1)', [USER_ID]);
  // The database runs in UTC, but "in 3 days" has to match this computer's calendar.
  const today = `date '${format(new Date(), 'yyyy-MM-dd')}'`;
  await db.exec(readSql('seed.sql').replace(/:user_id/g, `'${USER_ID}'`).replace(/current_date/g, today));
  return db;
}

// --- Sign-in ---------------------------------------------------------------

/** Every caller is the demo user, so the token is not signed. */
function createSession() {
  const now = Math.floor(Date.now() / 1000);
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
  const claims = { sub: USER_ID, aud: 'authenticated', role: 'authenticated', is_anonymous: true };
  return {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ ...claims, iat: now, exp: now + 3600 })}.demo`,
    refresh_token: 'demo',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    user: { ...claims, id: USER_ID, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
}

function answerAuth(method: string | undefined, route: string): Answer {
  if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', `Method ${method ?? ''} is not allowed for /auth/v1/${route}`);
  if (route === 'signup' || route === 'token') return { status: 200, body: createSession() };
  if (route === 'logout') return { status: 204 };
  throw new ApiError(404, 'not_found', `The demo has no /auth/v1/${route}`);
}

// --- Tables: the part of PostgREST that src/services uses --------------------

const EMBEDDED: Record<string, string> = { contacts: 'contact_id', events: 'event_id' };
const OPERATORS: Record<string, string> = { eq: '=', neq: '<>', gt: '>', lt: '<' };
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_LIMIT = 10_000;
const ALLOWED_REST_METHODS = new Set(['GET', 'POST', 'PATCH', 'DELETE']);

const unsupported = (what: string) => new ApiError(400, 'PGRST100', `The demo does not support ${what}`);

function isLoopbackHost(host: string): boolean {
  return /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/i.test(host);
}

function isAllowedOrigin(req: IncomingMessage): boolean {
  const host = String(req.headers.host ?? '');
  if (host && !isLoopbackHost(host)) return false;
  const secFetchSite = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const origin = req.headers.origin;
  if (!origin) return secFetchSite !== 'same-site';
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && parsed.host === host;
  } catch {
    return false;
  }
}

function parseNonNegativeInt(raw: string | null, fallback: number, name: string): number {
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) throw unsupported(`the ${name} ${raw}`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > MAX_LIMIT) throw unsupported(`the ${name} ${raw}`);
  return value;
}

function identifier(name: string): string {
  if (!/^[a-z_]+$/.test(name)) throw unsupported(`the name ${name}`);
  return `"${name}"`;
}

/** Splits on commas outside quotes and brackets. */
const splitList = (list: string) => list.match(/(?:"[^"]*"|\([^)]*\)|[^,"(])+/g) ?? [];
const unquote = (value: string) => value.replace(/^"(.*)"$/, '$1');

/** Turns one filter such as `status`, `eq.SENT` into SQL, adding its value to params. */
function condition(column: string, filter: string, params: unknown[]): string {
  const dot = filter.indexOf('.');
  if (dot <= 0) throw unsupported(`the filter ${filter}`);
  const [operator, value] = [filter.slice(0, dot), filter.slice(dot + 1)];
  const bind = (item: string) => `$${params.push(unquote(item))}`;

  if (Object.prototype.hasOwnProperty.call(OPERATORS, operator)) return `t.${identifier(column)} ${OPERATORS[operator]} ${bind(value)}`;
  if (operator === 'in') {
    if (!value.startsWith('(') || !value.endsWith(')')) throw unsupported(`the filter ${filter}`);
    const items = splitList(value.slice(1, -1));
    if (items.length === 0) throw unsupported(`an empty in filter`);
    return `t.${identifier(column)} in (${items.map(bind)})`;
  }
  if (filter === 'is.null') return `t.${identifier(column)} is null`;
  throw unsupported(`the filter ${filter}`);
}

function whereClause(query: URLSearchParams, params: unknown[]): string {
  const parts = [...query]
    .filter(([key]) => !['select', 'order', 'limit', 'offset'].includes(key))
    .map(([key, value]) => {
      if (key !== 'or') return condition(key, value, params);
      if (!value.startsWith('(') || !value.endsWith(')')) throw unsupported(`the filter ${value}`);
      const items = splitList(value.slice(1, -1));
      if (items.length === 0) throw unsupported(`an empty or filter`);
      const either = items.map(part => {
        const dot = part.indexOf('.');
        if (dot <= 0) throw unsupported(`the filter ${part}`);
        return condition(part.slice(0, dot), part.slice(dot + 1), params);
      });
      return `(${either.join(' or ')})`;
    });
  return parts.length ? `where ${parts.join(' and ')}` : '';
}

/** `*,contacts(full_name)` becomes the row plus its contact as a nested object. */
function columnList(select: string | null): string {
  const raw = (select ?? '*').replace(/\s/g, '');
  if (!raw) throw unsupported('an empty select');
  return splitList(raw).map(column => {
    const [, table, fields] = column.match(/^(\w+)\((.*)\)$/) ?? [];
    if (!table) return column === '*' ? 't.*' : `t.${identifier(column)}`;
    if (!Object.prototype.hasOwnProperty.call(EMBEDDED, table)) throw unsupported(`embedding ${table}`);
    return `(select row_to_json(e) from (select ${fields.split(',').map(identifier)}
      from public.${identifier(table)} where id = t.${identifier(EMBEDDED[table])}) e) as ${identifier(table)}`;
  }).join(', ');
}

function orderClause(order: string | null): string {
  if (!order) return '';
  const columns = order.split(',').map(part => {
    const parts = part.split('.');
    if (parts.length > 2) throw unsupported(`the order clause ${part}`);
    const [column, direction] = parts;
    if (direction !== undefined && direction !== 'asc' && direction !== 'desc') {
      throw unsupported(`the order direction ${direction}`);
    }
    return `t.${identifier(column)} ${direction === 'desc' ? 'desc' : 'asc'}`;
  });
  return `order by ${columns}`;
}

/** Runs a statement that returns rows and gives them back as Postgres formats them in JSON. */
async function rowsOf(tx: Transaction, sql: string, params: unknown[]): Promise<unknown[]> {
  const { rows } = await tx.query<{ all: unknown[] }>(
    `with r as (${sql}) select coalesce(json_agg(r), '[]') as all from r`, params);
  return rows[0].all;
}

async function answerRest(tx: Transaction, req: IncomingMessage, url: URL, body: Record<string, unknown>): Promise<Answer> {
  if (!req.method || !ALLOWED_REST_METHODS.has(req.method)) {
    throw new ApiError(405, 'method_not_allowed', `Method ${req.method ?? ''} is not allowed`);
  }
  const route = url.pathname.replace('/rest/v1/', '');
  if (route.startsWith('rpc/')) {
    if (req.method !== 'POST') throw new ApiError(405, 'method_not_allowed', `RPC requires POST`);
    const names = Object.keys(body);
    const { rows } = await tx.query<{ result: unknown }>(
      `select public.${identifier(route.slice(4))}(${names.map((n, i) => `${identifier(n)} => $${i + 1}`)}) as result`,
      Object.values(body));
    return { status: 200, body: rows[0].result };
  }

  const table = `public.${identifier(route)}`;
  const params: unknown[] = [];
  const returning = columnList(url.searchParams.get('select'));
  const prefer = String(req.headers.prefer ?? '');
  const headers: Record<string, string> = {};
  let sql: string;

  if (req.method === 'GET') {
    const where = whereClause(url.searchParams, params);
    const limit = parseNonNegativeInt(url.searchParams.get('limit'), 1000, 'limit');
    const offset = parseNonNegativeInt(url.searchParams.get('offset'), 0, 'offset');
    const countParams = [...params];
    const limitParam = `$${params.push(limit)}`;
    const offsetParam = `$${params.push(offset)}`;
    sql = `select ${returning} from ${table} t ${where} ${orderClause(url.searchParams.get('order'))} limit ${limitParam} offset ${offsetParam}`;
    if (prefer.includes('count=exact')) {
      const { rows } = await tx.query<{ n: number }>(`select count(*)::int as n from ${table} t ${where}`, countParams);
      headers['content-range'] = `*/${rows[0].n}`;
    }
  } else if (req.method === 'DELETE') {
    sql = `delete from ${table} t ${whereClause(url.searchParams, params)} returning ${returning}`;
  } else {
    // Postgres converts the JSON to the column types itself.
    const columns = Object.keys(body).map(identifier);
    if (columns.length === 0) throw unsupported('an empty body');
    const record = `json_populate_record(null::${table}, $${params.push(JSON.stringify(body))}::json)`;
    sql = req.method === 'POST'
      ? `insert into ${table} as t (${columns}) select ${columns} from ${record} returning ${returning}`
      : `update ${table} t set ${columns.map(c => `${c} = (select ${c} from ${record})`)}
         ${whereClause(url.searchParams, params)} returning ${returning}`;
  }

  const rows = await rowsOf(tx, sql, params);
  const status = req.method === 'POST' ? 201 : 200;
  if (req.method !== 'GET' && !prefer.includes('return=representation')) return { status };
  if (!String(req.headers.accept).includes('vnd.pgrst.object')) return { status, body: rows, headers };
  if (rows.length !== 1) {
    throw new ApiError(406, 'PGRST116', `Expected one row, got ${rows.length}`);
  }
  return { status, body: rows[0], headers };
}

// ---------------------------------------------------------------------------

/** Starts an in-memory database with sample people and returns its request handler. */
export async function createDemoSupabase() {
  const db = await createDatabase();

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let answer: Answer;
    try {
      if (!isAllowedOrigin(req)) {
        throw new ApiError(403, 'forbidden_origin', 'Cross-origin requests are not allowed by the local demo server');
      }
      const isAuth = url.pathname.startsWith('/auth/v1/');
      const method = req.method ?? '';
      if (isAuth ? method !== 'POST' : !ALLOWED_REST_METHODS.has(method)) {
        throw new ApiError(405, 'method_not_allowed', `Method ${method} is not allowed`);
      }
      let body: Record<string, unknown> = {};
      if (method === 'POST' || method === 'PATCH') {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > MAX_BODY_BYTES) throw new ApiError(413, 'payload_too_large', 'Request body is too large');
          chunks.push(buf);
        }
        const text = Buffer.concat(chunks).toString('utf8');
        if (text) {
          const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
          if (contentType && !contentType.includes('application/json')) {
            throw new ApiError(415, 'unsupported_media_type', 'Expected application/json body');
          }
          const parsed: unknown = JSON.parse(text);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw unsupported('non-object JSON bodies');
          }
          body = parsed as Record<string, unknown>;
        }
      }

      answer = isAuth
        ? answerAuth(req.method, url.pathname.replace('/auth/v1/', ''))
        : await db.transaction(async tx => {
            await tx.exec(`set local role authenticated; set local request.jwt.claim.sub = '${USER_ID}'`);
            return answerRest(tx, req, url, body);
          });
    } catch (error) {
      const { status = 400, code = 'XX000', message } = error as Partial<ApiError> & Error;
      answer = { status, body: { code, message, msg: message, details: null, hint: null } };
    }
    res.writeHead(answer.status, { 'content-type': 'application/json', ...answer.headers });
    res.end(answer.body === undefined ? undefined : JSON.stringify(answer.body));
  };
}
