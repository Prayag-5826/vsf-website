'use client';

/**
 * lib/GuardDocumentsPanel.tsx
 *
 * Document checklist + upload list for one guard. Files go to the private "guard-docs"
 * bucket and are opened through short-lived links (admin only).
 * Edit REQUIRED_DOCS below to match the papers you collect for each type of staff.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, Eye, Loader2, Trash2, Upload } from 'lucide-react';
import { getSupabase } from './supabaseBrowser';
import { deletePrivateFile, parsePrivateRef, privateRef, resolveFileUrl, uploadPrivateFile } from './privateFiles';

export const GUARD_DOC_TYPES: { key: string; label: string; hasExpiry?: boolean }[] = [
  { key: 'PHOTO', label: 'Passport Photo' },
  { key: 'AADHAAR', label: 'Aadhaar Card' },
  { key: 'PAN', label: 'PAN Card' },
  { key: 'MARKSHEET_10', label: '10th Marksheet' },
  { key: 'MARKSHEET_12', label: '12th Marksheet' },
  { key: 'POLICE_VERIFICATION', label: 'Police Character Certificate', hasExpiry: true },
  { key: 'MEDICAL', label: 'Medical Fitness Certificate', hasExpiry: true },
  { key: 'TRAINING', label: 'Training Certificate', hasExpiry: true },
  { key: 'ARMS_LICENSE', label: 'Arms Licence', hasExpiry: true },
  { key: 'BANK_PROOF', label: 'Bank Passbook / Cancelled Cheque' },
  { key: 'APPOINTMENT', label: 'Joining / Appointment Letter' },
  { key: 'OTHER', label: 'Other Document' }
];

const SECURITY_BASE = ['PHOTO', 'AADHAAR', 'MARKSHEET_10', 'MARKSHEET_12', 'POLICE_VERIFICATION'];

/** Papers that must be on file for each type of staff (change freely). */
export const REQUIRED_DOCS: Record<string, string[]> = {
  SECURITY_GUARD: SECURITY_BASE,
  GUNMAN: [...SECURITY_BASE, 'ARMS_LICENSE'],
  BOUNCER: SECURITY_BASE,
  PSO: SECURITY_BASE,
  SUPERVISOR: SECURITY_BASE,
  HOUSEKEEPING: ['PHOTO', 'AADHAAR', 'POLICE_VERIFICATION'],
  HOUSEKEEPING_SUPERVISOR: ['PHOTO', 'AADHAAR', 'POLICE_VERIFICATION'],
  OTHER: ['PHOTO', 'AADHAAR']
};

const MAX_BYTES = 15 * 1024 * 1024;
const typeLabel = (key: string) => GUARD_DOC_TYPES.find((t) => t.key === key)?.label ?? key;

interface GuardDoc {
  id: string;
  guard_id: string;
  doc_type: string;
  doc_title: string | null;
  file_url: string;
  file_name: string | null;
  file_size: string | null;
  expiry_date: string | null;
  uploaded_by: string | null;
  uploaded_at: string;
}

const expiryState = (iso: string | null): 'none' | 'expired' | 'soon' | 'ok' => {
  if (!iso) return 'none';
  const end = new Date(`${iso}T23:59:59`).getTime();
  const now = Date.now();
  if (end < now) return 'expired';
  return end - now <= 30 * 24 * 3600 * 1000 ? 'soon' : 'ok';
};

const uploaderName = (): string => {
  try {
    const u = JSON.parse(localStorage.getItem('vs_active_user') || 'null');
    return u?.name || 'Admin';
  } catch {
    return 'Admin';
  }
};

interface Props {
  guardId: string;
  role: string;
  hasPhoto: boolean;
}

export default function GuardDocumentsPanel({ guardId, role, hasPhoto }: Props) {
  const supabase = useMemo(() => getSupabase(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [docs, setDocs] = useState<GuardDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [docType, setDocType] = useState('AADHAAR');
  const [title, setTitle] = useState('');
  const [expiry, setExpiry] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('guard_documents')
      .select('*')
      .eq('guard_id', guardId)
      .order('uploaded_at', { ascending: false });
    if (err) setError('Could not load documents. Has the guard_documents table been created?');
    else {
      setError(null);
      setDocs((data as GuardDoc[]) || []);
    }
    setLoading(false);
  }, [supabase, guardId]);

  useEffect(() => {
    load();
  }, [load]);

  const required = REQUIRED_DOCS[role] ?? REQUIRED_DOCS.OTHER;
  const have = useMemo(() => {
    const set = new Set(docs.map((d) => d.doc_type));
    if (hasPhoto) set.add('PHOTO');
    return set;
  }, [docs, hasPhoto]);
  const missing = required.filter((k) => !have.has(k));
  const needsExpiry = !!GUARD_DOC_TYPES.find((t) => t.key === docType)?.hasExpiry;

  const handleUpload = async () => {
    if (!file) {
      setError('Choose a file first.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File is larger than 15 MB.');
      return;
    }
    setUploading(true);
    setError(null);
    let stored: { bucket: string; path: string } | null = null;
    try {
      stored = await uploadPrivateFile('guard-docs', guardId, file);
      const { error: insErr } = await supabase.from('guard_documents').insert([
        {
          guard_id: guardId,
          doc_type: docType,
          doc_title: title.trim() || null,
          file_url: privateRef(stored.bucket, stored.path),
          file_name: file.name,
          file_size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
          file_type: file.type || null,
          expiry_date: needsExpiry && expiry ? expiry : null,
          uploaded_by: uploaderName()
        }
      ]);
      if (insErr) throw insErr;
      setFile(null);
      setTitle('');
      setExpiry('');
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (e: any) {
      if (stored) {
        try {
          await deletePrivateFile(stored.bucket, stored.path);
        } catch {
          /* ignore */
        }
      }
      setError(e?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleView = async (doc: GuardDoc) => {
    setBusyId(doc.id);
    // open the tab first so the browser does not treat it as a blocked pop-up
    const tab = window.open('about:blank', '_blank');
    try {
      const url = await resolveFileUrl(doc.file_url);
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e: any) {
      if (tab) tab.close();
      setError(e?.message || 'Could not open the document.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: GuardDoc) => {
    if (!window.confirm(`Delete "${doc.doc_title || typeLabel(doc.doc_type)}"? This cannot be undone.`)) return;
    setBusyId(doc.id);
    try {
      const { error: delErr } = await supabase.from('guard_documents').delete().eq('id', doc.id);
      if (delErr) throw delErr;
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      const ref = parsePrivateRef(doc.file_url);
      if (ref) {
        try {
          await deletePrivateFile(ref.bucket, ref.path);
        } catch {
          /* record is gone; file cleanup can be retried later */
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Could not delete the document.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Checklist */}
      <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] uppercase font-bold text-slate-700">Required papers</span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
              missing.length === 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {missing.length === 0 ? 'Complete' : `${missing.length} missing`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {required.map((k) => {
            const ok = have.has(k);
            return (
              <span
                key={k}
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg border ${
                  ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {ok ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                {typeLabel(k)}
              </span>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2 text-[12px]">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Upload form (buttons are type="button" because this sits inside the guard form) */}
      <div className="p-3 border border-slate-300 rounded-xl space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">Document type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-slate-900 font-bold"
            >
              {GUARD_DOC_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">Label (optional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              placeholder="e.g. Indore Police, 2026"
              className="w-full h-10 px-3 border border-slate-400 rounded-lg text-slate-900 text-[14px] placeholder:text-slate-700"
            />
          </div>
          {needsExpiry && (
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">Valid until (optional)</label>
              <input
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                className="w-full h-10 px-3 border border-slate-400 rounded-lg text-slate-900 text-[14px] placeholder:text-slate-700"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="flex-1 min-w-0 text-[12px] file:mr-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-neutral-800 file:text-white file:font-bold"
          />
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading || !file}
            className="px-3 py-2 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            <span>{uploading ? 'Uploading' : 'Add'}</span>
          </button>
        </div>
        <p className="text-[11px] font-normal text-slate-600">PDF, photo, Word or Excel, up to 15 MB. Stored privately.</p>
      </div>

      {/* Uploaded documents */}
      <div className="space-y-1.5">
        {loading ? (
          <div className="flex items-center gap-2 text-slate-600 text-[12px]">
            <Loader2 size={13} className="animate-spin" /> Loading documents
          </div>
        ) : docs.length === 0 ? (
          <p className="text-[12px] font-normal text-slate-600">No documents uploaded yet.</p>
        ) : (
          docs.map((d) => {
            const ex = expiryState(d.expiry_date);
            return (
              <div key={d.id} className="flex items-center gap-2 p-2.5 border border-slate-300 rounded-xl bg-white">
                <div className="flex-1 min-w-0">
                  <span className="block text-[13px] font-bold text-slate-900 truncate">
                    {typeLabel(d.doc_type)}
                    {d.doc_title ? ` - ${d.doc_title}` : ''}
                  </span>
                  <span className="block text-[11px] font-mono text-slate-600 truncate">
                    {d.file_name || 'file'} &bull; {d.file_size || ''} &bull; {d.uploaded_by || ''}
                  </span>
                  {d.expiry_date && (
                    <span
                      className={`inline-block mt-0.5 text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                        ex === 'expired'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : ex === 'soon'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-50 text-slate-600 border-slate-300'
                      }`}
                    >
                      {ex === 'expired' ? 'Expired ' : ex === 'soon' ? 'Expires soon ' : 'Valid until '}
                      {d.expiry_date}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleView(d)}
                  disabled={busyId === d.id}
                  title="Open"
                  className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  {busyId === d.id ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(d)}
                  disabled={busyId === d.id}
                  title="Delete"
                  className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
