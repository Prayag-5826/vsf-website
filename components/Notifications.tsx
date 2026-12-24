'use client';

import { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';

const SCOPE = '/push/';
const isDesktop = () => Boolean((window as any).desktopAPI);

export async function disableAlerts() {
  const reg = await navigator.serviceWorker?.getRegistration(SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await getSupabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

async function subscribeWeb() {
  const reg = await navigator.serviceWorker.register('/push-sw.js', { scope: SCOPE });
  const worker = reg.installing || reg.waiting;
  if (!reg.active && worker) {
    await new Promise<void>((done) =>
      worker.addEventListener('statechange', () => worker.state === 'activated' && done())
    );
  }
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = sub.toJSON();
  const { error } = await getSupabase()
    .from('push_subscriptions')
    .upsert({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth });
  if (error) throw error;
}

export default function Notifications() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (isDesktop()) setOn(true);
    else
      navigator.serviceWorker
        ?.getRegistration(SCOPE)
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => setOn(Boolean(s)));
  }, []);

  // Electron has no web push. Check every 30 seconds while the app is running
  // (normal requests carry your session token; Supabase Realtime would not).
  useEffect(() => {
    if (!on || !isDesktop()) return;
    let since = new Date().toISOString();
    const timer = setInterval(async () => {
      const { data } = await getSupabase()
        .from('vsf_notifications')
        .select('*')
        .gt('created_at', since)
        .order('created_at');
      for (const n of data ?? []) {
        since = n.created_at;
        const note = new Notification(n.title, { body: n.body, tag: n.id });
        note.onclick = () => window.location.assign(n.url);
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [on]);

  const enable = async () => {
    try {
      if (!('Notification' in window)) throw new Error('This browser has no notifications. On iPhone, install the app first.');
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Permission was not allowed.');
      if (!isDesktop()) await subscribeWeb();
      setOn(true);
    } catch (e: any) {
      window.alert(`Could not turn on alerts: ${e.message}`);
    }
  };

  return (
    <button
      type="button"
      onClick={enable}
      title={on ? 'Alerts are on' : 'Turn on alerts'}
      aria-label={on ? 'Alerts are on' : 'Turn on alerts'}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
    >
      {on ? <BellRing size={16} className="text-emerald-600" /> : <Bell size={16} />}
    </button>
  );
}
