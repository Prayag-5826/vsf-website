import type { BillAdjustment, BillItem } from './invoice';

/**
 * Helpers for:
 *  - hourly-rate bill lines (hours -> duties, 12 hrs = 1 duty)
 *  - PF / ESIC / addition / deduction adjustments
 *
 * Nothing here changes `calculateBill` in ./invoice. Hourly lines are handed to it as
 * (Total Hours x Hourly Rate), so Amount is always exact. Duties are shown separately.
 */

export type RateType = 'DAY' | 'HOUR';
export type AdjKind = 'PF' | 'ESIC' | 'ADDITION' | 'DEDUCTION';

export interface BillLine extends BillItem {
  /** DAY (default): totalDays x per-day rate.  HOUR: hours x per-hour rate. */
  rateType?: RateType;
  /** Length of one full duty in hours (default 12). 12 hrs = 1 duty, 9 hrs = 0.75 duty. */
  shiftHours?: number;
  /** HOUR lines only. Plain number ("33") or a sum ("12+12+9"). "hrs" is ignored. */
  hoursInput?: string;
}

export interface BillAdj extends BillAdjustment {
  kind?: AdjKind;
  /** PF / ESIC only: the percentage that was applied on the Total Basic Amount. */
  percent?: number;
}

export const PF_PERCENT = 13;
export const ESIC_PERCENT = 3.25;
export const DEFAULT_SHIFT_HOURS = 12;

export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
export const round4 = (n: number): number => Math.round((Number(n) || 0) * 10000) / 10000;

/** 2.75 -> "2.75", 30 -> "30", 0.8333 -> "0.83" */
export const fmtDuty = (n: number): string => String(round2(n));

export const isHourLine = (l?: Partial<BillLine> | null): boolean => l?.rateType === 'HOUR';

export const shiftOf = (l?: Partial<BillLine> | null): number => {
  const s = Number(l?.shiftHours);
  return s > 0 ? s : DEFAULT_SHIFT_HOURS;
};

/** "12+12+9 hrs" -> { total: 33, parts: [12, 12, 9] } */
export function parseHours(input: unknown): { total: number; parts: number[] } {
  const text = String(input ?? '')
    .toLowerCase()
    .replace(/hours?|hrs?|h\b/g, ' ');
  const parts = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  return { total: round4(parts.reduce((a, b) => a + b, 0)), parts };
}

/** Total hours of an HOUR line (0 for DAY lines). */
export const lineHours = (l: BillLine): number => (isHourLine(l) ? parseHours(l.hoursInput).total : 0);

/** Duties of a line: DAY -> totalDays, HOUR -> hours / shift (12 hrs = 1, 9 hrs = 0.75). */
export const lineDuties = (l: BillLine): number =>
  isHourLine(l) ? round4(lineHours(l) / shiftOf(l)) : Number(l.totalDays) || 0;

/** Per-day rate of a line (hourly rate x shift for HOUR lines). */
export const dayRateOf = (l: BillLine): number =>
  isHourLine(l) ? round2((Number(l.rate) || 0) * shiftOf(l)) : Number(l.rate) || 0;

export const sumDuties = (lines: BillLine[]): number => round4(lines.reduce((s, l) => s + lineDuties(l), 0));

/** What `calculateBill` receives: hourly lines are billed as Total Hours x Hourly Rate. */
export const toCalcItems = (lines: BillLine[]): BillItem[] =>
  lines.map(
    (l) =>
      ({
        description: l.description,
        qty: l.qty,
        totalDays: isHourLine(l) ? lineHours(l) : l.totalDays,
        rate: l.rate
      }) as BillItem
  );

/**
 * What gets saved in bills.items. `rate` / `totalDays` stay in per-day terms so older code that
 * reads a saved bill (client-memory recall etc.) keeps working; the hourly details ride along.
 */
export const toSavedItems = (calculated: any[], lines: BillLine[]): any[] =>
  calculated.map((calc, i) => {
    const l = lines[i];
    if (!l || !isHourLine(l)) return calc;
    return {
      ...calc,
      totalDays: lineDuties(l),
      rate: dayRateOf(l),
      rateType: 'HOUR',
      shiftHours: shiftOf(l),
      hoursInput: l.hoursInput ?? '',
      totalHours: lineHours(l),
      hourRate: Number(l.rate) || 0
    };
  });

/** Opposite of toSavedItems: turns a saved row back into an editable form line. */
export const fromSavedItem = (raw: any): BillLine => {
  if (raw?.rateType === 'HOUR') {
    return {
      description: raw.description || '',
      qty: Number(raw.qty) || 1,
      totalDays: Number(raw.totalDays) || 0,
      rate: Number(raw.hourRate) || 0,
      rateType: 'HOUR',
      shiftHours: Number(raw.shiftHours) > 0 ? Number(raw.shiftHours) : DEFAULT_SHIFT_HOURS,
      hoursInput: raw.hoursInput ?? (raw.totalHours ? String(raw.totalHours) : '')
    };
  }
  return {
    description: raw?.description || '',
    qty: Number(raw?.qty) || 1,
    totalDays: Number(raw?.totalDays) || 0,
    rate: Number(raw?.rate) || 0,
    rateType: 'DAY',
    shiftHours: DEFAULT_SHIFT_HOURS,
    hoursInput: ''
  };
};

/** Set the number of duties on a line, whichever rate basis it uses. */
export const withDuties = (l: BillLine, duties: number): BillLine =>
  isHourLine(l)
    ? { ...l, hoursInput: duties ? String(round4(duties * shiftOf(l))) : '' }
    : { ...l, totalDays: duties };

/* ───────────────────────── adjustments ───────────────────────── */

/** Works on old bills too: no `kind` -> negative = deduction, PF / ESIC labels = statutory. */
export const adjKind = (a: Partial<BillAdj>): AdjKind => {
  if (a.kind === 'PF' || a.kind === 'ESIC') return a.kind;
  if (a.kind === 'DEDUCTION' || Number(a.amount) < 0) return 'DEDUCTION';
  if (!a.kind) {
    const label = String(a.label || '');
    if (/provident|\bepf\b|\bpf\b/i.test(label)) return 'PF';
    if (/\besic\b|\besi\b/i.test(label)) return 'ESIC';
  }
  return 'ADDITION';
};

export const isStatutoryKind = (k: AdjKind): boolean => k === 'PF' || k === 'ESIC';

/** Splits a saved adjustments list into the PF / ESIC toggles and the manual rows. */
export function splitAdjustments(list: BillAdj[]): { pf?: BillAdj; esic?: BillAdj; manual: BillAdj[] } {
  let pf: BillAdj | undefined;
  let esic: BillAdj | undefined;
  const manual: BillAdj[] = [];
  for (const a of list || []) {
    // only rows that THIS software tagged are turned back into toggles (old free-text rows stay manual)
    if (a.kind === 'PF' && !pf) pf = a;
    else if (a.kind === 'ESIC' && !esic) esic = a;
    else manual.push(a);
  }
  return { pf, esic, manual };
}

/* ───────────────────────── client rate card ───────────────────────── */

/** One agreed rate line saved on the client (clients.billing_rates). */
export interface RateCardLine {
  description: string;
  rateType: RateType;
  /** ₹ per day (DAY) or ₹ per hour (HOUR) */
  rate: number;
  /** HOUR lines: how many hours make one full duty (12 or 8) */
  shiftHours: number;
  /** usual number of staff on this post */
  qty: number;
}

/** What the client has agreed for PF / ESIC (clients.billing_compliance). */
export interface ClientBillingCompliance {
  pf_on: boolean;
  pf_percent: number;
  esic_on: boolean;
  esic_percent: number;
}

export const emptyRateCardLine = (): RateCardLine => ({
  description: 'Security Guard 12 Hours',
  rateType: 'DAY',
  rate: 0,
  shiftHours: DEFAULT_SHIFT_HOURS,
  qty: 1
});

/** Cleans whatever is stored in the database; drops empty rows. */
export const normalizeRateCard = (raw: any): RateCardLine[] =>
  (Array.isArray(raw) ? raw : [])
    .map(
      (r: any): RateCardLine => ({
        description: String(r?.description ?? '').trim(),
        rateType: r?.rateType === 'HOUR' ? 'HOUR' : 'DAY',
        rate: Number(r?.rate) || 0,
        shiftHours: Number(r?.shiftHours) > 0 ? Number(r.shiftHours) : DEFAULT_SHIFT_HOURS,
        qty: Number(r?.qty) > 0 ? Number(r.qty) : 1
      })
    )
    .filter((r) => r.description || r.rate > 0);

/** Rate card -> bill lines, pre-filled with a full month of duties for the usual staff count. */
export const rateCardToLines = (card: RateCardLine[], daysInMonth: number): BillLine[] =>
  card.map((c) => {
    const duties = c.qty * daysInMonth;
    return c.rateType === 'HOUR'
      ? {
          description: c.description,
          qty: c.qty,
          totalDays: duties,
          rate: c.rate,
          rateType: 'HOUR' as const,
          shiftHours: c.shiftHours,
          hoursInput: String(round4(duties * c.shiftHours))
        }
      : {
          description: c.description,
          qty: c.qty,
          totalDays: duties,
          rate: c.rate,
          rateType: 'DAY' as const,
          shiftHours: c.shiftHours,
          hoursInput: ''
        };
  });
