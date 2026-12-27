/* Discipline: who did what, on which days it was due. A habit is worth the same
   however much was done; this measures consistency, never volume. */
import * as M from './model.ts';

export type Slot = 'randy' | 'sol';
export const SLOTS: Slot[] = ['randy', 'sol'];
export const WHO: Record<Slot, string> = { randy: 'Randy', sol: 'Sol' };
/** Days of the week, 0 is Sunday. Each version applies from its date on. */
export type Habit = { id: string; name: string; category: string; criteria?: string; days: Record<string, number[]>; start: string; /** The first day it no longer counts. */ archived?: string; /** Single days that did not apply. */ off?: string[] };
export type Mark = { id: string; at: string };
export type Status = 'both' | 'randy' | 'sol' | 'none' | 'pending' | 'rest';

const WORK = [1, 2, 3, 4, 5], ALL = [0, 1, 2, 3, 4, 5, 6];
/** Fixed ids: starting the household twice can never create them twice. */
export const starters = (start: string): Habit[] => ([
  ['entrenar', 'Entrenar', 'Entrenamiento', 'Completar el entrenamiento programado.', WORK], ['mvrtin-grow', 'Mvrtin Grow®', 'Trabajo', 'Realizar actividades de trabajo para la agencia.', WORK],
  ['prospectar', 'Prospectar', 'Trabajo', 'Realizar actividades de prospección. No importa la cantidad.', WORK], ['leer', 'Leer', 'Crecimiento', 'Leer al menos 15 minutos.', ALL], ['agradecer', 'Agradecer', 'Bienestar', 'Practicar gratitud consciente.', ALL]
] as const).map(([id, name, category, criteria, days]) => ({ id: 'base-' + id, name, category, criteria, days: { [start]: [...days] }, start }));

const weekday = (d: string) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8)).getDay();
export function due(h: Habit, d: string): boolean {
  if (d < h.start || (h.archived && d >= h.archived) || h.off?.includes(d)) return false;
  const k = Object.keys(h.days).filter((x) => x <= d).sort().pop();
  return Boolean(k && h.days[k].includes(weekday(d)));
}
export const markId = (h: string, d: string, who: Slot) => `${h}|${d}|${who}`;
export const did = (s: M.State, h: string, d: string, who: Slot) => s.marks!.some((m) => m.id === markId(h, d, who));

/** Today, or yesterday for whoever forgot. Only ever for oneself. */
export function toggle(s: M.State, h: Habit, d: string, me: Slot) {
  if (d > M.today()) throw new Error('Ese día todavía no llega');
  if (d < M.addDays(M.today(), -1)) throw new Error('Solo puedes marcar hoy o ayer');
  if (!due(h, d)) throw new Error('Ese día es de descanso');
  const id = markId(h.id, d, me);
  if (did(s, h.id, d, me)) s.marks = s.marks!.filter((m) => m.id !== id); else s.marks!.push({ id, at: new Date().toISOString() });
}
/** A new schedule starts today; the days before keep the one they had. */
export function edit(h: Habit, x: { name: string; category: string; criteria?: string; days: number[]; start: string }) {
  if (!x.name.trim()) throw new Error('Escribe el nombre del hábito');
  if (!x.days.length) throw new Error('Elige al menos un día');
  const t = M.today();
  Object.assign(h, { name: x.name.trim(), category: x.category.trim() || 'General', criteria: x.criteria?.trim() || undefined });
  if (h.start > t) { h.start = x.start; h.days = { [x.start]: x.days }; return; }
  const k = Object.keys(h.days).filter((y) => y <= t).sort().pop()!;
  if (String([...h.days[k]].sort()) !== String([...x.days].sort())) h.days[t] = x.days;
}

/** One habit, one day, for the two of them. */
export function status(s: M.State, h: Habit, d: string): Status {
  if (!due(h, d)) return 'rest';
  const a = did(s, h.id, d, 'randy'), b = did(s, h.id, d, 'sol');
  if (a && b) return 'both';
  return d >= M.today() ? 'pending' : a ? 'randy' : b ? 'sol' : 'none';
}
/** The whole day: someone counts only when they finished everything that was due. */
export function dayStatus(s: M.State, d: string, list = s.habits!): Status {
  const on = list.filter((h) => due(h, d));
  if (!on.length) return 'rest';
  const all = (w: Slot) => on.every((h) => did(s, h.id, d, w)), a = all('randy'), b = all('sol');
  if (a && b) return 'both';
  return d >= M.today() ? 'pending' : a ? 'randy' : b ? 'sol' : 'none';
}
export type Run = { now: number; best: number };
/** Rest days neither add nor break. Today adds once done and never breaks. */
export function streak(s: M.State, list: Habit[], ok: (d: string, on: Habit[]) => boolean): Run {
  const t = M.today(), from = list.map((h) => h.start).sort()[0];
  let run = 0, best = 0;
  if (from) for (let d = from; d <= t; d = M.addDays(d, 1)) {
    const on = list.filter((h) => due(h, d));
    if (!on.length) continue;
    if (ok(d, on)) best = Math.max(best, ++run); else if (d < t) run = 0;
  }
  return { now: run, best };
}
export const mine = (s: M.State, list: Habit[], who: Slot) => streak(s, list, (d, on) => on.every((h) => did(s, h.id, d, who)));
export const couple = (s: M.State, list = s.habits!) => streak(s, list, (d, on) => on.every((h) => did(s, h.id, d, 'randy') && did(s, h.id, d, 'sol')));

export type Rate = { done: number; due: number };
/** Finished days, plus what is already done today. A pending item is not a failure. */
export function rate(s: M.State, list: Habit[], who: Slot, from: string, to: string): Rate {
  const t = M.today(), r = { done: 0, due: 0 };
  for (let d = from; d <= to && d <= t; d = M.addDays(d, 1)) for (const h of list) if (due(h, d)) {
    const ok = did(s, h.id, d, who);
    if (ok) r.done++;
    if (ok || d < t) r.due++;
  }
  return r;
}
export const today = (s: M.State, list: Habit[], who: Slot, d = M.today()): Rate => { const on = list.filter((h) => due(h, d)); return { done: on.filter((h) => did(s, h.id, d, who)).length, due: on.length }; };
export const pct = (r: Rate) => (r.due ? Math.round((r.done / r.due) * 100) + '%' : '–');
export const active = (s: M.State) => s.habits!.filter((h) => !h.archived);
export const monday = (d: string) => M.addDays(d, -((weekday(d) + 6) % 7));

/** A weekly alarm for the phone's own calendar. It leaves the app only on this device. */
export function calendarFile(h: Habit, time: string): string {
  const k = Object.keys(h.days).sort().pop()!, days = h.days[k], names = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  let d = M.today() > h.start ? M.today() : h.start;
  while (!days.includes(weekday(d))) d = M.addDays(d, 1);
  const safe = (x: string) => x.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\s+/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Freedom Mission//ES', 'BEGIN:VEVENT', `UID:${h.id}@freedom-mission`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;TZID=${M.zone()}:${d.replace(/-/g, '')}T${time.replace(':', '')}00`, 'DURATION:PT15M', `RRULE:FREQ=WEEKLY;BYDAY=${days.map((x) => names[x]).join(',')}`, `SUMMARY:${safe(h.name)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(h.name)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

/** A day of the Mission Map. */
export type Dot = 'done' | 'part' | 'miss' | 'pending' | 'future' | 'rest' | 'before';
export function dot(s: M.State, list: Habit[], people: Slot[], d: string): Dot {
  if (!list.some((h) => h.start <= d)) return 'before';
  const on = list.filter((h) => due(h, d)), t = M.today();
  if (!on.length) return 'rest';
  if (d > t) return 'future';
  const n = on.reduce((k, h) => k + people.filter((w) => did(s, h.id, d, w)).length, 0);
  return n === on.length * people.length ? 'done' : n ? 'part' : d === t ? 'pending' : 'miss';
}
/** The first daily list becomes habits: same names, same history. What the couple
    already tracks is closed today instead of being asked twice. Safe to repeat. */
export function unify(s: M.State, us: M.State | null, me: Slot): boolean {
  const old = s.board.standard as { id: string; name: string; desc?: string }[], seen = (s.board as any).unified as number | undefined, count = Object.keys(s.days).length;
  if (!old?.length || seen === count) return false;
  const t = M.today(), dates = Object.keys(s.days).sort(), start = [dates[0], s.challenges.map((c) => c.start).sort()[0], t].filter(Boolean).sort()[0], both = new Set((us?.habits ?? []).filter((h) => !h.archived).map((h) => h.name.toLowerCase())), have = new Set(s.marks!.map((m) => m.id));
  for (const x of old) {
    const id = 'std-' + x.id, name = M.es(x.name);
    let h = s.habits!.find((y) => y.id === id);
    if (!h) { h = { id, name, category: 'Estándar diario', criteria: x.desc ? M.es(x.desc) : undefined, days: { [start]: [1, 2, 3, 4, 5, 6] }, start, ...(both.has(name.toLowerCase()) ? { archived: t } : {}) }; s.habits!.push(h); }
    if (start < h.start) { h.days[start] = h.days[h.start]; h.start = start; }
    for (const d of dates) {
      if (d > t) continue;
      const e = s.days[d] ?? {}, v = (e.items ?? e)[x.id], k = markId(id, d, me);
      if (v === 1 && !have.has(k)) { s.marks!.push({ id: k, at: '' }); have.add(k); }
      if (v === 2 && !h.off?.includes(d)) (h.off ??= []).push(d);
    }
  }
  (s.board as any).unified = count;
  return true;
}
