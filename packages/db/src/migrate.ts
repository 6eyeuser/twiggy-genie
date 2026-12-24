import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { createDb, MIGRATIONS_DIR } from './client';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(db: Awaited<ReturnType<typeof createDb>>, folder = MIGRATIONS_DIR) {
  if (db.kind === 'postgres') {
    await migratePg(db.db as any, { migrationsFolder: folder });
  } else {
    await migratePglite(db.db as any, { migrationsFolder: folder });
  }
}

async function main() {
  if (!MIGRATIONS_DIR || MIGRATIONS_DIR.endsWith('migrations')) {
    // sanity: resolved path
    void path.resolve(HERE, MIGRATIONS_DIR);
  }
  const handle = await createDb();
  try {
    await runMigrations(handle);
    // verify tables exist
    const res: any = await handle.db.execute(
      sql`select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
    );
    const rows = res.rows ?? res;
    console.log(`Migrations applied (${handle.kind}). Public tables: ${rows[0]?.n ?? '?'}`);
  } finally {
    await handle.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
