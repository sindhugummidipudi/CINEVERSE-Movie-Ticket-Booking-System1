import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { createMockDb } from './mock-db.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString =
      process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();

    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          ssl: { rejectUnauthorized: false },
          max: 10,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
          keepAlive: true,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 20,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 25000,
          keepAlive: true,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let db: NodePgDatabase<typeof schema>;
const hasPostgresConfig = Boolean(
  process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.SQL_HOST?.trim()
);
if (hasPostgresConfig) {
  const pool = createPool();
  db = drizzle(pool, { schema });
} else {
  console.warn('[AI Studio] Database not connected (SQL_HOST/DATABASE_URL unset) — using in-memory mock');
  db = createMockDb() as unknown as NodePgDatabase<typeof schema>;
}

export { db };
