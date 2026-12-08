import type { PoolClient } from 'pg';
import { pool } from './pool.js';

/** Run SQL as the authenticated Supabase role so PostgreSQL RLS remains active. */
export async function withUserDb<T>(userId: string, accessToken: string, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    await db.query('set local role authenticated');
    const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
    await db.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [userId, claims]);
    // The token has already been verified with Supabase Auth. Keep it available for future DB-side JWT checks.
    await db.query("select set_config('request.jwt', $1, true)", [accessToken]);
    const result = await work(db);
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback');
    throw error;
  } finally { db.release(); }
}
