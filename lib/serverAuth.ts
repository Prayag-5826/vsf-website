/**
 * lib/serverAuth.ts  (SERVER ONLY - import it only from the files under app/api)
 *
 * Checks the panel's own session token (x-session-token) by calling the database
 * function app_me(), and creates the privileged storage client used for private files.
 * SUPABASE_SERVICE_ROLE_KEY must be a server-only variable (never NEXT_PUBLIC_).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const PRIVATE_BUCKETS = ['client-docs', 'guard-docs'] as const;
export type PrivateBucket = (typeof PRIVATE_BUCKETS)[number];

export const isPrivateBucket = (b: unknown): b is PrivateBucket =>
  typeof b === 'string' && (PRIVATE_BUCKETS as readonly string[]).includes(b);

export const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx'];

export interface SessionUser {
  id: string;
  role: string;
  name?: string;
}

/** Returns the logged-in, ACTIVE user for this request, or null. */
export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const token = req.headers.get('x-session-token');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return null;

  const sb = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'x-session-token': token } }
  });
  const { data, error } = await sb.rpc('app_me');
  if (error || !data) return null;
  return data as SessionUser;
}

export function getAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Storage is not configured on the server.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Folder names: letters, digits, _ and - only. */
export const safeSegment = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'misc';

/** Rejects anything that could climb out of the bucket. */
export const isSafePath = (p: unknown): p is string =>
  typeof p === 'string' &&
  p.length > 0 &&
  p.length <= 300 &&
  !p.startsWith('/') &&
  !p.includes('..') &&
  /^[A-Za-z0-9_\-./]+$/.test(p);
