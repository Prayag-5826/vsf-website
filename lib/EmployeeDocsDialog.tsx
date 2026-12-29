'use client';

/**
 * lib/EmployeeDocsDialog.tsx
 *
 * "Print employee documents": pick the language (English / हिन्दी / Both) from a dropdown,
 * tick the documents to include, and print. Works from the roster, the edit form and the
 * registration success screen (where the one-time login slip can be included).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FileText, Loader2, Printer, X } from 'lucide-react';
import { getSupabase } from './supabaseBrowser';
import { GUARD_DOC_TYPES, REQUIRED_DOCS } from './GuardDocumentsPanel';
import { resolveFileUrl } from './privateFiles';
import { DEFAULT_COMPANY, printHtmlDocument, type PrintCompany, type PrintCredentials, type PrintDocItem } from './guardPrint';
import { DOC_OPTIONS, buildEmployeePackHtml, type DocKey, type DocLang } from './employeeDocs';
import type { GuardProfile } from './guardTypes';

const LANG_KEY = 'VSF_DOC_LANG';
const DOCS_KEY = 'VSF_DOC_SELECTION';

const LANGS: { key: DocLang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'hi', label: 'हिन्दी (Hindi)' },
  { key: 'both', label: 'Hindi + English (side by side)' }
];

const ALL_KEYS = DOC_OPTIONS.map((d) => d.key);

const readLang = (): DocLang => {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'en' || v === 'hi' || v === 'both' ? v : 'hi';
  } catch {
    return 'hi';
  }
};

const readSelection = (): DocKey[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(DOCS_KEY) || 'null');
    if (Array.isArray(raw)) {
      const keys = raw.filter((k): k is DocKey => ALL_KEYS.includes(k));
      if (keys.length > 0) return keys;
    }
  } catch {
    /* use the default */
  }
  return ALL_KEYS;
};

const toDataUrl = async (url: string): Promise<string | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

interface Props {
  guard: GuardProfile;
  /** Set right after registration: adds the tear-off login slip (PIN) to the registration form. */
  credentials?: PrintCredentials | null;
  /** Document types already known (new registration). Otherwise they are read from the database. */
  uploadedTypes?: string[];
  onClose: () => void;
}

export default function EmployeeDocsDialog({ guard, credentials, uploadedTypes, onClose }: Props) {
  const supabase = useMemo(() => getSupabase(), []);
  const [lang, setLang] = useState<DocLang>(readLang);
  const [selected, setSelected] = useState<DocKey[]>(readSelection);
  const [includeSlip, setIncludeSlip] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(DOCS_KEY, JSON.stringify(selected));
    } catch {
      /* ignore */
    }
  }, [selected]);

  const toggle = (k: DocKey) =>
    setSelected((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const loadCompany = async (): Promise<PrintCompany> => {
    try {
      const { data, error: err } = await supabase
        .from('settings')
        .select('company_name, logo, contact_no, email, address, psara_license, director_name')
        .eq('id', 1)
        .maybeSingle();
      if (err || !data) return DEFAULT_COMPANY;
      const d = data as Record<string, string | null>;
      return {
        name: d.company_name?.trim() || DEFAULT_COMPANY.name,
        address: d.address?.trim() || DEFAULT_COMPANY.address,
        phone: d.contact_no?.trim() || DEFAULT_COMPANY.phone,
        email: d.email?.trim() || DEFAULT_COMPANY.email,
        website: DEFAULT_COMPANY.website,
        psara: d.psara_license?.trim() || DEFAULT_COMPANY.psara,
        director: d.director_name?.trim() || '',
        logo: d.logo?.trim() || DEFAULT_COMPANY.logo
      };
    } catch {
      return DEFAULT_COMPANY;
    }
  };

  const loadPhoto = async (): Promise<string | null> => {
    if (!guard.photo_url) return null;
    try {
      const url = await resolveFileUrl(guard.photo_url);
      return (await toDataUrl(url)) || (/^https?:/i.test(url) ? url : null);
    } catch {
      return null;
    }
  };

  const docItems = (types: string[]): PrintDocItem[] => {
    const have = new Set(types);
    if (guard.photo_url) have.add('PHOTO');
    const required = REQUIRED_DOCS[guard.role] ?? REQUIRED_DOCS.OTHER;
    const label = (k: string) => GUARD_DOC_TYPES.find((t) => t.key === k)?.label ?? k;
    const items: PrintDocItem[] = required.map((k) => ({ label: label(k), received: have.has(k) }));
    types.forEach((k) => {
      if (!required.includes(k) && !items.some((i) => i.label === label(k))) items.push({ label: label(k), received: true });
    });
    return items;
  };

  const handlePrint = async () => {
    if (selected.length === 0) {
      setError('Tick at least one document.');
      return;
    }
    setPrinting(true);
    setError(null);
    try {
      let types = uploadedTypes;
      if (!types) {
        const { data } = await supabase.from('guard_documents').select('doc_type').eq('guard_id', guard.id);
        types = ((data as { doc_type: string }[] | null) || []).map((r) => r.doc_type);
      }
      const [company, photoSrc] = await Promise.all([loadCompany(), loadPhoto()]);
      const html = buildEmployeePackHtml({
        lang,
        docs: selected,
        company,
        guard,
        photoSrc,
        docItems: docItems(types),
        loginId: credentials?.login_id || guard.user_id || null,
        credentials: includeSlip ? credentials || null : null
      });
      await printHtmlDocument(html);
    } catch (e: any) {
      setError(e?.message || 'Could not open the print preview.');
    } finally {
      setPrinting(false);
    }
  };

  const hindiDocs = lang === 'hi';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 sm:p-6 font-sans" role="dialog" aria-modal="true" aria-label="Print employee documents">
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-white text-slate-900 px-5 py-4 flex items-start justify-between gap-3 border-t-4 border-t-red-700 border-b border-b-slate-300">
          <div className="min-w-0">
            <h2 className="font-sans text-[17px] font-bold tracking-wide">PRINT EMPLOYEE DOCUMENTS</h2>
            <p className="text-[13px] text-slate-700 truncate">
              {guard.full_name} · {guard.id}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-[13px] flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="doc-lang" className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">
              Language of the documents
            </label>
            <select
              id="doc-lang"
              value={lang}
              onChange={(e) => setLang(e.target.value as DocLang)}
              className="w-full h-12 px-3 bg-white border border-slate-400 rounded-lg text-slate-900 font-bold text-[15px] cursor-pointer focus:border-red-700 focus:ring-2 focus:ring-red-700/20 focus:outline-none"
            >
              {LANGS.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11.5px] font-normal text-slate-700">Your choice is remembered on this computer.</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-slate-800">Documents to print</span>
              <span className="text-[12px] font-bold">
                <button type="button" onClick={() => setSelected(ALL_KEYS)} className="text-red-700 hover:underline cursor-pointer">
                  All
                </button>
                <span className="text-slate-400 mx-1.5">|</span>
                <button type="button" onClick={() => setSelected([])} className="text-red-700 hover:underline cursor-pointer">
                  None
                </button>
              </span>
            </div>
            <div className="space-y-2">
              {DOC_OPTIONS.map((d) => (
                <label
                  key={d.key}
                  className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer transition ${
                    selected.includes(d.key) ? 'border-red-300 bg-red-50/40' : 'border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(d.key)}
                    onChange={() => toggle(d.key)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-700 focus:ring-red-700"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[14px] font-bold text-slate-900">
                      <FileText size={13} className="text-slate-600 shrink-0" />
                      {hindiDocs ? d.hi : d.en}
                      {lang === 'both' && <span className="font-normal text-slate-700"> / {d.hi}</span>}
                    </span>
                    <span className="block text-[11.5px] font-normal text-slate-700">{d.note}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {credentials && selected.includes('registration') && (
            <label className="flex items-start gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={includeSlip}
                onChange={(e) => setIncludeSlip(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span className="text-[13px] font-bold text-emerald-900">
                Include the tear-off login slip (Login ID + PIN)
                <span className="block text-[11.5px] font-normal text-emerald-800">
                  The PIN is only available now. Hand the slip to the employee and keep the rest in the file.
                </span>
              </span>
            </label>
          )}

          <p className="text-[11.5px] font-normal text-slate-700">
            Opens your browser&apos;s print preview on A4 paper. Choose &quot;Save as PDF&quot; there to keep a digital copy.
          </p>
        </div>

        <div className="px-5 py-3 border-t border-slate-300 bg-white flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-[13px] font-bold uppercase hover:bg-slate-50 cursor-pointer">
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={printing || selected.length === 0}
            className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-[13px] font-bold uppercase flex items-center gap-2 cursor-pointer"
          >
            {printing ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} Print
          </button>
        </div>
      </div>
    </div>
  );
}
