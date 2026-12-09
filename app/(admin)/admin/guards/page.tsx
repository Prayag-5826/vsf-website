'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Plus,
  Search,
  Phone,
  User,
  MapPin,
  Building2,
  Trash2,
  Edit3,
  X,
  Save,
  Loader2,
  AlertCircle,
  Camera,
  RotateCcw,
  BadgeAlert,
  ArrowRight,
  FileText,
  IndianRupee,
  Users,
  Briefcase,
  CheckCircle2,
  Upload,
  Calendar,
  ExternalLink
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';
import PrivateImage from '@/lib/PrivateImage';
import GuardDocumentsPanel from '@/lib/GuardDocumentsPanel';
import GuardAccessPanel from '@/lib/GuardAccessPanel';
import {
  IFSC_RE,
  LIMITS,
  PIN_RE,
  nextGuardUid,
  normalizeMobile,
  validateGuard,
  validatePhotoFile,
  type IfscStatus
} from '@/lib/guardValidation';
import { lookupPincode } from '@/lib/pincode';
import { cleanIfsc, lookupIfsc } from '@/lib/ifsc';
import { uploadPrivateFile, deletePrivateFile, parsePrivateRef, privateRef } from '@/lib/privateFiles';

type GuardRole =
  | 'SECURITY_GUARD'
  | 'GUNMAN'
  | 'BOUNCER'
  | 'PSO'
  | 'SUPERVISOR'
  | 'HOUSEKEEPING'
  | 'HOUSEKEEPING_SUPERVISOR'
  | 'OTHER';

const ROLE_OPTIONS: { key: GuardRole; tab: string; short: string; long: string }[] = [
  { key: 'SECURITY_GUARD', tab: 'Guards', short: 'Security Guard', long: 'Security Guard (Standard 12h Shift)' },
  { key: 'GUNMAN', tab: 'Gunmen', short: 'Gunman', long: 'Armed Gunman (12 Bore / Arms License)' },
  { key: 'BOUNCER', tab: 'Bouncers', short: 'Bouncer', long: 'Bouncer' },
  { key: 'PSO', tab: 'PSOs', short: 'PSO', long: 'Personal Security Officer (PSO)' },
  { key: 'SUPERVISOR', tab: 'Supervisors', short: 'Supervisor', long: 'Security Supervisor / Field Officer' },
  { key: 'HOUSEKEEPING', tab: 'Housekeeping', short: 'Housekeeping', long: 'Housekeeping Staff' },
  { key: 'HOUSEKEEPING_SUPERVISOR', tab: 'HK Supervisors', short: 'HK Supervisor', long: 'Housekeeping Supervisor' },
  { key: 'OTHER', tab: 'Others', short: 'Other', long: 'Other (type the designation)' }
];

const ROLE_BADGE: Record<string, string> = {
  GUNMAN: 'bg-red-50 text-red-700 border-red-200',
  BOUNCER: 'bg-orange-50 text-orange-700 border-orange-200',
  PSO: 'bg-purple-50 text-purple-700 border-purple-200',
  SUPERVISOR: 'bg-blue-50 text-blue-700 border-blue-200',
  HOUSEKEEPING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HOUSEKEEPING_SUPERVISOR: 'bg-teal-50 text-teal-700 border-teal-200',
  OTHER: 'bg-amber-50 text-amber-800 border-amber-200'
};

const roleText = (g: { role: string; role_label?: string | null }): string => {
  if (g.role === 'OTHER' && g.role_label?.trim()) return g.role_label.trim();
  return ROLE_OPTIONS.find((r) => r.key === g.role)?.short ?? g.role.replace(/_/g, ' ');
};

const UID_HWM_KEY = 'VSF_GUARD_UID_HWM';

/** Highest Employee UID number ever issued on this device, so a deleted guard's number is not reused. */
const readUidFloor = (): number => {
  try {
    return Number(localStorage.getItem(UID_HWM_KEY)) || 1000;
  } catch {
    return 1000;
  }
};

const rememberUid = (id: string) => {
  try {
    const n = Number(/(\d+)$/.exec(id)?.[1]);
    if (n > readUidFloor()) localStorage.setItem(UID_HWM_KEY, String(n));
  } catch {
    /* storage unavailable */
  }
};

/** Local date n years ago as yyyy-mm-dd (for the date picker limits). */
const isoYearsAgo = (years: number): string => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const bankFilled = (g: { bank_name?: string | null; bank_branch?: string | null; account_no?: string | null; ifsc_code?: string | null }) =>
  !!(g.bank_name || g.bank_branch || g.account_no || g.ifsc_code);

const FieldError = ({ msg }: { msg?: string }) =>
  msg ? (
    <span data-field-error className="block mt-1 text-[10px] font-semibold text-red-600">
      {msg}
    </span>
  ) : null;

interface GuardProfile {
  id: string;
  full_name: string;
  father_name: string | null;
  mobile: string;
  alternate_phone: string | null;
  date_of_birth?: string | null;
  user_id?: string | null;
  pin_code?: string | null;
  district?: string | null;
  state?: string | null;
  bank_branch?: string | null;
  bank_city?: string | null;
  address: string | null;
  photo_url: string | null;
  role: GuardRole;
  role_label?: string | null;
  monthly_salary: number;
  daily_rate?: number;
  bank_name: string | null;
  account_no: string | null;
  ifsc_code: string | null;
  pan_number: string | null;
  assigned_unit: string | null;
  date_of_joining: string | null;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  notes: string | null;
}

interface ClientOption {
  id: string;
  company_name: string;
}

const DRAFT_STORAGE_KEY = 'VSF_GUARD_DRAFT_V2';

const initialFormState: GuardProfile = {
  id: '',
  full_name: '',
  father_name: '',
  mobile: '',
  alternate_phone: '',
  date_of_birth: '',
  pin_code: '',
  district: '',
  state: '',
  bank_branch: '',
  bank_city: '',
  address: '',
  photo_url: '',
  role: 'SECURITY_GUARD',
  role_label: '',
  monthly_salary: 15000,
  bank_name: '',
  account_no: '',
  ifsc_code: '',
  pan_number: '',
  assigned_unit: '',
  date_of_joining: new Date().toISOString().slice(0, 10),
  status: 'ACTIVE',
  notes: ''
};

export default function GuardsMasterPage() {
  const supabase = useMemo(() => getSupabase(), []);

  const [guards, setGuards] = useState<GuardProfile[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');

  // Slide-over Drawer States
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [justEnrolled, setJustEnrolled] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pinStatus, setPinStatus] = useState<'idle' | 'checking' | 'ok' | 'notfound' | 'error'>('idle');
  const [hasBank, setHasBank] = useState(false);
  const [ifscStatus, setIfscStatus] = useState<IfscStatus>('idle');
  const [ifscRetry, setIfscRetry] = useState(0);
  const ifscBaseline = useRef<string>(''); // the IFSC already saved on this profile (not re-filled over)
  const ifscDataFor = useRef<string>(''); // the IFSC that the bank / branch / city on screen belong to
  const errStyle = (field: string): React.CSSProperties | undefined =>
    fieldErrors[field] ? { borderColor: '#ef4444', backgroundColor: '#fef2f2' } : undefined;
  const [formData, setFormData] = useState<GuardProfile>(initialFormState);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Restore unsaved draft from sessionStorage on load
  useEffect(() => {
    try {
      const savedDraft = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed.full_name || parsed.mobile) {
          setFormData(parsed);
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, []);

  useEffect(() => {
    if (!isDrawerOpen) setJustEnrolled(false);
    setFieldErrors({});
    setPinStatus('idle');
  }, [isDrawerOpen]);

  // India Post lookup: a valid 6-digit PIN fills district and state (both stay editable)
  useEffect(() => {
    const pin = (formData.pin_code || '').trim();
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
        setFormData((prev) =>
          (prev.pin_code || '').trim() === pin ? { ...prev, district: info.district, state: info.state } : prev
        );
      } catch (err: any) {
        if (err?.name !== 'AbortError') setPinStatus('error');
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [formData.pin_code]);

  const patchForm = (patch: Partial<GuardProfile>) => {
    setFieldErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
    setFormData((prev) => {
      const updated = { ...prev, ...patch };
      if (!isEditingExisting) {
        try {
          sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
  };

  // Razorpay IFSC lookup: a valid IFSC fills bank, branch and city
  useEffect(() => {
    if (!hasBank) {
      setIfscStatus('idle');
      return;
    }
    const code = cleanIfsc(formData.ifsc_code);

    // bank / branch / city that belong to a different IFSC would be wrong, so clear them as soon as the code changes
    if (ifscDataFor.current && ifscDataFor.current !== code) {
      ifscDataFor.current = '';
      setFormData((prev) => ({ ...prev, bank_name: '', bank_branch: '', bank_city: '' }));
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
          setFormData((prev) => {
            if (cleanIfsc(prev.ifsc_code) !== code) return prev;
            return isSaved
              ? // saved profile: only fill what is empty, never overwrite
                {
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
            setFormData((prev) =>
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
  }, [formData.ifsc_code, hasBank, ifscRetry]);

  const handleBankToggle = (yes: boolean) => {
    if (yes === hasBank) return;
    if (!yes) {
      if (
        isEditingExisting &&
        bankFilled(formData) &&
        !window.confirm('Remove the bank details? They are deleted from this profile when you save.')
      ) {
        return;
      }
      ifscDataFor.current = '';
      patchForm({ bank_name: '', bank_branch: '', bank_city: '', account_no: '', ifsc_code: '' });
      setIfscStatus('idle');
    }
    setHasBank(yes);
  };

  // Live warning when the typed mobile number already belongs to another guard
  const duplicateMobileOwner = useMemo(() => {
    const m = normalizeMobile(formData.mobile);
    if (m.length !== 10) return null;
    return guards.find((g) => g.id !== formData.id && normalizeMobile(g.mobile) === m) || null;
  }, [formData.mobile, formData.id, guards]);

  const handleFieldChange = (field: keyof GuardProfile, value: any) => {
    setFieldErrors((prev) => {
      if (!prev[field as string]) return prev;
      const next = { ...prev };
      delete next[field as string];
      return next;
    });
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };
      if (!isEditingExisting) {
        try {
          sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    const [guardsRes, clientsRes] = await Promise.all([
      supabase.from('guards').select('*').order('created_at', { ascending: false }),
      supabase.from('clients').select('id, company_name').eq('status', 'ACTIVE').order('company_name', { ascending: true })
    ]);

    if (!guardsRes.error && guardsRes.data) {
      setGuards(guardsRes.data as GuardProfile[]);
    }
    if (!clientsRes.error && clientsRes.data) {
      setClients(clientsRes.data as ClientOption[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewRegistration = () => {
    setIsEditingExisting(false);
    setFormError(null);
    setHasBank(false);
    ifscBaseline.current = '';
    ifscDataFor.current = '';

    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const draft = JSON.parse(saved);
        // a draft must never carry the UID of a guard that exists now
        if (guards.some((g) => g.id === draft.id)) draft.id = nextGuardUid(guards, readUidFloor());
        setFormData(draft);
        setHasBank(bankFilled(draft));
      } else {
        setFormData({ ...initialFormState, id: nextGuardUid(guards, readUidFloor()) });
      }
    } catch {
      setFormData({ ...initialFormState, id: nextGuardUid(guards, readUidFloor()) });
    }
    setIsDrawerOpen(true);
  };

  const openEdit = (g: GuardProfile) => {
    setIsEditingExisting(true);
    setFormError(null);
    setHasBank(bankFilled(g));
    ifscBaseline.current = cleanIfsc(g.ifsc_code);
    ifscDataFor.current = bankFilled(g) ? cleanIfsc(g.ifsc_code) : '';
    setFormData(g);
    setIsDrawerOpen(true);
  };

  const handleClearDraft = () => {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    setFormData({ ...initialFormState, id: nextGuardUid(guards, readUidFloor()) });
    setFormError(null);
    setFieldErrors({});
    setHasBank(false);
    ifscBaseline.current = '';
    ifscDataFor.current = '';
  };

  // Direct Photo Upload to Supabase Storage
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    e.target.value = ''; // allows choosing the same file again after an error

    const photoProblem = validatePhotoFile(file);
    if (photoProblem) {
      alert(photoProblem);
      return;
    }
    setUploadingPhoto(true);

    try {
      // Private storage: the photo is not reachable by a public link.
      const stored = await uploadPrivateFile('guard-docs', `photos-${formData.id || 'new'}`, file);
      handleFieldChange('photo_url', privateRef(stored.bucket, stored.path));
    } catch (err: any) {
      alert(`Could not upload photo: ${err.message}`);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveGuard = async (e: React.FormEvent) => {
    e.preventDefault();

    const result = validateGuard(formData, { guards, isEditingExisting, hasBankAccount: hasBank, ifscStatus });
    setFieldErrors(result.errors);
    if (Object.keys(result.errors).length > 0) {
      setFormError('Please correct the highlighted fields before saving.');
      setTimeout(() => {
        document.querySelector('[data-field-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }
    if (result.warnings.length > 0 && !window.confirm(`${result.warnings.join('\n')}\n\nSave anyway?`)) return;

    setSaving(true);
    setFormError(null);

    const c = result.clean;
    const payload = {
      id: c.id,
      full_name: c.full_name,
      father_name: c.father_name,
      mobile: c.mobile,
      alternate_phone: c.alternate_phone,
      date_of_birth: formData.date_of_birth || null,
      address: formData.address?.trim() || null,
      pin_code: c.pin_code,
      district: c.district,
      state: c.state,
      photo_url: formData.photo_url || null,
      role: formData.role,
      role_label: formData.role === 'OTHER' ? formData.role_label?.trim() || null : null,
      monthly_salary: Number(formData.monthly_salary) || 0,
      bank_name: c.bank_name,
      bank_branch: c.bank_branch,
      bank_city: c.bank_city,
      account_no: c.account_no,
      ifsc_code: c.ifsc_code,
      pan_number: c.pan_number,
      assigned_unit: formData.assigned_unit?.trim() || null,
      date_of_joining: formData.date_of_joining || null,
      status: formData.status,
      notes: formData.notes?.trim() || null,
      updated_at: new Date().toISOString()
    };

    try {
      if (isEditingExisting) {
        // the UID never changes after enrolment; an update can never create a second copy
        const { id: _keep, ...changes } = payload;
        const { error } = await supabase.from('guards').update(changes).eq('id', formData.id);
        if (error) throw error;
      } else {
        // insert (not upsert): saving can never overwrite an existing guard
        const { error } = await supabase.from('guards').insert(payload);
        if (error) throw error;
        rememberUid(c.id);
      }

      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      ifscBaseline.current = c.ifsc_code || '';
      ifscDataFor.current = c.ifsc_code || '';
      // show the cleaned values (10-digit mobile, capital IFSC and so on) in the form
      setFormData((prev) => ({
        ...prev,
        id: c.id,
        full_name: c.full_name,
        father_name: c.father_name || '',
        mobile: c.mobile,
        alternate_phone: c.alternate_phone || '',
        bank_name: c.bank_name || '',
        bank_branch: c.bank_branch || '',
        bank_city: c.bank_city || '',
        account_no: c.account_no || '',
        ifsc_code: c.ifsc_code || '',
        pan_number: c.pan_number || ''
      }));
      if (!isEditingExisting) {
        // stay open in edit mode so documents can be added straight away
        setIsEditingExisting(true);
        setJustEnrolled(true);
      } else {
        setIsDrawerOpen(false);
      }
      loadData();
    } catch (err: any) {
      const msg: string = err?.message || 'Error saving employee profile';
      if (err?.code === '23505') {
        if (msg.includes('mobile')) setFieldErrors({ mobile: 'This mobile number already belongs to another guard.' });
        else setFieldErrors({ id: 'This Employee UID already exists. Use a new UID.' });
        setFormError('Please correct the highlighted fields before saving.');
      } else {
        setFormError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGuard = async (g: GuardProfile) => {
    const ok = window.confirm(`Permanently delete employee "${g.full_name}" (${g.id})? This cannot be undone.`);
    if (!ok) return;

    // remember the private files (documents + photo) so they can be removed with the guard
    const { data: docRows } = await supabase.from('guard_documents').select('file_url').eq('guard_id', g.id);

    const { error } = await supabase.from('guards').delete().eq('id', g.id);
    if (error) {
      alert('Could not delete this employee. Please try again.');
      return;
    }
    setGuards((prev) => prev.filter((item) => item.id !== g.id));

    await supabase.from('guard_documents').delete().eq('guard_id', g.id);
    const refs = [...((docRows as { file_url: string }[] | null) || []).map((d) => d.file_url), g.photo_url]
      .map((u) => parsePrivateRef(u))
      .filter((r): r is { bucket: string; path: string } => !!r);
    for (const r of refs) {
      try {
        await deletePrivateFile(r.bucket, r.path);
      } catch {
        /* the record is gone; a leftover file can be removed later */
      }
    }
  };

  // Operational Metrics
  const metrics = useMemo(() => {
    const total = guards.length;
    const active = guards.filter((g) => g.status === 'ACTIVE').length;
    const deployed = guards.filter((g) => g.status === 'ACTIVE' && g.assigned_unit?.trim()).length;
    const monthlyLiability = guards
      .filter((g) => g.status === 'ACTIVE')
      .reduce((sum, g) => sum + (Number(g.monthly_salary) || 0), 0);

    return { total, active, deployed, monthlyLiability };
  }, [guards]);

  // Unique list of assigned units currently in guards + clients list
  const allUnitOptions = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => set.add(c.company_name.trim().toUpperCase()));
    guards.forEach((g) => {
      if (g.assigned_unit?.trim()) set.add(g.assigned_unit.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [clients, guards]);

  const filteredGuards = useMemo(() => {
    return guards.filter((g) => {
      const matchSearch =
        g.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.mobile.includes(searchQuery) ||
        (g.assigned_unit && g.assigned_unit.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchRole = roleFilter === 'ALL' || g.role === roleFilter;
      const matchStatus = statusFilter === 'ALL' || g.status === statusFilter;
      const matchUnit =
        unitFilter === 'ALL' ||
        (unitFilter === 'UNASSIGNED'
          ? !g.assigned_unit?.trim()
          : g.assigned_unit?.trim().toUpperCase() === unitFilter.trim().toUpperCase());

      return matchSearch && matchRole && matchStatus && matchUnit;
    });
  }, [guards, searchQuery, roleFilter, statusFilter, unitFilter]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">
              Staff &amp; Guard Master Ledger
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[11px] font-bold font-mono">
              {metrics.total} Registered
            </span>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Personnel profiles, verified wages, unit postings, and linked salary audit records.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Link
            href="/admin/attendance"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs uppercase tracking-wider shadow-2xs transition"
          >
            <Calendar size={15} className="text-amber-600" />
            <span>Open Duty Muster</span>
          </Link>

          <button
            onClick={openNewRegistration}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-red-700/20 transition cursor-pointer"
          >
            <Plus size={16} className="text-amber-300" />
            <span>Enroll New Guard</span>
          </button>
        </div>
      </div>

      {/* Top Operational Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Active Staff</span>
            <Users size={16} className="text-emerald-700" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.active}</p>
          <span className="text-[10.5px] text-emerald-800 font-semibold block">In active service</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Site Deployments</span>
            <Briefcase size={16} className="text-blue-700" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.deployed}</p>
          <span className="text-[10.5px] text-slate-500 font-medium block">Assigned to client units</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Reserve / Reliever</span>
            <ShieldCheck size={16} className="text-amber-600" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.active - metrics.deployed}</p>
          <span className="text-[10.5px] text-slate-500 font-medium block">Unassigned buffer force</span>
        </div>

        <div className="bg-slate-950 text-white rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Monthly Base Wage Bill</span>
            <IndianRupee size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black font-mono text-amber-400">
            ₹{metrics.monthlyLiability.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-slate-400 font-mono block">Estimated standard salary load</span>
        </div>
      </div>

      {/* Control Strip */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search guard by name, ID, phone, site..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:border-red-700 focus:bg-white transition"
            />
          </div>

          {/* Role and Status Filters */}
          <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[{ key: 'ALL', label: 'All Ranks' }, ...ROLE_OPTIONS.map((o) => ({ key: o.key as string, label: o.tab }))].map((r) => (
                <button
                  key={r.key}
                  onClick={() => setRoleFilter(r.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                    roleFilter === r.key ? 'bg-white text-slate-900 shadow-2xs font-black' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {['ALL', 'ACTIVE', 'ON_LEAVE', 'TERMINATED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider transition cursor-pointer ${
                    statusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Client Unit Filter Bar */}
        <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto text-xs pb-1">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-400 shrink-0 mr-1 flex items-center gap-1">
            <Building2 size={12} /> Post Unit:
          </span>
          <button
            type="button"
            onClick={() => setUnitFilter('ALL')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
              unitFilter === 'ALL' ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Sites
          </button>
          <button
            type="button"
            onClick={() => setUnitFilter('UNASSIGNED')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
              unitFilter === 'UNASSIGNED' ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Unassigned / Buffer
          </button>
          {allUnitOptions.map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => setUnitFilter(unit)}
              className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
                unitFilter === unit ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>

      {/* Main Roster Table */}
      <div className="bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-2 font-mono">
            <Loader2 className="h-8 w-8 text-red-700 animate-spin" />
            <span className="text-xs font-bold text-slate-400 uppercase">Synchronizing personnel records...</span>
          </div>
        ) : filteredGuards.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <ShieldCheck size={36} className="text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800 uppercase">No Personnel Matching Criteria</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Clear filters or click &quot;Enroll New Guard&quot; to onboard staff.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Guard Identification</th>
                  <th className="py-3.5 px-4">Rank / Post</th>
                  <th className="py-3.5 px-4">Current Deployment</th>
                  <th className="py-3.5 px-4 text-right">Agreed Wage</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Audit &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredGuards.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center font-bold text-slate-700 uppercase shrink-0 relative">
                          <PrivateImage
                            src={g.photo_url}
                            alt={g.full_name}
                            className="w-full h-full object-cover"
                            fallback={<span className="text-sm">{g.full_name.charAt(0)}</span>}
                          />
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 block text-sm">{g.full_name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {g.id} &bull; S/O {g.father_name || 'N/A'}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`text-[9.5px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border ${
                          ROLE_BADGE[g.role] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {roleText(g)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-800 block truncate max-w-xs">
                        {g.assigned_unit || 'Unassigned / Reserve'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                        <Phone size={10} /> {g.mobile}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <span className="font-mono font-bold text-slate-900 block">
                        ₹{Number(g.monthly_salary).toLocaleString('en-IN')}/mo
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        ≈ ₹{Math.round(g.monthly_salary / 30)}/day
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                          g.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : g.status === 'ON_LEAVE'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {g.status.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <Link
                          href={`/admin/guards/salary-slip?guardId=${g.id}`}
                          className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold flex items-center gap-1 transition"
                          title="View monthly salary calculation and media receipts"
                        >
                          <FileText size={13} />
                          <span>Slip &amp; Proofs</span>
                        </Link>

                        <button
                          onClick={() => openEdit(g)}
                          className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition"
                          title="Edit Profile"
                        >
                          <Edit3 size={14} />
                        </button>

                        <button
                          onClick={() => handleDeleteGuard(g)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition"
                          title="Delete Record"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SLIDE-OVER ENROLLMENT DRAWER */}
      {isDrawerOpen && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs flex justify-end z-50">
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-black uppercase tracking-wide">
                  {isEditingExisting ? `Edit Personnel: ${formData.id}` : 'Enroll New Security Guard / Officer'}
                </h2>
                <p className="text-[11px] text-slate-400 font-mono">
                  {isEditingExisting ? 'Modifying master database profile' : 'Draft autosaves in session memory'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isEditingExisting && (
                  <button
                    type="button"
                    onClick={handleClearDraft}
                    className="text-[11px] font-mono text-amber-400 hover:underline flex items-center gap-1 mr-2"
                    title="Clear current inputs"
                  >
                    <RotateCcw size={12} /> Reset Draft
                  </button>
                )}
                <button
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Drawer Body Form */}
            <form onSubmit={handleSaveGuard} noValidate className="flex-1 p-6 overflow-y-auto space-y-6 text-xs font-semibold text-slate-700">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {justEnrolled && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span>Profile saved. You can now add documents (section 4) and create a login (section 5) below.</span>
                </div>
              )}

              {/* Guard Photo Box */}
              <div className="flex items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="w-16 h-16 rounded-2xl bg-white border-2 border-dashed border-slate-300 overflow-hidden flex items-center justify-center shrink-0 relative">
                  {uploadingPhoto ? (
                    <Loader2 size={20} className="animate-spin text-red-700" />
                  ) : (
                    <PrivateImage
                      src={formData.photo_url}
                      alt="Avatar"
                      className="w-full h-full object-cover"
                      fallback={<User size={24} className="text-slate-300" />}
                    />
                  )}
                </div>

                <div className="space-y-1">
                  <span className="text-xs font-black uppercase text-slate-900 block">
                    Officer Profile Picture
                  </span>
                  <p className="text-[10px] text-slate-500 font-normal">
                    Snap an enrollment photo using the camera or upload a scan.
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition shadow-2xs"
                  >
                    <Camera size={13} className="text-amber-300" />
                    <span>{formData.photo_url ? 'Change Photo' : 'Capture / Upload Photo'}</span>
                  </button>
                </div>
              </div>

              {/* Bio Details */}
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block border-b pb-1">
                  1. Identification &amp; Contact Particulars
                </span>

                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Employee UID *</label>
                    <input
                      type="text"
                      value={formData.id}
                      readOnly={isEditingExisting}
                      onChange={(e) => handleFieldChange('id', e.target.value.toUpperCase().replace(/\s/g, ''))}
                      style={errStyle('id')}
                      className={`w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900 ${
                        isEditingExisting ? 'cursor-not-allowed text-slate-500' : ''
                      }`}
                    />
                    <FieldError msg={fieldErrors.id} />
                    {isEditingExisting && (
                      <span className="block mt-1 text-[9.5px] font-normal text-slate-400">The UID is fixed after saving.</span>
                    )}
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Rank / Designation</label>
                    <select
                      value={formData.role}
                      onChange={(e) => handleFieldChange('role', e.target.value)}
                      className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 font-bold"
                    >
                      {ROLE_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.long}
                        </option>
                      ))}
                    </select>
                    {formData.role === 'OTHER' && (
                      <input
                        type="text"
                        placeholder="Type the designation, e.g. Driver"
                        value={formData.role_label || ''}
                        onChange={(e) => handleFieldChange('role_label', e.target.value)}
                        style={errStyle('role_label')}
                        className="mt-2 w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                      />
                    )}
                    <FieldError msg={fieldErrors.role_label} />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Chandra Sharma"
                      value={formData.full_name}
                      onChange={(e) => handleFieldChange('full_name', e.target.value)}
                      style={errStyle('full_name')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.full_name} />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Father&apos;s Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Shri Kailash Sharma"
                      value={formData.father_name || ''}
                      onChange={(e) => handleFieldChange('father_name', e.target.value)}
                      style={errStyle('father_name')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.father_name} />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Primary Mobile *</label>
                    <input
                      type="tel"
                      required
                      placeholder="e.g. 98260XXXXX"
                      value={formData.mobile}
                      onChange={(e) => handleFieldChange('mobile', e.target.value)}
                      style={errStyle('mobile')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.mobile} />
                    {!fieldErrors.mobile && duplicateMobileOwner && (
                      <span className="block mt-1 text-[10px] font-semibold text-amber-700">
                        Already used by {duplicateMobileOwner.full_name} ({duplicateMobileOwner.id}).
                      </span>
                    )}
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Alternate / Emergency Contact</label>
                    <input
                      type="tel"
                      placeholder="Family or Next of Kin Phone"
                      value={formData.alternate_phone || ''}
                      onChange={(e) => handleFieldChange('alternate_phone', e.target.value)}
                      style={errStyle('alternate_phone')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.alternate_phone} />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={formData.date_of_birth || ''}
                      min={isoYearsAgo(LIMITS.MAX_AGE)}
                      max={isoYearsAgo(LIMITS.MIN_AGE)}
                      onChange={(e) => handleFieldChange('date_of_birth', e.target.value)}
                      style={errStyle('date_of_birth')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.date_of_birth} />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Permanent Address</label>
                    <textarea
                      rows={2}
                      placeholder="Native village, tehsil, street address..."
                      value={formData.address || ''}
                      onChange={(e) => handleFieldChange('address', e.target.value)}
                      className="w-full p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                    />
                  </div>

                  <div className="col-span-2 grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">PIN Code</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="452012"
                        value={formData.pin_code || ''}
                        onChange={(e) => handleFieldChange('pin_code', e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={errStyle('pin_code')}
                        className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-red-700"
                      />
                      <FieldError msg={fieldErrors.pin_code} />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">District</label>
                      <input
                        type="text"
                        placeholder="Filled from PIN"
                        value={formData.district || ''}
                        onChange={(e) => handleFieldChange('district', e.target.value)}
                        className="w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">State</label>
                      <input
                        type="text"
                        placeholder="Filled from PIN"
                        value={formData.state || ''}
                        onChange={(e) => handleFieldChange('state', e.target.value)}
                        className="w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700"
                      />
                    </div>
                    {pinStatus !== 'idle' && (
                      <span
                        className={`col-span-3 text-[10px] font-normal ${
                          pinStatus === 'ok' ? 'text-emerald-700' : pinStatus === 'checking' ? 'text-slate-400' : 'text-amber-700'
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
                </div>
              </div>

              {/* Wage Specifications & Client Point Deployment */}
              <div className="space-y-3 pt-1">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block border-b pb-1">
                  2. Wage Configuration &amp; Deployment Site
                </span>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Gross Monthly Wage (₹)</label>
                    <input
                      type="number"
                      step="100"
                      value={formData.monthly_salary || ''}
                      min={0}
                      onChange={(e) => handleFieldChange('monthly_salary', Number(e.target.value))}
                      style={errStyle('monthly_salary')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 text-right focus:border-red-700"
                    />
                    <FieldError msg={fieldErrors.monthly_salary} />
                    {!fieldErrors.monthly_salary && formData.monthly_salary > 0 && formData.monthly_salary < LIMITS.WAGE_FLOOR && (
                      <span className="block mt-0.5 text-[10px] font-semibold text-amber-700 text-right">
                        Below Rs {LIMITS.WAGE_FLOOR.toLocaleString('en-IN')}. Check for a missing zero.
                      </span>
                    )}
                    <span className="text-[9.5px] font-mono text-slate-400 mt-0.5 block text-right">
                      Daily Base Rate: ≈ ₹{Math.round((formData.monthly_salary || 0) / 30)}/duty
                    </span>
                  </div>

                  {/* Client Dropdown for Point Option */}
                  <div>
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">
                      Assigned Client Unit (Point)
                    </label>
                    <select
                      value={formData.assigned_unit || ''}
                      onChange={(e) => handleFieldChange('assigned_unit', e.target.value)}
                      className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 font-bold uppercase cursor-pointer"
                    >
                      <option value="">Unassigned / Buffer Reserve</option>
                      {allUnitOptions.map((unitName) => (
                        <option key={unitName} value={unitName}>
                          {unitName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Date of Joining</label>
                    <input
                      type="date"
                      value={formData.date_of_joining || ''}
                      onChange={(e) => handleFieldChange('date_of_joining', e.target.value)}
                      style={errStyle('date_of_joining')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900"
                    />
                    <FieldError msg={fieldErrors.date_of_joining} />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Deployment Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => handleFieldChange('status', e.target.value)}
                      className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 font-bold"
                    >
                      <option value="ACTIVE">ACTIVE (On Active Roster)</option>
                      <option value="ON_LEAVE">ON LEAVE (Temporary Buffer)</option>
                      <option value="TERMINATED">TERMINATED / RELIEVED</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Bank Details */}
              <div className="space-y-3 pt-1">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block border-b pb-1">
                  3. Bank &amp; Direct Salary Transfer Details
                </span>

                <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-bold text-slate-800">Does the employee have a bank account?</span>
                    <span className="block text-[10px] font-normal text-slate-500">
                      {hasBank
                        ? 'Yes: IFSC, account number, bank and branch are all required.'
                        : 'No: salary is paid another way and the bank fields stay closed.'}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Bank account available"
                    className="inline-flex shrink-0 rounded-xl border border-slate-300 overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-pressed={hasBank}
                      onClick={() => handleBankToggle(true)}
                      className={`px-4 py-2 text-[11px] font-bold uppercase cursor-pointer ${
                        hasBank ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      aria-pressed={!hasBank}
                      onClick={() => handleBankToggle(false)}
                      className={`px-4 py-2 text-[11px] font-bold uppercase cursor-pointer ${
                        !hasBank ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>

                {hasBank && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">IFSC Code *</label>
                      <input
                        type="text"
                        placeholder="SBIN0001234"
                        maxLength={11}
                        value={formData.ifsc_code || ''}
                        onChange={(e) => handleFieldChange('ifsc_code', e.target.value.toUpperCase().replace(/\s/g, ''))}
                        style={errStyle('ifsc_code')}
                        className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 uppercase focus:border-red-700"
                      />
                      <FieldError msg={fieldErrors.ifsc_code} />
                      {!fieldErrors.ifsc_code &&
                        (() => {
                          const code = formData.ifsc_code || '';
                          if (code.length === 11 && !IFSC_RE.test(code)) {
                            return <span className="block mt-1 text-[10px] font-semibold text-red-600">Invalid IFSC Code</span>;
                          }
                          if (code.length > 0 && code.length < 11) {
                            return <span className="block mt-1 text-[10px] font-normal text-slate-400">{code.length} of 11 characters</span>;
                          }
                          if (ifscStatus === 'checking') {
                            return <span className="block mt-1 text-[10px] font-normal text-slate-400">Checking the IFSC code...</span>;
                          }
                          if (ifscStatus === 'ok') {
                            return <span className="block mt-1 text-[10px] font-semibold text-emerald-700">IFSC verified. Bank, branch and city are filled in.</span>;
                          }
                          if (ifscStatus === 'notfound') {
                            return <span className="block mt-1 text-[10px] font-semibold text-red-600">Invalid IFSC Code</span>;
                          }
                          if (ifscStatus === 'error') {
                            return (
                              <span className="block mt-1 text-[10px] font-normal text-amber-700">
                                Could not check the IFSC code (network problem). Type the bank and branch by hand, or{' '}
                                <button type="button" onClick={() => setIfscRetry((n) => n + 1)} className="underline font-bold cursor-pointer">
                                  try again
                                </button>
                                .
                              </span>
                            );
                          }
                          return null;
                        })()}
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">Account Number *</label>
                      <input
                        type="text"
                        placeholder="Account No."
                        inputMode="numeric"
                        maxLength={22}
                        value={formData.account_no || ''}
                        onChange={(e) => handleFieldChange('account_no', e.target.value)}
                        style={errStyle('account_no')}
                        className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-red-700"
                      />
                      <FieldError msg={fieldErrors.account_no} />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">Bank Name *</label>
                      <input
                        type="text"
                        placeholder="Filled from the IFSC code"
                        value={formData.bank_name || ''}
                        readOnly={ifscStatus === 'ok' && !!formData.bank_name}
                        onChange={(e) => handleFieldChange('bank_name', e.target.value)}
                        style={errStyle('bank_name')}
                        className={`w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 ${
                          ifscStatus === 'ok' && formData.bank_name ? 'bg-slate-50' : ''
                        }`}
                      />
                      <FieldError msg={fieldErrors.bank_name} />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">Branch *</label>
                      <input
                        type="text"
                        placeholder="Filled from the IFSC code"
                        value={formData.bank_branch || ''}
                        readOnly={ifscStatus === 'ok' && !!formData.bank_branch}
                        onChange={(e) => handleFieldChange('bank_branch', e.target.value)}
                        style={errStyle('bank_branch')}
                        className={`w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 ${
                          ifscStatus === 'ok' && formData.bank_branch ? 'bg-slate-50' : ''
                        }`}
                      />
                      <FieldError msg={fieldErrors.bank_branch} />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] uppercase text-slate-500 mb-1">City</label>
                      <input
                        type="text"
                        placeholder="Filled from the IFSC code"
                        value={formData.bank_city || ''}
                        readOnly={ifscStatus === 'ok' && !!formData.bank_city}
                        onChange={(e) => handleFieldChange('bank_city', e.target.value)}
                        className={`w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 ${
                          ifscStatus === 'ok' && formData.bank_city ? 'bg-slate-50' : ''
                        }`}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] uppercase text-slate-500 mb-1">Permanent Account (PAN)</label>
                    <input
                      type="text"
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      value={formData.pan_number || ''}
                      onChange={(e) => handleFieldChange('pan_number', e.target.value.toUpperCase())}
                      style={errStyle('pan_number')}
                      className="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono text-slate-900 uppercase"
                    />
                    <FieldError msg={fieldErrors.pan_number} />
                  </div>
                </div>
              </div>

              {/* Documents */}
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block border-b pb-1">
                  4. Documents &amp; Verification
                </span>
                {isEditingExisting ? (
                  <GuardDocumentsPanel guardId={formData.id} role={formData.role} hasPhoto={!!formData.photo_url} />
                ) : (
                  <p className="text-[11px] font-normal text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    Save the guard profile first. The document section opens right after saving.
                  </p>
                )}
              </div>

              {/* Login & Access */}
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block border-b pb-1">
                  5. Login &amp; Access
                </span>
                {isEditingExisting ? (
                  <GuardAccessPanel
                    guardId={formData.id}
                    mobile={formData.mobile}
                    dateOfBirth={formData.date_of_birth}
                    guardStatus={formData.status}
                  />
                ) : (
                  <p className="text-[11px] font-normal text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    Save the guard profile first. The login section opens right after saving.
                  </p>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Close &amp; Keep Draft
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto}
                  className="px-6 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider rounded-xl flex items-center gap-2 shadow-md shadow-red-700/20 cursor-pointer"
                >
                  {saving ? <Loader2 size={15} className="animate-spin text-amber-300" /> : <Save size={15} className="text-amber-300" />}
                  <span>{isEditingExisting ? 'Update Guard Profile' : 'Enroll Guard Profile'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
