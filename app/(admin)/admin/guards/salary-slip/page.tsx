'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  Download,
  IndianRupee,
  Loader2,
  Play,
  Printer,
  ShieldCheck,
  Video,
  X
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

type DutyStatus = 'P' | 'HD' | 'A' | 'WO';

interface GuardData {
  id: string;
  full_name: string;
  father_name: string | null;
  mobile: string;
  role: string;
  monthly_salary: number;
  bank_name: string | null;
  account_no: string | null;
  ifsc_code: string | null;
  pan_number: string | null;
  assigned_unit: string | null;
  date_of_joining: string | null;
}

interface GuardOption {
  id: string;
  full_name: string;
}

interface DutyRecord {
  id: string;
  duty_date: string;
  shift_type?: string | null;
  status: DutyStatus;
  ot_hours: number;
  unit_name: string;
  turnout_photo_url: string | null;
}

interface AdvanceRecord {
  id: string;
  advance_date: string;
  amount: number;
  reason: string | null;
  payment_mode: string;
  proof_video_url: string | null;
}

interface CompanySettings {
  company_name: string;
  address: string;
  contact_no: string;
  email: string;
  psara_license: string;
  logo: string;
  seal_image: string;
  director_name: string;
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)
  );

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

// YYYY-MM-DD -> DD/MM/YYYY
const formatDate = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const p = iso.slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
};

const currentMonthString = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const maskAccount = (acc: string | null | undefined) => {
  if (!acc) return '';
  const last4 = acc.slice(-4);
  return `${'•'.repeat(Math.max(0, acc.length - 4))}${last4}`;
};

// Indian-system amount in words, e.g. 12,450 -> "Rupees Twelve Thousand Four Hundred Fifty Only"
const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const twoDigits = (n: number): string =>
  n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;

const amountInWords = (value: number): string => {
  const n = Math.round(value);
  if (n <= 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));
  return `Rupees ${parts.join(' ')} Only`;
};

const STATUS_LABEL: Record<DutyStatus, string> = {
  P: 'Present',
  HD: 'Half Day',
  A: 'Absent',
  WO: 'Weekly Off'
};

/* -------------------------------------------------------------------------- */
/*  Page                                                                       */
/* -------------------------------------------------------------------------- */

const SlipFallback = () => (
  <div className="py-24 flex items-center justify-center gap-2 text-slate-400 font-mono text-xs">
    <Loader2 className="animate-spin" size={16} />
    <span>Loading salary slip…</span>
  </div>
);

export default function GuardSalarySlipPage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Server and first client render both output the same fallback,
  // so hydration always matches. Real content mounts after hydration.
  if (!mounted) return <SlipFallback />;

  return (
    <Suspense fallback={<SlipFallback />}>
      <SalarySlipContent />
    </Suspense>
  );
}

function SalarySlipContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => getSupabase(), []);

  const selectedMonth = searchParams.get('month') || currentMonthString();
  const selectedGuardId = searchParams.get('guardId') || '';

  const [guardOptions, setGuardOptions] = useState<GuardOption[]>([]);
  const [guard, setGuard] = useState<GuardData | null>(null);
  const [duties, setDuties] = useState<DutyRecord[]>([]);
  const [advances, setAdvances] = useState<AdvanceRecord[]>([]);
  const [company, setCompany] = useState<CompanySettings>({
    company_name: 'VIDHYA SECURITY FORCE & HOUSEKEEPING SERVICES',
    address: '012 EWS Apartment A Block Treasure Town Indore, MP',
    contact_no: '+91 9826259020',
    email: 'contact@vidhyasecurityforce.in',
    psara_license: 'PSA/L/74/MP/2023/FEB/3/425',
    logo: '/assets/img/logo/logo.png',
    seal_image: '',
    director_name: 'Anil Dhariwal'
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; date: string; unit: string } | null>(null);
  const [previewVideo, setPreviewVideo] = useState<{ url: string; date: string; amount: number; reason: string } | null>(null);

  const updateQuery = useCallback(
    (next: { guardId?: string; month?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.guardId !== undefined) params.set('guardId', next.guardId);
      if (next.month !== undefined) params.set('month', next.month);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  // Company settings + guard list (once)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [settingsRes, guardsRes] = await Promise.all([
          supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
          supabase.from('guards').select('id, full_name').order('full_name', { ascending: true })
        ]);
        if (cancelled) return;

        if (settingsRes.data) {
          const s: any = settingsRes.data;
          setCompany((prev) => ({
            ...prev,
            company_name: s.company_name || prev.company_name,
            address: s.address || prev.address,
            contact_no: s.contact_no || s.phone || prev.contact_no,
            email: s.email || prev.email,
            psara_license: s.psara_license || prev.psara_license,
            logo: s.logo || prev.logo,
            seal_image: s.seal_image || prev.seal_image,
            director_name: s.director_name || prev.director_name
          }));
        }
        if (guardsRes.data) setGuardOptions(guardsRes.data as GuardOption[]);
      } catch (err) {
        console.error('Error loading settings:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  // If no guard in URL, default to the first guard in the directory
  useEffect(() => {
    if (!selectedGuardId && guardOptions.length > 0) {
      updateQuery({ guardId: guardOptions[0].id });
    }
  }, [selectedGuardId, guardOptions, updateQuery]);

  // Load guard, duties, advances for the month
  useEffect(() => {
    if (!selectedGuardId) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [yearStr, monthStr] = selectedMonth.split('-');
        const year = Number(yearStr);
        const month = Number(monthStr);
        const lastDay = new Date(year, month, 0).getDate();
        const startDate = `${selectedMonth}-01`;
        const endDate = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;

        const [guardRes, dutiesRes, advancesRes] = await Promise.all([
          supabase.from('guards').select('*').eq('id', selectedGuardId).maybeSingle(),
          supabase
            .from('guard_daily_duties')
            .select('id, duty_date, shift_type, status, ot_hours, unit_name, turnout_photo_url')
            .eq('guard_id', selectedGuardId)
            .gte('duty_date', startDate)
            .lte('duty_date', endDate)
            .order('duty_date', { ascending: true }),
          supabase
            .from('guard_advances')
            .select('id, advance_date, amount, reason, payment_mode, proof_video_url')
            .eq('guard_id', selectedGuardId)
            .gte('advance_date', startDate)
            .lte('advance_date', endDate)
            .order('advance_date', { ascending: true })
        ]);

        if (cancelled) return;

        if (guardRes.error) throw guardRes.error;
        if (dutiesRes.error) throw dutiesRes.error;
        if (advancesRes.error) throw advancesRes.error;

        setGuard((guardRes.data as GuardData) || null);
        setDuties((dutiesRes.data as DutyRecord[]) || []);
        setAdvances((advancesRes.data as AdvanceRecord[]) || []);
      } catch (err: any) {
        if (cancelled) return;
        console.error('Error loading slip data:', err);
        setLoadError(err?.message || 'Could not load salary data.');
        setGuard(null);
        setDuties([]);
        setAdvances([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, selectedGuardId, selectedMonth]);

  // Close modals with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewPhoto(null);
        setPreviewVideo(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ------------------------------ Calculations ----------------------------- */

  const metrics = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const monthIdx = parseInt(monthStr, 10) - 1;
    const monthName = MONTH_NAMES[monthIdx] || selectedMonth;
    const daysInMonth = new Date(Number(yearStr), Number(monthStr), 0).getDate();

    let fullDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let weeklyOffs = 0;
    let totalOt = 0;
    const markedDates = new Set<string>();

    duties.forEach((d) => {
      markedDates.add(d.duty_date);
      if (d.status === 'P') fullDays += 1;
      if (d.status === 'HD') halfDays += 1;
      if (d.status === 'A') absentDays += 1;
      if (d.status === 'WO') weeklyOffs += 1;
      totalOt += Number(d.ot_hours) || 0;
    });

    const presentDays = fullDays + halfDays * 0.5;
    const monthlyGross = Number(guard?.monthly_salary) || 0;
    const dailyBaseRate = Math.round(monthlyGross / 30);
    const hourlyOtRate = Math.round(dailyBaseRate / 12);

    const earnedBasic = Math.round(presentDays * dailyBaseRate);
    const earnedOt = Math.round(totalOt * hourlyOtRate);
    const grossEarnings = earnedBasic + earnedOt;

    const totalAdvances = advances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
    const netPayable = Math.max(0, grossEarnings - totalAdvances);
    const carryForward = Math.max(0, totalAdvances - grossEarnings);

    return {
      yearStr,
      monthName,
      daysInMonth,
      fullDays,
      halfDays,
      absentDays,
      weeklyOffs,
      unmarkedDays: Math.max(0, daysInMonth - markedDates.size),
      presentDays,
      totalOt,
      monthlyGross,
      dailyBaseRate,
      hourlyOtRate,
      earnedBasic,
      earnedOt,
      grossEarnings,
      totalAdvances,
      netPayable,
      carryForward
    };
  }, [duties, advances, guard, selectedMonth]);

  // Day-wise calendar cells
  const calendarCells = useMemo(() => {
    const byDate = new Map<string, DutyRecord[]>();
    duties.forEach((d) => {
      const list = byDate.get(d.duty_date) || [];
      list.push(d);
      byDate.set(d.duty_date, list);
    });
    return Array.from({ length: metrics.daysInMonth }, (_, i) => {
      const day = i + 1;
      const key = `${selectedMonth}-${String(day).padStart(2, '0')}`;
      const rows = byDate.get(key) || [];
      return { day, key, rows, status: rows[0]?.status as DutyStatus | undefined };
    });
  }, [duties, metrics.daysInMonth, selectedMonth]);

  const slipRef = guard
    ? `VSF/SLIP/${metrics.yearStr}-${metrics.monthName.slice(0, 3).toUpperCase()}/${guard.id}`
    : '—';

  const hasSalary = metrics.monthlyGross > 0;

  /* --------------------------------- Print --------------------------------- */

  const handlePrintProfessionalSlip = () => {
    if (!guard) return;

    const printWin = window.open('', '_blank', 'width=950,height=900,menubar=no,toolbar=no,status=no');
    if (!printWin) {
      alert('Please allow popups to generate the salary slip.');
      return;
    }

    const absUrl = (u: string) => {
      if (!u) return '';
      try {
        return new URL(u, window.location.origin).href;
      } catch {
        return u;
      }
    };

    const statusColor: Record<string, string> = {
      P: '#166534', HD: '#92400e', A: '#991b1b', WO: '#475569'
    };

    const calendarHtml = calendarCells
      .map((c) => {
        const label = c.status || '–';
        const color = c.status ? statusColor[c.status] : '#cbd5e1';
        const extra = c.rows.length > 1 ? `×${c.rows.length}` : '';
        return `<div class="cal-cell"><span class="cal-day">${c.day}</span><span class="cal-st" style="color:${color}">${label}${extra}</span></div>`;
      })
      .join('');

    const advanceRows = advances.length
      ? advances
          .map(
            (a) => `<tr>
              <td>${formatDate(a.advance_date)}</td>
              <td>${esc(a.reason || 'Field Cash Advance')}</td>
              <td>${esc(a.payment_mode)}</td>
              <td style="text-align:right">${inr(Number(a.amount) || 0)}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="4" style="text-align:center;color:#64748b">No advances recorded in this period</td></tr>`;

    const accountLine = guard.account_no
      ? `A/C ${esc(maskAccount(guard.account_no))}${guard.ifsc_code ? ` &bull; IFSC ${esc(guard.ifsc_code)}` : ''}`
      : 'Cash disbursement';

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Salary Slip - ${esc(guard.full_name)} (${esc(metrics.monthName)} ${esc(metrics.yearStr)})</title>
<style>
  @page { size: A4 portrait; margin: 9mm 11mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color:#0f172a; margin:0; font-size:10.5px; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .docket { border:1.5px solid #0f172a; padding:14px 18px; }
  .head { display:flex; align-items:center; gap:12px; border-bottom:2.5px solid #991b1b; padding-bottom:10px; margin-bottom:10px; }
  .head img { width:64px; height:64px; object-fit:contain; }
  .corp { flex:1; }
  .corp h1 { margin:0; font-size:16px; font-weight:900; text-transform:uppercase; letter-spacing:-0.2px; }
  .corp .lic { font-size:8.5px; font-family:monospace; font-weight:800; color:#991b1b; text-transform:uppercase; letter-spacing:.6px; margin-top:2px; }
  .corp .addr { font-size:8.5px; font-family:monospace; color:#475569; margin-top:2px; }
  .ref { text-align:right; font-family:monospace; font-size:8.5px; }
  .ref .badge { display:inline-block; border:1px solid #fecaca; background:#fef2f2; color:#991b1b; font-weight:900; padding:2px 6px; border-radius:3px; margin-bottom:4px; }
  .title-row { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; }
  .title-row .t { font-size:11.5px; font-weight:900; color:#991b1b; letter-spacing:.4px; text-transform:uppercase; }
  .title-row .p { font-family:monospace; font-weight:700; font-size:10.5px; }
  .info { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:5px; padding:8px 10px; margin-bottom:10px; }
  .lbl { display:block; font-size:7.5px; font-family:monospace; font-weight:800; color:#64748b; text-transform:uppercase; margin-bottom:1px; }
  .val { font-size:11px; font-weight:800; }
  .sub { font-size:8.5px; color:#64748b; font-family:monospace; }
  .sec { font-size:8.5px; font-family:monospace; font-weight:900; text-transform:uppercase; color:#1e293b; margin:8px 0 4px; }
  .summary { display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin-bottom:6px; }
  .sum-box { border:1px solid #e2e8f0; border-radius:4px; text-align:center; padding:4px 2px; }
  .sum-box b { display:block; font-size:13px; font-family:monospace; }
  .sum-box span { font-size:7.5px; font-family:monospace; text-transform:uppercase; color:#64748b; font-weight:700; }
  .cal { display:grid; grid-template-columns:repeat(16,1fr); gap:3px; margin-bottom:8px; }
  .cal-cell { border:1px solid #e2e8f0; border-radius:3px; text-align:center; padding:2px 0; font-family:monospace; }
  .cal-day { display:block; font-size:7px; color:#94a3b8; }
  .cal-st { display:block; font-size:9px; font-weight:900; }
  table { width:100%; border-collapse:collapse; }
  th { background:#f1f5f9; border:1px solid #cbd5e1; padding:5px 8px; text-align:left; font-size:8.5px; font-family:monospace; font-weight:900; text-transform:uppercase; }
  td { border:1px solid #e2e8f0; padding:5px 8px; font-family:monospace; font-size:10px; }
  .row { display:flex; justify-content:space-between; margin-bottom:5px; }
  .row.total { border-top:1px solid #cbd5e1; padding-top:5px; margin-top:5px; font-weight:900; font-size:10.5px; }
  .net { background:#0f172a; color:#fff; border-radius:5px; padding:9px 12px; display:flex; justify-content:space-between; align-items:center; margin:10px 0 4px; }
  .net .l { font-size:8.5px; font-family:monospace; font-weight:700; text-transform:uppercase; color:#fde047; }
  .net .amt { font-size:19px; font-weight:900; font-family:monospace; color:#fde047; }
  .words { font-size:9.5px; font-weight:700; margin-bottom:6px; }
  .note { font-size:8px; color:#64748b; margin-top:8px; line-height:1.5; }
  .sign { display:flex; justify-content:space-between; align-items:flex-end; margin-top:26px; page-break-inside:avoid; }
  .sign-box { width:210px; text-align:center; }
  .sign-line { border-top:1.5px solid #0f172a; padding-top:3px; font-size:9.5px; font-weight:800; text-transform:uppercase; }
  .seal { max-height:56px; max-width:130px; object-fit:contain; }
  .foot { margin-top:10px; padding-top:6px; border-top:1px dashed #cbd5e1; text-align:center; font-size:7.5px; font-family:monospace; color:#94a3b8; }
</style>
</head>
<body>
<div class="docket">
  <div class="head">
    <img src="${esc(absUrl(company.logo))}" alt="" onerror="this.style.display='none'" />
    <div class="corp">
      <h1>${esc(company.company_name)}</h1>
      <div class="lic">PSARA MP Licensed: ${esc(company.psara_license)}</div>
      <div class="addr">${esc(company.address)} &bull; Ph: ${esc(company.contact_no)} &bull; ${esc(company.email)}</div>
    </div>
    <div class="ref">
      <span class="badge">CONFIDENTIAL</span><br/>
      <b>${esc(slipRef)}</b><br/>
      Issued: ${formatDate(new Date().toISOString().slice(0, 10))}
    </div>
  </div>

  <div class="title-row">
    <span class="t">Monthly Wage Slip</span>
    <span class="p">Period: ${esc(metrics.monthName.toUpperCase())} ${esc(metrics.yearStr)}</span>
  </div>

  <div class="info">
    <div><span class="lbl">Employee Name</span><span class="val">${esc(guard.full_name)}</span><div class="sub">UID: ${esc(guard.id)}</div></div>
    <div><span class="lbl">Designation</span><span class="val">${esc((guard.role || '').replace('_', ' '))}</span><div class="sub">S/O: ${esc(guard.father_name || 'N/A')}</div></div>
    <div><span class="lbl">Deployed Post</span><span class="val">${esc(guard.assigned_unit || 'General Reserve')}</span><div class="sub">Mob: ${esc(guard.mobile)}</div></div>
    <div><span class="lbl">Payment Details</span><span class="val">${esc(guard.bank_name || 'Cash')}</span><div class="sub">${accountLine}</div></div>
  </div>

  <div class="sec">Attendance Summary</div>
  <div class="summary">
    <div class="sum-box"><b>${metrics.fullDays}</b><span>Present</span></div>
    <div class="sum-box"><b>${metrics.halfDays}</b><span>Half Day</span></div>
    <div class="sum-box"><b>${metrics.absentDays}</b><span>Absent</span></div>
    <div class="sum-box"><b>${metrics.weeklyOffs}</b><span>Weekly Off</span></div>
    <div class="sum-box"><b>${metrics.totalOt}h</b><span>Overtime</span></div>
    <div class="sum-box"><b>${metrics.presentDays}</b><span>Payable Days</span></div>
  </div>
  <div class="cal">${calendarHtml}</div>

  <table>
    <thead><tr><th style="width:50%">A. Earnings</th><th style="width:50%">B. Deductions</th></tr></thead>
    <tbody><tr>
      <td style="vertical-align:top;padding:9px">
        <div class="row"><span>Monthly Rate (30 days)</span><b>${inr(metrics.monthlyGross)}</b></div>
        <div class="row"><span>Daily Rate</span><b>${inr(metrics.dailyBaseRate)}</b></div>
        <div class="row"><span>Basic (${metrics.presentDays} days)</span><b>${inr(metrics.earnedBasic)}</b></div>
        <div class="row"><span>Overtime (${metrics.totalOt} h @ ${inr(metrics.hourlyOtRate)})</span><b>${inr(metrics.earnedOt)}</b></div>
        <div class="row total"><span>GROSS EARNINGS</span><span>${inr(metrics.grossEarnings)}</span></div>
      </td>
      <td style="vertical-align:top;padding:9px">
        <div class="row"><span>Cash Advances (${advances.length})</span><b>${inr(metrics.totalAdvances)}</b></div>
        <div class="row"><span>Uniform / Security Deposit</span><span>${inr(0)}</span></div>
        <div class="row"><span>EPF / ESIC (if applicable)</span><span>${inr(0)}</span></div>
        ${metrics.carryForward > 0 ? `<div class="row" style="color:#991b1b"><span>Advance carried to next month</span><b>${inr(metrics.carryForward)}</b></div>` : ''}
        <div class="row total" style="color:#991b1b"><span>TOTAL DEDUCTIONS</span><span>${inr(metrics.totalAdvances)}</span></div>
      </td>
    </tr></tbody>
  </table>

  <div class="net">
    <div><span class="l">Net Payable</span></div>
    <div class="amt">${inr(metrics.netPayable)}</div>
  </div>
  <div class="words">${esc(amountInWords(metrics.netPayable))}</div>

  <div class="sec">Advance Ledger</div>
  <table>
    <thead><tr><th>Date</th><th>Purpose</th><th>Mode</th><th style="text-align:right">Amount</th></tr></thead>
    <tbody>${advanceRows}</tbody>
  </table>

  <div class="sign">
    <div class="sign-box">
      <div style="height:44px"></div>
      <div class="sign-line">Employee Signature / Thumb</div>
      <span style="font-size:7.5px;font-family:monospace;color:#64748b">Received the above amount in full</span>
    </div>
    <div class="sign-box">
      <div style="height:44px;display:flex;align-items:flex-end;justify-content:center">
        ${company.seal_image ? `<img class="seal" src="${esc(absUrl(company.seal_image))}" alt="Seal" />` : `<span style="font-size:8px;font-family:monospace;color:#991b1b">[ OFFICIAL SEAL ]</span>`}
      </div>
      <div class="sign-line">${esc(company.director_name)}</div>
      <span style="font-size:7.5px;font-family:monospace;color:#991b1b;font-weight:700">Authorised Signatory &bull; ${esc(company.company_name)}</span>
    </div>
  </div>

  <div class="note">
    Wages are computed as monthly rate ÷ 30 per payable day; overtime at daily rate ÷ 12 per hour. Half days count as 0.5 day.
    Figures are derived from attendance verified through the field portal and advances recorded with guard acknowledgement.
  </div>
  <div class="foot">This is a system-generated document and is valid with the company seal and signature.</div>
</div>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 500);
  };

  /* --------------------------------- Render -------------------------------- */

  const statusStyles: Record<DutyStatus, string> = {
    P: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    HD: 'bg-amber-50 text-amber-800 border-amber-200',
    A: 'bg-red-50 text-red-800 border-red-200',
    WO: 'bg-slate-100 text-slate-600 border-slate-200'
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20 font-sans">
      {/* Toolbar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/90 shadow-xs space-y-4">
        <div>
          <Link
            href="/admin/guards"
            className="text-xs font-mono font-bold text-slate-400 hover:text-red-700 inline-flex items-center gap-1 transition"
          >
            <ArrowLeft size={13} />
            <span>Back to Guard Directory</span>
          </Link>
          <h1 className="text-xl font-black uppercase text-slate-900 tracking-tight mt-1">
            Monthly Salary Slip &amp; Audit Records
          </h1>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
          <select
            value={selectedGuardId}
            onChange={(e) => updateQuery({ guardId: e.target.value })}
            className="h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-red-700 cursor-pointer"
          >
            {selectedGuardId && !guardOptions.some((g) => g.id === selectedGuardId) && (
              <option value={selectedGuardId}>{selectedGuardId}</option>
            )}
            {guardOptions.map((g) => (
              <option key={g.id} value={g.id}>
                {g.full_name} ({g.id})
              </option>
            ))}
          </select>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && updateQuery({ month: e.target.value })}
            className="h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800 outline-none focus:border-red-700 cursor-pointer"
          />

          <button
            type="button"
            onClick={handlePrintProfessionalSlip}
            disabled={!guard || loading}
            className="h-10 px-4 bg-red-700 hover:bg-red-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
          >
            <Printer size={14} className="text-amber-300" />
            <span>Print Slip (A4)</span>
          </button>
        </div>
      </div>

      {/* States */}
      {loading && (
        <div className="py-24 flex flex-col items-center justify-center gap-2 font-mono">
          <Loader2 className="animate-spin text-red-700" size={24} />
          <span className="text-xs font-bold text-slate-400">Loading salary data…</span>
        </div>
      )}

      {!loading && loadError && (
        <div className="p-5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {!loading && !loadError && !guard && (
        <div className="p-10 text-center bg-white rounded-3xl border border-dashed border-slate-300">
          <p className="text-sm font-bold text-slate-700">No guard found for ID “{selectedGuardId || '—'}”.</p>
          <p className="text-xs text-slate-500 mt-1">Choose a guard from the list above.</p>
        </div>
      )}

      {!loading && guard && (
        <>
          {/* Data warnings */}
          {(!hasSalary || metrics.unmarkedDays > 0 || metrics.carryForward > 0) && (
            <div className="space-y-2">
              {!hasSalary && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>Monthly salary is not set for this guard, so wages show as ₹0. Update the guard profile.</span>
                </div>
              )}
              {metrics.unmarkedDays > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>
                    {metrics.unmarkedDays} day(s) in this month have no attendance record. Only recorded duties are paid.
                  </span>
                </div>
              )}
              {metrics.carryForward > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>
                    Advances exceed earnings by {inr(metrics.carryForward)}. Net payable is ₹0 and this amount carries forward.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ------------------------------ Slip card ------------------------------ */}
          <div className="bg-white rounded-3xl border border-slate-300 shadow-sm overflow-hidden text-slate-900">
            <div className="h-1.5 bg-red-700" />
            <div className="p-6 sm:p-8 space-y-6">
              {/* Letterhead */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-2 border-slate-900">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0">
                    <img
                      src={company.logo}
                      alt="Logo"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-slate-950 leading-tight">
                      {company.company_name}
                    </h2>
                    <p className="text-[10.5px] font-mono font-bold text-red-700 uppercase tracking-wider mt-0.5">
                      PSARA MP Licensed: {company.psara_license}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      {company.address} &bull; {company.contact_no}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right font-mono shrink-0">
                  <span className="inline-block px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-800 text-[9px] font-black tracking-wider">
                    CONFIDENTIAL
                  </span>
                  <span className="text-[10px] uppercase text-slate-400 block font-bold mt-2">Slip No.</span>
                  <span className="font-bold text-slate-900 text-xs break-all">{slipRef}</span>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-black uppercase tracking-wide text-red-800">Monthly Wage Slip</h3>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-lg">
                  <Calendar size={13} />
                  {metrics.monthName} {metrics.yearStr}
                </span>
              </div>

              {/* Employee info */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200 font-mono text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Employee</span>
                  <span className="font-bold text-slate-900 text-sm block">{guard.full_name}</span>
                  <span className="text-[10px] text-slate-500">UID: {guard.id}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Designation</span>
                  <span className="font-bold text-slate-800 block">{(guard.role || '').replace('_', ' ')}</span>
                  <span className="text-[10px] text-slate-500">S/O {guard.father_name || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Deployed Post</span>
                  <span className="font-bold text-slate-800 block truncate">{guard.assigned_unit || 'General Reserve'}</span>
                  <span className="text-[10px] text-slate-500">Mobile: {guard.mobile}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Payment</span>
                  <span className="font-bold text-slate-800 block truncate">{guard.bank_name || 'Cash'}</span>
                  <span className="text-[10px] text-slate-500">
                    {guard.account_no
                      ? `A/C ${maskAccount(guard.account_no)}${guard.ifsc_code ? ` • ${guard.ifsc_code}` : ''}`
                      : 'Cash disbursement'}
                  </span>
                </div>
              </div>

              {/* Attendance summary */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono text-center">
                  {[
                    { label: 'Present', value: metrics.fullDays, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
                    { label: 'Half Day', value: metrics.halfDays, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
                    { label: 'Absent', value: metrics.absentDays, cls: 'bg-red-50 border-red-200 text-red-900' },
                    { label: 'Weekly Off', value: metrics.weeklyOffs, cls: 'bg-slate-50 border-slate-200 text-slate-800' },
                    { label: 'Overtime', value: `${metrics.totalOt}h`, cls: 'bg-blue-50 border-blue-200 text-blue-900' },
                    { label: 'Payable Days', value: metrics.presentDays, cls: 'bg-slate-900 border-slate-900 text-white' }
                  ].map((k) => (
                    <div key={k.label} className={`rounded-xl border py-2 ${k.cls}`}>
                      <span className="block text-lg font-black leading-none">{k.value}</span>
                      <span className="block text-[9.5px] font-bold uppercase mt-1 opacity-80">{k.label}</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
                  {calendarCells.map((c) => (
                    <div
                      key={c.key}
                      title={
                        c.rows.length
                          ? c.rows.map((r) => `${STATUS_LABEL[r.status]}${r.shift_type ? ` (${r.shift_type})` : ''}`).join(', ')
                          : 'No record'
                      }
                      className={`rounded-lg border text-center py-1 font-mono ${
                        c.status ? statusStyles[c.status] : 'bg-white text-slate-300 border-dashed border-slate-200'
                      }`}
                    >
                      <span className="block text-[9px] opacity-70 leading-none">{c.day}</span>
                      <span className="block text-[11px] font-black leading-tight">
                        {c.status || '–'}
                        {c.rows.length > 1 ? `×${c.rows.length}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Earnings / Deductions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  <div className="bg-slate-100 p-2.5 font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200 font-mono">
                    A. Earnings
                  </div>
                  <div className="p-4 space-y-3 font-mono">
                    <div className="flex justify-between">
                      <span>Monthly Rate (30 days)</span>
                      <span className="font-bold">{inr(metrics.monthlyGross)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Daily Rate</span>
                      <span>{inr(metrics.dailyBaseRate)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-800 font-bold border-t pt-2">
                      <span>Basic ({metrics.presentDays} days)</span>
                      <span>{inr(metrics.earnedBasic)}</span>
                    </div>
                    <div className="flex justify-between text-blue-800 font-bold">
                      <span>Overtime ({metrics.totalOt}h @ {inr(metrics.hourlyOtRate)})</span>
                      <span>+ {inr(metrics.earnedOt)}</span>
                    </div>
                    <div className="flex justify-between font-black text-slate-950 border-t-2 pt-2 text-sm bg-slate-50 p-2 rounded-xl">
                      <span>Gross Earnings</span>
                      <span>{inr(metrics.grossEarnings)}</span>
                    </div>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  <div className="bg-slate-100 p-2.5 font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200 font-mono">
                    B. Deductions
                  </div>
                  <div className="p-4 space-y-3 font-mono">
                    <div className="flex justify-between text-slate-600">
                      <span>Cash Advances Logged</span>
                      <span>{advances.length}</span>
                    </div>
                    <div className="flex justify-between text-red-700 font-bold border-t pt-2">
                      <span>Advances Deducted</span>
                      <span>- {inr(metrics.totalAdvances)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Uniform / Security Deposit</span>
                      <span>{inr(0)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>EPF / ESIC (if applicable)</span>
                      <span>{inr(0)}</span>
                    </div>
                    <div className="flex justify-between font-black text-slate-950 border-t-2 pt-2 text-sm bg-slate-50 p-2 rounded-xl">
                      <span>Total Deductions</span>
                      <span className="text-red-700">{inr(metrics.totalAdvances)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Net payable */}
              <div className="rounded-2xl bg-slate-950 text-white p-5 font-mono space-y-1">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">
                    Net Payable
                  </span>
                  <span className="text-3xl font-black text-amber-400 tabular-nums">{inr(metrics.netPayable)}</span>
                </div>
                <p className="text-[11px] text-slate-300">{amountInWords(metrics.netPayable)}</p>
              </div>

              {/* Advance ledger */}
              <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 font-mono">Advance Ledger</h4>
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-xs font-mono">
                    <thead className="bg-slate-100 text-slate-700 text-[10px] uppercase">
                      <tr>
                        <th className="text-left p-2.5">Date</th>
                        <th className="text-left p-2.5">Purpose</th>
                        <th className="text-left p-2.5">Mode</th>
                        <th className="text-right p-2.5">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {advances.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-3 text-center text-slate-400">
                            No advances recorded in this period
                          </td>
                        </tr>
                      ) : (
                        advances.map((a) => (
                          <tr key={a.id} className="border-t border-slate-100">
                            <td className="p-2.5">{formatDate(a.advance_date)}</td>
                            <td className="p-2.5">{a.reason || 'Field Cash Advance'}</td>
                            <td className="p-2.5">{a.payment_mode}</td>
                            <td className="p-2.5 text-right font-bold">{inr(Number(a.amount) || 0)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Signatures */}
              <div className="pt-6 flex flex-col sm:flex-row justify-between items-end gap-8 border-t border-slate-200 text-center font-mono">
                <div className="w-full sm:w-56">
                  <div className="h-12 border-b border-slate-800" />
                  <span className="text-[10.5px] font-bold text-slate-900 block mt-1">Employee Signature / Thumb</span>
                  <span className="text-[9px] text-slate-400">Received the above amount in full</span>
                </div>

                <div className="w-full sm:w-64">
                  <div className="h-12 flex items-end justify-center mb-1">
                    {company.seal_image ? (
                      <img src={company.seal_image} alt="Official Seal" className="h-16 w-auto object-contain pointer-events-none" />
                    ) : (
                      <span className="text-[9px] text-slate-400 uppercase">[ Official Seal &amp; Stamp ]</span>
                    )}
                  </div>
                  <div className="border-t-2 border-slate-800 pt-1 font-black text-[10.5px] uppercase text-slate-950">
                    {company.director_name}
                  </div>
                  <span className="text-[9px] font-bold text-red-800 uppercase block">
                    Authorised Signatory &bull; {company.company_name}
                  </span>
                </div>
              </div>

              <p className="text-[10px] text-slate-400 font-mono leading-relaxed">
                Wages = monthly rate ÷ 30 per payable day. Overtime = daily rate ÷ 12 per hour. Half days count as 0.5 day.
                This is a system-generated document, valid with the company seal and signature.
              </p>
            </div>
          </div>

          {/* ------------------------- Audit: turnout photos ------------------------ */}
          <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5 font-mono">
                <Camera size={15} className="text-red-700" />
                <span>Duty &amp; Turnout Verification ({duties.filter((d) => d.turnout_photo_url).length} photos)</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Tap a card with a photo to inspect</span>
            </div>

            {duties.length === 0 ? (
              <p className="text-xs font-mono text-slate-400 italic py-2">No duty records for this month.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {duties.map((d) => {
                  const hasPhoto = !!d.turnout_photo_url;
                  return (
                    <button
                      type="button"
                      key={d.id}
                      disabled={!hasPhoto}
                      onClick={() =>
                        d.turnout_photo_url &&
                        setPreviewPhoto({ url: d.turnout_photo_url, date: d.duty_date, unit: d.unit_name })
                      }
                      className={`p-2 rounded-xl border text-left text-xs font-mono transition flex flex-col ${
                        hasPhoto
                          ? 'bg-slate-50 border-slate-300 hover:border-red-600 cursor-pointer'
                          : 'bg-white border-dashed border-slate-200 text-slate-400 cursor-default'
                      }`}
                    >
                      <div className="flex justify-between items-center text-[10px] font-bold">
                        <span>{formatDate(d.duty_date).slice(0, 5)}</span>
                        <span
                          className={
                            d.status === 'P'
                              ? 'text-emerald-700'
                              : d.status === 'HD'
                              ? 'text-amber-700'
                              : d.status === 'A'
                              ? 'text-red-700'
                              : 'text-slate-500'
                          }
                        >
                          {d.status}
                          {d.ot_hours > 0 ? ` +${d.ot_hours}h` : ''}
                        </span>
                      </div>
                      <div className="my-2 h-10 rounded-lg overflow-hidden bg-slate-200 flex items-center justify-center text-[9px]">
                        {hasPhoto ? (
                          <img src={d.turnout_photo_url as string} alt="Turnout" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-slate-400">No photo</span>
                        )}
                      </div>
                      <span className="text-[8.5px] text-slate-500 truncate block">
                        {d.shift_type ? `${d.shift_type} • ` : ''}
                        {d.unit_name || 'Site Post'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* ------------------------- Audit: advance videos ------------------------ */}
          <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5 font-mono">
                <Video size={15} className="text-red-700" />
                <span>Advance Video Statements ({advances.length})</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Tap to play guard acknowledgement</span>
            </div>

            {advances.length === 0 ? (
              <p className="text-xs font-mono text-slate-400 italic py-2">
                No cash advances recorded for this guard in this period.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {advances.map((adv) => (
                  <button
                    type="button"
                    key={adv.id}
                    disabled={!adv.proof_video_url}
                    onClick={() =>
                      adv.proof_video_url &&
                      setPreviewVideo({
                        url: adv.proof_video_url,
                        date: adv.advance_date,
                        amount: Number(adv.amount) || 0,
                        reason: adv.reason || 'Field Cash Advance'
                      })
                    }
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between gap-3 ${
                      adv.proof_video_url
                        ? 'bg-amber-50/50 border-amber-300 hover:border-red-600 cursor-pointer'
                        : 'bg-white border-slate-200 cursor-default'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-slate-900">
                        <IndianRupee size={12} className="text-red-700" />
                        <span>{(Number(adv.amount) || 0).toLocaleString('en-IN')} Advance</span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                        {formatDate(adv.advance_date)} &bull; {adv.reason || 'Emergency Advance'}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {adv.proof_video_url ? (
                        <span className="p-2 rounded-xl bg-amber-200 text-amber-900 flex items-center gap-1 text-[10px] font-bold font-mono">
                          <Play size={12} className="fill-amber-900" />
                          <span>Play</span>
                        </span>
                      ) : (
                        <span className="text-[9px] font-mono text-slate-400">No video</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Photo modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-2 border-b">
              <div>
                <h3 className="text-xs font-black uppercase text-slate-900 font-mono">
                  Turnout Verification &bull; {formatDate(previewPhoto.date)}
                </h3>
                <p className="text-[10px] text-slate-500 font-mono">{previewPhoto.unit}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-black max-h-[70vh] flex items-center justify-center">
              <img src={previewPhoto.url} alt="Turnout inspection" className="max-h-[70vh] w-auto object-contain" />
            </div>

            <div className="flex justify-end pt-1">
              <a
                href={previewPhoto.url}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-mono font-bold flex items-center gap-1.5"
              >
                <Download size={13} /> Open original
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Video modal */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewVideo(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-2 border-b">
              <div>
                <h3 className="text-xs font-black uppercase text-slate-900 font-mono">
                  Advance Video Proof: {inr(previewVideo.amount)}
                </h3>
                <p className="text-[10px] text-slate-500 font-mono">
                  Recorded: {formatDate(previewVideo.date)} &bull; {previewVideo.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              <video src={previewVideo.url} controls autoPlay playsInline className="w-full h-full object-contain" />
            </div>

            <p className="text-[10px] text-slate-400 font-mono text-center flex items-center justify-center gap-1">
              <ShieldCheck size={11} />
              Guard acknowledgement recorded via the field mobile portal.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
