import type { Planner } from './planner.ts';
import type { Habit, Mark } from './habits.ts';
import { starters } from './habits.ts';
import type { Aim } from './aims.ts';
import type { Closing } from './review.ts';

/* The financial core: no screen code and no storage. Every total is worked out
   from the ledger. Money is held in whole cents. */

export type Cur = 'USD' | 'DOP' | 'EUR';
export const CURS: Cur[] = ['USD', 'DOP', 'EUR'];
export type Kind = 'personal' | 'family' | 'business';
export type Cls = 'asset' | 'liability' | 'income' | 'expense' | 'equity';

export type Entity = {
  id: string; kind: Kind; name: string;
  /** Percent that counts toward consolidated net worth. null: not confirmed, so left out. */
  share: number | null;
  legal?: string; taxRate?: number;
};
export type Account = {
  id: string; entity: string; name: string; cls: Cls; sub: string; cur: Cur;
  estimated?: boolean; budget?: number;
  contact?: string; baseline?: number; min?: number; dueDay?: number; rate?: number;
  shortTerm?: boolean; consumer?: boolean;
  checked?: { date: string; balance: number };
  /** Percent of a shared asset or debt that is Randy's. Sol has the rest. */
  randy?: number;
};
/** Debits are positive, credits negative, and `usd` always adds up to zero. */
export type Line = { a: string; amt: number; usd: number };
export type Tx = {
  id: string; entity: string; date: string; kind: string; memo: string; lines: Line[];
  contact?: string; pair?: string; ref?: string; month?: string;
  /** Set when no account says the currency: spending paid with personal money. */
  cur?: Cur;
  void?: { at: string; reason: string };
};
export type Contact = { id: string; name: string; type: string; company?: string; phone?: string; email?: string; notes?: string };
export const STAGES = ['Lead', 'Contacted', 'Proposal', 'Won', 'Lost'] as const;
export type Deal = {
  id: string; entity: string; contact: string; name: string; value: number; cur: Cur;
  stage: (typeof STAGES)[number]; since: string; bill?: string;
};
export type Task = { id: string; title: string; due: string; contact?: string; entity?: string; done?: string };
/** Money expected in (`in`) or owed out (`out`). It is not in the ledger until it moves. */
export type Bill = {
  id: string; dir: 'in' | 'out'; entity: string; contact: string; memo: string; amount: number; cur: Cur;
  issued: string; due: string; cancelled?: boolean;
};
export type Recurring = {
  id: string; dir: 'in' | 'out'; entity: string; name: string; amount: number;
  account: string; category: string; day: number; from: string; skipped: string[]; off?: boolean;
};
export type Rate = { date: string; cur: Cur; perUsd: number; source: string };
export type Rule = { text: string; metric?: 'netWorth' | 'liquidNetWorth' | 'consumerDebt' | 'saved'; op?: '>=' | '<='; value?: number; met?: boolean };
export type Goal = { id: string; name: string; label?: string; price: number; priceNote?: string; purpose?: string; image?: string; rules: Rule[] };
export type Reserve = { goal: string; account: string; amount: number };
export type Decision = { id: string; date: string; title: string; verdict: string; reason: string; entity?: string };
export type State = {
  format: 'freedom-mission-app'; version: 1; example: boolean;
  entities: Entity[]; accounts: Account[]; txs: Tx[]; contacts: Contact[]; deals: Deal[]; tasks: Task[];
  bills: Bill[]; recurring: Recurring[]; rates: Rate[]; goals: Goal[]; reserves: Reserve[]; decisions: Decision[];
  board: any; challenges: { start: string; end: string }[]; days: Record<string, any>;
  log: { at: string; what: string; by?: string }[];
  /** Absent in workspaces saved before the Planner existed. */
  planner?: Planner;
  habits?: Habit[]; marks?: Mark[]; aims?: Aim[]; closings?: Closing[]; wishes?: import('./wishes.ts').Wish[]; reminders?: { id: string; time: string }[];
};

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);

/* ---------------------------------------------------------------- dates */

const two = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
let tz = 'America/Santo_Domingo';
export const zone = () => tz;
/** Every date in the app follows the person's zone, wherever the phone is. */
export const setZone = (z: string) => { tz = z; };
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
export const addDays = (d: string, n: number) => iso(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + n));
export const addMonths = (m: string, n: number) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).slice(0, 7);
export const monthEnd = (m: string) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7), 0));
const onDay = (m: string, day: number) => `${m}-${two(Math.min(day, +monthEnd(m).slice(8)))}`;

/* ---------------------------------------------------------------- lookups */

export const entity = (s: State, id: string) => s.entities.find((e) => e.id === id)!;
export const account = (s: State, id: string) => s.accounts.find((a) => a.id === id)!;
export const isCash = (a: Account) => a.cls === 'asset' && (a.sub === 'bank' || a.sub === 'cash');
export const contactName = (s: State, id?: string) => s.contacts.find((c) => c.id === id)?.name ?? '';

/** Units of `cur` per dollar on a date: the latest known by then, else the first known. */
export function rateOn(s: State, cur: Cur, date: string): number | null {
  if (cur === 'USD') return 1;
  const known = s.rates.filter((r) => r.cur === cur).sort((a, b) => (a.date < b.date ? -1 : 1));
  return ([...known].reverse().find((r) => r.date <= date) ?? known[0])?.perUsd ?? null;
}
export function toUsd(s: State, amount: number, cur: Cur, date = today()): number {
  const r = rateOn(s, cur, date);
  if (!r) throw new Error(`Primero agrega la tasa de cambio de ${cur}`);
  return Math.round(amount / r);
}
export function setRate(s: State, date: string, cur: Cur, perUsd: number, source: string) {
  if (cur === 'USD') return;
  if (!(perUsd > 0)) throw new Error(`Escribe cuántos ${cur} equivalen a 1 USD`);
  s.rates = s.rates.filter((r) => !(r.date === date && r.cur === cur));
  s.rates.push({ date, cur, perUsd, source });
}

/** An entity's system account or category, created on first use. */
export function named(s: State, e: string, cls: Cls, name: string): string {
  const found = s.accounts.find((a) => a.entity === e && a.cls === cls && es(a.name).toLowerCase() === es(name.trim()).toLowerCase());
  if (found) return found.id;
  const a: Account = { id: uid(), entity: e, name: name.trim(), cls, sub: cls === 'equity' ? 'system' : 'category', cur: 'USD' };
  s.accounts.push(a);
  return a.id;
}

/* ---------------------------------------------------------------- posting */

export function post(s: State, t: Omit<Tx, 'id'> & { id?: string }): Tx {
  const tx = { ...t, id: t.id ?? uid() } as Tx;
  if (!/^\d{4}-\d\d-\d\d$/.test(tx.date) || tx.date > today()) throw new Error('Aquí va dinero que ya se movió. Usa una fecha hasta hoy.');
  if (tx.lines.length < 2) throw new Error('Falta un lado del movimiento');
  for (const l of tx.lines) {
    if (!Number.isInteger(l.amt) || !Number.isInteger(l.usd)) throw new Error('Monto no válido');
    if (account(s, l.a)?.entity !== tx.entity) throw new Error('Un movimiento no puede mezclar entidades');
  }
  if (tx.lines.reduce((n, l) => n + l.usd, 0) !== 0) throw new Error('Los dos lados no cuadran');
  s.txs.push(tx);
  return tx;
}

const positive = (n: number) => {
  if (!Number.isInteger(n) || n <= 0) throw new Error('Escribe un monto mayor que cero');
};

type Move = { entity: string; date: string; account: string; category: string; amount: number; memo: string; contact?: string; ref?: string; month?: string };

/** Income collected, or an expense paid from cash or charged to a card. */
export function move(s: State, dir: 'in' | 'out', m: Move): Tx {
  positive(m.amount);
  const usd = toUsd(s, m.amount, account(s, m.account).cur, m.date);
  const k = dir === 'in' ? 1 : -1;
  return post(s, {
    entity: m.entity, date: m.date, kind: dir === 'in' ? 'income' : 'expense', memo: m.memo, contact: m.contact, ref: m.ref, month: m.month,
    lines: [{ a: m.account, amt: k * m.amount, usd: k * usd }, { a: m.category, amt: -k * m.amount, usd: -k * usd }]
  });
}

export const LINK = 'Transfers between entities';
export const OPENING = 'Opening balance';

/** The amount and currency a record is shown with. */
export const shown = (s: State, t: Tx): { amt: number; cur: Cur } => ({ amt: t.lines[0].amt, cur: t.cur ?? account(s, t.lines[0].a).cur });

/** Between own accounts. Across entities it becomes two linked records, never income. */
export function transfer(s: State, p: { date: string; from: string; to: string; amount: number; received?: number; memo: string }): Tx[] {
  positive(p.amount);
  if (p.from === p.to) throw new Error('Elige dos cuentas distintas');
  const a = account(s, p.from), b = account(s, p.to);
  const got = a.cur === b.cur ? p.amount : p.received ?? 0;
  positive(got);
  const out = toUsd(s, p.amount, a.cur, p.date);
  if (a.entity === b.entity) {
    const inn = a.cur === b.cur ? out : toUsd(s, got, b.cur, p.date);
    const lines = [{ a: a.id, amt: -p.amount, usd: -out }, { a: b.id, amt: got, usd: inn }];
    if (inn !== out) lines.push({ a: named(s, a.entity, 'equity', 'Exchange difference'), amt: out - inn, usd: out - inn });
    return [post(s, { entity: a.entity, date: p.date, kind: 'transfer', memo: p.memo, lines })];
  }
  const kb = entity(s, b.entity).kind, ka = entity(s, a.entity).kind;
  const kind = kb === 'business' ? 'contribution' : ka === 'business' ? 'distribution' : 'support';
  const pair = uid();
  // both records carry the same dollars, so they cancel out exactly
  return [
    post(s, { entity: a.entity, date: p.date, kind, memo: p.memo, pair,
      lines: [{ a: a.id, amt: -p.amount, usd: -out }, { a: named(s, a.entity, 'equity', LINK), amt: out, usd: out }] }),
    post(s, { entity: b.entity, date: p.date, kind, memo: p.memo, pair,
      lines: [{ a: b.id, amt: got, usd: out }, { a: named(s, b.entity, 'equity', LINK), amt: -out, usd: -out }] })
  ];
}

/** Principal lowers the debt; only interest and fees are an expense. */
export function payDebt(s: State, p: { date: string; debt: string; from: string; principal: number; interest: number; memo: string }): Tx {
  const d = account(s, p.debt), c = account(s, p.from);
  if (d.entity !== c.entity) throw new Error('Paga la deuda desde la misma entidad o transfiere antes el dinero');
  if (d.cur !== c.cur) throw new Error('Paga desde una cuenta en la misma moneda de la deuda');
  if (p.interest < 0 || p.principal < 0) throw new Error('Escribe un monto mayor que cero');
  positive(p.principal + p.interest);
  if (p.principal > owed(s, d.id)) throw new Error('Eso es más de lo que se debe');
  const u1 = toUsd(s, p.principal, d.cur, p.date), u2 = toUsd(s, p.interest, d.cur, p.date);
  const lines = [{ a: c.id, amt: -(p.principal + p.interest), usd: -(u1 + u2) }];
  if (p.principal) lines.push({ a: d.id, amt: p.principal, usd: u1 });
  if (p.interest) lines.push({ a: named(s, d.entity, 'expense', 'Interest & fees'), amt: p.interest, usd: u2 });
  return post(s, { entity: d.entity, date: p.date, kind: 'debt payment', memo: p.memo, contact: d.contact, ref: d.id, lines });
}

/** Moves an account to a stated value: opening balances and revaluations. */
export function setValue(s: State, a: Account, value: number, date: string, reason: string, kind: string): Tx | null {
  const signed = a.cls === 'liability' ? -value : value;
  const now = balances(s).get(a.id) ?? { amt: 0, usd: 0 };
  const amt = signed - now.amt;
  if (!amt) return null;
  const usd = toUsd(s, amt, a.cur, date);
  return post(s, { entity: a.entity, date, kind, memo: reason,
    lines: [{ a: a.id, amt, usd }, { a: named(s, a.entity, 'equity', kind === 'opening' ? OPENING : 'Value changes'), amt: -amt, usd: -usd }] });
}

export function buyAsset(s: State, p: { date: string; from: string; asset: string; amount: number; memo: string }): Tx {
  positive(p.amount);
  const c = account(s, p.from);
  const usd = toUsd(s, p.amount, c.cur, p.date);
  return post(s, { entity: c.entity, date: p.date, kind: 'investment', memo: p.memo,
    lines: [{ a: c.id, amt: -p.amount, usd: -usd }, { a: p.asset, amt: p.amount, usd }] });
}

/** Nothing is deleted: a voided record stays visible and stops counting. */
export function voidTx(s: State, id: string, reason: string) {
  const t = s.txs.find((x) => x.id === id)!;
  for (const x of s.txs) if (!x.void && (x.id === id || (t.pair && x.pair === t.pair))) x.void = { at: new Date().toISOString(), reason };
}

/* ---------------------------------------------------------------- reading */

export function balances(s: State, to = '9999', from = '0000'): Map<string, { amt: number; usd: number }> {
  const m = new Map<string, { amt: number; usd: number }>();
  for (const t of s.txs) {
    if (t.void || t.date > to || t.date < from) continue;
    for (const l of t.lines) {
      const b = m.get(l.a) ?? { amt: 0, usd: 0 };
      b.amt += l.amt; b.usd += l.usd;
      m.set(l.a, b);
    }
  }
  return m;
}
export const owed = (s: State, id: string) => -(balances(s).get(id)?.amt ?? 0);

export type Position = {
  cash: number; reserved: number; available: number; assets: number; estimated: number;
  debt: number; consumerDebt: number; netWorth: number; liquidNetWorth: number; toCollect: number; toPay: number;
};

/** One entity on a date, in USD cents at that date's exchange rates. */
export function position(s: State, e: string, date = today()): Position {
  const b = balances(s, date);
  const p: Position = { cash: 0, reserved: 0, available: 0, assets: 0, estimated: 0, debt: 0, consumerDebt: 0, netWorth: 0, liquidNetWorth: 0, toCollect: 0, toPay: 0 };
  let short = 0;
  for (const a of s.accounts) {
    if (a.entity !== e || (a.cls !== 'asset' && a.cls !== 'liability')) continue;
    const amt = b.get(a.id)?.amt ?? 0;
    const v = amt ? toUsd(s, amt, a.cur, date) : 0;
    if (a.cls === 'liability') {
      p.debt -= v;
      if (a.shortTerm) short -= v;
      if (a.consumer) p.consumerDebt -= v;
    } else if (a.estimated) p.estimated += v;
    else {
      p.assets += v;
      if (isCash(a)) p.cash += v;
    }
  }
  for (const r of s.reserves) {
    const a = account(s, r.account);
    if (a.entity === e && r.amount) p.reserved += toUsd(s, r.amount, a.cur, date);
  }
  for (const x of s.bills) {
    if (x.entity !== e) continue;
    const left = open(s, x);
    if (left) p[x.dir === 'in' ? 'toCollect' : 'toPay'] += toUsd(s, left, x.cur, date);
  }
  p.available = p.cash - p.reserved;
  p.netWorth = p.assets - p.debt;
  p.liquidNetWorth = p.cash - short;
  return p;
}

/** Everything that counts as yours: each entity by its confirmed share. */
export function consolidated(s: State, date = today()): Position & { left: Entity[] } {
  const sum = { cash: 0, reserved: 0, available: 0, assets: 0, estimated: 0, debt: 0, consumerDebt: 0, netWorth: 0, liquidNetWorth: 0, toCollect: 0, toPay: 0 };
  for (const e of s.entities) {
    if (e.share === null) continue;
    const p = position(s, e.id, date);
    for (const k in sum) sum[k as keyof Position] += Math.round((p[k as keyof Position] * e.share) / 100);
  }
  return { ...sum, left: s.entities.filter((e) => e.share === null) };
}

export type Flow = { income: number; expense: number; net: number; invested: number; moneyIn: number; moneyOut: number; byCategory: Map<string, number> };

/** What happened in one entity during a month. Transfers are kept apart. */
export function flow(s: State, e: string, month: string): Flow {
  const f: Flow = { income: 0, expense: 0, net: 0, invested: 0, moneyIn: 0, moneyOut: 0, byCategory: new Map() };
  for (const t of s.txs) {
    if (t.void || t.entity !== e || t.date.slice(0, 7) !== month) continue;
    for (const l of t.lines) {
      const a = account(s, l.a);
      if (a.cls === 'income') f.income -= l.usd;
      if (a.cls === 'expense') f.expense += l.usd;
      if (a.cls === 'income' || a.cls === 'expense') f.byCategory.set(a.id, (f.byCategory.get(a.id) ?? 0) + (a.cls === 'income' ? -l.usd : l.usd));
      if (t.kind === 'investment' && !isCash(a) && a.cls === 'asset') f.invested += l.usd;
      if (t.pair && a.cls === 'equity') { if (l.usd < 0) f.moneyIn -= l.usd; else f.moneyOut += l.usd; }
    }
  }
  f.net = f.income - f.expense;
  return f;
}

export const settled = (s: State, b: Bill) =>
  s.txs.filter((t) => t.ref === b.id && !t.void).reduce((n, t) => n + Math.abs(t.lines[0].amt), 0);
export const open = (s: State, b: Bill) => (b.cancelled ? 0 : Math.max(0, b.amount - settled(s, b)));
export function billStatus(s: State, b: Bill): string {
  if (b.cancelled) return 'Cancelled';
  const left = open(s, b);
  if (!left) return b.dir === 'in' ? 'Collected' : 'Paid';
  if (b.due < today()) return 'Overdue';
  return left < b.amount ? 'Partial' : 'Open';
}
export function settle(s: State, b: Bill, p: { date: string; account: string; category: string; amount: number }): Tx {
  if (p.amount > open(s, b)) throw new Error('Eso es más de lo que falta');
  if (account(s, p.account).cur !== b.cur) throw new Error(`Usa una cuenta en ${b.cur}`);
  return move(s, b.dir, { ...p, entity: b.entity, memo: b.memo, contact: b.contact, ref: b.id });
}

/* ---------------------------------------------------------------- ahead */

export type Due = { date: string; usd: number; text: string; type: 'bill' | 'debt' | 'recurring'; id: string; entity: string; month?: string; late: boolean };

/** Expected movements up to a date. Projections, never mixed with the ledger. */
export function ahead(s: State, e: string, until: string): Due[] {
  const now = today(), out: Due[] = [];
  for (const b of s.bills) {
    const left = b.entity === e ? open(s, b) : 0;
    if (left && b.due <= until) out.push({ date: b.due, usd: toUsd(s, left, b.cur) * (b.dir === 'in' ? 1 : -1), text: `${b.memo} · ${contactName(s, b.contact)}`, type: 'bill', id: b.id, entity: e, late: b.due < now });
  }
  const months: string[] = [];
  for (let m = now.slice(0, 7); m <= until.slice(0, 7); m = addMonths(m, 1)) months.push(m);
  for (const r of s.recurring) {
    if (r.entity !== e || r.off) continue;
    for (const m of months) {
      const date = onDay(m, r.day);
      if (date > until || date < r.from || r.skipped.includes(m) || s.txs.some((t) => !t.void && t.ref === r.id && t.month === m)) continue;
      out.push({ date, usd: toUsd(s, r.amount, account(s, r.account).cur) * (r.dir === 'in' ? 1 : -1), text: r.name, type: 'recurring', id: r.id, entity: e, month: m, late: date < now });
    }
  }
  for (const d of s.accounts) {
    if (d.entity !== e || d.cls !== 'liability' || !d.dueDay || !d.min) continue;
    let left = owed(s, d.id);
    for (const m of months) {
      const date = onDay(m, d.dueDay), pay = Math.min(left, d.min);
      if (pay <= 0 || date > until || s.txs.some((t) => !t.void && t.ref === d.id && t.date.slice(0, 7) === m)) continue;
      left -= pay;
      out.push({ date, usd: -toUsd(s, pay, d.cur), text: `Pago de ${d.name}`, type: 'debt', id: d.id, entity: e, month: m, late: date < now });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Cash expected in `days`. Late collections are left out: they already failed to arrive once. */
export function forecast(s: State, e: string, days: number): number {
  return position(s, e).cash + ahead(s, e, addDays(today(), days)).filter((d) => !(d.late && d.type === 'bill' && d.usd > 0)).reduce((n, d) => n + d.usd, 0);
}

/* ---------------------------------------------------------------- goals */

/** The next step of real net worth. The first one is US$100,000. */
export function milestone(s: State, netWorth: number): { target: number; part: number; left: number } {
  const steps = (s.board.roadmap?.length ? [...s.board.roadmap] : [100000]).map((n: number) => n * 100).sort((a: number, b: number) => a - b), target = steps.find((n: number) => n > netWorth) ?? steps[steps.length - 1];
  return { target, part: Math.max(0, Math.min(1, netWorth / target)), left: Math.max(0, target - netWorth) };
}


export const saved = (s: State, goal: string) =>
  s.reserves.filter((r) => r.goal === goal && r.amount).reduce((n, r) => n + toUsd(s, r.amount, account(s, r.account).cur), 0);

export function ruleMet(s: State, g: Goal, r: Rule): boolean {
  if (!r.metric) return Boolean(r.met);
  const p = position(s, main(s).id);
  const v = r.metric === 'saved' ? saved(s, g.id) : p[r.metric];
  return r.op === '<=' ? v <= r.value! : v >= r.value!;
}

export function reserve(s: State, goal: string, acc: string, amount: number) {
  if (!Number.isInteger(amount) || amount < 0) throw new Error('Escribe un monto válido');
  const others = s.reserves.filter((r) => r.account === acc && r.goal !== goal).reduce((n, r) => n + r.amount, 0);
  if (amount + others > (balances(s).get(acc)?.amt ?? 0)) throw new Error('Esa cuenta no tiene suficiente dinero libre');
  s.reserves = s.reserves.filter((r) => !(r.goal === goal && r.account === acc));
  if (amount) s.reserves.push({ goal, account: acc, amount });
}

/** The entity a workspace is about: Personal in a private one, the household in the shared one. */
export const main = (s: State): Entity => s.entities.find((e) => e.kind === 'personal') ?? s.entities.find((e) => e.kind === 'family') ?? s.entities[0];

/** Cash that is already spoken for in the next 30 days: bills, repeating costs and debt minimums. */
export const committed = (s: State, e: string): number => -ahead(s, e, addDays(today(), 30)).filter((d) => d.usd < 0).reduce((n, d) => n + d.usd, 0);
/** Income collected in a month, businesses apart. */
export const collected = (s: State, month: string): number => s.entities.filter((e) => e.kind !== 'business').reduce((n, e) => n + flow(s, e.id, month).income, 0);

/** Household spending paid with somebody's own money. It is not a debt between them. */
export const OWN = 'Dinero personal';
export function spendOwn(s: State, m: Omit<Move, 'account'> & { cur: Cur; pair?: string }): Tx {
  positive(m.amount);
  const usd = toUsd(s, m.amount, m.cur, m.date);
  return post(s, { entity: m.entity, date: m.date, kind: 'expense', memo: m.memo, contact: m.contact, pair: m.pair, ref: m.ref, month: m.month, cur: m.cur,
    lines: [{ a: named(s, m.entity, 'equity', OWN), amt: -m.amount, usd: -usd }, { a: m.category, amt: m.amount, usd }] });
}
/** The private side of the same payment: money that left for the household. */
export function gaveHome(s: State, p: { date: string; account: string; amount: number; memo: string; pair: string }): Tx {
  positive(p.amount);
  const a = account(s, p.account), usd = toUsd(s, p.amount, a.cur, p.date);
  return post(s, { entity: a.entity, date: p.date, kind: 'support', memo: p.memo, pair: p.pair, lines: [{ a: a.id, amt: -p.amount, usd: -usd }, { a: named(s, a.entity, 'equity', LINK), amt: p.amount, usd }] });
}

/** Names the app itself created before it spoke Spanish. */
const ES: Record<string, string> = {
  [LINK]: 'Transferencias entre entidades', [OPENING]: 'Saldo inicial', 'Exchange difference': 'Diferencia cambiaria', 'Value changes': 'Cambios de valor', 'Interest & fees': 'Intereses y cargos', Salary: 'Salario', Commissions: 'Comisiones', 'Other income': 'Otros ingresos',
  Train: 'Entrenar', Read: 'Leer', Mindset: 'Mentalidad', 'Future wealth': 'Riqueza futura', 'Current income': 'Ingreso actual', 'Physical capacity': 'Capacidad física', Knowledge: 'Conocimiento', 'Mental clarity': 'Claridad mental',
  Housing: 'Vivienda', Food: 'Comida', Transport: 'Transporte', Health: 'Salud', 'Family support': 'Apoyo familiar', Subscriptions: 'Suscripciones', Taxes: 'Impuestos', Other: 'Otros', Groceries: 'Supermercado', Utilities: 'Servicios del hogar', Children: 'Hijos', Leisure: 'Ocio',
  Sales: 'Ventas', Services: 'Servicios', Marketing: 'Marketing', Contractors: 'Colaboradores', Operations: 'Operaciones', 'Contribution · Sol': 'Aporte de Sol', Transfer: 'Transferencia', 'Cash savings': 'Ahorros en efectivo', 'Credit card': 'Tarjeta de crédito', Family: 'Familia',
  income: 'ingreso', expense: 'gasto', transfer: 'transferencia', contribution: 'aporte de capital', distribution: 'retiro del negocio', support: 'aporte al hogar', 'debt payment': 'pago de deuda', opening: 'saldo inicial', revaluation: 'cambio de valor', investment: 'inversión',
  asset: 'activo', liability: 'deuda', equity: 'patrimonio', bank: 'banco', cash: 'efectivo', property: 'propiedad', card: 'tarjeta', loan: 'préstamo', other: 'otro', personal: 'personal', family: 'familia', business: 'negocio',
  Client: 'Cliente', Lead: 'Prospecto', Supplier: 'Proveedor', Creditor: 'Acreedor', Overdue: 'Vencido', Partial: 'Parcial', Open: 'Pendiente', Collected: 'Cobrado', Paid: 'Pagado', Cancelled: 'Cancelado'
};
export const es = (x: string) => ES[x] ?? x;

/** Fills in what a workspace saved by an earlier version does not have. */
export function complete(s: State): State {
  s.habits ??= []; s.marks ??= []; s.aims ??= []; s.closings ??= []; s.reminders ??= []; s.wishes ??= [];
  return s;
}

/* ---------------------------------------------------------------- starting out */

export const CATEGORIES: Record<Kind, { income: string[]; expense: string[] }> = {
  personal: { income: ['Salario', 'Comisiones', 'Otros ingresos'], expense: ['Vivienda', 'Comida', 'Transporte', 'Salud', 'Apoyo familiar', 'Suscripciones', 'Impuestos', 'Intereses y cargos', 'Otros'] },
  family: { income: ['Otros ingresos'], expense: ['Vivienda', 'Supermercado', 'Servicios del hogar', 'Transporte', 'Restaurantes', 'Viajes', 'Salud', 'Ocio', 'Intereses y cargos', 'Otros'] },
  business: { income: ['Ventas', 'Servicios', 'Otros ingresos'], expense: ['Software', 'Marketing', 'Colaboradores', 'Operaciones', 'Impuestos', 'Intereses y cargos', 'Otros'] }
};

export function addEntity(s: State, kind: Kind, name: string): Entity {
  if (!name.trim()) throw new Error('Escribe un nombre');
  if (s.entities.some((e) => e.name.toLowerCase() === name.trim().toLowerCase())) throw new Error('Ese nombre ya existe');
  const e: Entity = { id: uid(), kind, name: name.trim(), share: kind === 'personal' ? 100 : null };
  s.entities.push(e);
  for (const cls of ['income', 'expense'] as const) for (const c of CATEGORIES[kind][cls]) named(s, e.id, cls, c);
  return e;
}

export function addAccount(s: State, a: Omit<Account, 'id'>, opening: number, date: string): Account {
  if (!a.name.trim()) throw new Error('Escribe un nombre');
  if (s.accounts.some((x) => x.entity === a.entity && x.cls === a.cls && x.name.toLowerCase() === a.name.trim().toLowerCase())) throw new Error('Ese nombre ya existe');
  const acc = { ...a, name: a.name.trim(), id: uid() };
  s.accounts.push(acc);
  setValue(s, acc, opening, date, OPENING, 'opening');
  return acc;
}

/** A workspace with no figures at all. */
export function blank(space: 'personal' | 'shared'): State {
  const y = today().slice(0, 4), s: State = {
    format: 'freedom-mission-app', version: 1, example: false, entities: [], accounts: [], txs: [], contacts: [], deals: [], tasks: [], bills: [], recurring: [], rates: [], goals: [], reserves: [], decisions: [],
    board: { balance: { assets: [], debts: [], estimatedEquity: [], monthlyIncome: 0 }, position: [], roadmap: [], goals: [], protect: [], businesses: [], vision: [], standard: [] },
    challenges: [{ start: `${y}-01-01`, end: `${y}-12-31` }], days: {}, log: []
  };
  if (space === 'personal') addEntity(s, 'personal', 'Personal'); else { addEntity(s, 'family', 'Hogar').share = 100; s.habits = starters(today()); }
  return complete(s);
}

/** Builds a workspace from the original Freedom Mission data file. */
export function fromBoard(f: any, date: string): State {
  if (f?.format !== 'freedom-mission' || !f.board?.balance || !Array.isArray(f.board.goals)) throw new Error('Ese archivo no es de Freedom Mission');
  const s: State = {
    format: 'freedom-mission-app', version: 1, example: false, entities: [], accounts: [], txs: [], contacts: [], deals: [], tasks: [],
    bills: [], recurring: [], rates: [], goals: [], reserves: [], decisions: [], board: f.board,
    challenges: [f.challenge], days: f.days ?? {}, log: []
  };
  const me = addEntity(s, 'personal', 'Personal').id;
  addEntity(s, 'family', 'Family');
  for (const n of f.companies ?? f.board.businesses.map((b: any) => b.name)) addEntity(s, 'business', n);
  const c = (n: number) => Math.round(n * 100), b = f.board.balance;
  for (const a of b.assets) addAccount(s, { entity: me, name: a.label, cls: 'asset', sub: a.liquid ? 'cash' : 'property', cur: 'USD' }, c(a.value), date);
  for (const a of b.estimatedEquity) addAccount(s, { entity: me, name: a.label + ' (participación)', cls: 'asset', sub: 'investment', cur: 'USD', estimated: true }, c(a.value), date);
  for (const d of b.debts) addAccount(s, { entity: me, name: d.label, cls: 'liability', sub: 'card', cur: 'USD', shortTerm: d.shortTerm, consumer: true, baseline: c(d.value) }, c(d.value), date);
  s.goals = f.board.goals.map((g: any) => ({
    id: g.id, name: g.name, label: g.label, price: c(g.price), priceNote: g.priceNote, purpose: g.purpose, image: g.image,
    rules: g.unlock.map((text: string): Rule => {
      const n = c(Number((text.match(/\$([\d,]+)/)?.[1] ?? '0').replace(/,/g, '')));
      if (/consumer debt/i.test(text)) return { text, metric: 'consumerDebt', op: '<=', value: 0 };
      if (/liquid net worth/i.test(text)) return { text, metric: 'liquidNetWorth', op: '>=', value: n };
      if (/net worth/i.test(text)) return { text, metric: 'netWorth', op: '>=', value: n };
      if (/fully saved/i.test(text)) return { text, metric: 'saved', op: '>=', value: n };
      return { text, met: false };
    })
  }));
  return s;
}

/** Collected personal income: the last full month that has any, else the original reference figure. */
export function monthlyIncome(s: State): { usd: number; reference: boolean } {
  const me = main(s).id;
  const last = flow(s, me, addMonths(today().slice(0, 7), -1)).income;
  return last ? { usd: last, reference: false } : { usd: Math.round((s.board.balance.monthlyIncome ?? 0) * 100), reference: true };
}

/** A restored file must hold together before it replaces anything. */
export function check(x: any): State {
  if (x?.format !== 'freedom-mission-app' || x.version !== 1) throw new Error('Ese archivo no es una copia de Freedom Mission');
  for (const k of ['entities', 'accounts', 'txs', 'contacts', 'deals', 'tasks', 'bills', 'recurring', 'rates', 'goals', 'reserves', 'decisions', 'challenges', 'log'])
    if (!Array.isArray(x[k])) throw new Error('La copia está incompleta');
  const own = new Map<string, string>(x.accounts.map((a: Account) => [a.id, a.entity]));
  for (const t of x.txs as Tx[])
    if (t.lines.reduce((n, l) => n + l.usd, 0) !== 0 || t.lines.some((l) => own.get(l.a) !== t.entity)) throw new Error('La copia tiene un movimiento que no cuadra');
  return x as State;
}

export function csv(s: State): string {
  // a leading = + - @ in text would run as a formula in a spreadsheet
  const q = (v: string | number) => `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v)).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [['fecha', 'entidad', 'tipo', 'descripcion', 'contacto', 'cuenta', 'clase', 'moneda', 'monto', 'monto_usd', 'unidades_por_usd', 'estado', 'registro']];
  for (const t of [...s.txs].sort((a, b) => (a.date < b.date ? -1 : 1)))
    for (const l of t.lines) {
      const a = account(s, l.a), cash = a.cls === 'asset' || a.cls === 'liability';
      const cur = cash ? a.cur : l.amt === l.usd ? 'USD' : t.cur ?? account(s, t.lines[0].a).cur;
      rows.push([t.date, entity(s, t.entity).name, es(t.kind), t.memo, contactName(s, t.contact), es(a.name), es(a.cls), cur, l.amt / 100, l.usd / 100, l.usd ? +(l.amt / l.usd).toFixed(6) : 1, t.void ? 'anulado' : 'vigente', t.id]);
    }
  return '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n');
}
