/* Where the workspace is kept. Today: this browser. The database replaces this
   file at the end; nothing else needs to know. */
import { check, type State } from './model.ts';

export const KEY = 'fm.app';
const OLD = 'freedomMissionData';

export function load(): State | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  return raw ? check(JSON.parse(raw)) : null;
}
/** false when the browser refused, so the screen can say so. */
export function save(s: State): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function clear() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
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
