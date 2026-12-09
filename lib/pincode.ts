/**
 * lib/pincode.ts
 *
 * India Post PIN code lookup (free, no key): https://api.postalpincode.in/pincode/{PIN}
 * Returns { district, state } for a valid PIN, null when the PIN does not exist.
 * Throws when the service cannot be reached, so the form can fall back to typing by hand.
 */

export interface PinInfo {
  district: string;
  state: string;
}

export async function lookupPincode(pin: string, signal?: AbortSignal): Promise<PinInfo | null> {
  const res = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`, { signal });
  if (!res.ok) throw new Error('PIN code service is not available.');
  const data = await res.json();
  const first = Array.isArray(data) ? data[0] : null;
  const offices = first?.PostOffice;
  if (!first || first.Status !== 'Success' || !Array.isArray(offices) || offices.length === 0) return null;
  const po = offices[0];
  if (!po?.District || !po?.State) return null;
  return { district: String(po.District), state: String(po.State) };
}
