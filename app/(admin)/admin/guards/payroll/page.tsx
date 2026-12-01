'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Building2,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Loader2,
  Printer,
  Search,
  ShieldCheck,
  Users
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';

/* -------------------------------------------------------------------------- */
/*  Config                                                                     */
/* -------------------------------------------------------------------------- */

// Keep identical to the salary-slip page: weekly offs are NOT paid as duty days.
// Flip to true only if company policy pays weekly offs (then change the slip page too).
const WEEKLY_OFF_IS_PAID = false;

// Supabase returns max 1000 rows per request; we page through to avoid silent truncation.
const PAGE_SIZE = 1000;

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

interface GuardProfile {
  id: string;
  full_name: string;
  father_name: string | null;
  mobile: string;
  role: string;
  assigned_unit: string | null;
  monthly_salary: number;
  bank_name: string | null;
  account_no: string | null;
  ifsc_code: string | null;
  status: string;
}

interface DutyRow {
  guard_id: string;
  status: 'P' | 'HD' | 'A' | 'WO';
  ot_hours: number;
}

interface AdvanceRow {
  guard_id: string;
  amount: number;
}

interface PayrollRow {
  guard: GuardProfile;
  monthlySalary: number;
  dutyDays: number;
  otHours: number;
  dailyRate: number;
  hourlyOtRate: number;
  earnedBasic: number;
  earnedOt: number;
  grossEarned: number;
  totalAdvance: number;
  netPayable: number;
  carryForward: number;
  paymentMode: 'BANK' | 'CASH';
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

// CSV cell: quote, escape quotes, and neutralise spreadsheet formula injection.
const csvCell = (value: unknown): string => {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

// Previous calendar month as YYYY-MM (safe on the 29th-31st).
const previousMonthString = () => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Fetch every row of a query, 1000 at a time.
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                       */
/* -------------------------------------------------------------------------- */

export default function BulkPayrollRegisterPage() {
  const supabase = useMemo(() => getSupabase(), []);

  // Empty on server and first client render (avoids hydration mismatch);
  // set to the previous month right after mount.
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedUnit, setSelectedUnit] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [guards, setGuards] = useState<GuardProfile[]>([]);
  const [duties, setDuties] = useState<DutyRow[]>([]);
  const [advances, setAdvances] = useState<AdvanceRow[]>([]);

  // Company branding for print
  const [company, setCompany] = useState({
    name: 'VIDHYA SECURITY FORCE & HOUSEKEEPING SERVICES',
    address: '012 EWS Apartment A Block Treasure Town Indore, MP',
    contact: '+91 9826259020',
    psara: 'PSA/L/74/MP/2023/FEB/3/425',
    logo: '/assets/img/logo/logo.png',
    seal: '',
    director: 'Anil Dhariwal'
  });

  useEffect(() => {
    setSelectedMonth(previousMonthString());
  }, []);

  useEffect(() => {
    if (!selectedMonth) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [yearStr, monthStr] = selectedMonth.split('-');
        const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
        const startDate = `${selectedMonth}-01`;
        const endDate = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;

        const [settingsRes, guardRows, dutyRows, advanceRows] = await Promise.all([
          supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
          fetchAll<GuardProfile>((from, to) =>
            supabase
              .from('guards')
              .select('*')
              .order('full_name', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to)
          ),
          fetchAll<DutyRow>((from, to) =>
            supabase
              .from('guard_daily_duties')
              .select('guard_id, status, ot_hours')
              .gte('duty_date', startDate)
              .lte('duty_date', endDate)
              .order('id', { ascending: true })
              .range(from, to)
          ),
          fetchAll<AdvanceRow>((from, to) =>
            supabase
              .from('guard_advances')
              .select('guard_id, amount')
              .gte('advance_date', startDate)
              .lte('advance_date', endDate)
              .order('id', { ascending: true })
              .range(from, to)
          )
        ]);

        if (cancelled) return;

        if (settingsRes.data) {
          const s: any = settingsRes.data;
          setCompany((prev) => ({
            ...prev,
            name: s.company_name || prev.name,
            address: s.address || prev.address,
            contact: s.contact_no || s.phone || prev.contact,
            psara: s.psara_license || prev.psara,
            logo: s.logo || prev.logo,
            seal: s.seal_image || prev.seal,
            director: s.director_name || prev.director
          }));
        }

        setGuards(guardRows);
        setDuties(dutyRows);
        setAdvances(advanceRows);
      } catch (err: any) {
        if (cancelled) return;
        console.error('Error loading payroll data:', err);
        setLoadError(err?.message || 'Could not load payroll data.');
        setGuards([]);
        setDuties([]);
        setAdvances([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, selectedMonth]);

  /* ------------------------------ Calculations ----------------------------- */

  const payrollRows: PayrollRow[] = useMemo(() => {
    const dutyAgg = new Map<string, { days: number; ot: number }>();
    duties.forEach((d) => {
      const a = dutyAgg.get(d.guard_id) || { days: 0, ot: 0 };
      if (d.status === 'P') a.days += 1;
      else if (d.status === 'HD') a.days += 0.5;
      else if (d.status === 'WO' && WEEKLY_OFF_IS_PAID) a.days += 1;
      a.ot += Number(d.ot_hours) || 0;
      dutyAgg.set(d.guard_id, a);
    });

    const advAgg = new Map<string, number>();
    advances.forEach((a) => {
      advAgg.set(a.guard_id, (advAgg.get(a.guard_id) || 0) + (Number(a.amount) || 0));
    });

    return guards
      .filter((g) => g.status !== 'TERMINATED' || dutyAgg.has(g.id) || advAgg.has(g.id))
      .map((guard) => {
        const agg = dutyAgg.get(guard.id) || { days: 0, ot: 0 };
        const dutyDays = agg.days;
        const otHours = agg.ot;
        const totalAdvance = advAgg.get(guard.id) || 0;

        const monthlySalary = Number(guard.monthly_salary) || 0;
        const dailyRate = Math.round(monthlySalary / 30);
        const hourlyOtRate = Math.round(dailyRate / 12);

        const earnedBasic = Math.round(dutyDays * dailyRate);
        const earnedOt = Math.round(otHours * hourlyOtRate);
        const grossEarned = earnedBasic + earnedOt;
        const netPayable = Math.max(0, grossEarned - totalAdvance);
        const carryForward = Math.max(0, totalAdvance - grossEarned);

        const paymentMode: 'BANK' | 'CASH' =
          guard.account_no && guard.ifsc_code && guard.account_no.trim().length > 4 ? 'BANK' : 'CASH';

        return {
          guard,
          monthlySalary,
          dutyDays,
          otHours,
          dailyRate,
          hourlyOtRate,
          earnedBasic,
          earnedOt,
          grossEarned,
          totalAdvance,
          netPayable,
          carryForward,
          paymentMode
        };
      });
  }, [guards, duties, advances]);

  const allUnits = useMemo(() => {
    const set = new Set<string>();
    guards.forEach((g) => {
      if (g.assigned_unit?.trim()) set.add(g.assigned_unit.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [guards]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return payrollRows.filter((r) => {
      const matchSearch =
        r.guard.full_name.toLowerCase().includes(q) ||
        r.guard.id.toLowerCase().includes(q) ||
        (r.guard.mobile || '').includes(searchQuery);

      const unit = r.guard.assigned_unit?.trim().toUpperCase() || '';
      const matchUnit =
        selectedUnit === 'ALL' ||
        (selectedUnit === 'UNASSIGNED' ? !unit : unit === selectedUnit.trim().toUpperCase());

      return matchSearch && matchUnit;
    });
  }, [payrollRows, searchQuery, selectedUnit]);

  const summaryMetrics = useMemo(() => {
    const totalGuards = filteredRows.length;
    const totalGross = filteredRows.reduce((acc, r) => acc + r.grossEarned, 0);
    const totalAdvances = filteredRows.reduce((acc, r) => acc + r.totalAdvance, 0);
    const totalNet = filteredRows.reduce((acc, r) => acc + r.netPayable, 0);
    const totalDuties = filteredRows.reduce((acc, r) => acc + r.dutyDays, 0);
    const totalOt = filteredRows.reduce((acc, r) => acc + r.otHours, 0);
    const bankDisbursements = filteredRows.filter((r) => r.paymentMode === 'BANK').length;
    const cashDisbursements = filteredRows.filter((r) => r.paymentMode === 'CASH').length;
    const missingSalary = filteredRows.filter((r) => r.monthlySalary <= 0 && r.dutyDays > 0).length;

    return {
      totalGuards,
      totalGross,
      totalAdvances,
      totalNet,
      totalDuties,
      totalOt,
      bankDisbursements,
      cashDisbursements,
      missingSalary
    };
  }, [filteredRows]);

  const [yearStr, monthStr] = selectedMonth ? selectedMonth.split('-') : ['', ''];
  const monthName = MONTH_NAMES[parseInt(monthStr, 10) - 1] || selectedMonth;

  /* --------------------------------- Export -------------------------------- */

  const handleExportBankCsv = () => {
    const bankRows = filteredRows.filter((r) => r.paymentMode === 'BANK' && r.netPayable > 0);
    if (bankRows.length === 0) {
      alert('No bank-payable records with positive amounts found in this selection.');
      return;
    }

    const headers = [
      'Beneficiary Name',
      'Account Number',
      'IFSC Code',
      'Amount',
      'Remark / Narration',
      'Employee ID',
      'Bank Name'
    ];

    const lines = bankRows.map((r) =>
      [
        csvCell(r.guard.full_name),
        csvCell((r.guard.account_no || '').replace(/\s+/g, '')),
        csvCell((r.guard.ifsc_code || '').toUpperCase().trim()),
        r.netPayable,
        csvCell(`VSF Salary ${monthName} ${yearStr}`),
        csvCell(r.guard.id),
        csvCell(r.guard.bank_name || 'Bank')
      ].join(',')
    );

    const content = [headers.join(','), ...lines].join('\r\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const safeUnit = selectedUnit.replace(/[^\w-]+/g, '_');

    const link = document.createElement('a');
    link.href = url;
    link.download = `VSF_Bank_Payout_${selectedMonth}_${safeUnit}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* --------------------------------- Print --------------------------------- */

  const handlePrintFullRegister = () => {
    const printWin = window.open('', '_blank', 'width=1100,height=900');
    if (!printWin) {
      alert('Please allow popups to generate the payroll docket.');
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

    const rowsHtml = filteredRows
      .map(
        (r, idx) => `
  <tr>
    <td style="text-align: center; font-weight: bold;">${idx + 1}</td>
    <td>
      <strong>${esc(r.guard.full_name)}</strong><br/>
      <span style="font-size: 8.5px; color: #475569;">${esc(r.guard.id)} &bull; ${esc((r.guard.role || '').replace(/_/g, ' '))}</span>
    </td>
    <td>${esc(r.guard.assigned_unit || 'Buffer')}</td>
    <td style="text-align: center;">${r.dutyDays}</td>
    <td style="text-align: center;">${r.otHours}h</td>
    <td style="text-align: right;">${inr(r.monthlySalary)}</td>
    <td style="text-align: right; color: #166534; font-weight: bold;">${inr(r.grossEarned)}</td>
    <td style="text-align: right; color: #991b1b; font-weight: bold;">-${inr(r.totalAdvance)}</td>
    <td style="text-align: right; font-weight: 900; background: #f8fafc;">${inr(r.netPayable)}${
      r.carryForward > 0
        ? `<br/><span style="font-size: 8px; color: #991b1b;">c/f ${inr(r.carryForward)}</span>`
        : ''
    }</td>
    <td style="font-size: 8.5px;">
      ${
        r.paymentMode === 'BANK'
          ? `A/C: ${esc(r.guard.account_no)}<br/>IFSC: ${esc(r.guard.ifsc_code)}`
          : '<strong>CASH DISBURSEMENT</strong>'
      }
    </td>
    <td style="height: 32px; border-bottom: 1px solid #cbd5e1;"></td>
  </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Master Payroll Register - ${esc(monthName)} ${esc(yearStr)}</title>
    <style>
      @page { size: A4 landscape; margin: 8mm 10mm; }
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #ffffff; font-size: 10px; line-height: 1.35; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .header-table { width: 100%; border-collapse: collapse; border-bottom: 2px solid #0f172a; margin-bottom: 10px; }
      .title-corp { font-size: 18px; font-weight: 900; text-transform: uppercase; margin: 0; }
      .meta-strip { display: flex; justify-content: space-between; font-weight: bold; font-family: monospace; font-size: 11px; margin-bottom: 10px; background: #f1f5f9; padding: 6px 10px; border-radius: 4px; }
      table.payroll-table { width: 100%; border-collapse: collapse; }
      table.payroll-table th { background: #0f172a; color: #ffffff; border: 1px solid #0f172a; padding: 5px 6px; font-size: 8.5px; text-transform: uppercase; font-family: monospace; }
      table.payroll-table td { border: 1px solid #cbd5e1; padding: 5px 6px; font-family: monospace; }
      table.payroll-table tr { page-break-inside: avoid; }
      table.payroll-table thead { display: table-header-group; }
      .footer-sign { margin-top: 25px; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid; }
      .sign-box { width: 220px; text-align: center; }
      .seal-img { max-height: 50px; max-width: 110px; object-fit: contain; margin-bottom: -10px; }
    </style>
  </head>
  <body>
    <table class="header-table">
      <tr>
        <td style="width: 60px;">
          <img src="${esc(absUrl(company.logo))}" style="width: 50px; height: 50px; object-fit: contain;" onerror="this.style.display='none'"/>
        </td>
        <td style="padding-left: 10px;">
          <h1 class="title-corp">${esc(company.name)}</h1>
          <div style="font-size: 9px; font-weight: bold; color: #991b1b; font-family: monospace;">
            PSARA MP LICENSED: ${esc(company.psara)} &bull; ${esc(company.address)} &bull; PH: ${esc(company.contact)}
          </div>
        </td>
        <td style="text-align: right; font-family: monospace;">
          <div style="font-size: 12px; font-weight: 900; color: #991b1b;">MONTHLY WAGE REGISTER</div>
          <div style="font-size: 9px; color: #64748b;">A4 MASTER PAYOUT DOCKET</div>
        </td>
      </tr>
    </table>

    <div class="meta-strip">
      <span>PERIOD: ${esc(monthName.toUpperCase())} ${esc(yearStr)}</span>
      <span>FILTER UNIT: ${esc(selectedUnit)}</span>
      <span>TOTAL DISBURSEMENT: ${inr(summaryMetrics.totalNet)} (${filteredRows.length} STAFF)</span>
    </div>

    <table class="payroll-table">
      <thead>
        <tr>
          <th style="width: 25px;">#</th>
          <th style="text-align: left; width: 150px;">Guard Particulars</th>
          <th style="text-align: left;">Assigned Post</th>
          <th style="width: 40px;">Duties</th>
          <th style="width: 40px;">OT</th>
          <th style="text-align: right; width: 65px;">Agreed Wage</th>
          <th style="text-align: right; width: 75px;">Gross Earned</th>
          <th style="text-align: right; width: 70px;">Advances</th>
          <th style="text-align: right; width: 85px;">Net Payable</th>
          <th style="width: 140px; text-align: left;">Bank Transfer Specs</th>
          <th style="width: 90px;">Payee Signature</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background: #f8fafc; font-weight: 900; font-size: 10px;">
          <td colspan="3" style="text-align: right; font-family: sans-serif; text-transform: uppercase;">Grand Totals:</td>
          <td style="text-align: center;">${summaryMetrics.totalDuties}</td>
          <td style="text-align: center;">${summaryMetrics.totalOt}h</td>
          <td style="text-align: right;">-</td>
          <td style="text-align: right; color: #166534;">${inr(summaryMetrics.totalGross)}</td>
          <td style="text-align: right; color: #991b1b;">-${inr(summaryMetrics.totalAdvances)}</td>
          <td style="text-align: right; font-size: 11px; background: #e2e8f0;">${inr(summaryMetrics.totalNet)}</td>
          <td colspan="2"></td>
        </tr>
      </tbody>
    </table>

    <div class="footer-sign">
      <div class="sign-box">
        <div style="height: 35px;"></div>
        <div style="border-top: 1.5px solid #0f172a; padding-top: 3px; font-weight: bold; text-transform: uppercase;">
          Field Inspection Supervisor
        </div>
        <span style="font-size: 8px; color: #64748b;">Turnout &amp; Attendance Check</span>
      </div>

      <div class="sign-box">
        <div style="height: 35px; display: flex; align-items: center; justify-content: center;">
          ${company.seal ? `<img src="${esc(absUrl(company.seal))}" class="seal-img" alt="Seal" />` : ''}
        </div>
        <div style="border-top: 1.5px solid #0f172a; padding-top: 3px; font-weight: 900; text-transform: uppercase;">
          ${esc(company.director)}
        </div>
        <span style="font-size: 8px; font-weight: bold; color: #991b1b; text-transform: uppercase;">
          Managing Director / Paymaster
        </span>
      </div>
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

  const pillClass = (active: boolean) =>
    `px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
      active ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
    }`;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      {/* Top Header */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/guards"
            className="text-xs font-mono font-bold text-slate-400 hover:text-red-700 inline-flex items-center gap-1 transition"
          >
            <ArrowLeft size={13} />
            <span>Staff Directory</span>
          </Link>
          <h1 className="text-xl font-black uppercase text-slate-900 tracking-tight mt-1">
            Bulk Monthly Wage &amp; Payroll Register
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compiled earnings from verified attendance muster rolls, minus on-site cash advances.
          </p>
        </div>

        {/* Month selector & quick actions */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
            <Calendar size={14} className="text-red-700" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="bg-transparent text-xs font-mono font-bold text-slate-900 outline-none cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={handleExportBankCsv}
            disabled={loading || summaryMetrics.bankDisbursements === 0}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title="Download CSV formatted for direct Bank NEFT / Bulk Upload"
          >
            <FileSpreadsheet size={15} className="text-emerald-300" />
            <span>Bank NEFT Sheet</span>
          </button>

          <button
            type="button"
            onClick={handlePrintFullRegister}
            disabled={loading || filteredRows.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer size={15} className="text-amber-300" />
            <span>Print Register (A4)</span>
          </button>
        </div>
      </div>

      {/* Errors & warnings */}
      {!loading && loadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}
      {!loading && !loadError && summaryMetrics.missingSalary > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          <span>
            {summaryMetrics.missingSalary} guard(s) have duties but no monthly salary set, so their wages show as ₹0.
            Update their profiles.
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Total On-Payroll</span>
            <Users size={16} className="text-slate-700" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{summaryMetrics.totalGuards}</p>
          <span className="text-[10.5px] text-slate-500 font-medium block">Guards evaluated</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Gross Wages Earned</span>
            <IndianRupee size={15} className="text-emerald-700" />
          </div>
          <p className="text-2xl font-black font-mono text-emerald-800">{inr(summaryMetrics.totalGross)}</p>
          <span className="text-[10.5px] text-emerald-700 font-medium block">Basic + verified overtime</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Advance Deductions</span>
            <IndianRupee size={15} className="text-red-700" />
          </div>
          <p className="text-2xl font-black font-mono text-red-800">-{inr(summaryMetrics.totalAdvances)}</p>
          <span className="text-[10.5px] text-red-700 font-medium block">Total on-site cash deducted</span>
        </div>

        <div className="bg-slate-950 text-white rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Net Payable Liability</span>
            <IndianRupee size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black font-mono text-amber-400">{inr(summaryMetrics.totalNet)}</p>
          <span className="text-[10px] text-slate-400 font-mono block">
            {summaryMetrics.bankDisbursements} Bank &bull; {summaryMetrics.cashDisbursements} Cash
          </span>
        </div>
      </div>

      {/* Search & unit filter */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              placeholder="Search personnel by name, UID, mobile..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:border-red-700"
            />
          </div>

          <div className="flex items-center gap-2 text-xs font-mono flex-wrap">
            <span className="text-slate-400 font-bold uppercase text-[10px]">Payment Channels:</span>
            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-bold border border-blue-200 flex items-center gap-1">
              <CreditCard size={12} /> {summaryMetrics.bankDisbursements} NEFT / Bank
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold border border-amber-200 flex items-center gap-1">
              <Banknote size={12} /> {summaryMetrics.cashDisbursements} Cash Handover
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto text-xs pb-1">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-400 shrink-0 mr-1 flex items-center gap-1">
            <Building2 size={12} /> Filter Post:
          </span>
          <button type="button" onClick={() => setSelectedUnit('ALL')} className={pillClass(selectedUnit === 'ALL')}>
            All Deployments ({payrollRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedUnit('UNASSIGNED')}
            className={pillClass(selectedUnit === 'UNASSIGNED')}
          >
            Buffer / Reserve
          </button>
          {allUnits.map((u) => (
            <button key={u} type="button" onClick={() => setSelectedUnit(u)} className={pillClass(selectedUnit === u)}>
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Register table */}
      <div className="bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-24 text-center flex flex-col items-center justify-center gap-2 font-mono">
            <Loader2 className="h-8 w-8 text-red-700 animate-spin" />
            <span className="text-xs font-bold text-slate-400 uppercase">
              Compiling monthly duties and cash advance debits...
            </span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-16 text-center space-y-2">
            <ShieldCheck size={36} className="text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800 uppercase">No Staff Registered on this View</h3>
            <p className="text-xs text-slate-400">Try changing the unit filter or search keyword.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 w-10 text-center">#</th>
                  <th className="py-3 px-4 min-w-[170px]">Guard Particulars</th>
                  <th className="py-3 px-4">Post Unit</th>
                  <th className="py-3 px-3 text-center">Duties</th>
                  <th className="py-3 px-3 text-center">OT Hrs</th>
                  <th className="py-3 px-4 text-right">Gross Earned</th>
                  <th className="py-3 px-4 text-right">Advances</th>
                  <th className="py-3 px-4 text-right">Net Payable</th>
                  <th className="py-3 px-4">Disbursement Mode</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredRows.map((r, idx) => (
                  <tr key={r.guard.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 block">{r.guard.full_name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {r.guard.id} &bull; {(r.guard.role || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block truncate max-w-[130px]">
                        {r.guard.assigned_unit || 'Buffer'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{r.guard.mobile}</span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">{r.dutyDays}</td>
                    <td className="py-3 px-3 text-center font-mono text-blue-800 font-bold">
                      {r.otHours > 0 ? `+${r.otHours}h` : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-800">{inr(r.grossEarned)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-red-700">
                      {r.totalAdvance > 0 ? `-${inr(r.totalAdvance)}` : '₹0'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-slate-950 text-sm bg-slate-50/50">
                      {inr(r.netPayable)}
                      {r.carryForward > 0 && (
                        <span className="block text-[9.5px] font-bold text-red-700">
                          Carry fwd {inr(r.carryForward)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[10.5px]">
                      {r.paymentMode === 'BANK' ? (
                        <div>
                          <span className="text-blue-800 font-bold flex items-center gap-1">
                            <CreditCard size={11} /> Bank NEFT
                          </span>
                          <span className="text-slate-400 block text-[9.5px]">
                            {r.guard.bank_name || 'Bank'} &bull; ..{r.guard.account_no?.slice(-4)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-amber-800 font-bold flex items-center gap-1">
                          <Banknote size={11} /> Cash Direct
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <Link
                        href={`/admin/guards/salary-slip?guardId=${encodeURIComponent(r.guard.id)}&month=${selectedMonth}`}
                        className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold inline-flex items-center gap-1 transition"
                        title="View Individual Salary Slip & Audit Evidence"
                      >
                        <FileText size={12} />
                        <span>Slip &amp; Proofs</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
