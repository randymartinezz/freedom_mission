/* The monthly plan for Randy, Sol and what they share. It holds intentions; what
   really happened is read from the Money ledger, so nothing is recorded twice.
   Results are in USD cents. */
import * as M from './model.ts';

export type Who = 'randy' | 'sol';
export type Owner = Who | 'shared';
export const NAMES: Record<Owner, string> = { randy: 'Randy', sol: 'Sol', shared: 'Shared' };
/** Randy's part, as a percent or as a fixed amount. Sol covers the rest, so both always add up. */
export type Split = { mode: 'percent' | 'amount'; randy: number };
export type Terms = { name: string; amount: number; cur: M.Cur; category: string; day?: number; payer?: Who; split?: Split };
export type Line = {
  id: string; kind: 'income' | 'expense'; owner: Owner;
  from: string; until?: string; skip: string[];
  /** Values by the month they start in; each carries forward until the next. */
  terms: Record<string, Terms>;
  /** Values for a single month. */
  only: Record<string, Terms>;
  /** The recurring item in Money that this line plans for. */
  rec?: string;
};
/** What fulfilled a line: a Money record, or an amount confirmed by hand for money that Money does not track. */
export type Proof = { id: string; line: string; month: string; tx?: string; amount?: number; cur?: M.Cur; date?: string };
export type Target = { savings: number; investment: number };
export type Planner = { lines: Line[]; proofs: Proof[]; targets: Record<Who, Record<string, Target>>; share: number | null };

export const empty = (): Planner => ({ lines: [], proofs: [], targets: { randy: {}, sol: {} }, share: null });
export const plan = (s: M.State): Planner => (s.planner ??= empty());

const latest = <T>(by: Record<string, T>, m: string): T | undefined => {
  const k = Object.keys(by).filter((x) => x <= m).sort().pop();
  return k ? by[k] : undefined;
};
const thisMonth = () => M.today().slice(0, 7);

export function termsOn(l: Line, m: string): Terms | null {
  if (m < l.from || (l.until && m > l.until) || l.skip.includes(m)) return null;
  return l.only[m] ?? latest(l.terms, m) ?? null;
}
export const targetOn = (s: M.State, who: Who, m: string): Target => latest(plan(s).targets[who], m) ?? { savings: 0, investment: 0 };
export const repeats = (l: Line) => l.until !== l.from;

/* ---------------------------------------------------------------- changes */

export function valid(kind: Line['kind'], owner: Owner, t: Terms) {
  if (!t.name.trim()) throw new Error('Enter a name');
  if (!Number.isInteger(t.amount) || t.amount <= 0) throw new Error('Enter an amount above zero');
  if (t.day !== undefined && !(Number.isInteger(t.day) && t.day >= 1 && t.day <= 31)) throw new Error('The day goes from 1 to 31');
  if (owner !== 'shared') return;
  if (kind === 'income') throw new Error('Income belongs to Randy or to Sol');
  const p = t.split;
  if (!p || !(p.randy >= 0) || p.randy > (p.mode === 'percent' ? 100 : t.amount)) throw new Error(p?.mode === 'amount' ? "Randy's part cannot be more than the total" : "Randy's share goes from 0 to 100");
}
export function add(s: M.State, kind: Line['kind'], owner: Owner, m: string, t: Terms, every: boolean, rec?: string): Line {
  valid(kind, owner, t);
  // a month that already closed is history: it never spreads into others
  const once = !every || m < thisMonth();
  const l: Line = { id: M.uid(), kind, owner, from: m, ...(once ? { until: m } : {}), skip: [], terms: { [m]: t }, only: {}, ...(rec ? { rec } : {}) };
  plan(s).lines.push(l);
  return l;
}
export function edit(l: Line, m: string, t: Terms, later: boolean) {
  valid(l.kind, l.owner, t);
  if (!later || m < thisMonth()) { l.only[m] = t; return; }
  for (const by of [l.terms, l.only]) for (const k of Object.keys(by)) if (k >= m) delete by[k];
  l.terms[m] = t;
}
/** Earlier months keep the line. Linked Money records stay in Money. */
export function remove(s: M.State, l: Line, m: string, later: boolean) {
  const all = later && m >= thisMonth(), p = plan(s);
  if (all) l.until = M.addMonths(m, -1); else l.skip.push(m);
  p.proofs = p.proofs.filter((x) => x.line !== l.id || (all ? x.month < m : x.month !== m));
}
export function setTarget(s: M.State, who: Who, m: string, t: Target) {
  const by = plan(s).targets[who];
  for (const k of Object.keys(by)) if (k > m) delete by[k];
  // keep closed months as they were
  if (m < thisMonth()) by[M.addMonths(m, 1)] ??= targetOn(s, who, M.addMonths(m, 1));
  by[m] = t;
}

/* ---------------------------------------------------------------- what happened */

/** Dollars a Money record moved for a plan line of this kind. */
export function moved(s: M.State, t: M.Tx, kind: Line['kind']): number {
  const sum = (test: (a: M.Account) => boolean) => t.lines.filter((l) => test(M.account(s, l.a))).reduce((n, l) => n + l.usd, 0);
  if (t.kind === 'debt payment') return kind === 'expense' ? -sum(M.isCash) : 0;
  if (t.kind === 'distribution') return kind === 'income' ? Math.max(0, sum(M.isCash)) : 0;
  return kind === 'income' ? -sum((a) => a.cls === 'income') : sum((a) => a.cls === 'expense');
}
const place = (s: M.State, t: M.Tx) => M.entity(s, t.entity).kind;

function used(s: M.State): Set<string> {
  const p = plan(s), recs = new Set(p.lines.map((l) => l.rec).filter(Boolean));
  return new Set([...p.proofs.map((x) => x.tx), ...s.txs.filter((t) => t.ref && recs.has(t.ref) && covers(s, t)).map((t) => t.id)].filter(Boolean) as string[]);
}
/** A confirmed recurring item in Money fulfils its plan line without any linking. */
function covers(s: M.State, t: M.Tx): boolean {
  const l = plan(s).lines.find((x) => x.rec === t.ref);
  return Boolean(l && t.month && termsOn(l, t.month));
}
export type Done = { proof?: Proof; tx?: M.Tx; usd: number; date: string };
export function done(s: M.State, l: Line, m: string): Done[] {
  const p = plan(s), byHand = p.proofs.filter((x) => x.line === l.id && x.month === m), out: Done[] = [];
  for (const x of byHand) {
    const tx = x.tx ? s.txs.find((t) => t.id === x.tx) : undefined;
    if (x.tx) { if (tx && !tx.void) out.push({ proof: x, tx, usd: moved(s, tx, l.kind), date: tx.date }); }
    else out.push({ proof: x, usd: M.toUsd(s, x.amount!, x.cur!, x.date), date: x.date! });
  }
  if (l.rec) for (const tx of s.txs) if (tx.ref === l.rec && tx.month === m && !tx.void && !p.proofs.some((x) => x.tx === tx.id)) out.push({ tx, usd: moved(s, tx, l.kind), date: tx.date });
  return out;
}
/** Where the money for a line can come from. Sol's own money is not in Randy's Personal entity. */
export const places = (l: Line): M.Kind[] => (l.owner === 'randy' ? ['personal'] : l.owner === 'sol' ? ['family'] : ['family', 'personal']);
/** Only money that is Sol's may be confirmed outside Money. */
export const byHand = (l: Line, t: Terms) => l.owner === 'sol' || (l.owner === 'shared' && t.payer === 'sol');

export function candidates(s: M.State, l: Line, m: string): M.Tx[] {
  const taken = used(s), t = termsOn(l, m)!, want = M.toUsd(s, t.amount, t.cur, at(m));
  const a = M.addDays(m + '-01', -10), z = M.addDays(M.monthEnd(m), 10);
  return s.txs.filter((x) => !x.void && !taken.has(x.id) && x.date >= a && x.date <= z && places(l).includes(place(s, x)) && moved(s, x, l.kind) > 0)
    .sort((x, y) => Math.abs(moved(s, x, l.kind) - want) - Math.abs(moved(s, y, l.kind) - want));
}
export function link(s: M.State, l: Line, m: string, tx: string) {
  if (used(s).has(tx)) throw new Error('That movement is already in the plan');
  plan(s).proofs.push({ id: M.uid(), line: l.id, month: m, tx });
}
export function confirm(s: M.State, l: Line, m: string, amount: number, date: string) {
  const t = termsOn(l, m)!;
  if (!byHand(l, t)) throw new Error('Record this one in Money');
  if (amount <= 0) throw new Error('Enter an amount above zero');
  if (date > M.today()) throw new Error('Use a date up to today');
  plan(s).proofs.push({ id: M.uid(), line: l.id, month: m, amount, cur: t.cur, date });
}
/** One Money record, already linked to its line. */
export function record(s: M.State, l: Line, m: string, p: { account: string; amount: number; date: string }): M.Tx {
  const t = termsOn(l, m)!, a = M.account(s, p.account);
  if (!places(l).includes(M.entity(s, a.entity).kind)) throw new Error('Choose an account that belongs to this person');
  const tx = M.move(s, l.kind === 'income' ? 'in' : 'out', { entity: a.entity, date: p.date, account: a.id, category: M.named(s, a.entity, l.kind, t.category), amount: p.amount, memo: t.name, ...(l.rec ? { ref: l.rec, month: m } : {}) });
  plan(s).proofs.push({ id: M.uid(), line: l.id, month: m, tx: tx.id });
  return tx;
}

/* ---------------------------------------------------------------- the month */

/** A closed month keeps the exchange rate it closed with. */
const at = (m: string) => { const e = M.monthEnd(m), t = M.today(); return e < t ? e : t; };

export type Row = { line: Line; t: Terms; planned: number; actual: number; mine: Record<Who, { planned: number; actual: number }> };
export type Sum = {
  expected: number; received: number; personal: number; shared: number;
  /** All planned expenses this person must cover: the income that leaves nothing over or missing. */
  breakEven: number; paid: number; projected: number; actual: number;
  goal: number; target: number; toBreakEven: number; toTarget: number;
};
export type Month = { rows: Row[]; loose: { income: M.Tx[]; randy: M.Tx[]; shared: M.Tx[] }; looseUsd: { income: number; randy: number; shared: number }; unsplit: number; randy: Sum; sol: Sum; all: Sum };

function parts(t: Terms, usd: number): Record<Who, number> {
  const r = t.split!.mode === 'percent' ? t.split!.randy / 100 : t.split!.randy / t.amount, randy = Math.round(usd * r);
  return { randy, sol: usd - randy };
}
export function month(s: M.State, m: string): Month {
  const rows: Row[] = [];
  for (const line of plan(s).lines) {
    const t = termsOn(line, m);
    if (!t) continue;
    const planned = M.toUsd(s, t.amount, t.cur, at(m)), actual = done(s, line, m).reduce((n, d) => n + d.usd, 0);
    const mine = { randy: { planned: 0, actual: 0 }, sol: { planned: 0, actual: 0 } };
    if (line.owner === 'shared') {
      const a = parts(t, planned), b = parts(t, actual);
      for (const w of ['randy', 'sol'] as const) mine[w] = { planned: a[w], actual: b[w] };
    } else mine[line.owner] = { planned, actual };
    rows.push({ line, t, planned, actual, mine });
  }
  // Money records of the month that no line explains still happened, so they count
  const taken = used(s), inMonth = s.txs.filter((t) => !t.void && !taken.has(t.id) && t.date.slice(0, 7) === m);
  const plainOut = (t: M.Tx) => t.lines.filter((l) => M.account(s, l.a).cls === 'expense').reduce((n, l) => n + l.usd, 0);
  const loose = {
    income: inMonth.filter((t) => place(s, t) === 'personal' && t.kind === 'income'),
    randy: inMonth.filter((t) => place(s, t) === 'personal' && plainOut(t) > 0),
    shared: inMonth.filter((t) => place(s, t) === 'family' && plainOut(t) > 0)
  };
  const looseUsd = { income: loose.income.reduce((n, t) => n + moved(s, t, 'income'), 0), randy: loose.randy.reduce((n, t) => n + plainOut(t), 0), shared: loose.shared.reduce((n, t) => n + plainOut(t), 0) };
  const share = plan(s).share, looseRandy = share === null ? 0 : Math.round((looseUsd.shared * share) / 100);

  const close = (x: Pick<Sum, 'expected' | 'received' | 'personal' | 'shared' | 'paid' | 'goal'>): Sum => {
    const breakEven = x.personal + x.shared, target = breakEven + x.goal;
    return { ...x, breakEven, projected: x.expected - breakEven, actual: x.received - x.paid, target, toBreakEven: Math.max(0, breakEven - x.received), toTarget: Math.max(0, target - x.received) };
  };
  const one = (w: Who): Sum => {
    const pick = (kind: string, f: (r: Row) => number) => rows.filter((r) => r.line.kind === kind).reduce((n, r) => n + f(r), 0), g = targetOn(s, w, m);
    return close({
      expected: pick('income', (r) => r.mine[w].planned), received: pick('income', (r) => r.mine[w].actual) + (w === 'randy' ? looseUsd.income : 0),
      personal: pick('expense', (r) => (r.line.owner === w ? r.planned : 0)), shared: pick('expense', (r) => (r.line.owner === 'shared' ? r.mine[w].planned : 0)),
      paid: pick('expense', (r) => r.mine[w].actual) + (w === 'randy' ? looseUsd.randy + looseRandy : share === null ? 0 : looseUsd.shared - looseRandy),
      goal: g.savings + g.investment
    });
  };
  const randy = one('randy'), sol = one('sol'), unsplit = share === null ? looseUsd.shared : 0;
  // each person's part is already split, so adding both counts a shared expense once
  const all = close({ expected: randy.expected + sol.expected, received: randy.received + sol.received, personal: randy.personal + sol.personal, shared: randy.shared + sol.shared, paid: randy.paid + sol.paid + unsplit, goal: randy.goal + sol.goal });
  return { rows, loose, looseUsd, unsplit, randy, sol, all };
}

/** Recurring items in Money that the plan does not have yet. */
export const fromMoney = (s: M.State) => s.recurring.filter((r) => !r.off && M.entity(s, r.entity).kind !== 'business' && !plan(s).lines.some((l) => l.rec === r.id) && !(r.dir === 'in' && M.entity(s, r.entity).kind === 'family'));

/** A saved plan must make sense before it is trusted. */
export function sound(p: any): boolean {
  return Boolean(p && Array.isArray(p.lines) && Array.isArray(p.proofs) && p.targets?.randy && p.targets?.sol &&
    p.lines.every((l: Line) => l.id && l.terms && l.only && Array.isArray(l.skip) && [...Object.values(l.terms), ...Object.values(l.only)].every((t) => Number.isInteger(t.amount) && M.CURS.includes(t.cur) && (l.owner !== 'shared' || t.split))));
}
