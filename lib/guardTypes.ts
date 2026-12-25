/**
 * lib/guardTypes.ts
 * Shared types and small helpers for the guard roster and the registration wizard.
 */

export type GuardRole =
  | 'SECURITY_GUARD'
  | 'GUNMAN'
  | 'BOUNCER'
  | 'PSO'
  | 'SUPERVISOR'
  | 'HOUSEKEEPING'
  | 'HOUSEKEEPING_SUPERVISOR'
  | 'OTHER';

export const ROLE_OPTIONS: { key: GuardRole; tab: string; short: string; long: string }[] = [
  { key: 'SECURITY_GUARD', tab: 'Guards', short: 'Security Guard', long: 'Security Guard (Standard 12h Shift)' },
  { key: 'GUNMAN', tab: 'Gunmen', short: 'Gunman', long: 'Armed Gunman (12 Bore / Arms License)' },
  { key: 'BOUNCER', tab: 'Bouncers', short: 'Bouncer', long: 'Bouncer' },
  { key: 'PSO', tab: 'PSOs', short: 'PSO', long: 'Personal Security Officer (PSO)' },
  { key: 'SUPERVISOR', tab: 'Supervisors', short: 'Supervisor', long: 'Security Supervisor / Field Officer' },
  { key: 'HOUSEKEEPING', tab: 'Housekeeping', short: 'Housekeeping', long: 'Housekeeping Staff' },
  { key: 'HOUSEKEEPING_SUPERVISOR', tab: 'HK Supervisors', short: 'HK Supervisor', long: 'Housekeeping Supervisor' },
  { key: 'OTHER', tab: 'Others', short: 'Other', long: 'Other (type the designation)' }
];

export const ROLE_BADGE: Record<string, string> = {
  GUNMAN: 'bg-red-50 text-red-700 border-red-200',
  BOUNCER: 'bg-orange-50 text-orange-700 border-orange-200',
  PSO: 'bg-purple-50 text-purple-700 border-purple-200',
  SUPERVISOR: 'bg-blue-50 text-blue-700 border-blue-200',
  HOUSEKEEPING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HOUSEKEEPING_SUPERVISOR: 'bg-teal-50 text-teal-700 border-teal-200',
  OTHER: 'bg-amber-50 text-amber-800 border-amber-200'
};

export const roleText = (g: { role: string; role_label?: string | null }): string => {
  if (g.role === 'OTHER' && g.role_label?.trim()) return g.role_label.trim();
  return ROLE_OPTIONS.find((r) => r.key === g.role)?.short ?? g.role.replace(/_/g, ' ');
};

export interface GuardProfile {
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

/** Local date as yyyy-mm-dd (not UTC, so it is right in India early in the morning). */
export const todayIso = (): string => {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const makeInitialForm = (): GuardProfile => ({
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
  date_of_joining: todayIso(),
  status: 'ACTIVE',
  notes: ''
});

const UID_HWM_KEY = 'VSF_GUARD_UID_HWM';

/** Highest Employee UID number ever issued on this device, so a deleted guard's number is not reused. */
export const readUidFloor = (): number => {
  try {
    return Number(localStorage.getItem(UID_HWM_KEY)) || 1000;
  } catch {
    return 1000;
  }
};

export const rememberUid = (id: string): void => {
  try {
    const n = Number(/(\d+)$/.exec(id)?.[1]);
    if (n > readUidFloor()) localStorage.setItem(UID_HWM_KEY, String(n));
  } catch {
    /* storage unavailable */
  }
};

/** Local date n years ago as yyyy-mm-dd (for the date picker limits). */
export const isoYearsAgo = (years: number): string => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const bankFilled = (g: {
  bank_name?: string | null;
  bank_branch?: string | null;
  account_no?: string | null;
  ifsc_code?: string | null;
}): boolean => !!(g.bank_name || g.bank_branch || g.account_no || g.ifsc_code);

/** The name of the person who is signed in, for "uploaded by" fields. */
export const currentUserName = (): string => {
  try {
    const u = JSON.parse(localStorage.getItem('vs_active_user') || 'null');
    return u?.name || 'Admin';
  } catch {
    return 'Admin';
  }
};
