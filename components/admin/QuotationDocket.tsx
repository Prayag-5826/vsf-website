'use client';

import React, { useLayoutEffect, useRef } from 'react';
import { ShiftType } from '@/lib/billingMath';

/** Page numbers are dynamic: 1 = cover, then one or more rate-sheet pages, then terms, scope and acceptance. */
export type PageNo = number;

export interface DocketCompanyInfo {
  companyName: string;
  address: string;
  contactNo: string;
  /** Optional 24/7 helpline shown in the footer. If omitted, DEFAULT_HELPLINE is used. */
  helpline?: string;
  email: string;
  /** Optional. If omitted, it is derived from the e-mail domain (contact@x.in -> x.in). */
  website?: string;
  directorName: string;
  logo: string;
  sealImage?: string;
  psaraLicense: string;
  labourRegNo: string;
  epfCode: string;
  esicRegNo: string;
  gstNumber: string;
  ptLicenseNo: string;
  panNumber: string;
}

export interface FlatSubOptions {
  addReliever?: boolean;
  addServiceCharge?: boolean;
  addEpf?: boolean;
  addEsic?: boolean;
  addUniform?: boolean;
}

/** Optional wage components that the admin can tick on or off while building a quotation. */
export interface OptionalWageOptions {
  addBonus?: boolean;
  addNationalHoliday?: boolean;
}

/** Per-quotation wording the admin can edit on screen (saved with the proposal). */
export interface DocketOptions {
  headerTitle: string;
  skillCategory: string;
  show26Days: boolean;
  gstRateTerm: string;
  gstSecurity: string;
  gstOther: string;
  extraTerms: string;
}

export const DEFAULT_DOCKET_OPTIONS: DocketOptions = {
  headerTitle: '',
  skillCategory: '',
  show26Days: false,
  gstRateTerm:
    'Goods & Services Tax (GST): Security guarding and supervision services supplied to a registered corporate entity are governed by Reverse Charge Mechanism (RCM) under Notification No. 29/2018-CT(R), wherein 18% GST shall be deposited directly by the Client. Housekeeping services shall be billed separately with 18% GST charged on the Agency’s tax invoice.',
  gstSecurity:
    'Security Services: For corporate or registered entities, GST @ 18% on security guarding and supervision services shall be governed under Reverse Charge Mechanism (RCM) in accordance with Notification No. 29/2018-CT(R) read with Section 9(3) of the CGST Act, and deposited directly by the Client.',
  gstOther:
    'Housekeeping & Other Services / Unregistered Clients: GST @ 18% on housekeeping services (for all clients) and on security services supplied to unregistered entities, trusts, societies, or individuals shall be charged on the Agency’s tax invoice and discharged directly by the Agency.',
  extraTerms: '',
};

export interface QuotationDocketProps {
  options?: DocketOptions;
  pageNo: PageNo;
  mode?: 'screen' | 'print';
  company: DocketCompanyInfo;
  clientName: string;
  clientAddress: string;
  docRef: string;
  docDate: string;
  proposalSubject: string;
  validityDays: number;
  paymentTermsDays: number;
  billingModel: 'COMPLIANCE' | 'FLAT';
  activeChosenServices: any[];
  totalMonthlyBilling: number;
  effectiveMarginPercent: number;
  isApproved: boolean;
  statutoryRates?: {
    overtime: number;
    reliever: number;
    epf: number;
    esic: number;
  };
  flatSubOptions?: FlatSubOptions;
  /** Small sub-heading shown under "Schedule of Rates" (wage notification period). */
  wageBasisNote?: string;
}

/** Optional components, as a percentage of Basic minimum wages (same figures as the approved PDF). */
export const BONUS_PERCENT = 8.33;
export const NATIONAL_HOLIDAY_PERCENT = 2.56;

/** Max role columns on one Schedule-of-Rates page; more roles continue on the next page. */
export const MAX_RATE_COLUMNS = 4;
const DEFAULT_HELPLINE = '+91 9826259020';

/**
 * Page body that never pushes the footer off the sheet.
 * The body takes the space left between header and footer (flex-1, min-h-0). If the
 * content is taller than that space it is scaled down just enough to fit (min 60%),
 * so the footer always stays inside the A4 page - on screen, in print and in PDF.
 */
function FitBody({ className = '', children }: { className?: string; children: React.ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const fit = () => {
      inner.style.transform = '';
      inner.style.width = '';
      const cs = window.getComputedStyle(outer);
      const avail = outer.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const need = inner.offsetHeight;
      if (avail > 0 && need > avail) {
        const scale = Math.max(0.6, avail / need);
        inner.style.transformOrigin = 'top left';
        inner.style.width = `${100 / scale}%`;
        inner.style.transform = `scale(${scale})`;
      }
    };

    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(outer);
    window.addEventListener('beforeprint', fit);
    window.addEventListener('load', fit);
    (document as any).fonts?.ready?.then(fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('beforeprint', fit);
      window.removeEventListener('load', fit);
    };
  });

  return (
    <div ref={outerRef} className="min-h-0 flex-1 overflow-hidden px-[56px] pb-5 pt-6">
      <div ref={innerRef} className={className}>
        {children}
      </div>
    </div>
  );
}

/**
 * Typeface of the whole docket. Change it here and every page follows.
 * (Same Helvetica / Arial family as the approved PDF; Noto Sans Devanagari is
 * only used for the Hindi tagline.)
 */
const DOCKET_FONT =
  '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", "Noto Sans Devanagari", sans-serif';

/**
 * When true, the "Scope of services" page only lists the blocks that match the
 * services selected in the proposal (e.g. no armed-escort / housekeeping block
 * on a pure Security Guard quotation). Set to false to always print all four.
 */
const FILTER_SCOPE_BY_SERVICE = true;

// Defaults live in ONE place so every table, total and note on the docket agrees
const DEFAULT_BASIC = 15000;
const DEFAULT_MARGIN_PERCENT = 8;
const WAGE_BASIS_NOTE = 'As per Madhya Pradesh Government minimum wages, effective from 01/10/2026 – 31/03/2027';

const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

type BreakdownRow = {
  label: string;
  value: (l: LineCalc) => number;
  /** Sub-total rows: bold, tinted, and not numbered. */
  emphasis?: boolean;
};

const LOGO_FALLBACK = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="#fff" stroke="#7b1017" stroke-width="3"/><text x="28" y="33" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#7b1017" text-anchor="middle">VSF</text></svg>'
)}`;

const formatINR = (value: number): string =>
  `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatINRShort = (value: number): string =>
  `₹${(Number(value) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const formatPercent = (value: number): string => `${Number(value)}%`;

const shiftLabel = (shift: ShiftType): string => (shift === '12_HOURS' ? '12 hrs' : '8 hrs');

const num = (value: unknown, fallback = 0): number => {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numberWord = (n: number): string =>
  Number.isInteger(n) && n >= 0 && n <= 10 ? `${NUMBER_WORDS[n]} (${n})` : String(n);

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** "29/11/2026" (or any parseable date) + N days -> "29/12/2026". */
const addDaysLabel = (dateText: string, days: number): string => {
  const text = (dateText || '').trim();
  const m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(text);
  let d: Date | null = null;
  if (m) {
    d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  } else {
    const t = Date.parse(text);
    d = Number.isFinite(t) ? new Date(t) : null;
  }
  if (!d || Number.isNaN(d.getTime())) return `${days} days from issue`;
  d.setDate(d.getDate() + days);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const joinList = (items: string[]): string => {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
};

const isArmedLabel = (label: string): boolean => /gun|armed|escort/i.test(label);
const isHousekeepingLabel = (label: string): boolean => /house|keeping|sanit|janitor|clean|facility/i.test(label);

const isHousekeepingService = (s: any): boolean =>
  s?.role === 'HOUSEKEEPING' || isHousekeepingLabel(String(s?.label || ''));

export interface RateGroup {
  kind: 'SECURITY' | 'HOUSEKEEPING';
  /** indices into activeChosenServices */
  indices: number[];
  part: number;
  parts: number;
}

/**
 * Splits the chosen services into Schedule-of-Rates pages:
 * security roles first, housekeeping roles on their own page, and any group with more than
 * MAX_RATE_COLUMNS roles continues on an extra page.
 */
export function splitRateGroups(services: any[]): RateGroup[] {
  const security: number[] = [];
  const housekeeping: number[] = [];
  (services || []).forEach((s, i) => (isHousekeepingService(s) ? housekeeping : security).push(i));

  const chunk = (kind: RateGroup['kind'], idx: number[]): RateGroup[] => {
    if (idx.length === 0) return [];
    const parts = Math.ceil(idx.length / MAX_RATE_COLUMNS);
    return Array.from({ length: parts }, (_, p) => ({
      kind,
      indices: idx.slice(p * MAX_RATE_COLUMNS, (p + 1) * MAX_RATE_COLUMNS),
      part: p + 1,
      parts,
    }));
  };

  const groups = [...chunk('SECURITY', security), ...chunk('HOUSEKEEPING', housekeeping)];
  return groups.length ? groups : [{ kind: 'SECURITY', indices: [], part: 1, parts: 1 }];
}

export const getRatePageCount = (services: any[]): number => splitRateGroups(services).length;
/** cover + rate pages + terms + scope + acceptance */
export const getDocketPageCount = (services: any[]): number => getRatePageCount(services) + 4;

interface LineCalc {
  basic: number;
  overtime: number;
  reliever: number;
  gross: number;
  epf: number;
  esic: number;
  bonus: number;
  nationalHoliday: number;
  uniform: number;
  subtotal: number;
  margin: number;
  total: number;
}

/**
 * The single source of truth for one service line's wage structure.
 * It reads exactly what was saved with the proposal, so a rate that excludes
 * EPF / ESIC / service charge is shown that way (no hidden recomputation).
 */
function calcLine(srv: any, marginPercent: number): LineCalc {
  const st = srv?.statutory;

  // Old records without a wage structure: show the agreed per-head rate as a single line
  if (!st) {
    const t = num(srv?.perHeadRate);
    return { basic: t, overtime: 0, reliever: 0, gross: t, epf: 0, esic: 0, bonus: 0, nationalHoliday: 0, uniform: 0, subtotal: t, margin: 0, total: t };
  }

  const basic = num(st.basic ?? st.gross, DEFAULT_BASIC);
  const overtime = num(st.overtime ?? st.additional12Hrs);
  const reliever = num(st.reliever);
  const epf = num(st.epf);
  const esic = num(st.esic);
  const bonus = num(st.bonus);
  const nationalHoliday = num(st.nationalHoliday);
  const uniform = num(st.uniform);
  const gross = round2(basic + overtime + reliever);
  const subtotal = round2(gross + epf + esic + bonus + nationalHoliday + uniform);
  const margin =
    st.serviceCharge !== undefined && st.serviceCharge !== null
      ? num(st.serviceCharge)
      : round2((subtotal * marginPercent) / 100);
  return { basic, overtime, reliever, gross, epf, esic, bonus, nationalHoliday, uniform, subtotal, margin, total: round2(subtotal + margin) };
}

/* ───────── small presentational pieces (module level, so they never remount) ───────── */

/** Section heading with the red marker bar, as used in the PDF. */
const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <span className="h-6 w-[9px] shrink-0 bg-[#c8161d]" />
    <h3 className="text-[17px] font-bold leading-tight text-[#7b1017]">{children}</h3>
  </div>
);

/** Page heading with the short red underline, as used in the PDF. */
const PageTitle = ({ title, subtitle }: { title: React.ReactNode; subtitle?: React.ReactNode }) => (
  <div>
    <h2 className="text-[25px] font-bold leading-tight text-[#7b1017]">{title}</h2>
    {subtitle ? <p className="mt-0.5 text-[11.5px] italic text-[#6d625a]">{subtitle}</p> : null}
    <div className="mt-1.5 h-[3px] w-[190px] bg-[#c8161d]" />
  </div>
);

export default function QuotationDocket({
  options = DEFAULT_DOCKET_OPTIONS,
  pageNo,
  mode = 'screen',
  company,
  clientName,
  clientAddress,
  docRef,
  docDate,
  proposalSubject,
  validityDays,
  paymentTermsDays,
  billingModel,
  activeChosenServices,
  effectiveMarginPercent,
  isApproved,
  statutoryRates = { overtime: 35, reliever: 16.67, epf: 13, esic: 3.25 },
  wageBasisNote = WAGE_BASIS_NOTE,
}: QuotationDocketProps) {
  const docClientName = (clientName || '').trim();
  const docClientAddress = (clientAddress || '').trim();

  // A margin of 0% is a valid choice; only a missing value falls back to the default
  const marginPercent =
    typeof effectiveMarginPercent === 'number' && Number.isFinite(effectiveMarginPercent)
      ? effectiveMarginPercent
      : DEFAULT_MARGIN_PERCENT;

  const lines = activeChosenServices.map((s) => calcLine(s, marginPercent));

  const grandTotal = round2(
    activeChosenServices.reduce((sum: number, srv: any, i: number) => sum + lines[i].total * (num(srv.count, 1) || 1), 0)
  );
  const gstAmount = round2(grandTotal * 0.18);

  /* ───────── page layout: rate pages are split by service type / number of roles ───────── */
  const ratePageGroups = splitRateGroups(activeChosenServices);
  const rateCount = ratePageGroups.length;
  const totalPages = rateCount + 4;
  const termsPage = rateCount + 2;
  const scopePage = rateCount + 3;
  const acceptPage = rateCount + 4;
  const isRatePage = pageNo >= 2 && pageNo <= rateCount + 1;
  const hasBonusAny = lines.some((l) => l.bonus > 0);
  const hasHolidayAny = lines.some((l) => l.nationalHoliday > 0);

  /* ───────── what the proposal is for (drives titles, wording and scope blocks) ───────── */
  const serviceLabels = Array.from(
    new Set(activeChosenServices.map((s: any) => String(s?.label || '').trim()).filter(Boolean))
  );
  const single = activeChosenServices.length === 1 ? activeChosenServices[0] : null;
  const hoursOf = (s: any): number => (s?.shift === '12_HOURS' ? 12 : 8);
  const totalPosts = activeChosenServices.reduce((n: number, s: any) => n + (num(s.count, 1) || 1), 0);

  const hasArmed = serviceLabels.some(isArmedLabel);
  const hasHousekeeping = serviceLabels.some(isHousekeepingLabel);
  const hasGuard =
    serviceLabels.length === 0 || serviceLabels.some((l) => !isArmedLabel(l) && !isHousekeepingLabel(l));

  const autoBanner = single
    ? `${single.label} Services (${hoursOf(single)} Hours)`
    : serviceLabels.length
      ? `${serviceLabels.join(' + ')} Services`
      : 'Manpower Services';
  const bannerExtras = [options.skillCategory, options.show26Days ? '26 Working Days' : ''].filter(Boolean).join(' | ');
  const serviceBanner = [options.headerTitle.trim() || autoBanner, bannerExtras].filter(Boolean).join(' | ');
  const footerService = serviceLabels.length
    ? `${serviceLabels.map((l) => l.replace(/\s+services?$/i, '')).join(' / ')} Services`
    : 'Manpower Services';
  const serviceLine = single
    ? `${single.label} – ${hoursOf(single)} hours (continuous) duty`
    : serviceLabels.join(' + ') || 'Manpower services';
  const serviceNoun = joinList(
    [hasGuard ? 'security guarding' : '', hasArmed ? 'armed escort' : '', hasHousekeeping ? 'housekeeping' : ''].filter(
      Boolean
    )
  );
  const personnelNoun = hasHousekeeping ? 'security guard, supervisor or housekeeping personnel' : 'security guard or supervisor';

  /* ───────── company header bits ───────── */
  const [nameMain, ...nameRest] = (company.companyName || '').split(/\s*&\s*/);
  const nameSub = nameRest.length ? `& ${nameRest.join(' & ')}` : '';
  const helpline = (company.helpline || '').trim() || DEFAULT_HELPLINE;
  const footerRef = (docRef || '').trim();
  const website = company.website || (company.email.includes('@') ? company.email.split('@')[1] : '');

  /* ───────── shared building blocks ───────── */

  const renderHeader = () => (
    <>
      <div className="flex items-center justify-between gap-5 px-[56px] pb-5 pt-8">
        <div className="flex min-w-0 items-center gap-4">
          <img
            src={company.logo || '/assets/img/logo/logo.png'}
            alt="Company logo"
            className="h-[68px] w-[68px] shrink-0 object-contain"
            onError={(e: any) => {
              const img = e.currentTarget;
              if (img.dataset.fallback === '1') return;
              img.dataset.fallback = '1';
              img.src = LOGO_FALLBACK;
            }}
          />
          <div className="min-w-0 leading-tight">
            <h1 className="text-[22px] font-bold tracking-wide text-[#7b1017]">{nameMain}</h1>
            {nameSub ? <p className="mt-0.5 text-[14px] font-bold tracking-wide text-[#c8161d]">{nameSub}</p> : null}
            <p className="mt-1 text-[12px] italic text-[#6d625a]">
              Protection &amp; Security &bull; PSARA Madhya Pradesh licensed
            </p>
          </div>
        </div>

        <div className="max-w-[270px] shrink-0 text-right text-[11.5px] leading-[1.55] text-[#4a4039]">
          <p>{company.address}</p>
          <p>{company.contactNo}</p>
          <p>{company.email}</p>
          {website ? <p>{website}</p> : null}
        </div>
      </div>
      <div className="h-[6px] bg-[#7b1017]" />
      <div className="h-[3px] bg-[#c9921b]" />
    </>
  );

  const renderFooter = (pNo: PageNo) => (
    <div className="flex shrink-0 items-end justify-between gap-4 border-t-2 border-[#a3161c] bg-[#7b1017] px-[56px] py-4 text-white">
      <div className="min-w-0 leading-snug">
        <p className="text-[12.5px] font-bold uppercase">{company.companyName}</p>
        <p className="mt-0.5 text-[11.5px] text-white/90">
          24/7 helpline: {helpline}
          {footerRef ? <> &nbsp;|&nbsp; Ref: {footerRef}</> : null}
        </p>
      </div>
      <div className="shrink-0 text-right leading-snug">
        <p className="text-[11.5px]">
          Page {pNo} of {totalPages}
        </p>
        <p className="text-[11.5px] text-[#f3d27a]">Quotation – {footerService}</p>
      </div>
    </div>
  );

  const registrations: [string, string][] = [
    ['Private Security Agency licence no. (PSARA M.P.)', company.psaraLicense],
    ['Labour Commissioner registration no.', company.labourRegNo],
    ['Employees’ Provident Fund (EPF establishment code)', company.epfCode],
    ['Employees’ State Insurance (ESIC code)', company.esicRegNo],
    ['GST registration number (GSTIN)', company.gstNumber],
    ['Professional Tax (P.T.) licence number', company.ptLicenseNo],
    ['Income Tax Permanent Account Number (PAN)', company.panNumber],
    ['Managing Director', company.directorName],
  ];

  const containerClass = `vsf-sheet flex flex-col bg-white text-[#2b2b2b] ${
    mode === 'screen' ? 'overflow-hidden rounded-lg border border-slate-200 shadow-lg' : ''
  }`;
  // Inline so it always wins over the sheet's own padding: the maroon bands must run edge to edge.
  const containerStyle = {
    padding: 0,
    fontFamily: DOCKET_FONT,
    WebkitPrintColorAdjust: 'exact',
    printColorAdjust: 'exact',
  } as React.CSSProperties;

  /* ───────── rate-page breakdown: only the components included in the rate are shown ───────── */
  const makeBreakdown = (gl: LineCalc[]) => {
    const any = (pick: (l: LineCalc) => number) => gl.some((l) => pick(l) > 0);
    const hasOvertime = any((l) => l.overtime);
    const hasReliever = any((l) => l.reliever);
    const hasEpf = any((l) => l.epf);
    const hasEsic = any((l) => l.esic);
    const hasBonus = any((l) => l.bonus);
    const hasHoliday = any((l) => l.nationalHoliday);
    const hasUniform = any((l) => l.uniform);
    const hasMargin = any((l) => l.margin);
    const hasAfterGross = hasEpf || hasEsic || hasBonus || hasHoliday || hasUniform;
    const wageBase = ['Basic', hasOvertime ? 'Overtime' : '', hasReliever ? 'Reliever' : ''].filter(Boolean).join(' + ');

    const relieverLabel = (): string => {
      const ref = gl.find((l) => l.reliever > 0);
      if (!ref || ref.basic <= 0) return 'Reliever charges (weekly day-off allowance)';
      if (Math.abs(ref.reliever - round2((ref.basic / 26) * 4)) < 0.011) {
        return gl.length === 1
          ? `Reliever charges (${formatINRShort(ref.basic)} ÷ 26 × 4)`
          : 'Reliever charges (Basic ÷ 26 × 4)';
      }
      return `Reliever charges @ ${formatPercent(Number(((ref.reliever / ref.basic) * 100).toFixed(2)))} of basic`;
    };

    const rows: BreakdownRow[] = [
      {
        label: options.show26Days ? 'Basic minimum wages (26-day basis)' : 'Basic minimum wages',
        value: (l) => l.basic,
      },
    ];
    if (hasOvertime) {
      rows.push({
        label: `Overtime allowance (additional 4 hours) @ ${formatPercent(statutoryRates.overtime)}`,
        value: (l) => l.overtime,
      });
    }
    if (hasReliever) rows.push({ label: relieverLabel(), value: (l) => l.reliever });
    if (hasOvertime || hasReliever) {
      const parts = ['Basic', hasOvertime ? 'Overtime' : '', hasReliever ? 'Reliever' : ''].filter(Boolean);
      rows.push({ label: `Sub-total (${parts.join(' + ')})`, value: (l) => l.gross, emphasis: true });
    }
    if (hasEpf) {
      rows.push({
        label: `Provident Fund (EPF employer contribution) @ ${formatPercent(statutoryRates.epf)} on ${wageBase}`,
        value: (l) => l.epf,
      });
    }
    if (hasEsic) {
      rows.push({
        label: `ESIC medical & accidental insurance @ ${formatPercent(statutoryRates.esic)} on ${wageBase}`,
        value: (l) => l.esic,
      });
    }
    if (hasBonus) {
      rows.push({
        label: `Bonus on minimum wages @ ${formatPercent(BONUS_PERCENT)}`,
        value: (l) => l.bonus,
      });
    }
    if (hasHoliday) {
      rows.push({
        label: `National / paid holiday @ ${formatPercent(NATIONAL_HOLIDAY_PERCENT)} of Basic`,
        value: (l) => l.nationalHoliday,
      });
    }
    if (hasUniform) rows.push({ label: 'Uniform kit, LWF & festival leaves', value: (l) => l.uniform });
    if (hasAfterGross && hasMargin) {
      rows.push({ label: 'Sub-total (before service charges)', value: (l) => l.subtotal, emphasis: true });
    }
    if (hasMargin) {
      rows.push({
        label: `Service charges @ ${formatPercent(marginPercent)} on ${
          hasOvertime || hasReliever || hasAfterGross ? 'sub-total' : 'Basic Minimum Wages'
        }`,
        value: (l) => l.margin,
      });
    }

    let n = 0;
    const numbers = rows.map((r) => (r.emphasis ? '' : String(++n)));

    const basisParts = [
      'Basic minimum wages',
      hasOvertime ? 'Overtime' : '',
      hasReliever ? 'Reliever charges' : '',
      hasEpf ? 'EPF' : '',
      hasEsic ? 'ESIC' : '',
      hasBonus ? 'Bonus' : '',
      hasHoliday ? 'National / paid holiday' : '',
      hasUniform ? 'Uniform / kit allowance' : '',
      hasMargin ? 'Service charges' : '',
    ].filter(Boolean);

    return { rows, numbers, basisParts };
  };

  const breakdowns = ratePageGroups.map((g) => makeBreakdown(g.indices.map((i) => lines[i])));
  const maxBreakdownRows = breakdowns.reduce((m, b) => Math.max(m, b.rows.length), 0);

  const showRoleSummary =
    activeChosenServices.length > 1 || activeChosenServices.some((s: any) => (num(s.count, 1) || 1) !== 1);

  // Tighter rows only when the sheet carries a lot (long wage structure or several roles) so it still fits one A4 page
  const dense = maxBreakdownRows > 6 || showRoleSummary || lines.length > 1;
  const tText = dense ? 'text-[12px]' : 'text-[13.5px]';
  const cellPad = dense ? 'px-3.5 py-1.5' : 'px-4 py-2.5';
  const termsText = showRoleSummary ? 'text-[11.5px]' : dense ? 'text-[12.5px]' : 'text-[13.5px]';

  const cycleText = options.show26Days ? 'on a 26 working days per month basis' : 'on a continuous 30/31 days monthly cycle';

  const postsPhrase = single
    ? `Rates are for ${numberWord(num(single.count, 1) || 1)} ${single.label} ${
        (num(single.count, 1) || 1) === 1 ? 'post' : 'posts'
      } on ${hoursOf(single)}-hour duty, ${cycleText}.`
    : `Rates are quoted per head, per post deployed, ${cycleText}.`;

  const optionalIncluded = [
    hasBonusAny ? `Bonus (${BONUS_PERCENT}%)` : '',
    hasHolidayAny ? `National / paid holiday (${NATIONAL_HOLIDAY_PERCENT}%)` : '',
  ].filter(Boolean);
  const optionalMissing = [
    !hasBonusAny ? `Bonus (${BONUS_PERCENT}%)` : '',
    !hasHolidayAny ? `National / paid holiday (${NATIONAL_HOLIDAY_PERCENT}%)` : '',
  ].filter(Boolean);
  const optionalTerm = `${
    optionalIncluded.length ? `${joinList(optionalIncluded)} ${optionalIncluded.length > 1 ? 'are' : 'is'} included in the above rates. ` : ''
  }${
    optionalMissing.length
      ? `${joinList(optionalMissing)} ${optionalMissing.length > 1 ? 'are' : 'is'} not included; any statutory liability on ${
          optionalMissing.length > 1 ? 'these heads' : 'this head'
        } under applicable labour laws shall rest with the Principal Employer (Client).`
      : ''
  }`.trim();

  const engagementTerms: React.ReactNode[] = [
    options.gstRateTerm,
    postsPhrase,
    optionalTerm,
    <>
      Offer valid for <strong>{validityDays} calendar days</strong> from the date of issue.
    </>,
    <>
      Monthly invoices are payable within <strong>{paymentTermsDays} calendar days</strong> of submission.
    </>,
    'Direct recruitment or hiring of deployed staff is prohibited without official clearance and payment of placement compensation.',
    <>
      <strong>Gender rate parity:</strong> Male and Female (Lady) Security Guard deployments carry identical rates.
    </>,
    ...options.extraTerms.split('\n').map((t) => t.trim()).filter(Boolean),
  ].filter(Boolean);

  /* ───────── page 3 / 4 content ───────── */
  const covenants: [string, React.ReactNode][] = [
    [
      'Invoicing & payment settlement',
      <>
        The Agency shall submit monthly attendance muster rolls and tax invoices by the 1st day of every month for
        the preceding service period. The Client agrees to verify and clear the full payment through Account Payee
        Cheque / NEFT / RTGS in favour of <strong>&quot;{company.companyName}&quot;</strong> within{' '}
        <strong>{paymentTermsDays} calendar days</strong> of invoice submission.
      </>,
    ],
    [
      'Goods & Services Tax (GST)',
      <>
        (a) {options.gstSecurity}
        <br />
        (b) {options.gstOther}
      </>,
    ],
    [
      'Labour law revisions & wage indexation',
      <>
        The rates submitted are pegged to current Madhya Pradesh minimum wage notifications. Any future statutory
        escalation in basic wages, dearness allowance (VDA), EPF or ESIC limits notified by the Government of Madhya
        Pradesh or the Central Labour Commissioner shall be passed on with arrears from the effective notification
        date.
      </>,
    ],
    [
      'Post manning, discipline & immediate replacements',
      <>
        The Agency shall ensure 100% attendance coverage across all contracted posts. In the event of illness, leave
        or absenteeism, relief personnel shall be deployed immediately. If any staff member is found unsuitable or
        negligent, the Agency shall provide a replacement within 24 hours of written or verbal notice from the
        Client.
      </>,
    ],
    [
      'Non-solicitation & anti-poaching',
      <>
        The Client covenants not to directly or indirectly solicit, recruit, hire or contract any {personnelNoun}{' '}
        deployed by the Agency during the contract term and for twelve (12) months following termination. Violation
        shall attract an administrative placement penalty equal to three months of gross billing per personnel.
      </>,
    ],
    [
      'Tenure, termination & jurisdiction',
      <>
        The contract shall remain valid for an initial term of one (1) year. Either party may terminate this
        agreement by serving thirty (30) days prior written notice, or payment of one month billing in lieu thereof,
        subject to clearance of all outstanding dues. Governed under the jurisdiction of the High Court, Indore
        (M.P.).
      </>,
    ],
  ];

  const allScopes: { show: boolean; title: string; points: string[] }[] = [
    {
      show: hasGuard || hasArmed,
      title: 'Static physical guarding',
      points: [
        'Entry and exit gate access control with visitor recording.',
        'Vehicle movement logging with material inward/outward passes.',
        'Key registry maintenance and after-hours locking audits.',
        'Perimeter checking and prevention of unauthorised trespassing.',
      ],
    },
    {
      show: hasArmed,
      title: 'Armed escort & gunmen duty',
      points: [
        'Ex-servicemen and licensed armed guards with certified 12 Bore / .32 weapons.',
        'Cash-in-transit, bullion and executive VIP escort protection.',
        'Valid district weapon permits verified under police jurisdiction.',
        'Strict firearms safety protocols and physical vigilance drills.',
      ],
    },
    {
      show: hasHousekeeping,
      title: 'Mechanized housekeeping & sanitation',
      points: [
        'Floor scrubbing, washroom sanitation and garbage disposal routines.',
        'Eco-friendly chemicals (Taski/Diversey equivalent) with trained janitors.',
        'Dusting of cabins, workstations, glass facades and common corridors.',
        'Daily inspection checklists signed by on-site facility supervisors.',
      ],
    },
    {
      show: true,
      title: 'Emergency response & fire safety',
      points: [
        'First-response fire extinguisher operation during sudden outbreak.',
        'Disaster evacuation coordination and crowd containment.',
        'Immediate incident escalation to the central emergency control desk.',
        'Quarterly security mock drills in coordination with client management.',
      ],
    },
  ];
  const visibleScopes = FILTER_SCOPE_BY_SERVICE ? allScopes.filter((s) => s.show) : allScopes;
  const scopes = visibleScopes.map((s, i) => ({ ...s, title: `${String.fromCharCode(65 + i)}. ${s.title}` }));

  // With two scope blocks the credentials table fits under them on page 4 (as in the PDF);
  // with more blocks it moves to the acceptance page so nothing overflows the A4 sheet.
  const credentialsOnPage4 = scopes.length <= 2;

  /* ───────── reusable page sections ───────── */

  const renderCredentials = (asPageTitle: boolean) => (
    <div className="space-y-3.5">
      {asPageTitle ? (
        <PageTitle title="Statutory Registrations & Corporate Credentials" />
      ) : (
        <SectionTitle>Statutory registrations &amp; corporate credentials</SectionTitle>
      )}
      <div className="overflow-hidden border border-[#ecdcae]">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-[#7b1017] text-white">
            <tr>
              <th className="w-12 px-4 py-2.5 text-center font-bold">#</th>
              <th className="px-4 py-2.5 font-bold">Registration / licence</th>
              <th className="px-4 py-2.5 text-right font-bold">Number</th>
            </tr>
          </thead>
          <tbody>
            {registrations.map(([label, value], idx) => (
              <tr key={label} className={idx % 2 === 1 ? 'bg-[#fdf6e4]' : 'bg-white'}>
                <td className="border-b border-[#f1e6c4] px-4 py-2 text-center">{idx + 1}</td>
                <td className="border-b border-[#f1e6c4] px-4 py-2">{label}</td>
                <td className="border-b border-[#f1e6c4] px-4 py-2 text-right font-bold text-[#1f1a17]">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderAcceptance = (asPageTitle: boolean) => {
    const sealNode =
      company.sealImage && isApproved ? (
        <img src={company.sealImage} alt="Official seal" className="max-h-[88px] max-w-[170px] object-contain" />
      ) : mode === 'screen' ? (
        <span className="rounded border border-dashed border-slate-300 px-3 py-2 text-[10.5px] text-slate-400">
          {isApproved ? 'Official stamp' : 'Pending authorisation'}
        </span>
      ) : null;

    const summary: [string, string][] = [
      ['Reference', docRef],
      ['Quotation date', docDate],
      ['Valid till', addDaysLabel(docDate, validityDays)],
      ['Monthly total (incl. GST)', formatINR(round2(grandTotal + gstAmount))],
    ];

    return (
      <div className="space-y-5">
        {asPageTitle ? (
          <PageTitle title="Client Acceptance & Deployment Work Order" />
        ) : (
          <SectionTitle>Client acceptance &amp; deployment work order</SectionTitle>
        )}

        <p className="text-justify text-[14px] leading-[1.65] text-[#2b2b2b]">
          We, the undersigned authorised authority for <strong>{docClientName || 'the client'}</strong>, hereby accept
          the rates, terms and conditions set forth in this quotation (Ref: {docRef}) and authorise{' '}
          <strong>{company.companyName}</strong> to proceed with deployment of{' '}
          {serviceLabels.length ? `${serviceLabels.join(', ')} services` : 'manpower services'} at our establishment.
        </p>

        <div className="grid grid-cols-4 border border-[#ecdcae] bg-[#fdf6e4]">
          {summary.map(([label, value], i) => (
            <div key={label} className={`min-w-0 px-4 py-3 ${i > 0 ? 'border-l border-[#ecdcae]' : ''}`}>
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#6d625a]">{label}</p>
              <p className="mt-1 break-words text-[13px] font-bold text-[#2b2b2b]">{value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-14 pt-6">
          <div>
            <div className="h-[96px]" />
            <div className="border-t border-[#2b2b2b] pt-2 text-center">
              <p className="text-[13px] font-bold text-[#7b1017]">Authorised signatory &amp; stamp</p>
              <p className="mt-0.5 text-[12px] text-[#6d625a]">For {docClientName || 'client establishment'}</p>
              <p className="mt-3 text-[12px] text-[#6d625a]">Date: ____________________</p>
            </div>
          </div>

          <div>
            <div className="flex h-[96px] items-end justify-center pb-1">{sealNode}</div>
            <div className="border-t border-[#2b2b2b] pt-2 text-center">
              <p className="text-[13px] font-bold text-[#7b1017]">For {company.companyName}</p>
              <p className="mt-0.5 text-[12px] text-[#6d625a]">{company.directorName}, Managing Director</p>
              <p className="mt-3 text-[12px] text-[#6d625a]">Date: {docDate}</p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  /* ───────── one Schedule-of-Rates page (security / housekeeping / continuation) ───────── */
  const renderRatePage = (g: RateGroup, gi: number) => {
    const isLast = gi === rateCount - 1;
    const bd = breakdowns[gi];
    const gServices = g.indices.map((i) => activeChosenServices[i]);
    const gLines = g.indices.map((i) => lines[i]);
    const gPosts = gServices.reduce((n: number, s: any) => n + (num(s.count, 1) || 1), 0);
    const gSubtotal = round2(
      gServices.reduce((sum: number, s: any, k: number) => sum + gLines[k].total * (num(s.count, 1) || 1), 0)
    );
    const gLabels = Array.from(new Set(gServices.map((s: any) => String(s?.label || '').trim()).filter(Boolean)));
    const gSingle = gServices.length === 1 ? gServices[0] : null;
    const gServiceLine =
      rateCount === 1
        ? serviceLine
        : gSingle
          ? `${gSingle.label} – ${hoursOf(gSingle)} hours (continuous) duty`
          : gLabels.join(' + ') || 'Manpower services';
    const sectionName = g.kind === 'HOUSEKEEPING' ? 'Housekeeping' : 'Security';
    const pageTitle =
      rateCount === 1
        ? 'Schedule of Rates'
        : `Schedule of Rates – ${sectionName}${g.parts > 1 ? ` (${g.part}/${g.parts})` : ''}`;

    return (
      <>
        {renderHeader()}
        <FitBody className="space-y-4">
          <PageTitle title={pageTitle} subtitle={wageBasisNote} />

          <p className="text-[13px] text-[#2b2b2b]">
            Service: <strong>{gServiceLine}</strong> &nbsp;|&nbsp; Posts: <strong>{gPosts}</strong> &nbsp;|&nbsp;
            Premises: {docClientAddress || 'Indore, Madhya Pradesh'}
          </p>

          <div className="overflow-hidden border border-[#ecdcae]">
            <table className={`w-full border-collapse text-left ${tText}`}>
              <thead className="bg-[#7b1017] text-white">
                <tr>
                  <th className={`${cellPad} w-12 text-center font-bold`}>#</th>
                  <th className={`${cellPad} font-bold`}>Particulars</th>
                  {gLines.length === 1 ? (
                    <th className={`${cellPad} text-right font-bold`}>Monthly amount (per post)</th>
                  ) : (
                    gServices.map((s: any, idx: number) => (
                      <th key={idx} className={`${cellPad} text-right font-bold`}>
                        {s.label}
                        <span className="block text-[10.5px] font-normal text-white/80">{shiftLabel(s.shift)}</span>
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody>
                {bd.rows.map((r, i) => (
                  <tr key={r.label} className={r.emphasis ? 'bg-[#fdf6e4] font-bold' : 'bg-white'}>
                    <td className={`${cellPad} border-b border-[#f1e6c4] text-center`}>{bd.numbers[i]}</td>
                    <td className={`${cellPad} border-b border-[#f1e6c4]`}>{r.label}</td>
                    {gLines.map((l, idx) => (
                      <td key={idx} className={`${cellPad} border-b border-[#f1e6c4] text-right tabular-nums`}>
                        {formatINR(r.value(l))}
                      </td>
                    ))}
                  </tr>
                ))}

                <tr className="bg-[#7b1017] text-white">
                  <td
                    colSpan={2}
                    className={`${cellPad} border-t-[3px] border-[#c9921b] text-[12.5px] font-bold uppercase tracking-wide text-[#f3d27a]`}
                  >
                    Total monthly billing (excl. GST){showRoleSummary ? ' – per head' : ''}
                  </td>
                  {gLines.map((l, idx) => (
                    <td
                      key={idx}
                      className={`${cellPad} border-t-[3px] border-[#c9921b] text-right font-bold tabular-nums ${
                        dense ? 'text-[19px]' : 'text-[25px]'
                      }`}
                    >
                      {formatINR(l.total)}
                    </td>
                  ))}
                </tr>

                {!showRoleSummary && (
                  <>
                    <tr className="bg-white">
                      <td colSpan={2} className={`${cellPad} border-b border-[#f1e6c4]`}>
                        GST @ 18% (charged extra as per statutory laws)
                      </td>
                      {gLines.map((l, idx) => (
                        <td key={idx} className={`${cellPad} border-b border-[#f1e6c4] text-right tabular-nums`}>
                          {formatINR(round2(l.total * 0.18))}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-[#fbeceb] font-bold">
                      <td colSpan={2} className={cellPad}>
                        Indicative monthly total including GST
                      </td>
                      {gLines.map((l, idx) => (
                        <td key={idx} className={`${cellPad} text-right tabular-nums`}>
                          {formatINR(round2(l.total + round2(l.total * 0.18)))}
                        </td>
                      ))}
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          <p className="px-0.5 text-[11.5px] text-[#6d625a]">
            <span className="font-bold text-[#7b1017]">Rate includes:</span> {bd.basisParts.join(' + ')}.
          </p>

          {showRoleSummary && (
            <>
              <div className="overflow-hidden border border-[#ecdcae]">
                <table className={`w-full border-collapse text-left ${tText}`}>
                  <thead className="bg-[#7b1017] text-white">
                    <tr>
                      <th className={`${cellPad} font-bold`}>Service role</th>
                      <th className={`${cellPad} text-center font-bold`}>Shift</th>
                      <th className={`${cellPad} text-center font-bold`}>Posts</th>
                      <th className={`${cellPad} text-right font-bold`}>Rate per head</th>
                      <th className={`${cellPad} text-right font-bold`}>Monthly amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gServices.map((service: any, idx: number) => {
                      const posts = num(service.count, 1) || 1;
                      return (
                        <tr key={idx} className={idx % 2 === 1 ? 'bg-[#fdf6e4]' : 'bg-white'}>
                          <td className={`${cellPad} border-b border-[#f1e6c4] font-bold`}>{service.label}</td>
                          <td className={`${cellPad} border-b border-[#f1e6c4] text-center`}>
                            {service.shift === '12_HOURS' ? '12 hours (continuous)' : '8 hours (continuous)'}
                          </td>
                          <td className={`${cellPad} border-b border-[#f1e6c4] text-center`}>
                            {posts} {posts === 1 ? 'post' : 'posts'}
                          </td>
                          <td className={`${cellPad} border-b border-[#f1e6c4] text-right tabular-nums`}>
                            {formatINR(gLines[idx].total)}
                          </td>
                          <td className={`${cellPad} border-b border-[#f1e6c4] text-right font-bold tabular-nums`}>
                            {formatINR(round2(gLines[idx].total * posts))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {isLast ? (
                <div className="flex items-center justify-between gap-4 border border-[#ecdcae] border-l-[5px] border-l-[#c9921b] bg-[#fdf6e4] px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-[#7b1017]">
                      Total deployment: {activeChosenServices.map((s: any) => `${num(s.count, 1) || 1} ${s.label}`).join(', ')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6d625a]">
                      GST @ 18%: {formatINR(gstAmount)} (charged extra as per statutory laws) &nbsp;|&nbsp; Indicative
                      total incl. GST: {formatINR(round2(grandTotal + gstAmount))}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[10.5px] font-bold uppercase tracking-wide text-[#6d625a]">
                      Total monthly billing (excl. GST)
                    </p>
                    <p className="whitespace-nowrap text-[22px] font-bold tabular-nums text-[#7b1017]">
                      {formatINR(grandTotal)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-4 border border-[#ecdcae] border-l-[5px] border-l-[#c9921b] bg-[#fdf6e4] px-4 py-3">
                  <p className="text-[12px] font-bold text-[#7b1017]">
                    {sectionName} sub-total – {gPosts} {gPosts === 1 ? 'post' : 'posts'}
                    <span className="block text-[11px] font-normal text-[#6d625a]">
                      Remaining rates and the overall total continue on the next page.
                    </span>
                  </p>
                  <div className="shrink-0 text-right">
                    <p className="text-[10.5px] font-bold uppercase tracking-wide text-[#6d625a]">
                      Sub-total (excl. GST)
                    </p>
                    <p className="whitespace-nowrap text-[20px] font-bold tabular-nums text-[#7b1017]">
                      {formatINR(gSubtotal)}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {isLast && (
            <div className="space-y-2 pt-1">
              <SectionTitle>Primary terms of engagement</SectionTitle>
              <ol className={`space-y-1.5 pl-1 leading-[1.5] ${termsText}`}>
                {engagementTerms.map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="w-3 shrink-0 text-right font-bold text-[#c8161d]">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-justify">{t}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </FitBody>
        {renderFooter(gi + 2)}
      </>
    );
  };

  const stats: [string, string][] = [
    ['PSARA', 'Licensed in Madhya Pradesh'],
    ['24–48 hrs', 'Deployment after acceptance'],
    ['100%', 'Post occupancy with relievers'],
    ['24 × 7', 'Helpline & flying patrol'],
  ];

    return (
    <div className={containerClass} style={containerStyle}>
      {/* PAGE 1: TRANSMITTAL */}
      {pageNo === 1 && (
        <>
          {renderHeader()}
          <FitBody className="space-y-4">
            {/* title banner */}
            <div className="flex items-center justify-between gap-4 bg-[#7b1017] px-6 py-4">
              <h2 className="text-[30px] font-bold leading-none tracking-wide text-white">QUOTATION</h2>
              <p className="text-right text-[14.5px] font-bold leading-tight text-[#f3d27a]">{serviceBanner}</p>
            </div>

            {/* client + document details */}
            <div className="grid grid-cols-[1.15fr_1fr] border border-[#ecdcae] bg-[#fdf6e4]">
              <div className="flex min-w-0 flex-col justify-between gap-3 p-4">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-wide text-[#6d625a]">
                    Quotation submitted to
                  </p>
                  <p className="mt-1 text-[19px] font-bold uppercase leading-tight text-[#7b1017]">
                    {docClientName || 'Valued client'}
                  </p>
                </div>
                <p className="text-[12.5px] text-[#6d625a]">Address: {docClientAddress || 'Indore, Madhya Pradesh'}</p>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-l border-[#ecdcae] p-4">
                {(
                  [
                    ['Date', docDate],
                    ['Valid till', addDaysLabel(docDate, validityDays)],
                    ['Reference', docRef],
                    ['Subject', proposalSubject],
                  ] as [string, string][]
                ).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <p className="text-[10.5px] font-bold uppercase tracking-wide text-[#6d625a]">{label}</p>
                    <p className="mt-0.5 break-words text-[13.5px] font-bold leading-snug text-[#2b2b2b]">{value}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* greeting */}
            <div className="text-[13.5px] leading-[1.55] text-[#2b2b2b]">
              <p className="font-bold">Respected Sir / Madam,</p>
              <p className="mt-1.5 text-justify">
                With reference to your inquiry regarding the provision of {serviceNoun} services at{' '}
                {docClientAddress || 'your premises'}, <strong>{company.companyName}</strong> is pleased to submit its
                formal quotation and schedule of rates for your kind consideration.
              </p>
            </div>

            {/* key figures */}
            <div className="grid grid-cols-4 border border-[#ecdcae] border-t-[3px] border-t-[#c9921b] bg-white">
              {stats.map(([value, label], i) => (
                <div key={value} className={`px-2 py-3 text-center ${i > 0 ? 'border-l border-[#ecdcae]' : ''}`}>
                  <p className="text-[21px] font-bold leading-none text-[#c8161d]">{value}</p>
                  <p className="mt-1.5 text-[11.5px] leading-tight text-[#6d625a]">{label}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <SectionTitle>1. Statutory accreditations &amp; regulatory standing</SectionTitle>
              <ul className="list-disc space-y-1.5 pl-9 pr-1 text-justify text-[13.5px] leading-[1.5] marker:text-[#2b2b2b]">
                <li>
                  Formally licensed in Madhya Pradesh under the{' '}
                  <strong>Private Security Agencies (Regulation) Act, 2005 (PSARA MP)</strong>.
                </li>
                <li>
                  100% compliant statutory infrastructure with monthly remittances under{' '}
                  <strong>EPF, ESIC, Labour Welfare Fund (LWF) &amp; Professional Tax</strong>.
                </li>
                <li>
                  All deployed security personnel undergo police character verification, background documentation and
                  pre-induction physical fitness drills.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <SectionTitle>2. Operational command &amp; supervisory oversight</SectionTitle>
              <ul className="list-disc space-y-1.5 pl-9 pr-1 text-justify text-[13.5px] leading-[1.5] marker:text-[#2b2b2b]">
                <li>
                  <strong>Flying patrol squad:</strong> regular unannounced day and night inspections conducted by
                  Senior Field Officers.
                </li>
                <li>
                  <strong>Central escalation desk:</strong> 24-hour communication bridge with local police stations,
                  fire emergency services and medical first-responders.
                </li>
                <li>
                  <strong>Turnout standards:</strong> company uniform with badge, whistle, lanyard, high-visibility
                  night baton and formal duty log registers.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <SectionTitle>3. Executive guarantee</SectionTitle>
              <p className="pl-1 text-justify text-[13.5px] leading-[1.55]">
                Upon acceptance, deployment will be mobilised within 24 to 48 hours without operational delay, backed
                by experienced relievers to ensure 100% post occupancy at all times. We assure you of the highest
                standards of vigilance, discipline and integrity at your esteemed premises.
              </p>
            </div>
          </FitBody>
          {renderFooter(1)}
        </>
      )}

      {/* PAGES 2..N: SCHEDULE OF RATES (security, housekeeping, continuation pages) */}
      {isRatePage && renderRatePage(ratePageGroups[pageNo - 2], pageNo - 2)}

      {/* TERMS */}
      {pageNo === termsPage && (
        <>
          {renderHeader()}
          <FitBody className="space-y-4">
            <PageTitle title="Operational Terms & Commercial Covenants" />
            <div className="space-y-3">
              {covenants.map(([title, body], i) => (
                <div key={title} className="border border-[#ecdcae] border-l-[5px] border-l-[#c9921b] bg-[#fdf6e4] px-4 py-3">
                  <h4 className="text-[14px] font-bold text-[#7b1017]">
                    {i + 1}. {title}
                  </h4>
                  <p className="mt-1 text-justify text-[13px] leading-[1.55] text-[#2b2b2b]">{body}</p>
                </div>
              ))}
            </div>
          </FitBody>
          {renderFooter(termsPage)}
        </>
      )}

      {/* SCOPE (+ credentials when there is room) */}
      {pageNo === scopePage && (
        <>
          {renderHeader()}
          <FitBody className="space-y-5">
            <PageTitle title="Scope of Services & Guarding Protocols" />

            <div className="grid grid-cols-2 border border-[#ecdcae] border-t-[3px] border-t-[#c8161d] bg-[#fdf6e4]">
              {scopes.map(({ title, points }, i) => (
                <div
                  key={title}
                  className={`px-4 py-3.5 ${i % 2 === 1 ? 'border-l border-[#ecdcae]' : ''} ${
                    i >= 2 ? 'border-t border-[#ecdcae]' : ''
                  }`}
                >
                  <h4 className="text-[14.5px] font-bold text-[#7b1017]">{title}</h4>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-justify text-[13px] leading-[1.45] marker:text-[#2b2b2b]">
                    {points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="border-t-[3px] border-[#c9921b] bg-[#7b1017] px-8 py-5 text-center">
              <p className="text-[16px] italic leading-snug text-white">
                &ldquo;To deliver an impregnable first line of defence through honesty, physical discipline, vigilant
                supervision, and 100% statutory integrity.&rdquo;
              </p>
              <p className="mt-2 text-[13px] font-bold italic text-[#f3d27a]">
                &mdash; {company.directorName}, Managing Director
              </p>
            </div>

            {credentialsOnPage4 && renderCredentials(false)}
          </FitBody>
          {renderFooter(scopePage)}
        </>
      )}

      {/* ACCEPTANCE (+ credentials when the scope page is full) */}
      {pageNo === acceptPage && (
        <>
          {renderHeader()}
          <FitBody className="space-y-7">
            {!credentialsOnPage4 && renderCredentials(true)}
            {renderAcceptance(credentialsOnPage4)}
          </FitBody>
          {renderFooter(acceptPage)}
        </>
      )}
    </div>
  );
}
