import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Role } from '../types';

export interface UserProfile {
  id: string;
  full_name: string;
  role: Role;
  branch: string | null;
  phone: string | null;
}

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.');
  return supabase;
}

export async function signIn(email: string, password: string) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function getCurrentProfile(userId: string): Promise<UserProfile> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, role, branch, phone')
    .eq('id', userId)
    .single();

  if (error) throw error;
  if (!data) throw new Error('Your account is authenticated, but no profile exists. Ask an administrator to create your profiles record.');
  return data as UserProfile;
}

export async function loadAuthenticatedProfile(session: Session | null): Promise<{ user: User | null; profile: UserProfile | null }> {
  if (!session?.user) return { user: null, profile: null };
  const profile = await getCurrentProfile(session.user.id);
  return { user: session.user, profile };
}
