// app/api/files/upload-url/route.ts
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { getSessionUser, getAdminClient, isPrivateBucket, safeSegment, ALLOWED_EXT, MAX_FILE_BYTES } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Step 1 of an upload: checks login, then hands back a one-time upload token. */
export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return reply({ error: 'Please sign in again.' }, 401);
  if (user.role !== 'ADMIN') return reply({ error: 'You do not have permission to upload files.' }, 403);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply({ error: 'Invalid request.' }, 400);
  }

  const { bucket, folder, fileName, size } = body || {};
  if (!isPrivateBucket(bucket)) return reply({ error: 'Unknown storage area.' }, 400);

  const ext = String(fileName || '').split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXT.includes(ext)) {
    return reply({ error: 'This file type is not allowed. Use PDF, image, Word or Excel files.' }, 400);
  }
  const bytes = Number(size);
  if (!(bytes > 0) || bytes > MAX_FILE_BYTES) {
    return reply({ error: 'The file is empty or larger than 15 MB.' }, 400);
  }

  const path = `${safeSegment(String(folder || ''))}/${Date.now()}_${randomUUID().slice(0, 8)}.${ext}`;

  try {
    const { data, error } = await getAdminClient().storage.from(bucket).createSignedUploadUrl(path);
    if (error || !data) {
      console.error('createSignedUploadUrl failed:', error?.message);
      return reply({ error: 'Could not prepare the upload.' }, 500);
    }
    return reply({ bucket, path: data.path, token: data.token });
  } catch (e: any) {
    console.error('upload-url error:', e?.message);
    return reply({ error: 'Could not prepare the upload.' }, 500);
  }
}
