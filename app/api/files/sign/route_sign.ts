// app/api/files/sign/route.ts
import { NextResponse } from 'next/server';
import { getSessionUser, getAdminClient, isPrivateBucket, isSafePath } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Returns a temporary (5 minute) link for one private file, after checking login. */
export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return reply({ error: 'Please sign in again.' }, 401);
  if (user.role !== 'ADMIN') return reply({ error: 'You do not have permission to open this file.' }, 403);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply({ error: 'Invalid request.' }, 400);
  }

  const { bucket, path } = body || {};
  if (!isPrivateBucket(bucket) || !isSafePath(path)) return reply({ error: 'Invalid file reference.' }, 400);

  try {
    const { data, error } = await getAdminClient().storage.from(bucket).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) return reply({ error: 'File not found.' }, 404);
    return reply({ url: data.signedUrl });
  } catch (e: any) {
    console.error('sign error:', e?.message);
    return reply({ error: 'Could not open the file.' }, 500);
  }
}
