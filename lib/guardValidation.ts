/**
 * lib/guardValidation.ts
 *
 * All checks for the guard enrolment form in one place (no React, no network).
 * Change the numbers in LIMITS to match your policy.
 */

export const LIMITS = {
  MIN_AGE: 18,
  MAX_AGE: 65,
  /** Wages below this ask for a confirmation (catches 1500 typed instead of 15000). */
  WAGE_FLOOR: 8000,
  /** Wages above this are rejected as a typo. */
  WAGE_CEILING: 1000000,
  /** Wages above this ask for a confirmation. */
  WAGE_CONFIRM_ABOVE: 100000,
  /** Joining date may be at most this many days in the future. */
  MAX_FUTURE_JOINING_DAYS: 60,
  MAX_PHOTO_BYTES: 5 * 1024 * 1024
} as const;

export const UID_RE = /^VSF-GD-\d+$/;
export const MOBILE_RE = /^[6-9]\d{9}$/;
export const PIN_RE = /^[1-9][0-9]{5}$/;
export const ACCOUNT_RE = /^\d{9,18}$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,79}$/u;

/** "+91 98260-25902" -> "9826025902". Removes spaces, dashes, +91 / 91 / leading 0. */
export const normalizeMobile = (raw: string | null | undefined): string => {
  let d = (raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
};

/**
 * Next free Employee UID: the highest VSF-GD number seen (in the list, or remembered as `floor`) + 1.
 * Passing the highest number ever issued as `floor` stops a deleted guard's number being reused.
 */
export const nextGuardUid = (guards: { id: string }[], floor = 1000): string => {
  let max = floor;
  for (const g of guards) {
    const m = /^VSF-GD-(\d+)$/i.exec((g.id || '').trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `VSF-GD-${max + 1}`;
};

const parseIso = (iso?: string | null): Date | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const addYears = (d: Date, years: number): Date => {
  const x = new Date(d.getTime());
  x.setFullYear(x.getFullYear() + years);
  return x;
};

const ageOn = (dob: Date, on: Date): number => {
  let age = on.getFullYear() - dob.getFullYear();
  const m = on.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && on.getDate() < dob.getDate())) age--;
  return age;
};

export type IfscStatus = 'idle' | 'checking' | 'ok' | 'notfound' | 'error';

export interface GuardFormLike {
  id: string;
  full_name: string;
  father_name?: string | null;
  mobile: string;
  alternate_phone?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  pin_code?: string | null;
  district?: string | null;
  state?: string | null;
  role: string;
  role_label?: string | null;
  monthly_salary: number;
  date_of_joining?: string | null;
  bank_name?: string | null;
  bank_branch?: string | null;
  bank_city?: string | null;
  account_no?: string | null;
  ifsc_code?: string | null;
  pan_number?: string | null;
}

export interface ValidationResult {
  /** field name -> message. Empty means the form can be saved. */
  errors: Record<string, string>;
  /** Questions to confirm before saving (not blockers). */
  warnings: string[];
  /** Cleaned values to save (only meaningful when errors is empty). */
  clean: {
    id: string;
    full_name: string;
    father_name: string | null;
    mobile: string;
    alternate_phone: string | null;
    pin_code: string | null;
    district: string | null;
    state: string | null;
    bank_name: string | null;
    bank_branch: string | null;
    bank_city: string | null;
    account_no: string | null;
    ifsc_code: string | null;
    pan_number: string | null;
  };
}

export function validateGuard(
  f: GuardFormLike,
  ctx: {
    guards: { id: string; full_name: string; mobile: string }[];
    isEditingExisting: boolean;
    today?: Date;
    /** The Yes/No bank-account toggle. Yes = every bank field is required. Left out = required only if one is filled. */
    hasBankAccount?: boolean;
    /** Result of the live IFSC lookup. */
    ifscStatus?: IfscStatus;
    /** New registrations need a date of birth (it is part of the login ID). */
    requireDob?: boolean;
  }
): ValidationResult {
  const errors: Record<string, string> = {};
  const warnings: string[] = [];
  const today = ctx.today ? new Date(ctx.today.getTime()) : new Date();
  today.setHours(0, 0, 0, 0);

  /* ---------- 1. Identification & contact ---------- */

  const id = (f.id || '').trim().toUpperCase();
  if (!ctx.isEditingExisting) {
    // the UID is fixed once a guard is saved, so it is only checked when enrolling
    if (!id) errors.id = 'Employee UID is required.';
    else if (!UID_RE.test(id)) errors.id = 'Use the format VSF-GD-1001 (VSF-GD- followed by numbers).';
    else {
      const clash = ctx.guards.find((g) => (g.id || '').trim().toUpperCase() === id);
      if (clash) errors.id = `${id} already belongs to ${clash.full_name}. Use a new UID.`;
    }
  }

  const fullName = (f.full_name || '').trim().replace(/\s+/g, ' ');
  if (!fullName) errors.full_name = 'Full name is required.';
  else if (!NAME_RE.test(fullName)) errors.full_name = 'Use letters only (spaces, dots and hyphens are fine).';

  const father = (f.father_name || '').trim().replace(/\s+/g, ' ');
  if (father && !NAME_RE.test(father)) errors.father_name = 'Use letters only (spaces, dots and hyphens are fine).';

  const mobile = normalizeMobile(f.mobile);
  if (!(f.mobile || '').trim()) errors.mobile = 'Primary mobile number is required.';
  else if (!MOBILE_RE.test(mobile)) errors.mobile = 'Enter a valid 10-digit Indian mobile number (starts with 6, 7, 8 or 9).';
  else {
    const other = ctx.guards.find((g) => g.id !== f.id && normalizeMobile(g.mobile) === mobile);
    if (other) errors.mobile = `This mobile number already belongs to ${other.full_name} (${other.id}).`;
  }

  const altRaw = (f.alternate_phone || '').trim();
  const alt = normalizeMobile(altRaw);
  if (altRaw) {
    if (!MOBILE_RE.test(alt)) errors.alternate_phone = 'Enter a valid 10-digit mobile number, or leave it empty.';
    else if (alt === mobile) errors.alternate_phone = 'The emergency contact must be a different number from the primary mobile.';
  }

  if (f.role === 'OTHER') {
    const label = (f.role_label || '').trim();
    if (label.length < 2) errors.role_label = 'Type the designation for "Other" (at least 2 letters).';
    else if (label.length > 40) errors.role_label = 'Keep the designation under 40 characters.';
  }

  const dob = parseIso(f.date_of_birth);
  if (!f.date_of_birth && ctx.requireDob) {
    errors.date_of_birth = 'Date of birth is required for a new registration (it is used for the login ID).';
  }
  if (f.date_of_birth) {
    if (!dob) errors.date_of_birth = 'Enter a valid date of birth.';
    else if (dob.getTime() > today.getTime()) errors.date_of_birth = 'Date of birth cannot be in the future.';
    else {
      const age = ageOn(dob, today);
      if (age < LIMITS.MIN_AGE) errors.date_of_birth = `Staff must be at least ${LIMITS.MIN_AGE} years old (this date gives ${age}).`;
      else if (age > LIMITS.MAX_AGE) errors.date_of_birth = `Age ${age} is above the limit of ${LIMITS.MAX_AGE}. Check the date.`;
    }
  }

  const pin = (f.pin_code || '').trim();
  if (pin && !PIN_RE.test(pin)) errors.pin_code = 'PIN code must be 6 digits and cannot start with 0.';

  /* ---------- 2. Wage & deployment ---------- */

  const salary = Number(f.monthly_salary);
  if (!Number.isFinite(salary) || salary <= 0) errors.monthly_salary = 'Enter a monthly wage greater than zero.';
  else if (salary > LIMITS.WAGE_CEILING) errors.monthly_salary = 'This wage looks too high. Check for an extra zero.';
  else if (salary < LIMITS.WAGE_FLOOR) {
    warnings.push(`The monthly wage is Rs ${salary.toLocaleString('en-IN')}, below Rs ${LIMITS.WAGE_FLOOR.toLocaleString('en-IN')}. Is that correct?`);
  } else if (salary > LIMITS.WAGE_CONFIRM_ABOVE) {
    warnings.push(`The monthly wage is Rs ${salary.toLocaleString('en-IN')}. Is that correct?`);
  }

  const doj = parseIso(f.date_of_joining);
  if (f.date_of_joining) {
    if (!doj) errors.date_of_joining = 'Enter a valid joining date.';
    else {
      const latest = new Date(today.getTime());
      latest.setDate(latest.getDate() + LIMITS.MAX_FUTURE_JOINING_DAYS);
      if (doj.getFullYear() < 1990) errors.date_of_joining = 'Joining date looks wrong. Check the year.';
      else if (doj.getTime() > latest.getTime()) errors.date_of_joining = `Joining date can be at most ${LIMITS.MAX_FUTURE_JOINING_DAYS} days ahead.`;
      else if (dob && doj.getTime() < addYears(dob, LIMITS.MIN_AGE).getTime()) {
        errors.date_of_joining = `Joining date cannot be before the employee turned ${LIMITS.MIN_AGE}.`;
      }
    }
  }

  /* ---------- 3. Bank & KYC ---------- */

  const bankName = (f.bank_name || '').trim();
  const bankBranch = (f.bank_branch || '').trim();
  const bankCity = (f.bank_city || '').trim();
  const account = (f.account_no || '').replace(/[\s-]/g, '');
  const ifsc = (f.ifsc_code || '').replace(/\s/g, '').toUpperCase();
  const bankRequired =
    ctx.hasBankAccount === undefined ? !!(bankName || bankBranch || account || ifsc) : ctx.hasBankAccount;

  if (bankRequired) {
    if (!ifsc) errors.ifsc_code = 'IFSC code is required.';
    else if (!IFSC_RE.test(ifsc)) errors.ifsc_code = 'Invalid IFSC Code. It has 11 characters: 4 letters, a zero, then 6 letters or digits.';
    else if (ctx.ifscStatus === 'notfound') errors.ifsc_code = 'Invalid IFSC Code';
    else if (ctx.ifscStatus === 'checking') errors.ifsc_code = 'Please wait, the IFSC code is being checked.';

    if (!account) errors.account_no = 'Account number is required.';
    else if (!ACCOUNT_RE.test(account)) errors.account_no = 'Account number must be 9 to 18 digits.';

    if (!bankName) errors.bank_name = 'Bank name is required. Choose "No" above if there is no bank account.';
    if (!bankBranch) errors.bank_branch = 'Branch name is required.';
  }

  const pan = (f.pan_number || '').replace(/\s/g, '').toUpperCase();
  if (pan && !PAN_RE.test(pan)) errors.pan_number = 'PAN must look like ABCDE1234F (5 letters, 4 digits, 1 letter).';

  return {
    errors,
    warnings,
    clean: {
      id: ctx.isEditingExisting ? (f.id || '').trim() : id,
      full_name: fullName,
      father_name: father || null,
      mobile,
      alternate_phone: altRaw ? alt : null,
      pin_code: pin || null,
      district: (f.district || '').trim() || null,
      state: (f.state || '').trim() || null,
      bank_name: bankRequired ? bankName || null : null,
      bank_branch: bankRequired ? bankBranch || null : null,
      bank_city: bankRequired ? bankCity || null : null,
      account_no: bankRequired ? account || null : null,
      ifsc_code: bankRequired ? ifsc || null : null,
      pan_number: pan || null
    }
  };
}

/** Returns an error message, or null when the photo is fine. */
export function validatePhotoFile(file: File): string | null {
  const okTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const okExt = ['jpg', 'jpeg', 'png', 'webp'];
  if (!file.type.startsWith('image/')) return 'Please choose an image file.';
  if (!okTypes.includes(file.type) || !okExt.includes(ext)) {
    return 'Use a JPG, PNG or WebP photo. (iPhone HEIC photos are not supported: set the camera to "Most Compatible".)';
  }
  if (file.size > LIMITS.MAX_PHOTO_BYTES) {
    return `The photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${LIMITS.MAX_PHOTO_BYTES / 1024 / 1024} MB.`;
  }
  if (file.size === 0) return 'The photo file is empty.';
  return null;
}
