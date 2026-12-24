import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendNotification, setVapidDetails } from 'web-push';

export const runtime = 'nodejs';

/** Called by a Supabase Database Webhook for every new row in `notifications`. */
export async function POST(req: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  if (!secret || req.headers.get('x-push-secret') !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { record } = await req.json();

  setVapidDetails(
    'https://vidhyasecurityforce.in',
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: subs, error } = await db.from('push_subscriptions').select('*, users!inner(role, status)')
    .eq('users.role', 'ADMIN')
    .eq('users.status', 'ACTIVE');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const failed: string[] = [];
  await Promise.all(
    (subs ?? []).map((s) =>
      sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(record))
        .catch(async (e) => {
          failed.push(`${e.statusCode ?? ''} ${e.body || e.message}`.trim().slice(0, 200));
          if (e.statusCode === 404 || e.statusCode === 410) {
            await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
          }
        })
    )
  );
  return NextResponse.json({ delivered: (subs?.length ?? 0) - failed.length, failed });
}
