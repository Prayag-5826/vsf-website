/**
 * lib/privateFiles.ts  (browser side)
 *
 * Private files are saved in the database as   private://<bucket>/<path>
 * Old files keep their normal https:// link and continue to work until they are migrated.
 */
import { getSupabase, getSessionToken } from './supabaseBrowser';

export type PrivateBucketName = 'client-docs' | 'guard-docs';

const REF = /^private:\/\/([a-z0-9-]+)\/(.+)$/;

export const privateRef = (bucket: string, path: string): string => `private://${bucket}/${path}`;

export const parsePrivateRef = (ref: string | null | undefined): { bucket: string; path: string } | null => {
  const m = REF.exec(ref || '');
  return m ? { bucket: m[1], path: m[2] } : null;
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const token = getSessionToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-session-token': token || '' },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error || `Request failed (${res.status})`);
  return json as T;
}

/** Uploads straight to private storage using a one-time token from our server. */
export async function uploadPrivateFile(
  bucket: PrivateBucketName,
  folder: string,
  file: File
): Promise<{ bucket: string; path: string }> {
  const prep = await post<{ bucket: string; path: string; token: string }>('/api/files/upload-url', {
    bucket,
    folder,
    fileName: file.name,
    size: file.size
  });
  const { error } = await getSupabase()
    .storage.from(prep.bucket)
    .uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type || undefined });
  if (error) throw new Error(error.message || 'Upload failed.');
  return { bucket: prep.bucket, path: prep.path };
}

/** Temporary link for a private file. */
export async function getPrivateFileUrl(bucket: string, path: string): Promise<string> {
  const { url } = await post<{ url: string }>('/api/files/sign', { bucket, path });
  return url;
}

export async function deletePrivateFile(bucket: string, path: string): Promise<void> {
  await post('/api/files/delete', { bucket, path });
}

/** Works for both kinds: private:// references become temporary links, https:// links pass through. */
export async function resolveFileUrl(fileUrl: string): Promise<string> {
  const ref = parsePrivateRef(fileUrl);
  return ref ? getPrivateFileUrl(ref.bucket, ref.path) : fileUrl;
}
