'use client';

/**
 * lib/GuardAccessPanel.tsx
 *
 * "Login & Access" section of the guard profile (admin only).
 * Create login, reset PIN, activate / deactivate / unlock.
 * The PIN is generated in the database, shown ONE time here, and never stored in readable form.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, Copy, KeyRound, Loader2, MessageCircle, Power, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { getSupabase } from './supabaseBrowser';

interface Access {
  has_login: boolean;
  login_id?: string;
  phone?: string;
  status?: string;
  block_reason?: string | null;
  login_attempts?: number;
  last_login_at?: string | null;
  active_sessions?: number;
}

interface Credentials {
  login_id: string;
  mobile: string;
  name: string;
  pin: string;
  kind: 'created' | 'reset';
}

interface Props {
  guardId: string;
  mobile: string;
  dateOfBirth: string | null | undefined;
  guardStatus: string;
}

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return 'Never';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? 'Never'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function GuardAccessPanel({ guardId, mobile, dateOfBirth, guardStatus }: Props) {
  const supabase = useMemo(() => getSupabase(), []);
  const [access, setAccess] = useState<Access | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.rpc('app_guard_access', { p_guard_id: guardId });
    if (err) {
      setError(err.message || 'Could not load login details. Has the guard login SQL been run?');
      setAccess(null);
    } else {
      setError(null);
      setAccess(data as Access);
    }
    setLoading(false);
  }, [supabase, guardId]);

  useEffect(() => {
    setCreds(null);
    load();
  }, [load]);

  const digits = (mobile || '').replace(/\D/g, '');
  const mobileOk = digits.length >= 10;
  const dobOk = !!dateOfBirth;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const createLogin = () =>
    run('create', async () => {
      const { data, error: err } = await supabase.rpc('app_guard_create_login', { p_guard_id: guardId });
      if (err) throw err;
      setCreds({ ...(data as Omit<Credentials, 'kind'>), kind: 'created' });
      await load();
    });

  const resetPin = () => {
    if (!window.confirm('Reset the PIN? The old PIN stops working and the guard is signed out everywhere.')) return;
    return run('reset', async () => {
      const { data, error: err } = await supabase.rpc('app_guard_reset_login', { p_guard_id: guardId });
      if (err) throw err;
      setCreds({ ...(data as Omit<Credentials, 'kind'>), kind: 'reset' });
      await load();
    });
  };

  const deactivate = () => {
    const reason = window.prompt('Reason for deactivating this login (optional):', '');
    if (reason === null) return;
    return run('deactivate', async () => {
      const { error: err } = await supabase.rpc('app_guard_set_access', {
        p_guard_id: guardId,
        p_active: false,
        p_reason: reason
      });
      if (err) throw err;
      setCreds(null);
      await load();
    });
  };

  const activate = () =>
    run('activate', async () => {
      const { error: err } = await supabase.rpc('app_guard_set_access', { p_guard_id: guardId, p_active: true });
      if (err) throw err;
      await load();
    });

  const shareText = creds
    ? `Vidhya Security Force\nLogin details / लॉगिन विवरण\n\nName: ${creds.name}\nLogin ID: ${creds.login_id}\nMobile: ${creds.mobile} (you can also log in with this)\nPIN: ${creds.pin}\n\nPlease keep this PIN private. / कृपया यह PIN किसी को न बताएं।`
    : '';

  const copyDetails = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy. Please select and copy the details manually.');
    }
  };

  const status = access?.status || 'ACTIVE';
  const locked = status === 'BLOCKED' && (access?.block_reason || '').startsWith('Too many');
  const deactivated = status === 'BLOCKED' && !locked;

  return (
    <div className="space-y-3">
      {error && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2 text-[12px]">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* One-time credentials card */}
      {creds && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-800">
              <ShieldCheck size={16} className="shrink-0" />
              <span className="text-[13px] font-bold uppercase">
                {creds.kind === 'created' ? 'Login created' : 'PIN reset'} - shown only once
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCreds(null)}
              className="p-1 rounded-md text-emerald-700 hover:bg-emerald-100 cursor-pointer"
              title="Hide"
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div className="p-2 bg-white rounded-lg border border-emerald-200">
              <span className="block text-[11px] uppercase text-slate-700">Login ID</span>
              <span className="block font-mono font-bold text-slate-900 break-all">{creds.login_id}</span>
            </div>
            <div className="p-2 bg-white rounded-lg border border-emerald-200">
              <span className="block text-[11px] uppercase text-slate-700">Mobile (also works)</span>
              <span className="block font-mono font-bold text-slate-900">{creds.mobile}</span>
            </div>
            <div className="col-span-2 p-2 bg-white rounded-lg border border-emerald-200">
              <span className="block text-[11px] uppercase text-slate-700">8-digit PIN</span>
              <span className="block font-mono font-bold text-lg tracking-[0.25em] text-slate-900">{creds.pin}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyDetails}
              className="px-3 py-2 rounded-xl bg-neutral-800 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Copy size={13} /> {copied ? 'Copied' : 'Copy details'}
            </button>
            <a
              href={`https://wa.me/91${creds.mobile}?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold uppercase flex items-center gap-1.5"
            >
              <MessageCircle size={13} /> Send on WhatsApp
            </a>
          </div>
          <p className="text-[11px] font-normal text-emerald-800">
            Save or send this now. The PIN cannot be shown again. If it is lost, use Reset PIN.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-slate-600 text-[12px]">
          <Loader2 size={13} className="animate-spin" /> Loading access details
        </div>
      ) : access?.has_login ? (
        <div className="p-3 border border-slate-300 rounded-xl space-y-3 bg-white">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase text-slate-700">Login ID</span>
            <span className="font-mono font-bold text-slate-900 text-[13px]">{access.login_id}</span>
            <span
              className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : locked
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {status === 'ACTIVE' ? 'Active' : locked ? 'Locked (wrong PIN)' : deactivated ? 'Deactivated' : status}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[12px] font-normal text-slate-600">
            <div>
              <span className="block text-[11.5px] font-semibold uppercase tracking-wide text-slate-700">Mobile</span>
              <span className="font-mono">{access.phone}</span>
            </div>
            <div>
              <span className="block text-[11.5px] font-semibold uppercase tracking-wide text-slate-700">Last sign-in</span>
              <span>{fmtDateTime(access.last_login_at)}</span>
            </div>
            <div>
              <span className="block text-[11.5px] font-semibold uppercase tracking-wide text-slate-700">Signed-in devices</span>
              <span>{access.active_sessions ?? 0}</span>
            </div>
            {status !== 'ACTIVE' && access.block_reason && (
              <div>
                <span className="block text-[11.5px] font-semibold uppercase tracking-wide text-slate-700">Reason</span>
                <span>{access.block_reason}</span>
              </div>
            )}
          </div>

          {guardStatus === 'TERMINATED' && (
            <p className="text-[12px] font-normal text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
              This employee is marked Terminated, so the login stays switched off.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={resetPin}
              disabled={!!busy}
              className="px-3 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-50 text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
            >
              {busy === 'reset' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Reset PIN
            </button>
            {status === 'ACTIVE' ? (
              <button
                type="button"
                onClick={deactivate}
                disabled={!!busy}
                className="px-3 py-2 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                {busy === 'deactivate' ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />} Deactivate
              </button>
            ) : (
              <button
                type="button"
                onClick={activate}
                disabled={!!busy || guardStatus === 'TERMINATED'}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                {busy === 'activate' ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />}
                {locked ? 'Unlock' : 'Activate'}
              </button>
            )}
          </div>
          <p className="text-[11px] font-normal text-slate-600">
            Deactivating signs the guard out immediately. Sign in works with the Login ID or the mobile number.
          </p>
        </div>
      ) : (
        <div className="p-3 border border-slate-300 rounded-xl space-y-2.5 bg-white">
          <p className="text-[12px] font-normal text-slate-600">
            No login yet. The login ID is made from <b>VSFHS + last 4 digits of the mobile + birth day and month</b>, and a
            random 8-digit PIN is created.
          </p>
          <div className="flex flex-wrap gap-2 text-[11px] font-bold">
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${mobileOk ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-700 border-slate-300'}`}>
              {mobileOk ? <CheckCircle2 size={11} /> : <Circle size={11} />} 10-digit mobile
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${dobOk ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-700 border-slate-300'}`}>
              {dobOk ? <CheckCircle2 size={11} /> : <Circle size={11} />} Date of birth
            </span>
          </div>
          <button
            type="button"
            onClick={createLogin}
            disabled={!!busy || !mobileOk || !dobOk}
            className="px-3 py-2 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            {busy === 'create' ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />} Create login
          </button>
          <p className="text-[11px] font-normal text-slate-600">
            Save the profile first if you just changed the mobile number or date of birth.
          </p>
        </div>
      )}
    </div>
  );
}
