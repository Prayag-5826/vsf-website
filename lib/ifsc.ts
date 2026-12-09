/**
 * lib/ifsc.ts
 *
 * Razorpay IFSC lookup (free, no key): GET https://ifsc.razorpay.com/{IFSC}
 * Returns the bank, branch and city for a valid IFSC.
 *
 *   { ok: true, info }                 found
 *   { ok: false, reason: 'invalid_format' }   not 11 characters in the RBI pattern (no request is made)
 *   { ok: false, reason: 'not_found' }        the service answered 404 / "Not Found": the code does not exist
 *   { ok: false, reason: 'network' }          the service could not be reached or answered badly
 */

import { IFSC_RE } from './guardValidation';

export interface IfscInfo {
  bank: string;
  branch: string;
  city: string;
}

export type IfscLookup =
  | { ok: true; info: IfscInfo }
  | { ok: false; reason: 'invalid_format' | 'not_found' | 'network' };

export const cleanIfsc = (raw: string | null | undefined): string => (raw || '').trim().toUpperCase();

export async function lookupIfsc(code: string, signal?: AbortSignal): Promise<IfscLookup> {
  const ifsc = cleanIfsc(code);
  if (!IFSC_RE.test(ifsc)) return { ok: false, reason: 'invalid_format' };

  try {
    const res = await fetch(`https://ifsc.razorpay.com/${ifsc}`, { signal });
    if (res.status === 404) return { ok: false, reason: 'not_found' };
    if (!res.ok) return { ok: false, reason: 'network' };

    const text = (await res.text()).trim();
    if (text === 'Not Found') return { ok: false, reason: 'not_found' };

    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, reason: 'network' };
    }
    if (!data || typeof data !== 'object' || !data.BANK) return { ok: false, reason: 'not_found' };

    return {
      ok: true,
      info: {
        bank: String(data.BANK).trim(),
        branch: String(data.BRANCH || '').trim(),
        city: String(data.CITY || '').trim()
      }
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err; // the form moved on; the caller ignores this
    return { ok: false, reason: 'network' };
  }
}
