/* Goals for the vision board, private or shared. Money goals read the ledger;
   the rest move by hand. Expected income never counts. */
import * as M from './model.ts';

export type Metric = 'netWorth' | 'cash' | 'debt' | 'income' | `account:${string}`;
export type Aim = {
  id: string; title: string; about?: string; category: string; priority: 'Alta' | 'Media' | 'Baja'; due?: string; image?: string;
  /** money: cents, read from `metric`. count: any number, by hand. */
  kind: 'money' | 'count'; metric?: Metric; unit?: string; base: number; target: number; now?: number;
  history: { date: string; value: number }[]; paused?: boolean; created: string;
};
export const CATEGORIES = ['Financiera', 'Profesional', 'Salud', 'Viaje', 'Hogar', 'Familia', 'Experiencia', 'Crecimiento', 'Otra'];

export function valueOn(s: M.State, a: Aim, date = M.today()): number {
  if (a.kind === 'count') return [...a.history].filter((h) => h.date <= date).pop()?.value ?? a.base;
  if (a.metric?.startsWith('account:')) {
    const acc = M.account(s, a.metric.slice(8));
    return acc ? M.toUsd(s, Math.abs(M.balances(s, date).get(acc.id)?.amt ?? 0), acc.cur, date) : 0;
  }
  if (a.metric === 'income') return M.collected(s, date.slice(0, 7));
  const p = M.position(s, M.main(s).id, date);
  return a.metric === 'debt' ? p.debt : a.metric === 'netWorth' ? p.netWorth : p.cash;
}
export function progress(a: Aim, v: number): number {
  if (a.target === a.base) return v === a.target ? 1 : 0;
  return Math.max(0, Math.min(1, (v - a.base) / (a.target - a.base)));
}
export function state(s: M.State, a: Aim): { value: number; progress: number; label: string } {
  const value = valueOn(s, a), p = progress(a, value);
  return { value, progress: p, label: p >= 1 ? 'Lograda' : a.paused ? 'En pausa' : a.due && a.due < M.today() ? 'Vencida' : p > 0 ? 'En progreso' : 'Por empezar' };
}
export function setValue(a: Aim, value: number) {
  const t = M.today();
  a.history = [...a.history.filter((h) => h.date !== t), { date: t, value }];
}
