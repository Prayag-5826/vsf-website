'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Printer,
  Save,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  ArrowLeft,
  Calendar,
  UserPlus,
  ReceiptText,
  Smartphone,
  Undo2,
  Redo2,
  Eraser,
  Paintbrush,
  Zap,
  CheckCheck
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabaseBrowser';

interface GuardRow {
  id: string;
  name: string;
  role: string;
  days: Record<number, string>;
}

interface ParsedDay {
  duty: number;
  otHours: number;
}

const parseAttendanceCode = (raw: string): ParsedDay => {
  const code = (raw || '').trim().toUpperCase();
  if (!code || code === 'A' || code === 'AB') return { duty: 0, otHours: 0 };
  if (code === 'WO' || code === 'W/O') return { duty: 1, otHours: 0 };
  if (code === '1/2' || code === 'HD' || code === '0.5') return { duty: 0.5, otHours: 0 };
  if (code === '2' || code === 'DP') return { duty: 2, otHours: 0 };

  const otMatch = code.match(/^P[/+\s]?(\d+(\.\d+)?)$/);
  if (otMatch) {
    const hours = parseFloat(otMatch[1]) || 0;
    return { duty: 1, otHours: hours };
  }

  const hdOtMatch = code.match(/^(?:1\/2|HD)[/+\s]?(\d+(\.\d+)?)$/);
  if (hdOtMatch) {
    const hours = parseFloat(hdOtMatch[1]) || 0;
    return { duty: 0.5, otHours: hours };
  }

  if (code === 'P') return { duty: 1, otHours: 0 };
  return { duty: 0, otHours: 0 };
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const getPreviousMonthInfo = () => {
  const now = new Date();
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    month: MONTH_NAMES[prevDate.getMonth()],
    year: prevDate.getFullYear()
  };
};

const formatIsoDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDisplayDate = (isoStr: string) => {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

interface ClientOption {
  id: string;
  company_name: string;
  status: string;
}

type BrushKey = 'P' | 'A' | 'HD' | 'WO' | 'OT' | 'ERASE';
type PrintSizeKey = 'standard' | 'large' | 'xl';

const BRUSHES: { key: BrushKey; label: string; hint: string; idle: string; active: string }[] = [
  { key: 'P', label: 'P', hint: 'Present (1 duty)', idle: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100', active: 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300' },
  { key: 'A', label: 'A', hint: 'Absent', idle: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100', active: 'bg-red-600 text-white border-red-700 ring-2 ring-red-300' },
  { key: 'HD', label: '1/2', hint: 'Half day (0.5 duty)', idle: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100', active: 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-300' },
  { key: 'WO', label: 'WO', hint: 'Weekly off (counted as 1 duty)', idle: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100', active: 'bg-violet-600 text-white border-violet-700 ring-2 ring-violet-300' },
  { key: 'OT', label: 'P+OT', hint: 'Present with overtime hours', idle: 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100', active: 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300' },
  { key: 'ERASE', label: 'Erase', hint: 'Clear the cell', idle: 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100', active: 'bg-slate-800 text-white border-slate-900 ring-2 ring-slate-400' }
];

// Print presets (A4 landscape). Bigger preset = bigger text and taller rows.
const PRINT_PRESETS: Record<PrintSizeKey, { label: string; vars: Record<string, string> }> = {
  standard: { label: 'Standard', vars: { '--p-day': '9pt', '--p-head': '8pt', '--p-name': '10pt', '--p-row': '6.4mm', '--p-title': '17pt', '--p-meta': '9.5pt', '--p-name-w': '46mm' } },
  large: { label: 'Large', vars: { '--p-day': '10.5pt', '--p-head': '9pt', '--p-name': '11.5pt', '--p-row': '7.4mm', '--p-title': '19pt', '--p-meta': '10.5pt', '--p-name-w': '52mm' } },
  xl: { label: 'Extra large', vars: { '--p-day': '11.5pt', '--p-head': '10pt', '--p-name': '13pt', '--p-row': '8.4mm', '--p-title': '21pt', '--p-meta': '11.5pt', '--p-name-w': '58mm' } }
};

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const BRUSH_SUB: Record<BrushKey, string> = {
  P: 'Present',
  A: 'Absent',
  HD: 'Half',
  WO: 'Off',
  OT: 'Overtime',
  ERASE: 'Clear'
};

// One consistent button system (same height, radius, focus ring everywhere)
const BTN =
  'h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1';
const BTN_DARK = `${BTN} bg-slate-900 text-white hover:bg-black`;
const BTN_RED = `${BTN} bg-red-700 text-white hover:bg-red-800`;
const BTN_AMBER = `${BTN} bg-amber-500 text-slate-950 hover:bg-amber-600 font-black`;
const BTN_GHOST = `${BTN} bg-white text-slate-700 border border-slate-300 hover:bg-slate-50`;
const CHIP =
  'h-8 px-3 rounded-full text-[11px] font-bold border transition cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600';
const GROUP = 'rounded-xl border border-slate-200 bg-slate-50/70 p-3';
const GROUP_LABEL = 'text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-2';
const FIELD =
  'h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-red-700 cursor-pointer';

export default function AttendanceMusterPage() {
  const router = useRouter();
  const supabase = useMemo(() => getSupabase(), []);

  const initialMonthInfo = useMemo(() => getPreviousMonthInfo(), []);

  // Clients & Roster Meta State
  const [approvedClients, setApprovedClients] = useState<ClientOption[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [unitName, setUnitName] = useState<string>('');

  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonthInfo.month);
  const [selectedYear, setSelectedYear] = useState<number>(initialMonthInfo.year);
  const [shiftHours, setShiftHours] = useState<12 | 8>(12);
  const [musterNotes, setMusterNotes] = useState('');

  const [issueDate, setIssueDate] = useState<string>(() => {
    const monthIdx = MONTH_NAMES.indexOf(initialMonthInfo.month);
    const target = new Date(initialMonthInfo.year, monthIdx + 1, 1);
    return formatIsoDate(target);
  });

  const [sealUrl, setSealUrl] = useState<string | null>(null);
  const [guards, setGuards] = useState<GuardRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingFromField, setImportingFromField] = useState(false);
  const [generatingBill, setGeneratingBill] = useState(false);
  const [successNotice, setSuccessNotice] = useState(false);
  const [dataLoadedNotice, setDataLoadedNotice] = useState<string | null>(null);

  // Quick-entry tools
  const [importDate, setImportDate] = useState<string>('');
  const [brush, setBrush] = useState<BrushKey | null>(null);
  const [brushOt, setBrushOt] = useState<number>(2);
  const [selectedRow, setSelectedRow] = useState<string | null>(null);
  const [fillTarget, setFillTarget] = useState<'ALL' | 'ROW'>('ALL');
  const [fillFrom, setFillFrom] = useState<number>(1);
  const [fillTo, setFillTo] = useState<number>(31);
  const [printSize, setPrintSize] = useState<PrintSizeKey>('large');
  const [history, setHistory] = useState<GuardRow[][]>([]);
  const [future, setFuture] = useState<GuardRow[][]>([]);
  const guardsRef = useRef<GuardRow[]>([]);
  const paintingRef = useRef(false);
  guardsRef.current = guards;

  // Undo / redo (bulk fills, brush strokes, imports, row add/delete)
  const pushHistory = useCallback(() => {
    setHistory((h) => [...h.slice(-29), guardsRef.current]);
    setFuture([]);
  }, []);

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [guardsRef.current, ...f]);
    setHistory((h) => h.slice(0, -1));
    setGuards(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setHistory((h) => [...h, guardsRef.current]);
    setFuture((f) => f.slice(1));
    setGuards(next);
  };

  // Refs for Excel-like keyboard cell navigation: key = "rowIdx-day"
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const totalDaysInMonth = useMemo(() => {
    const monthIndex = MONTH_NAMES.indexOf(selectedMonth);
    return new Date(selectedYear, monthIndex + 1, 0).getDate();
  }, [selectedMonth, selectedYear]);

  const handleMonthOrYearChange = (newMonth: string, newYear: number) => {
    setSelectedMonth(newMonth);
    setSelectedYear(newYear);
    const mIdx = MONTH_NAMES.indexOf(newMonth);
    const nextMonthFirstDay = new Date(newYear, mIdx + 1, 1);
    setIssueDate(formatIsoDate(nextMonthFirstDay));
  };

  // Reset quick-entry defaults whenever the month changes
  useEffect(() => {
    const mm = String(MONTH_NAMES.indexOf(selectedMonth) + 1).padStart(2, '0');
    const todayIso = formatIsoDate(new Date());
    setImportDate(todayIso.startsWith(`${selectedYear}-${mm}`) ? todayIso : `${selectedYear}-${mm}-01`);
    setFillFrom(1);
    setFillTo(totalDaysInMonth);
  }, [selectedMonth, selectedYear, totalDaysInMonth]);

  useEffect(() => {
    const stopPainting = () => {
      paintingRef.current = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBrush(null);
    };
    window.addEventListener('mouseup', stopPainting);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mouseup', stopPainting);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // 1. Fetch Company Seal & Approved Clients
  useEffect(() => {
    const initData = async () => {
      const [settingsRes, clientsRes] = await Promise.all([
        supabase.from('settings').select('seal_image').eq('id', 1).maybeSingle(),
        supabase.from('clients').select('id, company_name, status').eq('status', 'ACTIVE').order('company_name', { ascending: true })
      ]);

      if (settingsRes.data?.seal_image) {
        setSealUrl(settingsRes.data.seal_image);
      }

      if (clientsRes.data && clientsRes.data.length > 0) {
        setApprovedClients(clientsRes.data);
        setSelectedClientId(clientsRes.data[0].id);
        setUnitName(clientsRes.data[0].company_name);
      }
    };
    initData();
  }, [supabase]);

  // 2. Load Attendance Roster
  const loadMonthAttendance = useCallback(async (cId: string, uName: string, month: string, year: number) => {
    if (!cId && !uName) return;
    setLoadingData(true);
    setDataLoadedNotice(null);
    setHistory([]);
    setFuture([]);
    setSelectedRow(null);

    try {
      const recordId = `ATT-${uName.replace(/[^A-Za-z0-9]/g, '_')}-${month.toUpperCase()}-${year}`;

      const { data, error } = await supabase
        .from('monthly_attendance')
        .select('*')
        .or(`id.eq.${recordId},and(client_id.eq.${cId},month.ilike.${month},year.eq.${year})`)
        .maybeSingle();

      if (!error && data && Array.isArray(data.guards_data) && data.guards_data.length > 0) {
        setGuards(data.guards_data);
        setShiftHours(data.shift_hours === 8 ? 8 : 12);
        setMusterNotes(data.notes || '');
        if (data.issue_date) {
          setIssueDate(data.issue_date);
        }
        setDataLoadedNotice(`Loaded saved record for ${month} ${year} (${data.guards_data.length} personnel).`);
      } else {
        const { data: prevData } = await supabase
          .from('monthly_attendance')
          .select('guards_data')
          .eq('client_id', cId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const daysInMonth = new Date(year, MONTH_NAMES.indexOf(month) + 1, 0).getDate();
        const freshDays: Record<number, string> = {};
        for (let i = 1; i <= daysInMonth; i++) freshDays[i] = 'P';

        if (prevData && Array.isArray(prevData.guards_data) && prevData.guards_data.length > 0) {
          setGuards(
            prevData.guards_data.map((g: any, idx: number) => ({
              id: g.id || `g_${idx + 1}`,
              name: g.name || '',
              role: g.role || 'Security Guard',
              days: freshDays
            }))
          );
          setDataLoadedNotice(`Roster initialized using personnel names from previous client records.`);
        } else {
          setGuards([]);
          setDataLoadedNotice(`Clean roster initialized for ${month} ${year}. Add guard posts below or import from field logs.`);
        }
        setMusterNotes('');
      }
    } catch (err) {
      console.error('Error fetching monthly attendance:', err);
    } finally {
      setLoadingData(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (selectedClientId && unitName) {
      loadMonthAttendance(selectedClientId, unitName, selectedMonth, selectedYear);
    }
  }, [selectedClientId, unitName, selectedMonth, selectedYear, loadMonthAttendance]);

  const handleClientSelectChange = (clientId: string) => {
    setSelectedClientId(clientId);
    const hit = approvedClients.find((c) => c.id === clientId);
    if (hit) {
      setUnitName(hit.company_name);
    }
  };

  const handleCellChange = (guardId: string, day: number, value: string) => {
    setGuards((prev) =>
      prev.map((g) => {
        if (g.id !== guardId) return g;
        return { ...g, days: { ...g.days, [day]: value } };
      })
    );
  };

  // Excel-style Keyboard Arrow & Enter Navigation
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    day: number
  ) => {
    let targetRow = rowIdx;
    let targetDay = day;

    // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z): undo / redo
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    // Ctrl+D: copy the value from the cell above (Excel style fill-down)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (rowIdx > 0) {
        pushHistory();
        handleCellChange(guards[rowIdx].id, day, guards[rowIdx - 1].days[day] || '');
      }
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault();
      if (day < totalDaysInMonth) {
        targetDay = day + 1;
      } else if (rowIdx < guards.length - 1) {
        targetRow = rowIdx + 1;
        targetDay = 1;
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (day > 1) {
        targetDay = day - 1;
      } else if (rowIdx > 0) {
        targetRow = rowIdx - 1;
        targetDay = totalDaysInMonth;
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx < guards.length - 1) {
        targetRow = rowIdx + 1;
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIdx > 0) {
        targetRow = rowIdx - 1;
      }
    } else {
      return;
    }

    const nextInput = cellRefs.current[`${targetRow}-${targetDay}`];
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    }
  };

  const handleAddGuard = () => {
    const newId = `g_${Date.now()}`;
    const initialDays: Record<number, string> = {};
    for (let i = 1; i <= totalDaysInMonth; i++) initialDays[i] = 'P';
    pushHistory();
    setGuards((prev) => [
      ...prev,
      {
        id: newId,
        name: '',
        role: 'Security Guard',
        days: initialDays
      }
    ]);
  };

  // Insert a new guard row directly below the given row (the "+" in the Action column)
  const handleAddGuardBelow = (afterId: string) => {
    const newId = `g_${Date.now()}`;
    const initialDays: Record<number, string> = {};
    for (let i = 1; i <= totalDaysInMonth; i++) initialDays[i] = 'P';
    pushHistory();
    setGuards((prev) => {
      const at = prev.findIndex((g) => g.id === afterId);
      const newRow = { id: newId, name: '', role: 'Security Guard', days: initialDays };
      if (at === -1) return [...prev, newRow];
      return [...prev.slice(0, at + 1), newRow, ...prev.slice(at + 1)];
    });
    // focus the new row's name box once it has rendered
    setTimeout(() => {
      document.querySelector<HTMLInputElement>(`input[data-guard-id="${newId}"]`)?.focus();
    }, 60);
  };

  const handleRemoveGuard = (id: string) => {
    pushHistory();
    setGuards((prev) => prev.filter((g) => g.id !== id));
    setSelectedRow((cur) => (cur === id ? null : cur));
  };

  const monthBounds = useMemo(() => {
    const mm = String(MONTH_NAMES.indexOf(selectedMonth) + 1).padStart(2, '0');
    return {
      start: `${selectedYear}-${mm}-01`,
      end: `${selectedYear}-${mm}-${String(totalDaysInMonth).padStart(2, '0')}`
    };
  }, [selectedMonth, selectedYear, totalDaysInMonth]);

  const isSunday = (day: number) =>
    new Date(selectedYear, MONTH_NAMES.indexOf(selectedMonth), day).getDay() === 0;

  const weekdayInitial = (day: number) =>
    WEEKDAY_INITIALS[new Date(selectedYear, MONTH_NAMES.indexOf(selectedMonth), day).getDay()];

  // Code that the active stamp writes into a cell (null = no stamp selected)
  const brushValue = (): string | null => {
    switch (brush) {
      case 'P': return 'P';
      case 'A': return 'A';
      case 'HD': return '1/2';
      case 'WO': return 'WO';
      case 'OT': return `P/${brushOt}`;
      case 'ERASE': return '';
      default: return null;
    }
  };

  // Fill a range of days for some (or all) guards in one step
  const applyFill = (
    ids: string[] | null,
    from: number,
    to: number,
    code: string,
    dayFilter?: (day: number) => boolean
  ) => {
    pushHistory();
    setGuards((prev) =>
      prev.map((g) => {
        if (ids && !ids.includes(g.id)) return g;
        const days = { ...g.days };
        for (let d = from; d <= to; d++) {
          if (!dayFilter || dayFilter(d)) days[d] = code;
        }
        return { ...g, days };
      })
    );
  };

  const handleFillRange = () => {
    const code = brushValue();
    if (code === null) return;
    const from = Math.max(1, Math.min(fillFrom, fillTo));
    const to = Math.min(totalDaysInMonth, Math.max(fillFrom, fillTo));
    const ids = fillTarget === 'ROW' && selectedRow ? [selectedRow] : null;
    applyFill(ids, from, to, code);
  };

  // Paint a single cell with the active stamp (click or drag)
  const paintCell = (guardId: string, day: number) => {
    const code = brushValue();
    if (code === null) return;
    setGuards((prev) =>
      prev.map((g) => (g.id === guardId ? { ...g, days: { ...g.days, [day]: code } } : g))
    );
  };

  // 3. Import from Field App logs. Default scope = ONE selected day only.
  const handleImportFromField = async (scope: 'DAY' | 'MONTH' = 'DAY') => {
    if (!unitName.trim()) {
      alert('Please select an active client establishment first.');
      return;
    }

    const day =
      importDate && importDate >= monthBounds.start && importDate <= monthBounds.end
        ? importDate
        : monthBounds.start;
    const startDate = scope === 'DAY' ? day : monthBounds.start;
    const endDate = scope === 'DAY' ? day : monthBounds.end;
    const label = scope === 'DAY' ? formatDisplayDate(day) : `${selectedMonth} ${selectedYear}`;

    if (
      scope === 'MONTH' &&
      !window.confirm(
        `Import the FULL month of ${selectedMonth} ${selectedYear} from the field app?\n\nExisting entries for every imported day will be overwritten. (You can undo.)`
      )
    ) {
      return;
    }

    setImportingFromField(true);
    setDataLoadedNotice(null);

    try {
      const [dutiesRes, guardsMasterRes] = await Promise.all([
        supabase
          .from('guard_daily_duties')
          .select('guard_id, duty_date, shift_type, status, ot_hours, unit_name')
          .gte('duty_date', startDate)
          .lte('duty_date', endDate)
          .ilike('unit_name', `%${unitName.trim()}%`),
        supabase.from('guards').select('id, full_name, role, assigned_unit')
      ]);

      if (dutiesRes.error) throw dutiesRes.error;

      const fieldDuties = dutiesRes.data || [];
      if (fieldDuties.length === 0) {
        setDataLoadedNotice(`No field mobile logs found for "${unitName}" on ${label}.`);
        return;
      }

      const guardNameMap = new Map<string, { name: string; role: string }>();
      (guardsMasterRes.data || []).forEach((mg: any) => {
        guardNameMap.set(mg.id, { name: mg.full_name, role: mg.role || 'Security Guard' });
      });

      // A guard can have a DAY and a NIGHT row on the same date: combine them
      type Combined = { duty: number; ot: number; wo: boolean };
      const combined: Record<string, Record<number, Combined>> = {};
      fieldDuties.forEach((item: any) => {
        const gKey = item.guard_id;
        const dayNum = parseInt(item.duty_date.split('-')[2], 10);
        const status = (item.status || 'P').toUpperCase();
        const ot = Number(item.ot_hours) || 0;
        const wo = status === 'WO';
        const duty = status === 'A' || status === 'AB' ? 0 : status === 'HD' || status === '1/2' ? 0.5 : 1;

        if (!combined[gKey]) combined[gKey] = {};
        const prev = combined[gKey][dayNum];
        combined[gKey][dayNum] = prev
          ? { duty: prev.duty + duty, ot: prev.ot + ot, wo: prev.wo && wo }
          : { duty, ot, wo };
      });

      let doubleShift = 0;
      const codesByGuard: Record<string, Record<number, string>> = {};
      Object.entries(combined).forEach(([gKey, daysMap]) => {
        codesByGuard[gKey] = {};
        Object.entries(daysMap).forEach(([dayStr, c]) => {
          let code: string;
          if (c.wo) code = 'WO';
          else if (c.duty === 0) code = 'A';
          else if (c.duty >= 2) { code = '2'; doubleShift++; }
          else if (c.duty > 1) { code = 'P'; doubleShift++; }
          else if (c.duty === 0.5) code = c.ot > 0 ? `1/2+${c.ot}` : '1/2';
          else code = c.ot > 0 ? `P/${c.ot}` : 'P';
          codesByGuard[gKey][Number(dayStr)] = code;
        });
      });

      pushHistory();
      setSelectedRow(null);
      setGuards((prevGuards) => {
        const processed = new Set<string>();

        const next = prevGuards.map((g) => {
          let days = g.days;
          let name = g.name;
          let touched = false;
          for (const [gKey, daysMap] of Object.entries(codesByGuard)) {
            const info = guardNameMap.get(gKey);
            const matches =
              g.id === gKey ||
              (!!info && !!g.name && g.name.trim().toLowerCase() === info.name.trim().toLowerCase());
            if (!matches) continue;
            processed.add(gKey);
            if (!touched) {
              days = { ...g.days };
              touched = true;
            }
            Object.assign(days, daysMap);
            if (!name && info) name = info.name;
          }
          return touched ? { ...g, name, days } : g;
        });

        Object.entries(codesByGuard).forEach(([gKey, daysMap]) => {
          if (processed.has(gKey)) return;
          const info = guardNameMap.get(gKey);
          const days: Record<number, string> = {};
          for (let i = 1; i <= totalDaysInMonth; i++) {
            // full month import keeps the old "P" default; a single-day import leaves other days blank
            days[i] = scope === 'MONTH' ? daysMap[i] || 'P' : daysMap[i] ?? '';
          }
          next.push({
            id: gKey,
            name: info?.name || gKey,
            role: info?.role ? info.role.replace('_', ' ') : 'Security Guard',
            days
          });
        });

        return next;
      });

      setDataLoadedNotice(
        `Imported ${fieldDuties.length} field record(s) for ${unitName} — ${label}.` +
          (doubleShift > 0 ? ` ${doubleShift} guard-day(s) had both shifts; please verify.` : '') +
          ` Click "Save Ledger" to lock.`
      );
    } catch (err: any) {
      alert(`Could not import from field app: ${err.message}`);
    } finally {
      setImportingFromField(false);
    }
  };

  const guardCalculations = useMemo(() => {
    return guards.map((g) => {
      let dutySum = 0;
      let otSum = 0;
      for (let day = 1; day <= totalDaysInMonth; day++) {
        const val = g.days[day] || '';
        const parsed = parseAttendanceCode(val);
        dutySum += parsed.duty;
        otSum += parsed.otHours;
      }
      return { id: g.id, totalDuty: dutySum, totalOt: otSum };
    });
  }, [guards, totalDaysInMonth]);

  const grandTotalDuties = useMemo(() => {
    return guardCalculations.reduce((acc, c) => acc + c.totalDuty, 0);
  }, [guardCalculations]);

  const grandTotalOtHours = useMemo(() => {
    return guardCalculations.reduce((acc, c) => acc + c.totalOt, 0);
  }, [guardCalculations]);

  const handleSaveAttendance = async (): Promise<boolean> => {
    if (!unitName.trim()) {
      alert('Please select an active client establishment first.');
      return false;
    }

    setSaving(true);
    setSuccessNotice(false);

    const cleanUnit = unitName.trim().toUpperCase();
    const safeClientId = selectedClientId || `CL-${cleanUnit.replace(/[^A-Za-z0-9]/g, '_').slice(0, 15)}`;
    const recordId = `ATT-${cleanUnit.replace(/[^A-Za-z0-9]/g, '_')}-${selectedMonth.toUpperCase()}-${selectedYear}`;

    const payload = {
      id: recordId,
      client_id: safeClientId,
      unit_name: cleanUnit,
      month: selectedMonth,
      year: selectedYear,
      issue_date: issueDate,
      shift_hours: shiftHours,
      guards_data: guards,
      total_duties: grandTotalDuties,
      total_ot_hours: grandTotalOtHours,
      notes: musterNotes.trim(),
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase.from('monthly_attendance').upsert(payload);

    if (error) {
      setSaving(false);
      alert(`Could not save attendance: ${error.message}`);
      return false;
    }

    try {
      const monthFolderTag = `${selectedMonth.slice(0, 3).toUpperCase()}-${selectedYear}`;
      const docPayload = {
        id: `DOC-ATT-${Date.now()}`,
        client_id: safeClientId,
        client_name: cleanUnit,
        doc_title: `Attendance Muster (${shiftHours}h Shift - ${guards.length} Guards) [${monthFolderTag}]`,
        doc_category: 'ATTENDANCE_MUSTER',
        file_url: `/admin/attendance?unit=${encodeURIComponent(cleanUnit)}&month=${selectedMonth}&year=${selectedYear}`,
        file_name: `Muster_${cleanUnit}_${monthFolderTag}.json`,
        file_size: `${grandTotalDuties} Duties | ${grandTotalOtHours} OT hrs`,
        file_type: 'MUSTER_ROLL',
        uploaded_by: 'Muster Desk',
        uploaded_at: new Date().toISOString()
      };
      await supabase.from('client_documents').upsert(docPayload);
    } catch (docErr) {
      console.warn('Vault auto-folder note:', docErr);
    }

    setSaving(false);
    setSuccessNotice(true);
    setTimeout(() => setSuccessNotice(false), 3500);
    return true;
  };

  // Routes directly to /admin/billing with computed muster totals
  const handleGenerateInvoice = async () => {
    if (!unitName.trim() || !selectedClientId) {
      alert('Please select an active client establishment first.');
      return;
    }

    setGeneratingBill(true);
    const savedOk = await handleSaveAttendance();
    if (!savedOk) {
      setGeneratingBill(false);
      return;
    }

    const monthNum = String(MONTH_NAMES.indexOf(selectedMonth) + 1).padStart(2, '0');
    const billMonthParam = `${selectedYear}-${monthNum}`;

    const query = new URLSearchParams({
      clientId: selectedClientId,
      clientName: unitName.trim(),
      month: billMonthParam,
      duties: String(grandTotalDuties),
      ot: String(grandTotalOtHours),
      guardsCount: String(guards.length),
      shift: String(shiftHours)
    });

    router.push(`/admin/billing?${query.toString()}`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="w-full space-y-5 pb-16 px-1 sm:px-2 animate-in fade-in duration-200">
      <style>{`
        @page {
          size: A4 landscape;
          margin: 6mm 6mm;
        }

        @media print {
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body * { visibility: hidden; }
          #print-muster-area, #print-muster-area * { visibility: visible; }

          #print-muster-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }

          #print-muster-area .overflow-x-auto { overflow: visible !important; }

          #print-muster-area table {
            width: 100% !important;
            table-layout: fixed !important;
            min-width: 0 !important;
            border-collapse: collapse !important;
            font-size: var(--p-day) !important;
          }

          #print-muster-area thead { display: table-header-group; }
          #print-muster-area tr { break-inside: avoid !important; page-break-inside: avoid !important; }

          #print-muster-area th {
            font-size: var(--p-head) !important;
            padding: 1.2mm 0.3mm !important;
            line-height: 1.15 !important;
          }
          #print-muster-area th.col-day { width: auto !important; min-width: 0 !important; }
          #print-muster-area th.col-sno { width: 9mm !important; }
          #print-muster-area th.col-name { width: var(--p-name-w) !important; min-width: 0 !important; }
          #print-muster-area th.col-total { width: 15mm !important; }

          #print-muster-area td {
            font-size: var(--p-day) !important;
            padding: 0 !important;
            height: var(--p-row) !important;
            line-height: 1 !important;
            overflow: hidden !important;
          }

          #print-muster-area td input {
            min-width: 0 !important;
            font-size: var(--p-day) !important;
            height: var(--p-row) !important;
            width: 100% !important;
            padding: 0 !important;
            letter-spacing: -0.02em;
            background: transparent !important;
            color: #0f172a !important;
          }

          #print-muster-area td input.name-input {
            font-size: var(--p-name) !important;
            padding-left: 1.2mm !important;
            letter-spacing: 0;
            text-overflow: ellipsis;
          }

          #print-muster-area td.total-cell { font-size: var(--p-name) !important; }
          #print-muster-area tr.row-selected { background: transparent !important; }

          .print-logo { width: 21mm !important; height: 21mm !important; }
          .print-title { font-size: var(--p-title) !important; }
          .print-sub { font-size: var(--p-meta) !important; }
          .print-meta { font-size: var(--p-meta) !important; }

          .signatory-block {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin-top: 9mm !important;
          }

          .no-print { display: none !important; }

          .notes-print-box {
            border: 1.5px solid #cbd5e1 !important;
            background: #f8fafc !important;
            padding: 8px 12px !important;
            border-radius: 6px !important;
            font-size: var(--p-name) !important;
            line-height: 1.5 !important;
            color: #0f172a !important;
            font-weight: 600 !important;
          }
        }
      `}</style>

      {/* Top Operations Action Bar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs flex flex-col gap-4">
        <div>
          <Link
            href="/admin"
            className="text-[10px] font-mono font-bold text-slate-400 hover:text-red-700 uppercase tracking-wider flex items-center gap-1 mb-1 transition"
          >
            <ArrowLeft size={13} className="text-red-700" />
            <span>Central Operations Desk</span>
          </Link>
          <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tight">
            Monthly Guard Attendance &amp; Overtime Muster Roll
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Pick a <span className="font-bold text-slate-800">Quick Stamp</span> below and click or drag over cells, or type codes:{' '}
            <span className="font-mono font-bold text-slate-800">P</span>, <span className="font-mono font-bold text-slate-800">P/3</span>, <span className="font-mono font-bold text-slate-800">1/2</span>, <span className="font-mono font-bold text-slate-800">A</span>, <span className="font-mono font-bold text-slate-800">WO</span>.
            Shortcuts: arrows / Enter move &bull; Ctrl+D copy from above &bull; Ctrl+Z / Ctrl+Y undo / redo.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap pt-4 border-t border-slate-100">
          <button type="button" onClick={handleAddGuard} className={BTN_DARK}>
            <Plus size={14} className="text-amber-300" />
            <span>Add Guard Post</span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveAttendance()}
            disabled={saving || loadingData}
            className={BTN_DARK}
          >
            {saving ? <Loader2 size={14} className="animate-spin text-amber-300" /> : <Save size={14} className="text-amber-300" />}
            <span>Save Ledger</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateInvoice}
            disabled={saving || loadingData || generatingBill}
            className={BTN_RED}
          >
            {generatingBill ? <Loader2 size={14} className="animate-spin text-amber-300" /> : <ReceiptText size={14} className="text-amber-300" />}
            <span>Generate Bill from Muster</span>
          </button>

          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">Print size</span>
            <div className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Print size">
              {(Object.keys(PRINT_PRESETS) as PrintSizeKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPrintSize(k)}
                  aria-pressed={printSize === k}
                  className={`h-full px-3 rounded-md text-[11px] font-bold cursor-pointer transition ${
                    printSize === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {PRINT_PRESETS[k].label}
                </button>
              ))}
            </div>
            <button type="button" onClick={handlePrint} className={BTN_DARK}>
              <Printer size={14} className="text-amber-300" />
              <span>Print Muster</span>
            </button>
          </div>
        </div>
      </div>

      {successNotice && (
        <div className="no-print p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold rounded-2xl flex items-center gap-2">
          <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
          <span>Attendance muster saved and synced to the Client Directory under the <strong>{selectedMonth.toUpperCase()} {selectedYear}</strong> billing folder.</span>
        </div>
      )}

      {dataLoadedNotice && !successNotice && (
        <div className="no-print p-2.5 bg-slate-100 border border-slate-200 text-slate-700 text-xs font-mono font-semibold rounded-xl flex items-center gap-2">
          <Calendar size={14} className="text-slate-500 shrink-0" />
          <span>{dataLoadedNotice}</span>
        </div>
      )}

      {/* Meta Controls Strip */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-5 gap-3">
        <div className="space-y-1 sm:col-span-1">
          <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
            Approved Client Establishment
          </label>
          <select
            value={selectedClientId}
            onChange={(e) => handleClientSelectChange(e.target.value)}
            className="w-full px-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-bold uppercase text-slate-900 outline-none focus:border-red-700 cursor-pointer"
          >
            {approvedClients.length === 0 ? (
              <option value="">No Active Clients Available</option>
            ) : (
              approvedClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
            Attendance Month
          </label>
          <select
            value={selectedMonth}
            onChange={(e) => handleMonthOrYearChange(e.target.value, selectedYear)}
            className="w-full px-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-red-700 cursor-pointer"
          >
            {MONTH_NAMES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
            Billing Year
          </label>
          <select
            value={selectedYear}
            onChange={(e) => handleMonthOrYearChange(selectedMonth, Number(e.target.value))}
            className="w-full px-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-red-700 cursor-pointer"
          >
            {[2024, 2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
            Muster Issue Date
          </label>
          <input
            type="date"
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
            className="w-full px-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-red-700 cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
            Shift Schedule
          </label>
          <select
            value={shiftHours}
            onChange={(e) => setShiftHours(Number(e.target.value) as 12 | 8)}
            className="w-full px-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-red-700 cursor-pointer"
          >
            <option value={12}>12-Hour Shift (Standard Security)</option>
            <option value={8}>08-Hour Shift (Commercial / Housekeeping)</option>
          </select>
        </div>
      </div>

      {/* Quick Entry Ribbon (software-style tools, hidden on print) */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Zap size={15} className="text-amber-600" />
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-800">Quick entry tools</h2>
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="History">
            <button type="button" onClick={handleUndo} disabled={history.length === 0} className={BTN_GHOST} title="Undo (Ctrl+Z)">
              <Undo2 size={14} /> <span>Undo</span>
            </button>
            <button type="button" onClick={handleRedo} disabled={future.length === 0} className={BTN_GHOST} title="Redo (Ctrl+Y)">
              <Redo2 size={14} /> <span>Redo</span>
            </button>
          </div>
        </div>

        <div className="p-3 flex flex-wrap items-stretch gap-3">
          {/* Field import: one day by default */}
          <section className={GROUP}>
            <h3 className={GROUP_LABEL}>
              <Smartphone size={11} className="inline -mt-0.5 mr-1 text-amber-600" />
              Field import
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="date"
                value={importDate}
                min={monthBounds.start}
                max={monthBounds.end}
                onChange={(e) => setImportDate(e.target.value)}
                aria-label="Day to import"
                className={`${FIELD} font-mono`}
              />
              <button
                type="button"
                onClick={() => handleImportFromField('DAY')}
                disabled={importingFromField || loadingData}
                className={BTN_AMBER}
                title="Import only the selected date from the mobile field app"
              >
                {importingFromField ? <Loader2 size={14} className="animate-spin" /> : <Smartphone size={14} />}
                <span>{importingFromField ? 'Importing…' : 'Import this day'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleImportFromField('MONTH')}
                disabled={importingFromField || loadingData}
                className={BTN_GHOST}
                title="Import every day of the selected month"
              >
                Full month
              </button>
            </div>
          </section>

          {/* Quick stamps */}
          <section className={GROUP}>
            <h3 className={GROUP_LABEL}>
              <Paintbrush size={11} className="inline -mt-0.5 mr-1 text-red-700" />
              Quick stamp
            </h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {BRUSHES.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setBrush((cur) => (cur === b.key ? null : b.key))}
                  aria-pressed={brush === b.key}
                  title={b.hint}
                  className={`h-11 min-w-[58px] px-2.5 rounded-lg border flex flex-col items-center justify-center leading-none transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 ${
                    brush === b.key ? b.active : b.idle
                  }`}
                >
                  <span className="text-sm font-black font-mono">{b.label}</span>
                  <span className="text-[9px] font-semibold mt-1 opacity-80">{BRUSH_SUB[b.key]}</span>
                </button>
              ))}
              {brush === 'OT' && (
                <label className="flex items-center gap-1.5 ml-1 text-[11px] font-bold text-slate-600">
                  Hours
                  <select
                    value={brushOt}
                    onChange={(e) => setBrushOt(Number(e.target.value))}
                    className={`${FIELD} font-mono !px-2`}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </section>

          {/* Fill tools */}
          <section className={`${GROUP} flex-1 min-w-[320px]`}>
            <h3 className={GROUP_LABEL}>
              <CheckCheck size={11} className="inline -mt-0.5 mr-1 text-emerald-700" />
              Fill range
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={fillTarget}
                onChange={(e) => setFillTarget(e.target.value as 'ALL' | 'ROW')}
                aria-label="Fill target"
                className={`${FIELD} max-w-[180px]`}
              >
                <option value="ALL">All guards</option>
                <option value="ROW" disabled={!selectedRow}>
                  {selectedRow ? `Selected: ${guards.find((g) => g.id === selectedRow)?.name || 'row'}` : 'Selected guard (click S.No)'}
                </option>
              </select>

              <div className="flex items-center h-9 rounded-lg border border-slate-200 bg-white px-2 gap-1">
                <span className="text-[11px] font-semibold text-slate-400">Days</span>
                <input
                  type="number"
                  min={1}
                  max={totalDaysInMonth}
                  value={fillFrom}
                  onChange={(e) => setFillFrom(Number(e.target.value) || 1)}
                  aria-label="From day"
                  className="w-10 text-center text-xs font-mono font-bold outline-none bg-transparent"
                />
                <span className="text-slate-300">–</span>
                <input
                  type="number"
                  min={1}
                  max={totalDaysInMonth}
                  value={fillTo}
                  onChange={(e) => setFillTo(Number(e.target.value) || 1)}
                  aria-label="To day"
                  className="w-10 text-center text-xs font-mono font-bold outline-none bg-transparent"
                />
              </div>

              <button
                type="button"
                onClick={handleFillRange}
                disabled={!brush || guards.length === 0}
                className={BTN_DARK}
                title={brush ? 'Apply the selected stamp to this range' : 'Select a stamp first'}
              >
                Apply stamp
              </button>
            </div>

            <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => applyFill(null, 1, totalDaysInMonth, 'P')}
                disabled={guards.length === 0}
                className={`${CHIP} bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100`}
              >
                All P · full month
              </button>
              <button
                type="button"
                onClick={() => applyFill(null, 1, totalDaysInMonth, 'WO', isSunday)}
                disabled={guards.length === 0}
                className={`${CHIP} bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100`}
              >
                Sundays → WO
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Clear every attendance cell for all guards? (You can undo.)')) {
                    applyFill(null, 1, totalDaysInMonth, '');
                  }
                }}
                disabled={guards.length === 0}
                className={`${CHIP} bg-white text-red-700 border-red-200 hover:bg-red-50`}
              >
                Clear all
              </button>
            </div>
          </section>
        </div>

        {/* Contextual hint bar */}
        <div
          className={`px-4 py-2 text-[11px] font-semibold border-t ${
            brush ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-slate-50 border-slate-100 text-slate-500'
          }`}
        >
          {brush ? (
            <>
              Stamp <span className="font-mono font-black">{BRUSHES.find((b) => b.key === brush)?.label}</span> is active — click or drag over cells • click a date to fill that day • click S.No to fill a guard • press Esc to stop
            </>
          ) : guards.length === 0 ? (
            'Add a guard post or import from the field app to enable the fill tools.'
          ) : (
            'Select a stamp to begin, or type codes directly into the cells.'
          )}
        </div>
      </div>

      {/* OFFICIAL PRINTABLE MUSTER ROLL SHEET (A4 LANDSCAPE) */}
      <div
        id="print-muster-area"
        style={PRINT_PRESETS[printSize].vars as React.CSSProperties}
        className="bg-white border border-slate-300 rounded-2xl shadow-xs overflow-hidden p-5 sm:p-7 text-slate-900"
      >
        {/* Header: Large Logo on Left & Centered Agency Header */}
        <div className="border-b-2 border-slate-900 pb-3 mb-3">
          <div className="flex items-center gap-5">
            <div className="print-logo shrink-0 w-24 h-24 flex items-center justify-center p-1 bg-white">
              <img
                src="/assets/img/logo/logo.png"
                alt="VSF Logo"
                className="w-full h-full object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).src =
                    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="%23b91c1c"/><text x="28" y="34" font-family="sans-serif" font-size="14" font-weight="900" fill="%23fff" text-anchor="middle">VSF</text></svg>';
                }}
              />
            </div>

            <div className="flex-1 text-center pr-12">
              <h2 className="print-title text-2xl sm:text-3xl font-black uppercase tracking-tight text-slate-950 leading-none">
                VIDHYA SECURITY FORCE &amp; HOUSEKEEPING SERVICES
              </h2>
              <p className="print-sub text-xs font-mono font-bold text-red-700 uppercase tracking-widest mt-1.5">
                संरक्षण एवं सुरक्षा &bull; PSARA MP LICENSED &bull; GOVT. RECOGNISED
              </p>
              <p className="print-sub text-[10.5px] font-mono text-slate-600 font-semibold mt-0.5">
                HEAD OFFICE: 012 A BLOCK TREASURE TOWN INDORE, MP &bull; PHONE: +91 9826259020
              </p>
            </div>
          </div>

          <div className="print-meta mt-3 pt-2.5 border-t border-slate-300 flex items-center justify-between font-mono text-xs sm:text-sm leading-tight text-slate-900">
            <div>
              <span className="font-bold text-slate-700">ESTABLISHMENT / UNIT: </span>
              <span className="font-black text-slate-950 underline">{unitName.toUpperCase() || 'SELECT CLIENT'}</span>
            </div>
            <div>
              <span className="font-bold text-slate-700">ATTENDANCE MONTH: </span>
              <span className="font-black text-slate-950">{selectedMonth.toUpperCase()} {selectedYear}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-700">DATE: </span>
              <span className="font-black text-slate-950 font-mono">
                {formatDisplayDate(issueDate)}
              </span>
            </div>
          </div>
        </div>

        {/* Master Muster Roll Table */}
        <div className="overflow-x-auto">
          {loadingData ? (
            <div className="py-16 text-center text-xs text-slate-400 flex flex-col items-center gap-2 font-mono">
              <Loader2 className="animate-spin text-red-700" size={24} />
              <span>Fetching {selectedMonth} {selectedYear} attendance record...</span>
            </div>
          ) : guards.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl my-3">
              <p className="text-xs font-mono font-bold text-slate-400 uppercase">
                No active guards assigned to this roster yet
              </p>
              <div className="mt-3 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleAddGuard}
                  className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                >
                  <UserPlus size={14} className="text-amber-300" />
                  <span>Add First Guard Post</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleImportFromField('DAY')}
                  disabled={importingFromField}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black uppercase tracking-wider rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                >
                  {importingFromField ? <Loader2 size={14} className="animate-spin" /> : <Smartphone size={14} />}
                  <span>Import selected day</span>
                </button>
              </div>
            </div>
          ) : (
            <table className="w-full min-w-max border-collapse border border-slate-900 text-[11px]">
              <thead>
                <tr className="bg-slate-100 text-slate-950 font-black uppercase text-center border-b border-slate-900">
                  <th className="col-sno border border-slate-900 py-2 px-1 w-8 text-center">S.No</th>
                  <th className="col-name border border-slate-900 py-2 px-2.5 text-left min-w-[165px]">Guard / Personnel Name</th>
                  {Array.from({ length: totalDaysInMonth }, (_, i) => i + 1).map((d) => (
                    <th key={d} className="col-day border border-slate-900 py-1 px-0.5 w-[44px] min-w-[44px] text-center font-mono text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const code = brushValue();
                          if (code !== null) applyFill(null, d, d, code);
                        }}
                        className={`w-full leading-tight ${isSunday(d) ? 'text-red-700' : ''} ${
                          brush ? 'cursor-pointer hover:bg-amber-100' : 'cursor-default'
                        }`}
                        title={brush ? `Fill day ${d} for all guards with the selected stamp` : undefined}
                      >
                        <span className="block">{d}</span>
                        <span className="block text-[8px] font-semibold opacity-70">{weekdayInitial(d)}</span>
                      </button>
                    </th>
                  ))}
                  <th className="col-total border border-slate-900 py-2 px-1.5 w-18 bg-amber-50 text-amber-950 text-center font-bold">
                    Total OT (Hrs)
                  </th>
                  <th className="col-total border border-slate-900 py-2 px-1.5 w-16 bg-slate-200 text-slate-950 text-center font-black">
                    Total Duty
                  </th>
                  <th className="no-print border border-slate-900 py-1 px-1 w-28 text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {guards.map((guard, idx) => {
                  const calc = guardCalculations.find((c) => c.id === guard.id);
                  const isSelected = selectedRow === guard.id;
                  return (
                    <tr
                      key={guard.id}
                      className={`border-b border-slate-900 ${isSelected ? 'row-selected bg-amber-50' : 'hover:bg-slate-50/50'}`}
                    >
                      <td className="border border-slate-900 text-center font-bold font-mono p-0 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            const code = brushValue();
                            if (code !== null) applyFill([guard.id], 1, totalDaysInMonth, code);
                            else setSelectedRow((cur) => (cur === guard.id ? null : guard.id));
                          }}
                          className={`w-full py-1.5 cursor-pointer ${isSelected ? 'text-red-700' : ''}`}
                          title={brush ? 'Fill this whole row with the selected stamp' : 'Click to select this guard'}
                        >
                          {idx + 1}
                        </button>
                      </td>
                      <td className="border border-slate-900 px-2 py-1 font-bold truncate">
                        <input
                          value={guard.name}
                          data-guard-id={guard.id}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGuards((p) => p.map((g) => (g.id === guard.id ? { ...g, name: val } : g)));
                          }}
                          className="name-input w-full bg-transparent outline-none font-bold text-slate-900 border-b border-transparent focus:border-red-600 text-xs"
                          placeholder="Type Guard Name..."
                        />
                      </td>

                      {Array.from({ length: totalDaysInMonth }, (_, i) => i + 1).map((day) => {
                        const val = guard.days[day] || '';
                        const isAbsent = val === 'A' || val === 'AB';
                        const isHalf = val === '1/2' || val === 'HD';
                        const isWo = val === 'WO' || val === 'W/O';
                        const hasOt = val.includes('/') || val.includes('+') || val.includes(' ');

                        return (
                          <td
                            key={day}
                            className={`border border-slate-900 p-0 text-center font-mono font-bold ${
                              isAbsent
                                ? 'bg-red-50 text-red-700'
                                : isHalf
                                ? 'bg-amber-50 text-amber-800'
                                : isWo
                                ? 'bg-violet-50 text-violet-800'
                                : hasOt && !isHalf
                                ? 'bg-blue-50/70 text-blue-900'
                                : ''
                            }`}
                          >
                            <input
                              ref={(el) => {
                                cellRefs.current[`${idx}-${day}`] = el;
                              }}
                              value={val}
                              onFocus={(e) => e.target.select()}
                              onKeyDown={(e) => handleCellKeyDown(e, idx, day)}
                              onChange={(e) => handleCellChange(guard.id, day, e.target.value)}
                              onMouseDown={(e) => {
                                if (!brush) return;
                                e.preventDefault();
                                pushHistory();
                                paintingRef.current = true;
                                paintCell(guard.id, day);
                              }}
                              onMouseEnter={() => {
                                if (paintingRef.current) paintCell(guard.id, day);
                              }}
                              className={`w-full h-8 min-w-[44px] text-center bg-transparent outline-none uppercase font-bold p-0 text-[13px] focus:bg-amber-100/70 focus:ring-2 focus:ring-inset focus:ring-red-700 ${
                                brush ? 'cursor-crosshair select-none' : ''
                              }`}
                              maxLength={5}
                            />
                          </td>
                        );
                      })}

                      <td className="total-cell border border-slate-900 font-mono font-bold text-center bg-amber-50/70 text-amber-900 text-xs">
                        {calc?.totalOt || 0} hrs
                      </td>

                      <td className="total-cell border border-slate-900 font-mono font-black text-center bg-slate-100 text-slate-950 text-xs">
                        {calc?.totalDuty || 0}
                      </td>

                      <td className="no-print border border-slate-900 text-center p-1">
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleAddGuardBelow(guard.id)}
                            className="text-emerald-600 hover:text-white hover:bg-emerald-600 rounded p-1 cursor-pointer"
                            title="Add a new guard row below this one"
                          >
                            <Plus size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFill([guard.id], 1, totalDaysInMonth, 'P')}
                            className="text-slate-400 hover:text-emerald-700 p-1 cursor-pointer"
                            title="Mark every day Present for this guard"
                          >
                            <CheckCheck size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFill([guard.id], 1, totalDaysInMonth, '')}
                            className="text-slate-400 hover:text-slate-800 p-1 cursor-pointer"
                            title="Clear this guard's row"
                          >
                            <Eraser size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveGuard(guard.id)}
                            className="text-slate-400 hover:text-red-700 p-1 cursor-pointer"
                            title="Delete guard row"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {guards.length > 0 && (
                  <tr className="bg-slate-100 font-black border-t-2 border-slate-900 text-xs">
                    <td colSpan={totalDaysInMonth + 2} className="border border-slate-900 px-3 py-2 text-right uppercase">
                      Grand Total Deployment Consideration:
                    </td>
                    <td className="total-cell border border-slate-900 text-center font-mono text-amber-900 bg-amber-100/70">
                      {grandTotalOtHours} hrs
                    </td>
                    <td className="total-cell border border-slate-900 text-center font-mono text-red-800 bg-red-100/70 text-sm font-black">
                      {grandTotalDuties}
                    </td>
                    <td className="no-print border border-slate-900" />
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Operational Remarks & Notes Block */}
        <div className={`mt-5 pt-3 border-t border-slate-300 ${!musterNotes.trim() ? 'no-print' : ''}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-900 font-mono">
              Operational Notes &amp; Billing Remarks:
            </span>

            {/* 1-Click Professional Note Templates (Hidden on Print) */}
            <div className="no-print flex flex-wrap items-center gap-1.5">
              {[
                'Reliever guard deployed as per site requirement.',
                'Overtime hours verified and approved by site in-charge.',
                'Festival / holiday extra security deployment included.',
                'All guards reported in proper uniform with complete turnout.'
              ].map((template, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() =>
                    setMusterNotes((prev) => (prev.trim() ? `${prev.trim()} ${template}` : template))
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-semibold transition cursor-pointer"
                >
                  + {template.split(' ').slice(0, 3).join(' ')}...
                </button>
              ))}
            </div>
          </div>

          {/* Screen Editable Textarea */}
          <textarea
            value={musterNotes}
            onChange={(e) => setMusterNotes(e.target.value)}
            placeholder="Enter on-site observations, reliever adjustments, approved overtime notes, or billing remarks here..."
            rows={3}
            className="no-print w-full bg-[#FBFBF9] border border-slate-300 rounded-xl p-3 text-sm font-medium leading-relaxed outline-none focus:border-red-700 focus:bg-white text-slate-900 transition"
          />

          {/* Clean Formatted Print Block (Only renders on A4 when notes exist) */}
          {musterNotes.trim() && (
            <div className="hidden print:block notes-print-box whitespace-pre-wrap">
              {musterNotes}
            </div>
          )}
        </div>

        {/* Dual Authorization Signatory Block with Company Seal */}
        <div className="signatory-block mt-8 pt-3 flex justify-between items-end px-8">
          <div className="w-64 text-center">
            <div className="h-16 flex items-end justify-center mb-1">
              <span className="text-[9.5px] font-mono text-slate-400 uppercase">[ Duty Checked On-Site ]</span>
            </div>
            <div className="border-t-2 border-slate-800 pt-1 font-bold text-[11px] uppercase text-slate-900">
              Security Supervisor / Field Officer
            </div>
            <span className="text-[9px] font-mono text-slate-500 uppercase block">
              Physical Verification Signature
            </span>
          </div>

          <div className="w-72 text-center relative">
            <div className="h-16 flex items-end justify-center mb-1 relative">
              {sealUrl ? (
                <img
                  src={sealUrl}
                  alt="Official VSF Seal"
                  className="h-16 w-auto object-contain pointer-events-none drop-shadow-xs select-none"
                />
              ) : (
                <span className="text-[9.5px] font-mono text-slate-400 uppercase">[ Official Seal &amp; Stamp ]</span>
              )}
            </div>
            <div className="border-t-2 border-slate-800 pt-1 font-black text-[11px] uppercase text-slate-950">
              For VIDHYA SECURITY FORCE &amp; HOUSEKEEPING SERVICES
            </div>
            <span className="text-[9px] font-mono font-bold text-red-800 uppercase block">
              Authorised Signatory
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
