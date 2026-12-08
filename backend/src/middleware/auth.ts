import { createClient } from '@supabase/supabase-js';
import type { NextFunction, Response } from 'express';
import type { AuthedRequest, AppRole } from '../types.js';
import { withUserDb } from '../db/user-context.js';

const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!supabaseUrl || !anonKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required.');
const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

export async function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required.' });
    const token = header.slice(7);
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
    const profile = await withUserDb(data.user.id, token, async (db) => {
      const result = await db.query('select id, full_name, role, branch, phone, is_active from public.profiles where id = $1', [data.user.id]);
      return result.rows[0];
    });
    if (!profile) return res.status(403).json({ error: 'No application profile is linked to this account.' });
    if (!profile.is_active) return res.status(403).json({ error: 'Your account is inactive. Please contact an administrator.' });
    req.authUser = { id: data.user.id, email: data.user.email };
    req.profile = profile;
    req.accessToken = token;
    next();
  } catch (error) { next(error); }
}

export function allowRoles(...roles: AppRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.profile || !roles.includes(req.profile.role)) return res.status(403).json({ error: 'Your role is not permitted to perform this action.' });
    next();
  };
}
