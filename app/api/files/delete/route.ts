// app/api/files/delete/route.ts
import { NextResponse } from 'next/server';
import { getSessionUser, getAdminClient, isPrivateBucket, isSafePath } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Deletes one private file (admin only). */
export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return reply({ error: 'Please sign in again.' }, 401);
  if (user.role !== 'ADMIN') return reply({ error: 'You do not have permission to delete files.' }, 403);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply({ error: 'Invalid request.' }, 400);
  }

  const { bucket, path } = body || {};
  if (!isPrivateBucket(bucket) || !isSafePath(path)) return reply({ error: 'Invalid file reference.' }, 400);

  try {
    const { error } = await getAdminClient().storage.from(bucket).remove([path]);
    if (error) return reply({ error: 'Could not delete the file.' }, 500);
    return reply({ ok: true });
  } catch (e: any) {
    console.error('delete error:', e?.message);
    return reply({ error: 'Could not delete the file.' }, 500);
  }
}
