import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface DbHandle {
  db: Db;
  kind: 'postgres' | 'pglite';
  close(): Promise<void>;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../../..');
export const MIGRATIONS_DIR = path.join(HERE, '../migrations');
export const DEFAULT_PGLITE_DIR = path.join(REPO_ROOT, 'data/pg');

export interface CreateDbOptions {
  /** Postgres connection string. Falls back to process.env.DATABASE_URL. */
  url?: string;
  /** Force in-memory PGlite (tests). */
  memory?: boolean;
  /** Directory for the local PGlite database. Defaults to data/pg. */
  pgliteDir?: string;
}

/**
 * Local fallback (no DATABASE_URL): embedded Postgres via PGlite under data/pg.
 * Production: any Postgres (Neon) through DATABASE_URL. Both use the same Drizzle schema and SQL migrations.
 */
export async function createDb(opts: CreateDbOptions = {}): Promise<DbHandle> {
  const url = opts.url ?? process.env.DATABASE_URL;
  if (url && !opts.memory) {
    const pool = new pg.Pool({ connectionString: url, max: 10 });
    const db = drizzlePg(pool, { schema }) as unknown as Db;
    return { db, kind: 'postgres', close: async () => void (await pool.end()) };
  }
  const pglite = opts.memory ? new PGlite() : new PGlite(opts.pgliteDir ?? DEFAULT_PGLITE_DIR);
  await pglite.waitReady;
  const db = drizzlePglite(pglite, { schema }) as unknown as Db;
  return { db, kind: 'pglite', close: async () => void (await pglite.close()) };
}
