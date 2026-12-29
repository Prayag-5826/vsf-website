'use client';

/**
 * lib/GuardWizard.tsx
 *
 * Wide (landscape) registration form for a guard / staff member.
 *
 *   New registration:  1 Personal & Employment  ->  2 Documents  ->  3 Review & Submit
 *                      Submit saves the employee, links the documents, creates the login ID + 8-digit PIN
 *                      and offers the printable document pack (English / Hindi / both).
 *   Editing:           same layout, steps are tabs: Details / Documents / Login & Access.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  KeyRound,
  Loader2,
  MessageCircle,
  Printer,
  RotateCcw,
  User,
  X
} from 'lucide-react';
import { getSupabase } from './supabaseBrowser';
import PrivateImage from './PrivateImage';
import GuardDocumentsPanel, { GUARD_DOC_TYPES, REQUIRED_DOCS } from './GuardDocumentsPanel';
import GuardAccessPanel from './GuardAccessPanel';
import GuardPendingDocuments, { type PendingDoc } from './GuardPendingDocuments';
import { deletePrivateFile, parsePrivateRef, privateRef, uploadPrivateFile } from './privateFiles';
import {
  IFSC_RE,
  LIMITS,
  PIN_RE,
  nextGuardUid,
  normalizeMobile,
  validateGuard,
  validatePhotoFile,
  type IfscStatus
} from './guardValidation';
import { lookupPincode } from './pincode';
import { cleanIfsc, lookupIfsc } from './ifsc';
import {
  ROLE_OPTIONS,
  bankFilled,
  currentUserName,
  isoYearsAgo,
  makeInitialForm,
  readUidFloor,
  rememberUid,
  roleText,
  type GuardProfile
} from './guardTypes';
import EmployeeDocsDialog from './EmployeeDocsDialog';

const DRAFT_KEY = 'VSF_GUARD_WIZARD_DRAFT_V1';

interface Draft {
  form: GuardProfile;
  pending: PendingDoc[];
  step: number;
  hasBank: boolean;
  createLogin: boolean;
}

interface Credentials {
  login_id: string;
  mobile: string;
  name: string;
  pin: string;
}

interface SubmitResult {
  guard: GuardProfile;
  creds: Credentials | null;
  loginError: string | null;
  docs: PendingDoc[];
}

interface Props {
  mode: 'new' | 'edit';
  guard: GuardProfile | null;
  guards: GuardProfile[];
  unitOptions: string[];
  onClose: () => void;
  onSaved: () => void;
}

const INPUT = 'w-full h-11 px-3 border border-slate-400 rounded-lg text-slate-900 text-[14px] font-medium bg-white placeholder:text-slate-700 placeholder:font-normal focus:border-red-700 focus:ring-2 focus:ring-red-700/20 focus:outline-none';
const CARD = 'p-5 border border-slate-300 rounded-xl bg-white shadow-sm space-y-4';
const CARD_TITLE = 'font-sans text-[13px] font-bold text-slate-900 uppercase tracking-wide border-b border-slate-300 pb-2 border-l-4 border-l-red-700 pl-2.5';

function Field({
  label,
  error,
  hint,
  className,
  children
}: {
  label: string;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className="block text-[12px] font-semibold uppercase tracking-wide text-slate-800 mb-1.5">{label}</label>
      {children}
      {error && (
        <span data-field-error className="block mt-1.5 text-[12.5px] font-semibold text-red-700">
          {error}
        </span>
      )}
      {!error && hint}
    </div>
  );
}

const loadDraft = (): Draft | null => {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
};

const loginIdPreview = (mobile: string, dob?: string | null): string => {
  const m = normalizeMobile(mobile);
  const d = /^\d{4}-(\d{2})-(\d{2})$/.exec(dob || '');
  if (m.length !== 10 || !d) return '';
  return `VSFHS${m.slice(-4)}${d[2]}${d[1]}`;
};

const shareTextFor = (c: Credentials): string =>
  `Vidhya Security Force\nLogin details / लॉगिन विवरण\n\nName: ${c.name}\nLogin ID: ${c.login_id}\nMobile: ${c.mobile} (you can also log in with this)\nPIN: ${c.pin}\n\nPlease keep this PIN private. / कृपया यह PIN किसी को न बताएं।`;

export default function GuardWizard({ mode, guard, guards, unitOptions, onClose, onSaved }: Props) {
  const supabase = useMemo(() => getSupabase(), []);
  const isNew = mode === 'new';

  /* ---------------- initial state (draft for new, saved record for edit) ---------------- */
  const [initial] = useState(() => {
    if (!isNew && guard) {
      const form: GuardProfile = { ...makeInitialForm(), ...guard };
      return { form, pending: [] as PendingDoc[], step: 1, hasBank: bankFilled(guard), createLogin: true };
    }
    const d = loadDraft();
    if (d && d.form) {
      const form: GuardProfile = { ...makeInitialForm(), ...d.form };
      if (!form.id || guards.some((g) => g.id === form.id)) form.id = nextGuardUid(guards, readUidFloor());
      return {
        form,
        pending: Array.isArray(d.pending) ? d.pending : [],
        step: Math.min(Math.max(Number(d.step) || 1, 1), 3),
        hasBank: !!d.hasBank,
        createLogin: d.createLogin !== false
      };
    }
    return {
      form: { ...makeInitialForm(), id: nextGuardUid(guards, readUidFloor()) },
      pending: [] as PendingDoc[],
      step: 1,
      hasBank: false,
      createLogin: true
    };
  });

  const [form, setForm] = useState<GuardProfile>(initial.form);
  const [pending, setPending] = useState<PendingDoc[]>(initial.pending);
  const [step, setStep] = useState<number>(initial.step);
  const [hasBank, setHasBank] = useState<boolean>(initial.hasBank);
  const [createLogin, setCreateLogin] = useState<boolean>(initial.createLogin);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pinStatus, setPinStatus] = useState<'idle' | 'checking' | 'ok' | 'notfound' | 'error'>('idle');
  const [ifscStatus, setIfscStatus] = useState<IfscStatus>('idle');
  const [ifscRetry, setIfscRetry] = useState(0);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [printFor, setPrintFor] = useState<{ guard: GuardProfile; creds: Credentials | null; types?: string[] } | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [retryingLogin, setRetryingLogin] = useState(false);
  const [copied, setCopied] = useState(false);

  const ifscBaseline = useRef<string>(!isNew && guard ? cleanIfsc(guard.ifsc_code) : '');
  const ifscDataFor = useRef<string>(!isNew && guard && bankFilled(guard) ? cleanIfsc(guard.ifsc_code) : '');
  const progress = useRef<{ guardSaved: boolean; docsSaved: boolean; login: Credentials | null }>({
    guardSaved: false,
    docsSaved: false,
    login: null
  });
  const photoInputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const errStyle = (field: string): React.CSSProperties | undefined =>
    fieldErrors[field] ? { borderColor: '#ef4444', backgroundColor: '#fef2f2' } : undefined;

  /* ---------------- housekeeping effects ---------------- */

  // no page scrolling behind the form
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // each step starts at the top
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step, result]);

  // the draft (details + uploaded documents) survives a refresh until it is submitted
  useEffect(() => {
    if (!isNew || result) return;
    try {
      const draft: Draft = { form, pending, step, hasBank, createLogin };
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* storage full or unavailable */
    }
  }, [isNew, result, form, pending, step, hasBank, createLogin]);

  // India Post: a valid PIN fills district and state (both stay editable)
  useEffect(() => {
    const pin = (form.pin_code || '').trim();
    if (!PIN_RE.test(pin)) {
      setPinStatus('idle');
      return;
    }
    const ctrl = new AbortController();
    setPinStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const info = await lookupPincode(pin, ctrl.signal);
        if (!info) {
          setPinStatus('notfound');
          return;
        }
        setPinStatus('ok');
        setForm((prev) => ((prev.pin_code || '').trim() === pin ? { ...prev, district: info.district, state: info.state } : prev));
      } catch (err: any) {
        if (err?.name !== 'AbortError') setPinStatus('error');
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [form.pin_code]);

  // Razorpay IFSC lookup: a valid IFSC fills bank, branch and city
  useEffect(() => {
    if (!hasBank) {
      setIfscStatus('idle');
      return;
    }
    const code = cleanIfsc(form.ifsc_code);

    // bank / branch / city that belong to a different IFSC would be wrong, so clear them as soon as the code changes
    if (ifscDataFor.current && ifscDataFor.current !== code) {
      ifscDataFor.current = '';
      setForm((prev) => ({ ...prev, bank_name: '', bank_branch: '', bank_city: '' }));
    }

    if (!IFSC_RE.test(code)) {
      setIfscStatus('idle');
      return;
    }

    const isSaved = code === ifscBaseline.current;
    const ctrl = new AbortController();
    setIfscStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const r = await lookupIfsc(code, ctrl.signal);
        if (r.ok) {
          setIfscStatus('ok');
          ifscDataFor.current = code;
          setForm((prev) => {
            if (cleanIfsc(prev.ifsc_code) !== code) return prev;
            return isSaved
              ? {
                  ...prev,
                  bank_name: prev.bank_name || r.info.bank,
                  bank_branch: prev.bank_branch || r.info.branch,
                  bank_city: prev.bank_city || r.info.city
                }
              : { ...prev, bank_name: r.info.bank, bank_branch: r.info.branch, bank_city: r.info.city };
          });
        } else if (r.reason === 'not_found') {
          setIfscStatus('notfound');
          if (!isSaved) {
            setForm((prev) =>
              cleanIfsc(prev.ifsc_code) !== code ? prev : { ...prev, bank_name: '', bank_branch: '', bank_city: '' }
            );
          }
        } else {
          setIfscStatus('error');
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') setIfscStatus('error');
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [form.ifsc_code, hasBank, ifscRetry]);

  /* ---------------- field helpers ---------------- */

  const setField = (field: keyof GuardProfile, value: any) => {
    setFieldErrors((prev) => {
      if (!prev[field as string]) return prev;
      const next = { ...prev };
      delete next[field as string];
      return next;
    });
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const patchForm = (patch: Partial<GuardProfile>) => {
    setFieldErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const handleBankToggle = (yes: boolean) => {
    if (yes === hasBank) return;
    if (!yes) {
      if (!isNew && bankFilled(form) && !window.confirm('Remove the bank details? They are deleted from this profile when you save.')) {
        return;
      }
      ifscDataFor.current = '';
      patchForm({ bank_name: '', bank_branch: '', bank_city: '', account_no: '', ifsc_code: '' });
      setIfscStatus('idle');
    }
    setHasBank(yes);
  };

  const duplicateMobileOwner = useMemo(() => {
    const m = normalizeMobile(form.mobile);
    if (m.length !== 10) return null;
    return guards.find((g) => g.id !== form.id && normalizeMobile(g.mobile) === m) || null;
  }, [form.mobile, form.id, guards]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allows choosing the same file again after an error
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      alert(problem);
      return;
    }
    setUploadingPhoto(true);
    try {
      const stored = await uploadPrivateFile('guard-docs', `photos-${form.id || 'new'}`, file);
      setField('photo_url', privateRef(stored.bucket, stored.path));
    } catch (err: any) {
      alert(`Could not upload the photo: ${err?.message || 'unknown error'}`);
    } finally {
      setUploadingPhoto(false);
    }
  };

  /* ---------------- validation ---------------- */

  const runValidation = (alreadySaved: boolean) =>
    validateGuard(form, {
      guards,
      isEditingExisting: !isNew || alreadySaved,
      hasBankAccount: hasBank,
      ifscStatus,
      requireDob: isNew && !alreadySaved
    });

  const scrollToFirstError = () => {
    setTimeout(() => {
      document.querySelector('[data-field-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const buildPayload = (c: ReturnType<typeof validateGuard>['clean']) => ({
    id: c.id,
    full_name: c.full_name,
    father_name: c.father_name,
    mobile: c.mobile,
    alternate_phone: c.alternate_phone,
    date_of_birth: form.date_of_birth || null,
    address: form.address?.trim() || null,
    pin_code: c.pin_code,
    district: c.district,
    state: c.state,
    photo_url: form.photo_url || null,
    role: form.role,
    role_label: form.role === 'OTHER' ? form.role_label?.trim() || null : null,
    monthly_salary: Number(form.monthly_salary) || 0,
    bank_name: c.bank_name,
    bank_branch: c.bank_branch,
    bank_city: c.bank_city,
    account_no: c.account_no,
    ifsc_code: c.ifsc_code,
    pan_number: c.pan_number,
    assigned_unit: form.assigned_unit?.trim() || null,
    date_of_joining: form.date_of_joining || null,
    status: form.status,
    notes: form.notes?.trim() || null,
    updated_at: new Date().toISOString()
  });

  const cleanedGuard = (c: ReturnType<typeof validateGuard>['clean']): GuardProfile => ({
    ...form,
    id: c.id,
    full_name: c.full_name,
    father_name: c.father_name || '',
    mobile: c.mobile,
    alternate_phone: c.alternate_phone || '',
    pin_code: c.pin_code || '',
    district: c.district || '',
    state: c.state || '',
    bank_name: c.bank_name || '',
    bank_branch: c.bank_branch || '',
    bank_city: c.bank_city || '',
    account_no: c.account_no || '',
    ifsc_code: c.ifsc_code || '',
    pan_number: c.pan_number || ''
  });

  const goNext = () => {
    if (step === 1) {
      const r = runValidation(false);
      setFieldErrors(r.errors);
      if (Object.keys(r.errors).length > 0) {
        setFormError('Please correct the highlighted fields before continuing.');
        scrollToFirstError();
        return;
      }
      setFormError(null);
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const goBack = () => {
    setFormError(null);
    setStep((s) => Math.max(1, s - 1));
  };

  /* ---------------- submit (new) ---------------- */

  const submitNew = async () => {
    const pr = progress.current;
    setSubmitting(true);
    setFormError(null);
    try {
      const v = runValidation(pr.guardSaved);
      if (Object.keys(v.errors).length > 0) {
        setFieldErrors(v.errors);
        setFormError('Some details need correcting. Please fix the highlighted fields.');
        setStep(1);
        scrollToFirstError();
        return;
      }
      if (!pr.guardSaved && v.warnings.length > 0 && !window.confirm(`${v.warnings.join('\n')}\n\nSubmit anyway?`)) return;
      const c = v.clean;

      if (!pr.guardSaved) {
        setStage('Saving the employee record');
        const { error } = await supabase.from('guards').insert(buildPayload(c));
        if (error) {
          if ((error as { code?: string }).code === '23505') {
            setFieldErrors(
              (error.message || '').includes('mobile')
                ? { mobile: 'This mobile number already belongs to another guard.' }
                : { id: 'This Employee UID already exists. Use a new UID.' }
            );
            setFormError('Some details need correcting. Please fix the highlighted fields.');
            setStep(1);
            scrollToFirstError();
            return;
          }
          throw new Error(error.message || 'Could not save the employee.');
        }
        pr.guardSaved = true;
        rememberUid(c.id);
      }

      if (pending.length > 0 && !pr.docsSaved) {
        setStage('Saving the documents');
        const uploader = currentUserName();
        const rows = pending.map((d) => ({
          guard_id: c.id,
          doc_type: d.doc_type,
          doc_title: d.doc_title || null,
          file_url: d.file_url,
          file_name: d.file_name,
          file_size: d.file_size,
          file_type: d.file_type || null,
          expiry_date: d.expiry_date || null,
          uploaded_by: uploader
        }));
        const { error } = await supabase.from('guard_documents').insert(rows);
        if (error) {
          throw new Error(`The employee was saved, but the documents could not be recorded (${error.message}). Press Submit again to retry.`);
        }
        pr.docsSaved = true;
      }

      let creds = pr.login;
      let loginError: string | null = null;
      if (createLogin && !creds) {
        setStage('Creating the login ID and PIN');
        const { data, error } = await supabase.rpc('app_guard_create_login', { p_guard_id: c.id });
        if (error) loginError = error.message || 'The login could not be created.';
        else {
          creds = data as Credentials;
          pr.login = creds;
        }
      }

      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      setResult({ guard: cleanedGuard(c), creds, loginError, docs: [...pending] });
      onSaved();
    } catch (e: any) {
      setFormError(e?.message || 'Could not submit the registration.');
    } finally {
      setSubmitting(false);
      setStage(null);
    }
  };

  /* ---------------- save (edit) ---------------- */

  const saveEdit = async () => {
    setSubmitting(true);
    setFormError(null);
    try {
      const v = runValidation(true);
      setFieldErrors(v.errors);
      if (Object.keys(v.errors).length > 0) {
        setFormError('Please correct the highlighted fields before saving.');
        setStep(1);
        scrollToFirstError();
        return;
      }
      if (v.warnings.length > 0 && !window.confirm(`${v.warnings.join('\n')}\n\nSave anyway?`)) return;
      const { id: _keep, ...changes } = buildPayload(v.clean);
      const { error } = await supabase.from('guards').update(changes).eq('id', form.id);
      if (error) throw new Error(error.message || 'Could not save the changes.');
      onSaved();
      onClose();
    } catch (e: any) {
      setFormError(e?.message || 'Could not save the changes.');
    } finally {
      setSubmitting(false);
    }
  };

  const retryLogin = async () => {
    if (!result) return;
    setRetryingLogin(true);
    const { data, error } = await supabase.rpc('app_guard_create_login', { p_guard_id: result.guard.id });
    if (error) setResult({ ...result, loginError: error.message || 'The login could not be created.' });
    else {
      progress.current.login = data as Credentials;
      setResult({ ...result, creds: data as Credentials, loginError: null });
    }
    setRetryingLogin(false);
  };

  const copyCreds = async (c: Credentials) => {
    try {
      await navigator.clipboard.writeText(shareTextFor(c));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFormError('Could not copy. Please select and copy the details manually.');
    }
  };

  /* ---------------- reset / add another ---------------- */

  const resetEverything = () => {
    ifscBaseline.current = '';
    ifscDataFor.current = '';
    progress.current = { guardSaved: false, docsSaved: false, login: null };
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setForm({ ...makeInitialForm(), id: nextGuardUid(guards, readUidFloor()) });
    setPending([]);
    setStep(1);
    setHasBank(false);
    setCreateLogin(true);
    setFieldErrors({});
    setFormError(null);
    setResult(null);
    setIfscStatus('idle');
    setPinStatus('idle');
  };

  const handleResetDraft = async () => {
    const uploaded = pending.length + (form.photo_url ? 1 : 0);
    const msg =
      uploaded > 0
        ? 'Reset this draft? The details are cleared and the uploaded photo and documents are deleted.'
        : 'Reset this draft? The details you typed are cleared.';
    if (!window.confirm(msg)) return;
    const refs = [...pending.map((d) => d.file_url), form.photo_url || '']
      .map((u) => parsePrivateRef(u))
      .filter((r): r is { bucket: string; path: string } => !!r);
    for (const r of refs) {
      try {
        await deletePrivateFile(r.bucket, r.path);
      } catch {
        /* best effort */
      }
    }
    resetEverything();
  };

  /* ---------------- render ---------------- */

  const steps = isNew ? ['Personal & Employment', 'Documents', 'Review & Submit'] : ['Details', 'Documents', 'Login & Access'];
  const requiredDocs = REQUIRED_DOCS[form.role] ?? REQUIRED_DOCS.OTHER;
  const haveTypes = new Set(pending.map((d) => d.doc_type));
  if (form.photo_url) haveTypes.add('PHOTO');
  const missingDocs = requiredDocs.filter((k) => !haveTypes.has(k));
  const docLabel = (k: string) => GUARD_DOC_TYPES.find((t) => t.key === k)?.label ?? k;
  const loginPreview = loginIdPreview(form.mobile, form.date_of_birth);
  const ageText = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(form.date_of_birth || '');
    if (!m) return '';
    const now = new Date();
    let a = now.getFullYear() - Number(m[1]);
    if (now.getMonth() + 1 < Number(m[2]) || (now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[3]))) a--;
    return `${a} yrs`;
  })();

  const ifscMessage = (() => {
    if (fieldErrors.ifsc_code) return null;
    const code = form.ifsc_code || '';
    if (code.length === 11 && !IFSC_RE.test(code)) return <span className="block mt-1 text-[11px] font-semibold text-red-600">Invalid IFSC Code</span>;
    if (code.length > 0 && code.length < 11) return <span className="block mt-1 text-[11px] font-normal text-slate-600">{code.length} of 11 characters</span>;
    if (ifscStatus === 'checking') return <span className="block mt-1 text-[11px] font-normal text-slate-600">Checking the IFSC code...</span>;
    if (ifscStatus === 'ok') return <span className="block mt-1 text-[11px] font-semibold text-emerald-700">IFSC verified. Bank, branch and city are filled in.</span>;
    if (ifscStatus === 'notfound') return <span className="block mt-1 text-[11px] font-semibold text-red-600">Invalid IFSC Code</span>;
    if (ifscStatus === 'error') {
      return (
        <span className="block mt-1 text-[11px] font-normal text-amber-700">
          Could not check the IFSC code (network problem). Type the bank and branch by hand, or{' '}
          <button type="button" onClick={() => setIfscRetry((n) => n + 1)} className="underline font-bold cursor-pointer">
            try again
          </button>
          .
        </span>
      );
    }
    return null;
  })();

  const renderDetails = () => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Column 1: identity */}
      <section className={CARD}>
        <h3 className={CARD_TITLE}>1. Identity</h3>

        <div className="flex items-center gap-4">
          <div className="w-24 h-24 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0 text-slate-400">
            {uploadingPhoto ? (
              <Loader2 size={22} className="animate-spin text-slate-600" />
            ) : (
              <PrivateImage
                src={form.photo_url}
                alt="Employee photo"
                className="w-full h-full object-cover"
                fallback={<User size={30} />}
              />
            )}
          </div>
          <div className="min-w-0">
            <span className="block text-[13px] font-bold text-slate-900">Passport photo</span>
            <span className="block text-[11.5px] font-normal text-slate-700 mb-2">JPG, PNG or WebP, up to 5 MB.</span>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={uploadingPhoto}
              className="px-3 py-2 rounded-xl bg-neutral-800 text-white text-[12px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Camera size={13} /> {form.photo_url ? 'Change photo' : 'Capture / Upload'}
            </button>
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoUpload} />
          </div>
        </div>

        <Field label="Employee UID *" error={fieldErrors.id} hint={!isNew ? <span className="block mt-1 text-[11px] font-normal text-slate-600">The UID is fixed after saving.</span> : null}>
          <input
            type="text"
            value={form.id}
            readOnly={!isNew}
            onChange={(e) => setField('id', e.target.value.toUpperCase().replace(/\s/g, ''))}
            style={errStyle('id')}
            className={`${INPUT} bg-slate-50 font-mono font-bold ${!isNew ? 'cursor-not-allowed text-slate-700' : ''}`}
          />
        </Field>

        <Field label="Rank / Designation" error={fieldErrors.role_label}>
          <select
            value={form.role}
            onChange={(e) => setField('role', e.target.value)}
            className={`${INPUT} font-bold cursor-pointer`}
          >
            {ROLE_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.long}
              </option>
            ))}
          </select>
          {form.role === 'OTHER' && (
            <input
              type="text"
              placeholder="Type the designation, e.g. Driver"
              value={form.role_label || ''}
              onChange={(e) => setField('role_label', e.target.value)}
              style={errStyle('role_label')}
              className={`${INPUT} mt-2`}
            />
          )}
        </Field>

        <Field label="Full Name *" error={fieldErrors.full_name}>
          <input
            type="text"
            placeholder="e.g. Ramesh Chandra Sharma"
            value={form.full_name}
            onChange={(e) => setField('full_name', e.target.value)}
            style={errStyle('full_name')}
            className={INPUT}
          />
        </Field>

        <Field label="Father's Name" error={fieldErrors.father_name}>
          <input
            type="text"
            placeholder="e.g. Shri Kailash Sharma"
            value={form.father_name || ''}
            onChange={(e) => setField('father_name', e.target.value)}
            style={errStyle('father_name')}
            className={INPUT}
          />
        </Field>

        <Field
          label={isNew ? 'Date of Birth *' : 'Date of Birth'}
          error={fieldErrors.date_of_birth}
          hint={ageText ? <span className="block mt-1 text-[11px] font-normal text-slate-600">Age: {ageText}</span> : null}
        >
          <input
            type="date"
            value={form.date_of_birth || ''}
            min={isoYearsAgo(LIMITS.MAX_AGE)}
            max={isoYearsAgo(LIMITS.MIN_AGE)}
            onChange={(e) => setField('date_of_birth', e.target.value)}
            style={errStyle('date_of_birth')}
            className={`${INPUT} font-mono`}
          />
        </Field>
      </section>

      {/* Column 2: contact and address */}
      <section className={CARD}>
        <h3 className={CARD_TITLE}>2. Contact &amp; Address</h3>

        <Field
          label="Primary Mobile *"
          error={fieldErrors.mobile}
          hint={
            duplicateMobileOwner ? (
              <span className="block mt-1 text-[11px] font-semibold text-amber-700">
                Already used by {duplicateMobileOwner.full_name} ({duplicateMobileOwner.id}).
              </span>
            ) : null
          }
        >
          <input
            type="tel"
            placeholder="e.g. 98260XXXXX"
            value={form.mobile}
            onChange={(e) => setField('mobile', e.target.value)}
            style={errStyle('mobile')}
            className={`${INPUT} font-mono`}
          />
        </Field>

        <Field label="Alternate / Emergency Contact" error={fieldErrors.alternate_phone}>
          <input
            type="tel"
            placeholder="Family or next of kin phone"
            value={form.alternate_phone || ''}
            onChange={(e) => setField('alternate_phone', e.target.value)}
            style={errStyle('alternate_phone')}
            className={`${INPUT} font-mono`}
          />
        </Field>

        <Field label="Permanent Address">
          <textarea
            rows={3}
            placeholder="Native village, tehsil, street address..."
            value={form.address || ''}
            onChange={(e) => setField('address', e.target.value)}
            className="w-full p-2.5 border border-slate-300 rounded-xl text-slate-900 text-[14px] focus:border-red-700 focus:outline-none"
          />
        </Field>

        <div className="grid grid-cols-3 gap-3">
          <Field label="PIN Code" error={fieldErrors.pin_code}>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="452012"
              value={form.pin_code || ''}
              onChange={(e) => setField('pin_code', e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={errStyle('pin_code')}
              className={`${INPUT} font-mono`}
            />
          </Field>
          <Field label="District">
            <input type="text" placeholder="From PIN" value={form.district || ''} onChange={(e) => setField('district', e.target.value)} className={INPUT} />
          </Field>
          <Field label="State">
            <input type="text" placeholder="From PIN" value={form.state || ''} onChange={(e) => setField('state', e.target.value)} className={INPUT} />
          </Field>
          {pinStatus !== 'idle' && (
            <span
              className={`col-span-3 -mt-1 text-[11px] font-normal ${
                pinStatus === 'ok' ? 'text-emerald-700' : pinStatus === 'checking' ? 'text-slate-600' : 'text-amber-700'
              }`}
            >
              {pinStatus === 'checking'
                ? 'Checking the PIN code...'
                : pinStatus === 'ok'
                ? 'District and state filled from India Post.'
                : pinStatus === 'notfound'
                ? 'India Post has no record of this PIN code. Check the number.'
                : 'PIN lookup is not available right now. Type the district and state by hand.'}
            </span>
          )}
        </div>
      </section>

      {/* Column 3: employment and bank */}
      <section className={CARD}>
        <h3 className={CARD_TITLE}>3. Employment &amp; Bank</h3>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Gross Monthly Wage (₹)"
            error={fieldErrors.monthly_salary}
            hint={
              form.monthly_salary > 0 && form.monthly_salary < LIMITS.WAGE_FLOOR ? (
                <span className="block mt-0.5 text-[11px] font-semibold text-amber-700">
                  Below Rs {LIMITS.WAGE_FLOOR.toLocaleString('en-IN')}. Check for a missing zero.
                </span>
              ) : (
                <span className="block mt-0.5 text-[11px] font-mono text-slate-600">≈ ₹{Math.round((form.monthly_salary || 0) / 30)}/duty</span>
              )
            }
          >
            <input
              type="number"
              step="100"
              min={0}
              value={form.monthly_salary || ''}
              onChange={(e) => setField('monthly_salary', Number(e.target.value))}
              style={errStyle('monthly_salary')}
              className={`${INPUT} font-mono font-bold text-right`}
            />
          </Field>
          <Field label="Date of Joining" error={fieldErrors.date_of_joining}>
            <input
              type="date"
              value={form.date_of_joining || ''}
              onChange={(e) => setField('date_of_joining', e.target.value)}
              style={errStyle('date_of_joining')}
              className={`${INPUT} font-mono`}
            />
          </Field>
          <Field label="Assigned Client Unit (Point)" className="col-span-2">
            <select
              value={form.assigned_unit || ''}
              onChange={(e) => setField('assigned_unit', e.target.value)}
              className={`${INPUT} font-bold uppercase cursor-pointer`}
            >
              <option value="">Unassigned / Buffer Reserve</option>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Deployment Status" className="col-span-2">
            <select value={form.status} onChange={(e) => setField('status', e.target.value)} className={`${INPUT} font-bold cursor-pointer`}>
              <option value="ACTIVE">ACTIVE (On Active Roster)</option>
              <option value="ON_LEAVE">ON LEAVE (Temporary Buffer)</option>
              <option value="TERMINATED">TERMINATED / RELIEVED</option>
            </select>
          </Field>
        </div>

        {/* Bank toggle */}
        <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-300 rounded-xl">
          <div className="min-w-0">
            <span className="block text-[12px] font-bold text-slate-800">Does the employee have a bank account?</span>
            <span className="block text-[11px] font-normal text-slate-700">
              {hasBank ? 'Yes: IFSC, account number, bank and branch are required.' : 'No: the bank fields stay closed.'}
            </span>
          </div>
          <div role="group" aria-label="Bank account available" className="inline-flex shrink-0 rounded-xl border border-slate-300 overflow-hidden">
            <button
              type="button"
              aria-pressed={hasBank}
              onClick={() => handleBankToggle(true)}
              className={`px-3.5 py-2 text-[12px] font-bold uppercase cursor-pointer ${hasBank ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
            >
              Yes
            </button>
            <button
              type="button"
              aria-pressed={!hasBank}
              onClick={() => handleBankToggle(false)}
              className={`px-3.5 py-2 text-[12px] font-bold uppercase cursor-pointer ${!hasBank ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
            >
              No
            </button>
          </div>
        </div>

        {hasBank && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="IFSC Code *" error={fieldErrors.ifsc_code} hint={ifscMessage}>
              <input
                type="text"
                placeholder="SBIN0001234"
                maxLength={11}
                value={form.ifsc_code || ''}
                onChange={(e) => setField('ifsc_code', e.target.value.toUpperCase().replace(/\s/g, ''))}
                style={errStyle('ifsc_code')}
                className={`${INPUT} font-mono uppercase`}
              />
            </Field>
            <Field label="Account Number *" error={fieldErrors.account_no}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={22}
                placeholder="Account No."
                value={form.account_no || ''}
                onChange={(e) => setField('account_no', e.target.value)}
                style={errStyle('account_no')}
                className={`${INPUT} font-mono`}
              />
            </Field>
            <Field label="Bank Name *" error={fieldErrors.bank_name}>
              <input
                type="text"
                placeholder="From the IFSC code"
                value={form.bank_name || ''}
                readOnly={ifscStatus === 'ok' && !!form.bank_name}
                onChange={(e) => setField('bank_name', e.target.value)}
                style={errStyle('bank_name')}
                className={`${INPUT} ${ifscStatus === 'ok' && form.bank_name ? 'bg-slate-50' : ''}`}
              />
            </Field>
            <Field label="Branch *" error={fieldErrors.bank_branch}>
              <input
                type="text"
                placeholder="From the IFSC code"
                value={form.bank_branch || ''}
                readOnly={ifscStatus === 'ok' && !!form.bank_branch}
                onChange={(e) => setField('bank_branch', e.target.value)}
                style={errStyle('bank_branch')}
                className={`${INPUT} ${ifscStatus === 'ok' && form.bank_branch ? 'bg-slate-50' : ''}`}
              />
            </Field>
            <Field label="City" className="col-span-2">
              <input
                type="text"
                placeholder="From the IFSC code"
                value={form.bank_city || ''}
                readOnly={ifscStatus === 'ok' && !!form.bank_city}
                onChange={(e) => setField('bank_city', e.target.value)}
                className={`${INPUT} ${ifscStatus === 'ok' && form.bank_city ? 'bg-slate-50' : ''}`}
              />
            </Field>
          </div>
        )}

        <Field label="PAN (optional)" error={fieldErrors.pan_number}>
          <input
            type="text"
            placeholder="ABCDE1234F"
            maxLength={10}
            value={form.pan_number || ''}
            onChange={(e) => setField('pan_number', e.target.value.toUpperCase())}
            style={errStyle('pan_number')}
            className={`${INPUT} font-mono uppercase`}
          />
        </Field>
      </section>
    </div>
  );

  const reviewRow = (label: string, value: React.ReactNode) => (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
      <span className="text-[11.5px] uppercase text-slate-700 shrink-0">{label}</span>
      <span className="text-[13px] font-bold text-slate-900 text-right break-words min-w-0">{value || '—'}</span>
    </div>
  );

  const renderReview = () => (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <section className={`${CARD} lg:col-span-3`}>
        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
          <h3 className="text-[11px] font-mono font-bold text-slate-600 uppercase tracking-wider">Employee details</h3>
          <button type="button" onClick={() => setStep(1)} className="text-[12px] font-bold text-red-700 hover:underline cursor-pointer">
            Change
          </button>
        </div>
        <div className="flex items-start gap-4">
          <div className="w-20 h-24 rounded-xl border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center text-slate-400 shrink-0">
            <PrivateImage src={form.photo_url} alt="Employee photo" className="w-full h-full object-cover" fallback={<User size={26} />} />
          </div>
          <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <div>
              {reviewRow('Employee UID', form.id)}
              {reviewRow('Name', form.full_name)}
              {reviewRow("Father's name", form.father_name)}
              {reviewRow('Designation', roleText(form))}
              {reviewRow('Date of birth', `${form.date_of_birth || ''}${ageText ? ` (${ageText})` : ''}`)}
            </div>
            <div>
              {reviewRow('Mobile', normalizeMobile(form.mobile))}
              {reviewRow('Emergency contact', form.alternate_phone ? normalizeMobile(form.alternate_phone) : '')}
              {reviewRow('Joining date', form.date_of_joining)}
              {reviewRow('Monthly wage', form.monthly_salary ? `₹ ${Number(form.monthly_salary).toLocaleString('en-IN')}` : '')}
              {reviewRow('Posting', form.assigned_unit || 'Unassigned / Buffer')}
            </div>
          </div>
        </div>
        {reviewRow('Address', [form.address, form.pin_code, form.district, form.state].filter(Boolean).join(', '))}
        {reviewRow(
          'Bank',
          hasBank ? `${form.bank_name || ''}, ${form.bank_branch || ''} • A/c ****${(form.account_no || '').replace(/\D/g, '').slice(-4)} • ${form.ifsc_code || ''}` : 'No bank account'
        )}
        {reviewRow('PAN', form.pan_number)}
      </section>

      <div className="lg:col-span-2 space-y-5">
        <section className={CARD}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
            <h3 className="text-[11px] font-mono font-bold text-slate-600 uppercase tracking-wider">Documents ({pending.length})</h3>
            <button type="button" onClick={() => setStep(2)} className="text-[12px] font-bold text-red-700 hover:underline cursor-pointer">
              Change
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {requiredDocs.map((k) => {
              const ok = haveTypes.has(k);
              return (
                <span
                  key={k}
                  className={`inline-flex items-center gap-1 text-[11.5px] font-bold px-2 py-1 rounded-lg border ${
                    ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {ok ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                  {docLabel(k)}
                </span>
              );
            })}
          </div>
          {missingDocs.length > 0 && (
            <p className="text-[12px] font-normal text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              {missingDocs.length} required paper{missingDocs.length > 1 ? 's are' : ' is'} still missing. You can submit now and add{' '}
              {missingDocs.length > 1 ? 'them' : 'it'} later from the employee&apos;s profile.
            </p>
          )}
        </section>

        <section className={CARD}>
          <h3 className={CARD_TITLE}>Login ID &amp; PIN</h3>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={createLogin}
              onChange={(e) => setCreateLogin(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-700 focus:ring-red-700"
            />
            <span className="text-[13px] font-bold text-slate-800">
              Create the login automatically
              <span className="block text-[11.5px] font-normal text-slate-700">
                Login ID = VSFHS + last 4 digits of the mobile + birth day and month. The mobile number also works to sign in. A random 8-digit PIN is made and shown once.
              </span>
            </span>
          </label>
          {createLogin && (
            <div className="p-2.5 bg-slate-50 border border-slate-300 rounded-xl">
              <span className="block text-[11px] uppercase text-slate-700">Login ID will be</span>
              <span className="block font-mono font-bold text-slate-900 text-[14px]">{loginPreview || '—'}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );

  const renderResult = (r: SubmitResult) => (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-2xl flex items-center gap-3 text-emerald-800">
        <CheckCircle2 size={26} className="shrink-0" />
        <div>
          <span className="block text-[14px] font-bold uppercase">Registration complete</span>
          <span className="block text-[13px] font-normal">
            {r.guard.full_name} ({r.guard.id}) was added as {roleText(r.guard)}
            {r.docs.length > 0 ? ` with ${r.docs.length} document${r.docs.length > 1 ? 's' : ''}` : ''}.
          </span>
        </div>
      </div>

      {r.creds ? (
        <div className="p-4 bg-white border border-slate-300 rounded-2xl space-y-3">
          <div className="flex items-center gap-2 text-slate-800">
            <KeyRound size={16} />
            <span className="text-[13px] font-bold uppercase">Login created: shown only once</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-300">
              <span className="block text-[11px] uppercase text-slate-700">Login ID</span>
              <span className="block font-mono font-bold text-slate-900 break-all">{r.creds.login_id}</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-300">
              <span className="block text-[11px] uppercase text-slate-700">Mobile (also works)</span>
              <span className="block font-mono font-bold text-slate-900">{r.creds.mobile}</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-300">
              <span className="block text-[11px] uppercase text-slate-700">8-digit PIN</span>
              <span className="block font-mono font-bold text-xl tracking-[0.25em] text-slate-900">{r.creds.pin}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPrintFor({ guard: r.guard, creds: r.creds, types: r.docs.map((d) => d.doc_type) })}
              className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-[13px] font-bold uppercase flex items-center gap-2 cursor-pointer"
            >
              <Printer size={14} /> Print documents (English / हिन्दी)
            </button>
            <button
              type="button"
              onClick={() => copyCreds(r.creds as Credentials)}
              className="px-3 py-2.5 rounded-xl bg-neutral-800 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Copy size={13} /> {copied ? 'Copied' : 'Copy details'}
            </button>
            <a
              href={`https://wa.me/91${r.creds.mobile}?text=${encodeURIComponent(shareTextFor(r.creds))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold uppercase flex items-center gap-1.5"
            >
              <MessageCircle size={13} /> Send on WhatsApp
            </a>
          </div>
          <p className="text-[11.5px] font-normal text-slate-700">
            Choose the language and the documents in the next window. The registration form can include a tear-off login slip: keep the form in the file and hand the slip to the employee. The PIN cannot be shown again; use Reset PIN in the profile if it is lost.
          </p>
        </div>
      ) : (
        <div className="p-4 bg-white border border-slate-300 rounded-2xl space-y-3">
          {r.loginError ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-[13px] flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>The employee is saved, but the login could not be created: {r.loginError}</span>
            </div>
          ) : (
            <p className="text-[13px] font-normal text-slate-600">No login was created. You can create one later from the employee&apos;s profile (Login &amp; Access).</p>
          )}
          <div className="flex flex-wrap gap-2">
            {r.loginError && (
              <button
                type="button"
                onClick={retryLogin}
                disabled={retryingLogin}
                className="px-3 py-2.5 rounded-xl bg-neutral-800 text-white text-[12px] font-bold uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {retryingLogin ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />} Try creating the login again
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintFor({ guard: r.guard, creds: null, types: r.docs.map((d) => d.doc_type) })}
              className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-[13px] font-bold uppercase flex items-center gap-2 cursor-pointer"
            >
              <Printer size={14} /> Print documents (English / हिन्दी)
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-[13px] flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={resetEverything} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-[13px] font-bold uppercase hover:bg-slate-50 cursor-pointer">
          Add another employee
        </button>
        <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-neutral-800 text-white text-[13px] font-bold uppercase cursor-pointer">
          Close
        </button>
      </div>
    </div>
  );

  const title = result ? 'REGISTRATION COMPLETE' : isNew ? 'NEW EMPLOYEE REGISTRATION' : `EDIT EMPLOYEE · ${form.full_name || form.id}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 font-sans" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-6xl max-h-[94vh] flex flex-col bg-slate-100 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-white text-slate-900 px-5 sm:px-6 pt-4 pb-3 border-t-4 border-t-red-700 border-b border-b-slate-300">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-sans text-[19px] font-bold tracking-wide text-slate-900 truncate">{title}</h2>
              <p className="text-[13px] text-slate-700">
                {result
                  ? 'The record is saved.'
                  : isNew
                  ? 'Nothing is saved until you press Submit. Your entries are kept as a draft for this browser tab.'
                  : 'Changes are saved when you press Save Changes. Documents and login actions apply immediately.'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {isNew && !result && (
                <button type="button" onClick={handleResetDraft} className="text-[13px] font-bold text-red-700 hover:text-red-800 hover:underline flex items-center gap-1 cursor-pointer">
                  <RotateCcw size={12} /> Reset draft
                </button>
              )}
              <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
          </div>

          {!result && (
            <ol className="mt-3 flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
              {steps.map((label, i) => {
                const n = i + 1;
                const active = step === n;
                const done = isNew && step > n;
                const clickable = isNew ? n < step : true;
                return (
                  <li key={label} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!clickable && !active}
                      onClick={() => clickable && setStep(n)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold border transition ${
                        active
                          ? 'bg-red-700 text-white border-red-700 shadow-sm'
                          : done
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-400 cursor-pointer'
                          : clickable
                          ? 'bg-white text-slate-800 border-slate-400 hover:bg-slate-50 cursor-pointer'
                          : 'bg-slate-50 text-slate-600 border-slate-300 cursor-default'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold ${
                          active ? 'bg-white text-red-700' : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {done ? <Check size={12} /> : n}
                      </span>
                      {label}
                    </button>
                    {i < steps.length - 1 && <ChevronRight size={16} className="text-slate-700" />}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Body */}
        <div ref={bodyRef} className="flex-1 overflow-y-auto p-4 sm:p-6">
          {formError && !result && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-[13px] flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {result ? (
            renderResult(result)
          ) : step === 1 ? (
            renderDetails()
          ) : step === 2 ? (
            isNew ? (
              <GuardPendingDocuments guardId={form.id} role={form.role} hasPhoto={!!form.photo_url} docs={pending} onChange={setPending} />
            ) : (
              <div className="max-w-3xl">
                <GuardDocumentsPanel guardId={form.id} role={form.role} hasPhoto={!!form.photo_url} />
              </div>
            )
          ) : isNew ? (
            renderReview()
          ) : (
            <div className="max-w-3xl">
              <GuardAccessPanel guardId={form.id} mobile={form.mobile} dateOfBirth={form.date_of_birth} guardStatus={form.status} />
            </div>
          )}
        </div>

        {/* Footer */}
        {!result && (
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-300 bg-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isNew ? (
                step > 1 && (
                  <button type="button" onClick={goBack} disabled={submitting} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-[13px] font-bold uppercase hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                    <ArrowLeft size={14} /> Back
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setPrintFor({ guard: cleanedFromForm(), creds: null })}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-[13px] font-bold uppercase hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} /> Print documents
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              {stage && (
                <span className="text-[12.5px] font-semibold text-slate-700 flex items-center gap-1.5">
                  <Loader2 size={13} className="animate-spin" /> {stage}...
                </span>
              )}
              {isNew ? (
                step < 3 ? (
                  <button type="button" onClick={goNext} className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-[13px] font-bold uppercase flex items-center gap-1.5 cursor-pointer">
                    Next <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submitNew}
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[13px] font-bold uppercase flex items-center gap-2 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Submit registration
                  </button>
                )
              ) : (
                <>
                  <button type="button" onClick={onClose} disabled={submitting} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-[13px] font-bold uppercase hover:bg-slate-50 cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveEdit}
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-[13px] font-bold uppercase flex items-center gap-2 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save changes
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {printFor && (
        <EmployeeDocsDialog
          guard={printFor.guard}
          credentials={printFor.creds}
          uploadedTypes={printFor.types}
          onClose={() => setPrintFor(null)}
        />
      )}
    </div>
  );

  /** The form as it will print in edit mode (cleaned values, nothing saved). */
  function cleanedFromForm(): GuardProfile {
    return {
      ...form,
      mobile: normalizeMobile(form.mobile) || form.mobile,
      alternate_phone: form.alternate_phone ? normalizeMobile(form.alternate_phone) : '',
      ifsc_code: cleanIfsc(form.ifsc_code),
      pan_number: (form.pan_number || '').toUpperCase()
    };
  }
}
