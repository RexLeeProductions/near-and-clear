// The unlock code that comes with the Etsy purchase. codes.js holds only SHA-256 fingerprints, so reading the app's
// files doesn't reveal the code. Codes are made by tools/make_codes.py and kept in tools/PRIVATE_codes.json (never upload).
// The code is asked for only before the first set-up. A clock that is already set up is never covered by it.
import * as CODES from './codes.js'; // read as a namespace, so an older cached copy can't stop the app from loading
import { loadCode, saveCode } from './store.js';

export const ETSY = 'https://www.etsy.com/shop/RexCetera';

/** "near 7k4m-q2xd" -> "NEAR7K4MQ2XD". Codes never use 0 or 1, so a typed zero or one must mean O or I. */
export const normalize = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/1/g, 'I');
export async function fingerprint(code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('near-and-clear-v1:' + normalize(code)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const right = async code => (CODES.HASHES || []).includes(await fingerprint(code));

let open = false;
export const isUnlocked = () => open;
/** Call once at the start. */
export async function loadUnlock() { const c = await loadCode(); open = !!c && await right(c); }
/** Try a typed code. True if it opened the app. */
export async function redeem(code) {
  if (!await right(code)) return false;
  await saveCode(normalize(code)); open = true;
  return true;
}
