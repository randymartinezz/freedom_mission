/* What Randy wants to own one day. Private to his workspace, and never part of
   net worth: only the account created when something is acquired is. */
import * as M from './model.ts';

export const CATEGORIES = ['Automóviles', 'Relojes', 'Propiedades'] as const;
export const STATUS = ['Aspiracional', 'Planificado', 'En financiación', 'Adquirido'] as const;
export type Wish = {
  id: string; name: string; category: string; model?: string; specs?: string; image?: string; notes?: string; status: (typeof STATUS)[number];
  /** Cents in USD. Missing means nobody has said it yet. */
  price?: number; year?: string; date?: string; priority?: number;
  /** Also part of the long-term collection: the same record, shown twice. */
  collection?: boolean;
  /** An earlier goal with unlock rules: its rules and reserves are this one's. */
  goal?: string; account?: string;
};
export const key = (w: Wish) => w.goal ?? w.id;
export const owned = (w: Wish) => w.status === 'Adquirido';
const order = (a: Wish, b: Wish) => (a.priority ?? 999) - (b.priority ?? 999);
/** With a priority or a date it is a plan; the rest is the collection. */
export const next = (s: M.State) => s.wishes!.filter((w) => !owned(w) && (w.priority || w.year || w.date)).sort(order);
export const collection = (s: M.State, category: string) => s.wishes!.filter((w) => w.category === category && !owned(w) && (w.collection || !(w.priority || w.year || w.date)));

/** Progress is money really set aside. Without a price there is no percentage. */
export function fund(s: M.State, w: Wish): { reserved: number; left?: number; part?: number } {
  const reserved = M.saved(s, key(w));
  return w.price ? { reserved, left: Math.max(0, w.price - reserved), part: Math.min(1, reserved / w.price) } : { reserved };
}
export function setAside(s: M.State, w: Wish, account: string, amount: number) {
  M.reserve(s, key(w), account, amount);
  if (M.saved(s, key(w)) && (w.status === 'Aspiracional' || w.status === 'Planificado')) w.status = 'En financiación';
}
const release = (s: M.State, w: Wish) => { s.reserves = s.reserves.filter((r) => r.goal !== key(w)); };
export function save(s: M.State, w: Wish) {
  if (!w.name.trim()) throw new Error('Escribe un nombre');
  if (w.priority && s.wishes!.some((x) => x.id !== w.id && !owned(x) && x.priority === w.priority)) throw new Error(`La prioridad ${w.priority} ya la tiene otra adquisición`);
  const i = s.wishes!.findIndex((x) => x.id === w.id), clean = JSON.parse(JSON.stringify(w)) as Wish;
  if (i < 0) s.wishes!.push(clean); else s.wishes![i] = clean;
}
export function remove(s: M.State, w: Wish) { release(s, w); s.wishes = s.wishes!.filter((x) => x.id !== w.id); }

export type Got = { how: 'buy'; from: string; amount: number; date: string } | { how: 'value'; amount: number; date: string } | { how: 'link'; account: string };
/** One real asset per wish: a new account, or one that is already there. */
export function acquire(s: M.State, w: Wish, g: Got) {
  if (owned(w)) throw new Error('Ya está en tu patrimonio');
  let id: string;
  if (g.how === 'link') {
    if (M.account(s, g.account)?.cls !== 'asset') throw new Error('Elige el activo');
    if (s.wishes!.some((x) => x.account === g.account)) throw new Error('Ese activo ya está vinculado a otra adquisición');
    id = g.account;
  } else {
    if (!g.amount) throw new Error('Escribe un monto mayor que cero');
    const c = g.how === 'buy' ? M.account(s, g.from) : undefined;
    if (g.how === 'buy' && !c) throw new Error('Elige con qué cuenta pagaste');
    id = M.addAccount(s, { entity: c?.entity ?? M.main(s).id, name: w.name, cls: 'asset', sub: 'property', cur: c?.cur ?? 'USD' }, g.how === 'value' ? g.amount : 0, g.date).id;
    if (g.how === 'buy') M.buyAsset(s, { date: g.date, from: g.from, asset: id, amount: g.amount, memo: w.name });
  }
  release(s, w);
  w.status = 'Adquirido'; w.account = id; delete w.priority;
}
