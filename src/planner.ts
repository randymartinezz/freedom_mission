/* The monthly plan of one workspace. It holds intentions; what really happened
   is read from the ledger, so nothing is recorded twice. Nobody owes anybody:
   there are no shares, splits or contributions here. Results in USD cents. */
import * as M from './model.ts';

/** `min` is what cannot be left out; `life` is the lifestyle on top of it. */
export type Level = 'min' | 'life';
export type Terms = { name: string; amount: number; cur: M.Cur; category: string; day?: number; level?: Level };
export type Line = {
  id: string; kind: 'income' | 'expense'; from: string; until?: string; skip: string[];
  /** Values by the month they start in; each carries forward until the next. */
  terms: Record<string, Terms>;
  /** Values for a single month. */
  only: Record<string, Terms>;
  /** The recurring item in Dinero that this line plans for. */
  rec?: string;
  /** Who shared this amount with the household, when it came from a private plan. */
  by?: string;
  /** In a private plan: the household line that carries the shared amount. */
  sharedAs?: string;
};
/** What fulfilled a line: a ledger record, or an amount declared by its owner. */
export type Proof = { id: string; line: string; month: string; tx?: string; amount?: number; cur?: M.Cur; date?: string };
export type Target = { savings: number; investment: number };
export type Planner = { lines: Line[]; proofs: Proof[]; targets: Record<string, Target>; /** Earlier format, kept as it was. */ old?: any };

export const empty = (): Planner => ({ lines: [], proofs: [], targets: {} });
export const plan = (s: M.State): Planner => (s.planner ??= empty());

/** Plans saved with the split between two people become one person's plan. The original stays in `old`. */
export function upgrade(p: any): Planner {
  if (!p || !p.targets || !('randy' in p.targets)) return p;
  const mine = p.lines.filter((l: any) => l.owner !== 'sol'), ids = new Set(mine.map((l: any) => l.id));
  const clean = (by: any) => Object.fromEntries(Object.entries(by).map(([m, t]: any) => { const { payer, split, ...rest } = t; return [m, { ...rest, level: 'min' }]; }));
  return { lines: mine.map(({ owner, ...l }: any) => ({ ...l, terms: clean(l.terms), only: clean(l.only) })), proofs: p.proofs.filter((x: any) => ids.has(x.line)), targets: p.targets.randy, old: p };
}

const latest = <T>(by: Record<string, T>, m: string): T | undefined => { const k = Object.keys(by).filter((x) => x <= m).sort().pop(); return k ? by[k] : undefined; };
const thisMonth = () => M.today().slice(0, 7);
export function termsOn(l: Line, m: string): Terms | null {
  if (m < l.from || (l.until && m > l.until) || l.skip.includes(m)) return null;
  return l.only[m] ?? latest(l.terms, m) ?? null;
}
export const targetOn = (s: M.State, m: string): Target => latest(plan(s).targets, m) ?? { savings: 0, investment: 0 };
export const repeats = (l: Line) => l.until !== l.from;

/* ---------------------------------------------------------------- changes */

export function valid(kind: Line['kind'], t: Terms) {
  if (!t.name.trim()) throw new Error('Escribe un nombre');
  if (!Number.isInteger(t.amount) || t.amount <= 0) throw new Error('Escribe un monto mayor que cero');
  if (t.day !== undefined && !(Number.isInteger(t.day) && t.day >= 1 && t.day <= 31)) throw new Error('El día va del 1 al 31');
  if (kind === 'expense' && t.level !== 'min' && t.level !== 'life') throw new Error('Elige si es indispensable o de estilo de vida');
}
export function add(s: M.State, kind: Line['kind'], m: string, t: Terms, every: boolean, more: Partial<Line> = {}): Line {
  valid(kind, t);
  // a month that already closed is history: it never spreads into others
  const once = !every || m < thisMonth();
  const l: Line = { id: M.uid(), kind, from: m, ...(once ? { until: m } : {}), skip: [], terms: { [m]: t }, only: {}, ...more };
  plan(s).lines.push(l);
  return l;
}
export function edit(l: Line, m: string, t: Terms, later: boolean) {
  valid(l.kind, t);
  if (!later || m < thisMonth()) { l.only[m] = t; return; }
  for (const by of [l.terms, l.only]) for (const k of Object.keys(by)) if (k >= m) delete by[k];
  l.terms[m] = t;
}
/** Earlier months keep the line. Its ledger records stay in Dinero. */
export function remove(s: M.State, l: Line, m: string, later: boolean) {
  const all = later && m >= thisMonth(), p = plan(s);
  if (all) l.until = M.addMonths(m, -1); else l.skip.push(m);
  p.proofs = p.proofs.filter((x) => x.line !== l.id || (all ? x.month < m : x.month !== m));
}
export function setTarget(s: M.State, m: string, t: Target) {
  const by = plan(s).targets;
  // a closed month changes alone: the next one keeps what it had
  if (m < thisMonth()) by[M.addMonths(m, 1)] ??= targetOn(s, M.addMonths(m, 1));
  else for (const k of Object.keys(by)) if (k > m) delete by[k];
  by[m] = t;
}

/* ---------------------------------------------------------------- what happened */

const home = (s: M.State, t: M.Tx) => M.entity(s, t.entity).kind !== 'business';
/** Dollars a ledger record moved for a plan line of this kind. */
export function moved(s: M.State, t: M.Tx, kind: Line['kind']): number {
  const sum = (test: (a: M.Account) => boolean) => t.lines.filter((l) => test(M.account(s, l.a))).reduce((n, l) => n + l.usd, 0);
  if (t.kind === 'debt payment') return kind === 'expense' ? -sum(M.isCash) : 0;
  if (t.kind === 'distribution') return kind === 'income' ? Math.max(0, sum(M.isCash)) : 0;
  return kind === 'income' ? -sum((a) => a.cls === 'income') : sum((a) => a.cls === 'expense');
}
function covers(s: M.State, t: M.Tx): boolean {
  const l = plan(s).lines.find((x) => x.rec === t.ref);
  return Boolean(l && t.month && termsOn(l, t.month));
}
function used(s: M.State): Set<string> {
  const p = plan(s), recs = new Set(p.lines.map((l) => l.rec).filter(Boolean));
  return new Set([...p.proofs.map((x) => x.tx), ...s.txs.filter((t) => t.ref && recs.has(t.ref) && covers(s, t)).map((t) => t.id)].filter(Boolean) as string[]);
}
export type Done = { proof?: Proof; tx?: M.Tx; usd: number; date: string };
export function done(s: M.State, l: Line, m: string): Done[] {
  const p = plan(s), out: Done[] = [];
  for (const x of p.proofs) {
    if (x.line !== l.id || x.month !== m) continue;
    const tx = x.tx ? s.txs.find((t) => t.id === x.tx) : undefined;
    if (x.tx) { if (tx && !tx.void) out.push({ proof: x, tx, usd: moved(s, tx, l.kind), date: tx.date }); }
    else out.push({ proof: x, usd: M.toUsd(s, x.amount!, x.cur!, x.date), date: x.date! });
  }
  // a confirmed recurring item fulfils its line without any linking
  if (l.rec) for (const tx of s.txs) if (tx.ref === l.rec && tx.month === m && !tx.void && !p.proofs.some((x) => x.tx === tx.id)) out.push({ tx, usd: moved(s, tx, l.kind), date: tx.date });
  return out;
}
export function candidates(s: M.State, l: Line, m: string): M.Tx[] {
  const taken = used(s), t = termsOn(l, m)!, want = M.toUsd(s, t.amount, t.cur, at(m)), a = M.addDays(m + '-01', -10), z = M.addDays(M.monthEnd(m), 10);
  return s.txs.filter((x) => !x.void && !taken.has(x.id) && x.date >= a && x.date <= z && home(s, x) && moved(s, x, l.kind) > 0)
    .sort((x, y) => Math.abs(moved(s, x, l.kind) - want) - Math.abs(moved(s, y, l.kind) - want));
}
export function link(s: M.State, l: Line, m: string, tx: string) {
  if (used(s).has(tx)) throw new Error('Ese movimiento ya está en el plan');
  plan(s).proofs.push({ id: M.uid(), line: l.id, month: m, tx });
}
/** One ledger record, already linked to its line. */
export function record(s: M.State, l: Line, m: string, p: { account: string; amount: number; date: string }): M.Tx {
  const t = termsOn(l, m)!, a = M.account(s, p.account);
  const tx = M.move(s, l.kind === 'income' ? 'in' : 'out', { entity: a.entity, date: p.date, account: a.id, category: M.named(s, a.entity, l.kind, t.category), amount: p.amount, memo: t.name, ...(l.rec ? { ref: l.rec, month: m } : {}) });
  plan(s).proofs.push({ id: M.uid(), line: l.id, month: m, tx: tx.id });
  return tx;
}
/** Puts an income in the household plan: a name, an amount and what arrived. Nothing else travels. */
export function share(us: M.State, id: string | undefined, by: string, m: string, x: { name: string; planned: number; received: number; date: string }): string {
  const t: Terms = { name: x.name, amount: x.planned, cur: 'USD', category: 'Ingreso compartido' }, p = plan(us);
  let l = p.lines.find((y) => y.id === id);
  if (!l) l = add(us, 'income', m, t, false, { by });
  else { valid('income', t); l.only[m] = t; if (l.until && m > l.until) l.until = m; if (m < l.from) l.from = m; l.skip = l.skip.filter((y) => y !== m); }
  p.proofs = p.proofs.filter((y) => y.line !== l!.id || y.month !== m);
  if (x.received > 0) p.proofs.push({ id: M.uid(), line: l.id, month: m, amount: x.received, cur: 'USD', date: x.date });
  return l.id;
}

/* ---------------------------------------------------------------- the month */

/** A closed month keeps the exchange rate it closed with. */
const at = (m: string) => { const e = M.monthEnd(m), t = M.today(); return e < t ? e : t; };
export type Row = { line: Line; t: Terms; planned: number; actual: number };
export type Step = { key: 'min' | 'life' | 'growth'; amount: number; left: number; progress: number };
export type Month = {
  rows: Row[]; loose: { income: M.Tx[]; expense: M.Tx[] }; looseUsd: { income: number; expense: number };
  expected: number; received: number; min: number; life: number; budget: number; spent: number; savings: number; investment: number;
  projected: number; actual: number; steps: Step[];
};
export function month(s: M.State, m: string): Month {
  const rows: Row[] = [];
  for (const line of plan(s).lines) {
    const t = termsOn(line, m);
    if (t) rows.push({ line, t, planned: M.toUsd(s, t.amount, t.cur, at(m)), actual: done(s, line, m).reduce((n, d) => n + d.usd, 0) });
  }
  // records of the month that no line explains still happened, so they count
  const taken = used(s), inMonth = s.txs.filter((t) => !t.void && !taken.has(t.id) && t.date.slice(0, 7) === m && home(s, t));
  const out = (t: M.Tx) => t.lines.filter((l) => M.account(s, l.a).cls === 'expense').reduce((n, l) => n + l.usd, 0);
  const loose = { income: inMonth.filter((t) => t.kind === 'income'), expense: inMonth.filter((t) => out(t) > 0) };
  const looseUsd = { income: loose.income.reduce((n, t) => n + moved(s, t, 'income'), 0), expense: loose.expense.reduce((n, t) => n + out(t), 0) };
  const sum = (test: (r: Row) => boolean, f: (r: Row) => number) => rows.filter(test).reduce((n, r) => n + f(r), 0);
  const inc = (r: Row) => r.line.kind === 'income', exp = (r: Row) => r.line.kind === 'expense', g = targetOn(s, m);
  const expected = sum(inc, (r) => r.planned), received = sum(inc, (r) => r.actual) + looseUsd.income;
  const min = sum((r) => exp(r) && r.t.level !== 'life', (r) => r.planned), life = sum((r) => exp(r) && r.t.level === 'life', (r) => r.planned);
  const budget = min + life, spent = sum(exp, (r) => r.actual) + looseUsd.expense;
  // each level contains the one before it, so an expense is counted once; only money received moves them
  const step = (key: Step['key'], amount: number): Step => ({ key, amount, left: Math.max(0, amount - received), progress: amount ? Math.min(1, received / amount) : 0 });
  return { rows, loose, looseUsd, expected, received, min, life, budget, spent, savings: g.savings, investment: g.investment, projected: expected - budget, actual: received - spent,
    steps: [step('min', min), step('life', budget), step('growth', budget + g.savings + g.investment)] };
}
export const fromMoney = (s: M.State) => s.recurring.filter((r) => !r.off && M.entity(s, r.entity).kind !== 'business' && !plan(s).lines.some((l) => l.rec === r.id));

export function sound(p: any): boolean {
  return Boolean(p && Array.isArray(p.lines) && Array.isArray(p.proofs) && p.targets && typeof p.targets === 'object' &&
    p.lines.every((l: Line) => l.id && l.terms && l.only && Array.isArray(l.skip) && [...Object.values(l.terms), ...Object.values(l.only)].every((t) => Number.isInteger(t.amount) && M.CURS.includes(t.cur))));
}

/** A workspace from any earlier version, ready for this one. */
export function ready(s: M.State): M.State {
  if (s.planner) s.planner = upgrade(s.planner);
  if (s.planner && !sound(s.planner)) throw new Error('El plan de esta copia está dañado');
  plan(s);
  return M.complete(s);
}
