'use client';

/**
 * lib/GuardPendingDocuments.tsx
 *
 * Step 2 of a NEW registration. Files are uploaded straight to the private "guard-docs"
 * bucket, but they are only linked to the guard (guard_documents rows) when the registration
 * is submitted, so abandoning the form never leaves half-saved employee records.
 */

import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, Eye, Loader2, Trash2, Upload } from 'lucide-react';
import { GUARD_DOC_TYPES, REQUIRED_DOCS } from './GuardDocumentsPanel';
import { deletePrivateFile, parsePrivateRef, privateRef, resolveFileUrl, uploadPrivateFile } from './privateFiles';

export interface PendingDoc {
  key: string;
  doc_type: string;
  doc_title: string;
  expiry_date: string;
  file_url: string; // private://guard-docs/<path>
  file_name: string;
  file_size: string;
  file_type: string;
}

const MAX_BYTES = 15 * 1024 * 1024;
const typeLabel = (key: string) => GUARD_DOC_TYPES.find((t) => t.key === key)?.label ?? key;

interface Props {
  guardId: string;
  role: string;
  hasPhoto: boolean;
  docs: PendingDoc[];
  onChange: (docs: PendingDoc[]) => void;
}

export default function GuardPendingDocuments({ guardId, role, hasPhoto, docs, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState('AADHAAR');
  const [title, setTitle] = useState('');
  const [expiry, setExpiry] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const required = REQUIRED_DOCS[role] ?? REQUIRED_DOCS.OTHER;
  const have = useMemo(() => {
    const set = new Set(docs.map((d) => d.doc_type));
    if (hasPhoto) set.add('PHOTO');
    return set;
  }, [docs, hasPhoto]);
  const missing = required.filter((k) => !have.has(k));
  const needsExpiry = !!GUARD_DOC_TYPES.find((t) => t.key === docType)?.hasExpiry;

  const handleAdd = async () => {
    if (!file) {
      setError('Choose a file first.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('The file is larger than 15 MB.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const stored = await uploadPrivateFile('guard-docs', guardId || 'new', file);
      const entry: PendingDoc = {
        key: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        doc_type: docType,
        doc_title: title.trim(),
        expiry_date: needsExpiry ? expiry : '',
        file_url: privateRef(stored.bucket, stored.path),
        file_name: file.name,
        file_size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
        file_type: file.type || ''
      };
      onChange([entry, ...docs]);
      setFile(null);
      setTitle('');
      setExpiry('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (e: any) {
      setError(e?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleView = async (d: PendingDoc) => {
    setBusyKey(d.key);
    const tab = window.open('about:blank', '_blank'); // opened first so it is not treated as a pop-up
    try {
      const url = await resolveFileUrl(d.file_url);
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e: any) {
      if (tab) tab.close();
      setError(e?.message || 'Could not open the document.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (d: PendingDoc) => {
    if (!window.confirm(`Remove "${d.doc_title || typeLabel(d.doc_type)}"?`)) return;
    setBusyKey(d.key);
    const ref = parsePrivateRef(d.file_url);
    if (ref) {
      try {
        await deletePrivateFile(ref.bucket, ref.path);
      } catch {
        /* the list entry is removed anyway */
      }
    }
    onChange(docs.filter((x) => x.key !== d.key));
    setBusyKey(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* Left: checklist + upload */}
      <div className="lg:col-span-2 space-y-4">
        <div className="p-4 bg-slate-50 border border-slate-300 rounded-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[12px] uppercase font-bold text-slate-700">Required papers</span>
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
                  className={`inline-flex items-center gap-1 text-[11.5px] font-bold px-2 py-1 rounded-lg border ${
                    ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {ok ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                  {typeLabel(k)}
                </span>
              );
            })}
          </div>
          <p className="mt-2.5 text-[11.5px] font-normal text-slate-700">
            You can submit with papers missing and add them later from the employee&apos;s profile.
          </p>
        </div>

        <div className="p-4 border border-slate-300 rounded-2xl space-y-3 bg-white">
          <span className="text-[12px] uppercase font-bold text-slate-700 block">Add a document</span>
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2 text-[12px]">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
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
              <div>
                <label className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">Valid until</label>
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
              onClick={handleAdd}
              disabled={uploading || !file}
              className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
            >
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              <span>{uploading ? 'Uploading' : 'Add'}</span>
            </button>
          </div>
          <p className="text-[11px] font-normal text-slate-600">PDF, photo, Word or Excel, up to 15 MB. Stored privately.</p>
        </div>
      </div>

      {/* Right: list */}
      <div className="lg:col-span-3">
        <div className="p-4 border border-slate-300 rounded-2xl bg-white min-h-[260px]">
          <span className="text-[12px] uppercase font-bold text-slate-700 block mb-3">
            Uploaded documents ({docs.length})
          </span>
          {docs.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center text-slate-600">
              <Upload size={26} className="mb-2" />
              <span className="text-[13px] font-normal">No documents added yet.</span>
              <span className="text-[12px] font-normal">Pick a type on the left and add the file.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {docs.map((d) => (
                <div key={d.key} className="flex items-center gap-3 p-3 border border-slate-300 rounded-xl">
                  <div className="flex-1 min-w-0">
                    <span className="block text-[13px] font-bold text-slate-900 truncate">
                      {typeLabel(d.doc_type)}
                      {d.doc_title ? ` - ${d.doc_title}` : ''}
                    </span>
                    <span className="block text-[11.5px] font-mono text-slate-600 truncate">
                      {d.file_name} &bull; {d.file_size}
                      {d.expiry_date ? ` • valid until ${d.expiry_date}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleView(d)}
                    disabled={busyKey === d.key}
                    title="Open"
                    className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                  >
                    {busyKey === d.key ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(d)}
                    disabled={busyKey === d.key}
                    title="Remove"
                    className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
