/* Weekly review and monthly closing of one workspace. A closing is a picture:
   corrections add a new one with its reason, they never replace the first. */
import * as M from './model.ts';
import * as P from './planner.ts';
import * as A from './aims.ts';

export type Picture = {
  income: number; expense: number; net: number; netWorth: number; available: number; reserved: number; committed: number; debt: number; toCollect: number; toPay: number;
  budget: number; budgetSpent: number; savings: number; saved: number; aims: { title: string; progress: number }[];
};
export type Closing = { id: string; versions: { at: string; by: string; reason?: string; data: Picture }[] };

const scope = (s: M.State) => s.entities.filter((e) => e.kind !== 'business').map((e) => e.id);
export function between(s: M.State, from: string, to: string): { income: number; expense: number; count: number } {
  const on = new Set(scope(s)), r = { income: 0, expense: 0, count: 0 };
  for (const t of s.txs) {
    if (t.void || !on.has(t.entity) || t.date < from || t.date > to) continue;
    let hit = false;
    for (const l of t.lines) { const c = M.account(s, l.a).cls; if (c === 'income') { r.income -= l.usd; hit = true; } if (c === 'expense') { r.expense += l.usd; hit = true; } }
    if (hit) r.count++;
  }
  // income someone chose to share: it lives in the plan, without a transaction
  for (const x of s.planner ? P.plan(s).proofs : []) if (x.amount && x.date && x.date >= from && x.date <= to) { r.income += M.toUsd(s, x.amount, x.cur ?? 'USD', x.date); r.count++; }
  return r;
}
export function picture(s: M.State, m: string): Picture {
  const end = M.monthEnd(m) < M.today() ? M.monthEnd(m) : M.today(), p = M.position(s, M.main(s).id, end), f = between(s, m + '-01', end), x = P.month(s, m), open = end === M.today();
  return { income: f.income, expense: f.expense, net: f.income - f.expense, netWorth: p.netWorth, available: p.available, reserved: p.reserved, committed: open ? M.committed(s, M.main(s).id) : 0, debt: p.debt, toCollect: p.toCollect, toPay: p.toPay,
    budget: x.budget, budgetSpent: x.spent, savings: x.savings + x.investment, saved: Math.max(0, f.income - f.expense), aims: s.aims!.map((a) => ({ title: a.title, progress: A.progress(a, A.valueOn(s, a, end)) })) };
}
export const closing = (s: M.State, m: string) => s.closings!.find((c) => c.id === m);
export const last = (c: Closing) => c.versions[c.versions.length - 1];
/** Only what a past month can still change: records dated in it. */
export const drifted = (s: M.State, m: string): boolean => {
  const c = closing(s, m); if (!c) return false;
  const a = last(c).data, b = picture(s, m);
  return a.income !== b.income || a.expense !== b.expense || a.netWorth !== b.netWorth || a.budget !== b.budget;
};
export function close(s: M.State, m: string, by: string, reason?: string) {
  if (m >= M.today().slice(0, 7)) throw new Error('El mes se cierra cuando termina');
  const c = closing(s, m), v = { at: new Date().toISOString(), by, ...(reason ? { reason } : {}), data: picture(s, m) };
  if (!c) { s.closings!.push({ id: m, versions: [v] }); return; }
  if (!reason?.trim()) throw new Error('Escribe el motivo de la corrección');
  c.versions.push(v);
}
