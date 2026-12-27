/* Where the workspace is kept. This browser, when there are no
   accounts; with accounts, `cloud.ts` does it and nothing stays here. */
import { check, type State } from './model.ts';

export const KEYS = { personal: 'fm.app', shared: 'fm.shared' };
const OLD = 'freedomMissionData';
type Space = keyof typeof KEYS;

export function load(w: Space = 'personal'): State | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEYS[w]); } catch { /* storage blocked */ }
  return raw ? check(JSON.parse(raw)) : null;
}
/** false when the browser refused, so the screen can say so. */
export function save(w: Space, s: State): boolean {
  try { localStorage.setItem(KEYS[w], JSON.stringify(s)); return true; } catch { return false; }
}
export function clear() {
  try { for (const k of Object.values(KEYS)) localStorage.removeItem(k); } catch { /* nothing kept */ }
}
/** Days filed in the original app on this same address. Read only, never removed. */
export function oldDays(): Record<string, any> {
  try { return JSON.parse(localStorage.getItem(OLD) ?? '{}').days ?? {}; } catch { return {}; }
}

type Prefs = { scope: string; tab: string; sub: Record<string, string>; last: Record<string, string> };
export const prefs: Prefs = { scope: '', tab: 'home', sub: {}, last: {} };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('fm.ui') ?? '{}')); } catch { /* defaults */ }
export function savePrefs() {
  try { localStorage.setItem('fm.ui', JSON.stringify(prefs)); } catch { /* not remembered */ }
}
