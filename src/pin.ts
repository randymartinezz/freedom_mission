/* Quick screen lock for this device. It hides the screen and does not encrypt
   what is saved; real protection arrives with the account and the database. */
import { KEYS } from './face.ts';

const KEY = 'fm.pin';
const TRIES = 'fm.pin.tries';
const UNTIL = 'fm.pin.until';
const OPEN = 'fm.open';
const OF = 'fm.pin.of';
const MAX_TRIES = 5;
/** Everyone starts with this code, and the first thing it opens is the choice of their own. */
export const FIRST = '0000';

const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function derive(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 300000 }, k, 256));
}

const get = (st: () => Storage, k: string) => { try { return st().getItem(k); } catch { return null; } };
const drop = (st: () => Storage, k: string) => { try { st().removeItem(k); } catch { /* nothing kept */ } };
const local = () => localStorage, session = () => sessionStorage;
export const hasPin = () => get(local, KEY) !== null;
export const isOpen = () => get(session, OPEN) === '1';
/** Whose code this is: another account on the same device starts over. */
export const owner = () => get(local, OF);
export const claim = (who: string) => { try { localStorage.setItem(OF, who); } catch { /* asks again next time */ } };
export const pass = () => { drop(local, TRIES); try { sessionStorage.setItem(OPEN, '1'); } catch { /* asks again */ } };
export const lock = () => drop(session, OPEN);
/** Seconds left after too many misses. */
export const waitLeft = () => Math.max(0, Math.ceil((Number(get(local, UNTIL) ?? 0) - Date.now()) / 1000));

export async function setPin(pin: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(KEY, salt + ':' + (await derive(pin, salt)));
  localStorage.removeItem(TRIES);
  sessionStorage.setItem(OPEN, '1');
}

export async function tryPin(pin: string): Promise<boolean> {
  const [salt, want] = (get(local, KEY) ?? ':').split(':');
  if (want && (await derive(pin, salt)) === want) {
    drop(local, TRIES);
    sessionStorage.setItem(OPEN, '1');
    return true;
  }
  const n = Number(get(local, TRIES) ?? 0) + 1;
  localStorage.setItem(TRIES, String(n));
  if (n >= MAX_TRIES) localStorage.setItem(UNTIL, String(Date.now() + 30000 * 2 ** Math.min(n - MAX_TRIES, 6)));
  return false;
}

export function forgetPin() {
  for (const k of [KEY, TRIES, UNTIL, OF, ...KEYS]) drop(local, k);
  lock();
}
