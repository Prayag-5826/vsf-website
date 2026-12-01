'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Check,
  X,
  Clock,
  IndianRupee,
  ShieldCheck,
  Search,
  Calendar,
  Save,
  Loader2,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Camera,
  Video,
  Share2,
  CheckCheck,
  RefreshCw,
  Download,
  Wifi,
  WifiOff,
  Undo2,
  AlertTriangle,
  CloudCheck,
  CloudUpload
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

type DutyStatus = 'P' | 'HD' | 'A' | 'WO';
type Lang = 'HI' | 'EN';
type Shift = 'DAY' | 'NIGHT';
type StatusFilter = 'ALL' | 'UNMARKED' | 'P' | 'HD' | 'A';
type RealtimeState = 'connecting' | 'live' | 'offline';

interface GuardProfile {
  id: string;
  full_name: string;
  father_name: string | null;
  mobile: string;
  role: string;
  assigned_unit: string | null;
  monthly_salary: number;
}

interface ClientOption {
  id: string;
  company_name: string;
}

interface DutyEntry {
  status: DutyStatus;
  ot_hours: number;
  synced: boolean;
}

interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
  action?: { label: string; run: () => void };
}

/* -------------------------------------------------------------------------- */
/*  Bilingual dictionary (English = source of truth, Hindi must match keys)    */
/* -------------------------------------------------------------------------- */

const EN = {
  appTitle: 'Daily Guard Roll',
  shiftDay: 'Day shift',
  shiftNight: 'Night shift',
  shiftNow: 'Now',
  today: 'Today',
  yesterday: 'Yesterday',
  prevDay: 'Previous day',
  nextDay: 'Next day',
  pickDate: 'Pick a date',
  selectUnit: 'Client site',
  allUnits: 'All client sites',
  markAll: 'Mark all present',
  markedAllToast: '{n} guard(s) marked present',
  undo: 'Undo',
  sitePhoto: 'Site photo',
  photoAdded: 'Photo added',
  change: 'Change',
  add: '+ Add',
  present: 'Present',
  half: 'Half day',
  absent: 'Absent',
  ot: 'OT',
  totalOt: 'Total OT',
  searchPh: 'Search by name, phone or ID…',
  loading: 'Loading roster…',
  noGuards: 'No guards found for this site',
  noMatch: 'No guards match this filter',
  notMarked: 'Not marked yet',
  unassigned: 'Unassigned',
  advance: 'Advance',
  advToday: 'Advance given today: ₹{amt}',
  syncBtn: 'Sync attendance to HQ',
  syncing: 'Syncing…',
  nothingToSync: 'Everything is already synced.',
  synced: 'Synced',
  pending: 'Pending',
  filterAll: 'All',
  filterUnmarked: 'Unmarked',
  progress: '{marked} of {total} marked',
  live: 'Live',
  connecting: 'Connecting',
  offlineBadge: 'Offline',
  offlineBanner:
    'You are offline. Changes are saved on this device and can be synced once you are back online.',
  pastBanner: 'You are editing a past date.',
  futureBanner: 'This is a future date. Attendance cannot be synced yet.',
  confirmUnmarked: '{n} guard(s) are not marked. Send anyway?',
  confirmYes: 'Send anyway',
  confirmNo: 'Go back',
  syncOk: 'Attendance for {date} ({shift}) saved.',
  syncErr: 'Could not sync: {msg}',
  photoErr: 'Site photo upload failed: {msg}',
  loadErr: 'Could not load attendance. Showing saved drafts.',
  draftRestored: '{n} unsaved change(s) restored on this device.',
  advTitle: 'Cash advance & video proof',
  advAmount: 'Advance amount (INR) *',
  advVideoDone: 'Video captured',
  advVideo: 'Guard statement video',
  advVideoHint: 'Optional clip, up to 50 MB',
  record: 'Record',
  retake: 'Retake',
  advReason: 'Reason (optional)',
  advReasonPh: 'e.g. Ration, medical, sent home',
  cancel: 'Cancel',
  saveAdvance: 'Save advance',
  advOk: '₹{amt} advance recorded for {name}.',
  advErr: 'Could not save advance: {msg}',
  videoTooBig: 'Video is larger than 50 MB. Please record a shorter clip.',
  amountInvalid: 'Enter a valid advance amount.',
  refresh: 'Refresh',
  exportCsv: 'Export CSV',
  shareWa: 'Share on WhatsApp',
  updatedElsewhere: 'Updated from another device',
  lastSync: 'Last sync {time}',
  reportTitle: 'VIDHYA SECURITY FORCE – Attendance report',
  waDate: 'Date',
  waSite: 'Site',
  waShift: 'Shift',
  waPresent: 'Present (P)',
  waHalf: 'Half day (HD)',
  waAbsent: 'Absent (A)',
  waOt: 'Total OT',
  waMarked: 'Guards marked',
  waUnmarked: 'Not marked',
  waAbsentList: 'Absent guards',
  waFooter: 'Verified by Field Director',
  hours: '{n} hrs',
  close: 'Close',
  unsavedWarn: 'You have unsynced attendance. Leave this page?'
} as const;

type K = keyof typeof EN;

const HI: Record<K, string> = {
  appTitle: 'दैनिक गार्ड हाज़िरी',
  shiftDay: 'दिन शिफ्ट',
  shiftNight: 'रात शिफ्ट',
  shiftNow: 'अभी',
  today: 'आज',
  yesterday: 'कल',
  prevDay: 'पिछला दिन',
  nextDay: 'अगला दिन',
  pickDate: 'तारीख़ चुनें',
  selectUnit: 'क्लाइंट साइट',
  allUnits: 'सभी क्लाइंट साइटें',
  markAll: 'सभी हाज़िर करें',
  markedAllToast: '{n} गार्ड हाज़िर अंकित किए गए',
  undo: 'वापस करें',
  sitePhoto: 'साइट फोटो',
  photoAdded: 'फोटो दर्ज है',
  change: 'बदलें',
  add: '+ लें',
  present: 'हाज़िर',
  half: 'आधा दिन',
  absent: 'छुट्टी',
  ot: 'ओवरटाइम',
  totalOt: 'कुल OT',
  searchPh: 'नाम, फोन नंबर या आईडी से खोजें…',
  loading: 'डेटा लोड हो रहा है…',
  noGuards: 'इस साइट पर कोई गार्ड नहीं मिला',
  noMatch: 'इस फ़िल्टर में कोई गार्ड नहीं है',
  notMarked: 'हाज़िरी अंकित नहीं',
  unassigned: 'अनअसाइंड',
  advance: 'एडवांस',
  advToday: 'आज दिया गया एडवांस: ₹{amt}',
  syncBtn: 'हाज़िरी हेड ऑफिस भेजें',
  syncing: 'भेजा जा रहा है…',
  nothingToSync: 'सब कुछ पहले ही भेजा जा चुका है।',
  synced: 'भेजी गई',
  pending: 'बाकी',
  filterAll: 'सभी',
  filterUnmarked: 'बाकी',
  progress: '{total} में से {marked} अंकित',
  live: 'लाइव',
  connecting: 'जुड़ रहा है',
  offlineBadge: 'ऑफ़लाइन',
  offlineBanner:
    'आप ऑफ़लाइन हैं। बदलाव इस फोन में सुरक्षित हैं, इंटरनेट आने पर भेज सकते हैं।',
  pastBanner: 'आप पिछली तारीख़ की हाज़िरी बदल रहे हैं।',
  futureBanner: 'यह आने वाली तारीख़ है। अभी हाज़िरी नहीं भेजी जा सकती।',
  confirmUnmarked: '{n} गार्ड की हाज़िरी अंकित नहीं है। फिर भी भेजें?',
  confirmYes: 'फिर भी भेजें',
  confirmNo: 'वापस जाएँ',
  syncOk: '{date} ({shift}) की हाज़िरी सुरक्षित हो गई।',
  syncErr: 'हाज़िरी नहीं भेजी जा सकी: {msg}',
  photoErr: 'साइट फोटो अपलोड नहीं हुई: {msg}',
  loadErr: 'हाज़िरी लोड नहीं हो सकी। सहेजे हुए ड्राफ़्ट दिखाए जा रहे हैं।',
  draftRestored: 'इस फोन में सहेजे {n} बदलाव वापस लाए गए।',
  advTitle: 'एडवांस भुगतान और वीडियो प्रमाण',
  advAmount: 'एडवांस राशि (₹) *',
  advVideoDone: 'वीडियो तैयार है',
  advVideo: 'गार्ड कन्फर्मेशन वीडियो',
  advVideoHint: 'वैकल्पिक वीडियो, अधिकतम 50 MB',
  record: 'रिकॉर्ड',
  retake: 'दोबारा लें',
  advReason: 'कारण (वैकल्पिक)',
  advReasonPh: 'जैसे: राशन, इलाज, घर भेजा',
  cancel: 'रद्द करें',
  saveAdvance: 'एडवांस सहेजें',
  advOk: '{name} के खाते में ₹{amt} का एडवांस दर्ज हुआ।',
  advErr: 'एडवांस सहेजा नहीं जा सका: {msg}',
  videoTooBig: 'वीडियो 50 MB से बड़ा है। कृपया छोटा वीडियो बनाएँ।',
  amountInvalid: 'सही एडवांस राशि डालें।',
  refresh: 'रिफ्रेश',
  exportCsv: 'CSV डाउनलोड',
  shareWa: 'WhatsApp पर भेजें',
  updatedElsewhere: 'दूसरे फोन से अपडेट हुआ',
  lastSync: 'आख़िरी सिंक {time}',
  reportTitle: 'विद्या सिक्योरिटी फोर्स – हाज़िरी रिपोर्ट',
  waDate: 'दिनांक',
  waSite: 'साइट',
  waShift: 'शिफ्ट',
  waPresent: 'हाज़िर (P)',
  waHalf: 'आधा दिन (HD)',
  waAbsent: 'छुट्टी (A)',
  waOt: 'कुल OT',
  waMarked: 'दर्ज गार्ड',
  waUnmarked: 'अंकित नहीं',
  waAbsentList: 'अनुपस्थित गार्ड',
  waFooter: 'फील्ड डायरेक्टर द्वारा सत्यापित',
  hours: '{n} घंटे',
  close: 'बंद करें',
  unsavedWarn: 'हाज़िरी अभी भेजी नहीं गई है। पेज छोड़ें?'
};

const STRINGS: Record<Lang, Record<K, string>> = { EN, HI };

const makeT =
  (lang: Lang) =>
  (key: K, vars?: Record<string, string | number>): string => {
    let s = STRINGS[lang][key] ?? EN[key];
    if (vars) {
      Object.entries(vars).forEach(([k, v]) => {
        s = s.split(`{${k}}`).join(String(v));
      });
    }
    return s;
  };

const ROLE_HI: Record<string, string> = {
  GUARD: 'गार्ड',
  SECURITY_GUARD: 'सिक्योरिटी गार्ड',
  SUPERVISOR: 'सुपरवाइज़र',
  FIELD_OFFICER: 'फील्ड ऑफिसर',
  GUNMAN: 'गनमैन',
  DRIVER: 'ड्राइवर',
  HOUSEKEEPING: 'हाउसकीपिंग'
};

const roleLabel = (role: string, lang: Lang) => {
  const key = (role || '').trim().toUpperCase();
  if (lang === 'HI' && ROLE_HI[key]) return ROLE_HI[key];
  return key.replace(/_/g, ' ');
};

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const LANG_KEY = 'vsf_lang';
const localeOf = (lang: Lang) => (lang === 'HI' ? 'hi-IN' : 'en-IN');

const getLocalDateString = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (iso: string) => {
  const p = iso.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
};

const addDays = (iso: string, days: number) => {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + days);
  return getLocalDateString(d);
};

// YYYY-MM-DD -> DD/MM/YYYY
const formatToIndianDate = (isoStr: string) => {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

// Day shift: 7 AM - 7 PM, Night shift: 7 PM - 7 AM
const getDefaultShift = (): Shift => {
  const hour = new Date().getHours();
  return hour >= 7 && hour < 19 ? 'DAY' : 'NIGHT';
};

// Shrinks big phone photos before upload (saves mobile data, faster sync)
const compressImage = (file: File, maxDim = 1600, quality = 0.8): Promise<Blob> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          resolve(blob && blob.size < file.size ? blob : file);
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1';

/* -------------------------------------------------------------------------- */
/*  Small isolated components                                                 */
/* -------------------------------------------------------------------------- */

// Own state so the per-second tick never re-renders the guard list
function LiveClock({ lang }: { lang: Lang }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return <span className="font-mono">--:--:--</span>;
  return (
    <span className="font-mono tabular-nums">
      {now.toLocaleTimeString(localeOf(lang), {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      })}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export default function FieldAttendancePage() {
  const supabase = useMemo(() => getSupabase(), []);

  const [lang, setLang] = useState<Lang>('HI');
  const t = useMemo(() => makeT(lang), [lang]);
  const tRef = useRef(t);
  tRef.current = t;

  const [guards, setGuards] = useState<GuardProfile[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingBatch, setSavingBatch] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Date starts empty and is set after mount so server HTML and the first
  // client render match (server runs in UTC, users are in IST).
  const [currentDate, setCurrentDate] = useState<string>('');
  const [todayStr, setTodayStr] = useState<string>('');
  const [ready, setReady] = useState(false);
  const lastTodayRef = useRef<string>('');

  const [selectedUnit, setSelectedUnit] = useState<string>('ALL');
  const [shiftType, setShiftType] = useState<Shift>('DAY');
  const [liveShift, setLiveShift] = useState<Shift>('DAY');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [attendanceSheet, setAttendanceSheet] = useState<Record<string, DutyEntry>>({});
  const [advanceTotals, setAdvanceTotals] = useState<Record<string, number>>({});
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());

  // Connectivity / realtime
  const [online, setOnline] = useState(true);
  const [rtState, setRtState] = useState<RealtimeState>('connecting');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // Site photo
  const [sitePhoto, setSitePhoto] = useState<File | null>(null);
  const [sitePhotoPreview, setSitePhotoPreview] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const hiddenDateInputRef = useRef<HTMLInputElement>(null);

  // Cash advance modal
  const [advanceGuard, setAdvanceGuard] = useState<GuardProfile | null>(null);
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceReason, setAdvanceReason] = useState('');
  const [advanceVideo, setAdvanceVideo] = useState<File | null>(null);
  const [advanceVideoPreview, setAdvanceVideoPreview] = useState<string | null>(null);
  const [savingAdvance, setSavingAdvance] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Toasts + confirm dialog (replaces alert / confirm)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);
  const [confirmState, setConfirmState] = useState<{ text: string; onYes: () => void } | null>(null);

  // Refs used inside realtime callbacks / async loaders
  const shiftRef = useRef<Shift>('DAY');
  const sitePhotoRef = useRef<File | null>(null);
  const loadedKeyRef = useRef<string>('');
  const requestRef = useRef(0);
  shiftRef.current = shiftType;
  sitePhotoRef.current = sitePhoto;

  const pushToast = useCallback(
    (kind: ToastItem['kind'], text: string, action?: ToastItem['action']) => {
      const id = ++toastId.current;
      setToasts((prev) => [...prev.slice(-2), { id, kind, text, action }]);
      setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), action ? 7000 : 4500);
    },
    []
  );

  /* ------------------------------ initial setup ----------------------------- */

  useEffect(() => {
    const now = new Date();
    const today = getLocalDateString(now);
    lastTodayRef.current = today;
    setTodayStr(today);
    setCurrentDate(today);
    const shift = getDefaultShift();
    setShiftType(shift);
    setLiveShift(shift);
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'HI' || saved === 'EN') setLang(saved);
    } catch {
      /* storage unavailable */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.lang = lang === 'HI' ? 'hi' : 'en';
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang, ready]);

  // Midnight rollover + live shift indicator
  useEffect(() => {
    const timer = setInterval(() => {
      const liveToday = getLocalDateString(new Date());
      setLiveShift(getDefaultShift());
      if (liveToday !== lastTodayRef.current) {
        const previousToday = lastTodayRef.current;
        lastTodayRef.current = liveToday;
        setTodayStr(liveToday);
        setCurrentDate((prev) => (prev === previousToday ? liveToday : prev));
      }
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  /* ------------------------------ master data ------------------------------- */

  const fetchMasterData = useCallback(async () => {
    try {
      const [guardsRes, clientsRes] = await Promise.all([
        supabase
          .from('guards')
          .select('id, full_name, father_name, mobile, role, assigned_unit, monthly_salary')
          .eq('status', 'ACTIVE')
          .order('full_name', { ascending: true }),
        supabase
          .from('clients')
          .select('id, company_name')
          .eq('status', 'ACTIVE')
          .order('company_name', { ascending: true })
      ]);
      if (guardsRes.data) setGuards(guardsRes.data as GuardProfile[]);
      if (clientsRes.data) setClients(clientsRes.data as ClientOption[]);
    } catch (err) {
      console.error('Error loading master data:', err);
    }
  }, [supabase]);

  useEffect(() => {
    fetchMasterData();
  }, [fetchMasterData]);

  /* ------------------------------- attendance ------------------------------- */

  const loadAdvances = useCallback(
    async (date: string) => {
      try {
        const { data, error } = await supabase
          .from('guard_advances')
          .select('guard_id, amount')
          .eq('advance_date', date);
        if (error || !data) return;
        const totals: Record<string, number> = {};
        data.forEach((r: any) => {
          totals[r.guard_id] = (totals[r.guard_id] || 0) + (Number(r.amount) || 0);
        });
        setAdvanceTotals(totals);
      } catch {
        /* advances badge is optional */
      }
    },
    [supabase]
  );

  // silent = background refresh: never wipes unsynced local edits
  const loadDateAttendance = useCallback(
    async (date: string, shift: Shift, silent = false) => {
      const reqId = ++requestRef.current;
      const key = `${date}:${shift}`;
      const draftKey = `vsf_att_draft:${key}`;

      if (!silent) {
        loadedKeyRef.current = '';
        setLoading(true);
      }

      let drafts: Record<string, DutyEntry> = {};
      if (!silent) {
        try {
          drafts = JSON.parse(localStorage.getItem(draftKey) || '{}');
        } catch {
          drafts = {};
        }
      }

      try {
        const { data, error } = await supabase
          .from('guard_daily_duties')
          .select('guard_id, status, ot_hours, turnout_photo_url')
          .eq('duty_date', date)
          .eq('shift_type', shift);
        if (error) throw error;
        if (reqId !== requestRef.current) return; // a newer request superseded this one

        const remote: Record<string, DutyEntry> = {};
        let foundPhoto: string | null = null;
        (data || []).forEach((d: any) => {
          remote[d.guard_id] = {
            status: d.status as DutyStatus,
            ot_hours: Number(d.ot_hours) || 0,
            synced: true
          };
          if (d.turnout_photo_url) foundPhoto = d.turnout_photo_url;
        });

        setAttendanceSheet((prev) => {
          const merged = { ...remote };
          if (silent) {
            Object.entries(prev).forEach(([id, e]) => {
              if (!e.synced) merged[id] = e;
            });
          } else {
            Object.entries(drafts).forEach(([id, e]) => {
              merged[id] = { ...e, synced: false };
            });
          }
          return merged;
        });

        if (!silent || !sitePhotoRef.current) {
          setExistingPhotoUrl(foundPhoto);
          setSitePhotoPreview(foundPhoto);
          if (!silent) setSitePhoto(null);
        }
        setLastSyncedAt(new Date());

        const draftCount = Object.keys(drafts).length;
        if (!silent && draftCount > 0) {
          pushToast('info', tRef.current('draftRestored', { n: draftCount }));
        }
      } catch (err) {
        console.error('Error loading attendance:', err);
        if (reqId !== requestRef.current) return;
        if (!silent) {
          const fallback: Record<string, DutyEntry> = {};
          Object.entries(drafts).forEach(([id, e]) => {
            fallback[id] = { ...e, synced: false };
          });
          setAttendanceSheet(fallback);
          setExistingPhotoUrl(null);
          setSitePhotoPreview(null);
          setSitePhoto(null);
          pushToast('error', tRef.current('loadErr'));
        }
      } finally {
        if (!silent && reqId === requestRef.current) {
          loadedKeyRef.current = key;
          setLoading(false);
        }
      }
    },
    [supabase, pushToast]
  );

  useEffect(() => {
    if (!ready || !currentDate) return;
    loadDateAttendance(currentDate, shiftType);
    loadAdvances(currentDate);
  }, [ready, currentDate, shiftType, loadDateAttendance, loadAdvances]);

  // Autosave unsynced edits on this device so nothing is lost offline / on reload
  useEffect(() => {
    if (!ready || loadedKeyRef.current !== `${currentDate}:${shiftType}`) return;
    const draftKey = `vsf_att_draft:${currentDate}:${shiftType}`;
    const dirty = Object.fromEntries(Object.entries(attendanceSheet).filter(([, e]) => !e.synced));
    try {
      if (Object.keys(dirty).length > 0) localStorage.setItem(draftKey, JSON.stringify(dirty));
      else localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
  }, [attendanceSheet, ready, currentDate, shiftType]);

  /* -------------------------------- realtime -------------------------------- */

  useEffect(() => {
    if (!ready || !currentDate) return;
    setRtState('connecting');

    const channel = supabase
      .channel(`duties-${currentDate}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guard_daily_duties', filter: `duty_date=eq.${currentDate}` },
        (payload: any) => {
          const row = payload?.new;
          if (!row || !row.guard_id || row.shift_type !== shiftRef.current) return;
          const nextEntry: DutyEntry = {
            status: row.status as DutyStatus,
            ot_hours: Number(row.ot_hours) || 0,
            synced: true
          };
          setAttendanceSheet((prev) => {
            const local = prev[row.guard_id];
            if (local && !local.synced) return prev; // never overwrite unsent edits
            if (local && local.status === nextEntry.status && local.ot_hours === nextEntry.ot_hours) return prev;
            return { ...prev, [row.guard_id]: nextEntry };
          });
          setFlashIds((prev) => new Set(prev).add(row.guard_id));
          setTimeout(
            () =>
              setFlashIds((prev) => {
                const n = new Set(prev);
                n.delete(row.guard_id);
                return n;
              }),
            2500
          );
          if (row.turnout_photo_url && !sitePhotoRef.current) {
            setExistingPhotoUrl(row.turnout_photo_url);
            setSitePhotoPreview(row.turnout_photo_url);
          }
          setLastSyncedAt(new Date());
        }
      )
      .subscribe((status: string) => {
        setRtState(status === 'SUBSCRIBED' ? 'live' : status === 'CLOSED' ? 'offline' : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'offline' : 'connecting');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, ready, currentDate]);

  // Fallback: if realtime is down, poll quietly; also refresh when back online / tab visible
  useEffect(() => {
    if (!ready) return;
    const refreshQuietly = () => {
      if (navigator.onLine && currentDate) loadDateAttendance(currentDate, shiftRef.current, true);
    };
    const poll = setInterval(() => {
      if (rtState !== 'live') refreshQuietly();
    }, 45000);
    const onOnline = () => {
      setOnline(true);
      refreshQuietly();
    };
    const onOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshQuietly();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(poll);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, rtState, currentDate, loadDateAttendance]);

  /* ----------------------------- derived values ----------------------------- */

  const isToday = currentDate === todayStr;
  const isYesterday = !!todayStr && currentDate === addDays(todayStr, -1);
  const isPast = !!todayStr && !!currentDate && currentDate < todayStr;
  const isFuture = !!todayStr && !!currentDate && currentDate > todayStr;

  const dirtyCount = useMemo(
    () => Object.values(attendanceSheet).filter((e) => !e.synced).length + (sitePhoto ? 1 : 0),
    [attendanceSheet, sitePhoto]
  );

  // Warn before closing the tab with unsent attendance
  useEffect(() => {
    if (dirtyCount === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = tRef.current('unsavedWarn');
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirtyCount]);

  // Guards of the selected site (summary / report / export are based on this)
  const unitGuards = useMemo(
    () =>
      guards.filter(
        (g) =>
          selectedUnit === 'ALL' ||
          (!!g.assigned_unit && g.assigned_unit.trim().toUpperCase() === selectedUnit.trim().toUpperCase())
      ),
    [guards, selectedUnit]
  );

  // Guards shown on screen (site + search + status chip)
  const visibleGuards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unitGuards.filter((g) => {
      const matchesSearch =
        !q ||
        g.full_name.toLowerCase().includes(q) ||
        (g.father_name || '').toLowerCase().includes(q) ||
        (g.mobile || '').includes(searchQuery.trim()) ||
        g.id.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      const e = attendanceSheet[g.id];
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'UNMARKED') return !e;
      return e?.status === statusFilter;
    });
  }, [unitGuards, searchQuery, statusFilter, attendanceSheet]);

  const summary = useMemo(() => {
    let p = 0,
      hd = 0,
      a = 0,
      ot = 0,
      marked = 0;
    unitGuards.forEach((g) => {
      const v = attendanceSheet[g.id];
      if (!v) return;
      marked++;
      if (v.status === 'P') p++;
      if (v.status === 'HD') hd++;
      if (v.status === 'A') a++;
      ot += v.ot_hours;
    });
    return { p, hd, a, ot, marked, total: unitGuards.length, unmarked: unitGuards.length - marked };
  }, [attendanceSheet, unitGuards]);

  const progressPct = summary.total ? Math.round((summary.marked / summary.total) * 100) : 0;

  const shiftLabel = (s: Shift) => (s === 'DAY' ? t('shiftDay') : t('shiftNight'));
  const weekday = currentDate
    ? parseLocalDate(currentDate).toLocaleDateString(localeOf(lang), { weekday: 'long' })
    : '';

  /* -------------------------------- actions --------------------------------- */

  const shiftDateBy = (days: number) => {
    if (currentDate) setCurrentDate(addDays(currentDate, days));
  };

  const openDatePicker = () => {
    const el = hiddenDateInputRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
        return;
      }
    } catch {
      /* fall through */
    }
    el.click();
  };

  const handleSetStatus = (guardId: string, status: DutyStatus) => {
    setAttendanceSheet((prev) => ({
      ...prev,
      [guardId]: {
        status,
        ot_hours: status === 'A' ? 0 : prev[guardId]?.ot_hours || 0, // no OT on an absent day
        synced: false
      }
    }));
  };

  const handleToggleOt = (guardId: string) => {
    setAttendanceSheet((prev) => {
      const cur = prev[guardId]?.ot_hours || 0;
      return {
        ...prev,
        [guardId]: {
          status: prev[guardId]?.status || 'P',
          ot_hours: cur >= 4 ? 0 : cur + 1,
          synced: false
        }
      };
    });
  };

  // Only marks guards that are still unmarked, and can be undone
  const handleMarkAllPresent = () => {
    const targets = unitGuards.filter((g) => !attendanceSheet[g.id]).map((g) => g.id);
    if (targets.length === 0) return;
    setAttendanceSheet((prev) => {
      const next = { ...prev };
      targets.forEach((id) => {
        next[id] = { status: 'P', ot_hours: 0, synced: false };
      });
      return next;
    });
    pushToast('success', t('markedAllToast', { n: targets.length }), {
      label: t('undo'),
      run: () =>
        setAttendanceSheet((prev) => {
          const next = { ...prev };
          targets.forEach((id) => {
            if (next[id] && !next[id].synced && next[id].status === 'P' && next[id].ot_hours === 0) delete next[id];
          });
          return next;
        })
    });
  };

  const handleRefresh = async () => {
    if (!online || refreshing) return;
    setRefreshing(true);
    await Promise.all([fetchMasterData(), loadDateAttendance(currentDate, shiftType, true), loadAdvances(currentDate)]);
    setRefreshing(false);
  };

  const performSync = async () => {
    setSavingBatch(true);
    try {
      let uploadedPhotoUrl = existingPhotoUrl || '';

      if (sitePhoto) {
        const blob = await compressImage(sitePhoto);
        const photoPath = `turnout/${currentDate}_${shiftType}_${Date.now()}.jpg`;
        const { error: photoErr } = await supabase.storage
          .from('guard-proofs')
          .upload(photoPath, blob, { contentType: 'image/jpeg' });
        if (photoErr) {
          pushToast('error', t('photoErr', { msg: photoErr.message }));
          return;
        }
        uploadedPhotoUrl = supabase.storage.from('guard-proofs').getPublicUrl(photoPath).data.publicUrl;
      }

      // A new photo applies to every row of this shift; otherwise send only what changed
      const entries = Object.entries(attendanceSheet).filter(([, e]) => !!sitePhoto || !e.synced);
      const payload = entries.map(([guardId, entry]) => {
        const guardHit = guards.find((g) => g.id === guardId);
        return {
          guard_id: guardId,
          duty_date: currentDate,
          shift_type: shiftType,
          unit_name: guardHit?.assigned_unit || (selectedUnit !== 'ALL' ? selectedUnit : 'FIELD_POST'),
          status: entry.status,
          ot_hours: entry.status === 'A' ? 0 : entry.ot_hours,
          marked_by: 'Field Inspection Desk',
          turnout_photo_url: uploadedPhotoUrl || null
        };
      });

      if (payload.length > 0) {
        const { error } = await supabase
          .from('guard_daily_duties')
          .upsert(payload, { onConflict: 'guard_id,duty_date,shift_type' });
        if (error) throw error;
      }

      setAttendanceSheet((prev) => {
        const updated: Record<string, DutyEntry> = {};
        Object.keys(prev).forEach((k) => {
          updated[k] = { ...prev[k], synced: true };
        });
        return updated;
      });
      if (uploadedPhotoUrl) {
        setExistingPhotoUrl(uploadedPhotoUrl);
        setSitePhotoPreview(uploadedPhotoUrl);
        setSitePhoto(null);
      }
      setLastSyncedAt(new Date());
      pushToast('success', t('syncOk', { date: formatToIndianDate(currentDate), shift: shiftLabel(shiftType) }));
    } catch (err: any) {
      pushToast('error', t('syncErr', { msg: err?.message || 'Unknown error' }));
    } finally {
      setSavingBatch(false);
    }
  };

  const handleBatchSync = () => {
    if (savingBatch) return;
    if (!online) {
      pushToast('error', t('offlineBanner'));
      return;
    }
    if (isFuture) {
      pushToast('error', t('futureBanner'));
      return;
    }
    if (dirtyCount === 0) {
      pushToast('info', t('nothingToSync'));
      return;
    }
    if (summary.unmarked > 0) {
      setConfirmState({ text: t('confirmUnmarked', { n: summary.unmarked }), onYes: performSync });
      return;
    }
    performSync();
  };

  const closeAdvance = () => {
    setAdvanceGuard(null);
    setAdvanceAmount('');
    setAdvanceReason('');
    setAdvanceVideo(null);
    setAdvanceVideoPreview(null);
  };

  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advanceGuard) return;
    const amount = Number(advanceAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      pushToast('error', t('amountInvalid'));
      return;
    }
    if (!online) {
      pushToast('error', t('offlineBanner'));
      return;
    }

    setSavingAdvance(true);
    try {
      let uploadedVideoUrl: string | null = null;

      if (advanceVideo) {
        const videoPath = `advances/${advanceGuard.id}_${currentDate}_${Date.now()}.mp4`;
        const { error: videoErr } = await supabase.storage
          .from('guard-proofs')
          .upload(videoPath, advanceVideo, { contentType: advanceVideo.type || 'video/mp4' });
        if (videoErr) throw videoErr;
        uploadedVideoUrl = supabase.storage.from('guard-proofs').getPublicUrl(videoPath).data.publicUrl;
      }

      const { error } = await supabase.from('guard_advances').insert({
        guard_id: advanceGuard.id,
        amount,
        payment_mode: 'CASH',
        given_by: 'Field Director',
        reason: advanceReason.trim() || 'Field Cash Advance',
        proof_video_url: uploadedVideoUrl,
        advance_date: currentDate
      });
      if (error) throw error;

      setAdvanceTotals((prev) => ({ ...prev, [advanceGuard.id]: (prev[advanceGuard.id] || 0) + amount }));
      pushToast('success', t('advOk', { amt: amount.toLocaleString('en-IN'), name: advanceGuard.full_name }));
      closeAdvance();
    } catch (err: any) {
      pushToast('error', t('advErr', { msg: err?.message || 'Unknown error' }));
    } finally {
      setSavingAdvance(false);
    }
  };

  const handleVideoPicked = (f: File) => {
    if (f.size > MAX_VIDEO_BYTES) {
      pushToast('error', t('videoTooBig'));
      return;
    }
    if (advanceVideoPreview) URL.revokeObjectURL(advanceVideoPreview);
    setAdvanceVideo(f);
    setAdvanceVideoPreview(URL.createObjectURL(f));
  };

  const handlePhotoPicked = (f: File) => {
    if (sitePhotoPreview && sitePhoto) URL.revokeObjectURL(sitePhotoPreview);
    setSitePhoto(f);
    setSitePhotoPreview(URL.createObjectURL(f));
  };

  const handleShareWhatsApp = () => {
    const siteLabel = selectedUnit === 'ALL' ? t('allUnits') : selectedUnit;
    const absentNames = unitGuards
      .filter((g) => attendanceSheet[g.id]?.status === 'A')
      .map((g) => `• ${g.full_name}`)
      .join('\n');

    const lines = [
      `*${t('reportTitle')}*`,
      `📅 *${t('waDate')}:* ${formatToIndianDate(currentDate)} (${weekday})`,
      `🏢 *${t('waSite')}:* ${siteLabel}`,
      `⏰ *${t('waShift')}:* ${shiftLabel(shiftType)}`,
      '━━━━━━━━━━━━━━━',
      `✅ *${t('waPresent')}:* ${summary.p}`,
      `⏳ *${t('waHalf')}:* ${summary.hd}`,
      `❌ *${t('waAbsent')}:* ${summary.a}`,
      `⚡ *${t('waOt')}:* ${t('hours', { n: summary.ot })}`,
      `👥 *${t('waMarked')}:* ${summary.marked}/${summary.total}`,
      summary.unmarked > 0 ? `⚠️ *${t('waUnmarked')}:* ${summary.unmarked}` : '',
      absentNames ? `\n*${t('waAbsentList')}:*\n${absentNames}` : '',
      '━━━━━━━━━━━━━━━',
      `_${t('waFooter')}_`
    ].filter(Boolean);

    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
  };

  const handleExportCsv = () => {
    const statusText: Record<string, string> = { P: 'Present', HD: 'Half Day', A: 'Absent', WO: 'Weekly Off' };
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Guard ID', 'Name', 'Father Name', 'Mobile', 'Role', 'Site', 'Date', 'Shift', 'Status', 'OT Hours', 'Synced'];
    const rows = unitGuards.map((g) => {
      const e = attendanceSheet[g.id];
      return [
        g.id,
        g.full_name,
        g.father_name || '',
        g.mobile,
        g.role,
        g.assigned_unit || '',
        formatToIndianDate(currentDate),
        shiftType,
        e ? statusText[e.status] || e.status : 'Not marked',
        e ? e.ot_hours : '',
        e ? (e.synced ? 'Yes' : 'No') : ''
      ]
        .map(esc)
        .join(',');
    });
    const csv = '\uFEFF' + [header.map(esc).join(','), ...rows].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${currentDate}_${shiftType}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* --------------------------------- render --------------------------------- */

  const filterChips: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'ALL', label: t('filterAll'), count: summary.total },
    { key: 'UNMARKED', label: t('filterUnmarked'), count: summary.unmarked },
    { key: 'P', label: t('present'), count: summary.p },
    { key: 'HD', label: t('half'), count: summary.hd },
    { key: 'A', label: t('absent'), count: summary.a }
  ];

  const statusBtn = (active: boolean, activeCls: string) =>
    `py-3 rounded-xl text-xs font-black flex flex-col items-center justify-center gap-1 transition cursor-pointer ${FOCUS} ${
      active ? activeCls : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
    }`;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-36 font-sans antialiased">
      {/* Hidden inputs */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          if (e.target.files?.[0]) handlePhotoPicked(e.target.files[0]);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        capture="user"
        onChange={(e) => {
          if (e.target.files?.[0]) handleVideoPicked(e.target.files[0]);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={hiddenDateInputRef}
        type="date"
        value={currentDate}
        onChange={(e) => {
          if (e.target.value) setCurrentDate(e.target.value);
        }}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Header */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white px-4 py-3 shadow-md">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="text-white" size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black tracking-tight truncate">{t('appTitle')}</h1>
              <p className="text-[11px] text-amber-400 font-bold truncate">
                {formatToIndianDate(currentDate)} &bull; {shiftLabel(shiftType)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right leading-tight hidden min-[380px]:block">
              <div className="text-[11px] text-white/90">
                <LiveClock lang={lang} />
              </div>
              <div
                className={`text-[10px] font-bold flex items-center justify-end gap-1 ${
                  !online ? 'text-red-300' : rtState === 'live' ? 'text-emerald-300' : 'text-amber-300'
                }`}
                role="status"
              >
                {!online ? <WifiOff size={11} /> : <Wifi size={11} />}
                <span>{!online ? t('offlineBadge') : rtState === 'live' ? t('live') : t('connecting')}</span>
                {online && rtState === 'live' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
              </div>
            </div>

            <div className="flex rounded-xl overflow-hidden border border-white/15 text-[11px] font-bold" role="group" aria-label="Language">
              {(['HI', 'EN'] as Lang[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  aria-pressed={lang === l}
                  className={`px-2.5 py-1.5 cursor-pointer ${FOCUS} ${
                    lang === l ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {l === 'HI' ? 'हिंदी' : 'EN'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Status banners */}
      {(!online || isPast || isFuture) && (
        <div className="max-w-xl mx-auto px-3.5 pt-3 space-y-2" role="alert">
          {!online && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-900 rounded-xl p-3 text-xs font-semibold">
              <WifiOff size={15} className="shrink-0 mt-0.5" />
              <span>{t('offlineBanner')}</span>
            </div>
          )}
          {isFuture && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs font-semibold">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{t('futureBanner')}</span>
            </div>
          )}
          {isPast && !isYesterday && (
            <div className="flex items-start gap-2 bg-slate-200 border border-slate-300 text-slate-800 rounded-xl p-3 text-xs font-semibold">
              <Clock size={15} className="shrink-0 mt-0.5" />
              <span>{t('pastBanner')}</span>
            </div>
          )}
        </div>
      )}

      <main className="max-w-xl mx-auto p-3.5 space-y-3">
        {/* 1. Date */}
        <section className="bg-white p-2.5 rounded-2xl border border-slate-200/90 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftDateBy(-1)}
              aria-label={t('prevDay')}
              className={`p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer ${FOCUS}`}
            >
              <ChevronLeft size={18} />
            </button>

            <button
              type="button"
              onClick={openDatePicker}
              aria-label={t('pickDate')}
              className={`px-4 py-2 bg-slate-50 border border-slate-200 hover:border-red-700 rounded-xl flex items-center gap-2 cursor-pointer ${FOCUS}`}
            >
              <Calendar className="text-red-700" size={15} />
              <span className="text-left leading-tight">
                <span className="block font-mono font-black text-sm tracking-wide">{formatToIndianDate(currentDate)}</span>
                <span className="block text-[10px] font-semibold text-slate-500">{weekday}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => shiftDateBy(1)}
              aria-label={t('nextDay')}
              className={`p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer ${FOCUS}`}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCurrentDate(todayStr)}
              aria-pressed={isToday}
              className={`py-2 rounded-xl text-[11px] font-black tracking-wide transition cursor-pointer ${FOCUS} ${
                isToday ? 'bg-emerald-600 text-white ring-2 ring-emerald-400' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t('today')}
            </button>
            <button
              type="button"
              onClick={() => todayStr && setCurrentDate(addDays(todayStr, -1))}
              aria-pressed={isYesterday}
              className={`py-2 rounded-xl text-[11px] font-black tracking-wide transition cursor-pointer ${FOCUS} ${
                isYesterday ? 'bg-slate-900 text-white ring-2 ring-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t('yesterday')}
            </button>
          </div>
        </section>

        {/* 2. Site & shift */}
        <section className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
          <div>
            <label htmlFor="unit-select" className="text-[11px] font-bold text-slate-500 block mb-1">
              {t('selectUnit')}
            </label>
            <select
              id="unit-select"
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className={`w-full h-11 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black text-slate-900 cursor-pointer ${FOCUS}`}
            >
              <option value="ALL">{t('allUnits')}</option>
              {clients.map((c) => (
                <option key={c.id} value={c.company_name}>
                  {c.company_name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {(['DAY', 'NIGHT'] as Shift[]).map((s) => {
              const active = shiftType === s;
              const isLive = isToday && liveShift === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShiftType(s)}
                  aria-pressed={active}
                  className={`relative py-3 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${FOCUS} ${
                    active
                      ? s === 'DAY'
                        ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25 ring-2 ring-amber-400'
                        : 'bg-slate-900 text-white shadow-md shadow-slate-900/25 ring-2 ring-slate-800'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {s === 'DAY' ? (
                    <Sun className={active ? 'text-slate-950' : 'text-amber-500'} size={17} />
                  ) : (
                    <Moon className={active ? 'text-amber-300' : 'text-slate-500'} size={17} />
                  )}
                  <span>{shiftLabel(s)}</span>
                  {isLive && (
                    <span className="absolute -top-1.5 right-2 text-[9px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded-full">
                      {t('shiftNow')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Quick actions */}
        <section className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleMarkAllPresent}
            disabled={summary.unmarked === 0}
            className={`p-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 rounded-2xl flex items-center justify-center gap-2 font-black text-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`}
          >
            <CheckCheck className="text-emerald-700 shrink-0" size={16} />
            <span>{t('markAll')}</span>
          </button>

          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className={`p-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${FOCUS}`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {sitePhotoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sitePhotoPreview} alt="" className="w-7 h-7 rounded-md object-cover shrink-0" />
              ) : (
                <Camera className="text-slate-500 shrink-0" size={16} />
              )}
              <span className="truncate">{sitePhotoPreview ? t('photoAdded') : t('sitePhoto')}</span>
            </div>
            <span className="text-[10px] text-slate-400 shrink-0">{sitePhotoPreview ? t('change') : t('add')}</span>
          </button>
        </section>

        {/* 4. Summary + progress */}
        <section className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs space-y-2.5">
          <div className="grid grid-cols-4 gap-2 text-center font-mono">
            <div className="bg-emerald-50 border border-emerald-200/60 rounded-xl py-1.5">
              <span className="text-[10px] font-bold text-emerald-800 block">{t('present')}</span>
              <span className="text-base font-black text-emerald-900">{summary.p}</span>
            </div>
            <div className="bg-amber-50 border border-amber-200/60 rounded-xl py-1.5">
              <span className="text-[10px] font-bold text-amber-800 block">{t('half')}</span>
              <span className="text-base font-black text-amber-900">{summary.hd}</span>
            </div>
            <div className="bg-red-50 border border-red-200/60 rounded-xl py-1.5">
              <span className="text-[10px] font-bold text-red-800 block">{t('absent')}</span>
              <span className="text-base font-black text-red-900">{summary.a}</span>
            </div>
            <div className="bg-blue-50 border border-blue-200/60 rounded-xl py-1.5">
              <span className="text-[10px] font-bold text-blue-800 block">{t('totalOt')}</span>
              <span className="text-base font-black text-blue-900">{summary.ot}h</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
              <span>{t('progress', { marked: summary.marked, total: summary.total })}</span>
              <span className="flex items-center gap-2">
                {lastSyncedAt && (
                  <span className="text-[10px] text-slate-400">
                    {t('lastSync', {
                      time: lastSyncedAt.toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit' })
                    })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={!online || refreshing}
                  aria-label={t('refresh')}
                  title={t('refresh')}
                  className={`p-1 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer ${FOCUS}`}
                >
                  <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={unitGuards.length === 0}
                  aria-label={t('exportCsv')}
                  title={t('exportCsv')}
                  className={`p-1 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer ${FOCUS}`}
                >
                  <Download size={13} />
                </button>
              </span>
            </div>
            <div
              className="h-1.5 rounded-full bg-slate-100 overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all ${progressPct === 100 ? 'bg-emerald-500' : 'bg-red-600'}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Search + status filter */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="search"
              placeholder={t('searchPh')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold ${FOCUS}`}
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5" role="group">
            {filterChips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setStatusFilter(c.key)}
                aria-pressed={statusFilter === c.key}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${FOCUS} ${
                  statusFilter === c.key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c.label} <span className="font-mono opacity-70">{c.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 5. Guard cards */}
        {loading ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-2" role="status">
            <Loader2 className="animate-spin text-red-700" size={24} />
            <span className="text-xs font-bold text-slate-400">{t('loading')}</span>
          </div>
        ) : visibleGuards.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-300">
            <p className="text-xs font-bold text-slate-600">{unitGuards.length === 0 ? t('noGuards') : t('noMatch')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleGuards.map((g) => {
              const entry = attendanceSheet[g.id];
              const isMarked = !!entry;
              const status = entry?.status;
              const otHours = entry?.ot_hours || 0;
              const isAbsent = status === 'A';
              const hasOt = otHours > 0;
              const isSynced = entry?.synced ?? false;
              const flashed = flashIds.has(g.id);
              const advAmt = advanceTotals[g.id] || 0;

              return (
                <article
                  key={g.id}
                  className={`bg-white rounded-2xl p-4 border transition space-y-3 shadow-xs ${
                    flashed
                      ? 'border-blue-400 ring-2 ring-blue-400/30'
                      : !isMarked
                      ? 'border-slate-200'
                      : isSynced
                      ? 'border-emerald-300'
                      : 'border-amber-400 ring-2 ring-amber-400/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-black text-slate-900 truncate">{g.full_name}</h2>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                          {roleLabel(g.role, lang)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                        {g.assigned_unit || t('unassigned')} &bull; <span className="font-mono">{g.mobile}</span>
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                        {!isMarked ? (
                          <span className="text-[10px] font-bold text-slate-400">{t('notMarked')}</span>
                        ) : isSynced ? (
                          <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                            <CloudCheck size={11} /> {t('synced')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700 flex items-center gap-1">
                            <CloudUpload size={11} /> {t('pending')}
                          </span>
                        )}
                        {flashed && (
                          <span className="text-[10px] font-bold text-blue-700">{t('updatedElsewhere')}</span>
                        )}
                        {advAmt > 0 && (
                          <span
                            className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5"
                            title={t('advToday', { amt: advAmt.toLocaleString('en-IN') })}
                          >
                            ₹{advAmt.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAdvanceGuard(g);
                        setAdvanceAmount('');
                        setAdvanceReason('');
                        setAdvanceVideo(null);
                        setAdvanceVideoPreview(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer ${FOCUS}`}
                    >
                      <IndianRupee className="text-amber-700" size={12} />
                      <span>{t('advance')}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSetStatus(g.id, 'P')}
                      aria-pressed={status === 'P'}
                      className={statusBtn(status === 'P', 'bg-emerald-600 text-white shadow-md shadow-emerald-700/25 ring-2 ring-emerald-500')}
                    >
                      <Check size={16} />
                      <span>{t('present')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetStatus(g.id, 'HD')}
                      aria-pressed={status === 'HD'}
                      className={statusBtn(status === 'HD', 'bg-amber-500 text-white shadow-md shadow-amber-600/25 ring-2 ring-amber-400')}
                    >
                      <Clock size={16} />
                      <span>{t('half')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetStatus(g.id, 'A')}
                      aria-pressed={isAbsent}
                      className={statusBtn(isAbsent, 'bg-red-600 text-white shadow-md shadow-red-700/25 ring-2 ring-red-500')}
                    >
                      <X size={16} />
                      <span>{t('absent')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleOt(g.id)}
                      disabled={isAbsent}
                      aria-label={`${t('ot')} ${otHours}`}
                      className={`${statusBtn(hasOt, 'bg-blue-600 text-white shadow-md shadow-blue-700/25 ring-2 ring-blue-500')} disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      <span className="font-mono text-xs">{hasOt ? `+${otHours}h` : '+0h'}</span>
                      <span className="text-[10px]">{t('ot')}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom action bar */}
      <footer className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-3.5 shadow-2xl z-20">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            aria-label={t('shareWa')}
            title={t('shareWa')}
            className={`p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center transition cursor-pointer shadow-md shadow-emerald-600/20 ${FOCUS}`}
          >
            <Share2 size={18} />
          </button>

          <button
            type="button"
            onClick={handleBatchSync}
            disabled={savingBatch || dirtyCount === 0}
            className={`flex-1 py-3 px-4 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-md shadow-red-700/20 disabled:cursor-not-allowed ${FOCUS}`}
          >
            {savingBatch ? (
              <Loader2 className="animate-spin text-amber-300" size={16} />
            ) : (
              <Save className={dirtyCount === 0 ? 'text-slate-400' : 'text-amber-300'} size={16} />
            )}
            <span>{savingBatch ? t('syncing') : t('syncBtn')}</span>
            {dirtyCount > 0 && !savingBatch && (
              <span className="bg-white/20 rounded-full px-2 py-0.5 font-mono text-[10px]">{dirtyCount}</span>
            )}
          </button>
        </div>
      </footer>

      {/* Toasts */}
      <div className="fixed top-16 inset-x-0 z-[60] px-3.5 pointer-events-none" aria-live="polite">
        <div className="max-w-xl mx-auto space-y-2">
          {toasts.map((x) => (
            <div
              key={x.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold shadow-lg border ${
                x.kind === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : x.kind === 'error'
                  ? 'bg-red-700 text-white border-red-800'
                  : 'bg-slate-900 text-white border-slate-700'
              }`}
            >
              <span>{x.text}</span>
              <span className="flex items-center gap-1 shrink-0">
                {x.action && (
                  <button
                    type="button"
                    onClick={() => {
                      x.action?.run();
                      setToasts((prev) => prev.filter((i) => i.id !== x.id));
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/20 hover:bg-white/30 font-bold cursor-pointer"
                  >
                    <Undo2 size={12} /> {x.action.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((i) => i.id !== x.id))}
                  aria-label={t('close')}
                  className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Confirm dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-[70] bg-slate-950/70 flex items-center justify-center p-4" role="alertdialog" aria-modal="true">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="text-amber-500 shrink-0" size={22} />
              <p className="text-sm font-bold text-slate-900">{confirmState.text}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className={`px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 text-xs font-bold cursor-pointer ${FOCUS}`}
              >
                {t('confirmNo')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const run = confirmState.onYes;
                  setConfirmState(null);
                  run();
                }}
                className={`px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer ${FOCUS}`}
              >
                {t('confirmYes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cash advance & video modal */}
      {advanceGuard && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900">{t('advTitle')}</h3>
                <p className="text-xs text-red-700 font-bold truncate">{advanceGuard.full_name}</p>
              </div>
              <button
                type="button"
                onClick={closeAdvance}
                aria-label={t('close')}
                className={`p-1 rounded-lg text-slate-400 hover:text-slate-800 cursor-pointer ${FOCUS}`}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdvance} className="space-y-4 text-xs font-semibold text-slate-700">
              <div>
                <label htmlFor="adv-amount" className="block text-[11px] text-slate-500 mb-1">
                  {t('advAmount')}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
                  <input
                    id="adv-amount"
                    type="number"
                    inputMode="numeric"
                    required
                    min={50}
                    step={50}
                    placeholder="500, 1000, 2000…"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    className={`w-full h-12 pl-8 pr-3 border-2 border-slate-300 rounded-xl font-mono text-lg font-bold text-slate-900 focus:border-red-700 ${FOCUS}`}
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-black text-slate-900 block truncate">
                    {advanceVideoPreview ? t('advVideoDone') : t('advVideo')}
                  </span>
                  <span className="text-[10px] text-slate-400 block font-normal">{t('advVideoHint')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer ${FOCUS} ${
                    advanceVideoPreview ? 'bg-slate-200 text-slate-800' : 'bg-red-700 text-white'
                  }`}
                >
                  <Video className={advanceVideoPreview ? 'text-slate-700' : 'text-amber-300'} size={13} />
                  <span>{advanceVideoPreview ? t('retake') : t('record')}</span>
                </button>
              </div>

              {advanceVideoPreview && (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-black aspect-video max-h-32 flex items-center justify-center">
                  <video src={advanceVideoPreview} controls playsInline className="w-full h-full object-contain" />
                </div>
              )}

              <div>
                <label htmlFor="adv-reason" className="block text-[11px] text-slate-500 mb-1">
                  {t('advReason')}
                </label>
                <input
                  id="adv-reason"
                  type="text"
                  placeholder={t('advReasonPh')}
                  value={advanceReason}
                  onChange={(e) => setAdvanceReason(e.target.value)}
                  className={`w-full h-10 px-3 border border-slate-300 rounded-xl text-slate-900 focus:border-red-700 ${FOCUS}`}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeAdvance}
                  className={`px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 font-bold cursor-pointer ${FOCUS}`}
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingAdvance || !advanceAmount}
                  className={`px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 shadow-md shadow-red-700/20 cursor-pointer disabled:cursor-not-allowed ${FOCUS}`}
                >
                  {savingAdvance ? (
                    <Loader2 className="animate-spin text-amber-300" size={14} />
                  ) : (
                    <Save className="text-amber-300" size={14} />
                  )}
                  <span>{t('saveAdvance')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
