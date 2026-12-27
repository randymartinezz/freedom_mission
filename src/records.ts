/* A workspace as separate records, so two people can edit without overwriting
   each other and the database can check each one. */
import type { State } from './model.ts';

const KEY: Record<string, (x: any) => string> = {
  entities: (x) => x.id, accounts: (x) => x.id, txs: (x) => x.id, contacts: (x) => x.id, deals: (x) => x.id, tasks: (x) => x.id, bills: (x) => x.id,
  recurring: (x) => x.id, goals: (x) => x.id, decisions: (x) => x.id, rates: (x) => `${x.date}|${x.cur}`, reserves: (x) => `${x.goal}|${x.account}`, challenges: (x) => x.start,
  habits: (x) => x.id, marks: (x) => x.id, aims: (x) => x.id, closings: (x) => x.id, reminders: (x) => x.id, wishes: (x) => x.id
};
export type Rec = { c: string; id: string; data: any };
export const name = (r: { c: string; id: string }) => `${r.c}/${r.id}`;

export function split(s: State): Map<string, Rec> {
  const out = new Map<string, Rec>(), put = (c: string, id: string, data: any) => {
    if (out.has(`${c}/${id}`)) throw new Error(`Registro repetido: ${c}`);
    out.set(`${c}/${id}`, { c, id, data });
  };
  for (const c in KEY) ((s as any)[c] ?? []).forEach((item: any, n: number) => put(c, KEY[c](item), { n, item }));
  for (const d in s.days) put('days', d, { item: s.days[d] });
  // two people write history at once: each line is named by its moment and author, never by its place
  s.log.forEach((item) => { const id = `${item.at}|${(item as any).by ?? ''}`; let k = 0; while (out.has(`log/${id}|${k}`)) k++; put('log', `${id}|${k}`, { n: 0, item }); });
  s.planner?.lines.forEach((item, n) => put('plan_lines', item.id, { n, item }));
  s.planner?.proofs.forEach((item, n) => put('plan_proofs', item.id, { n, item }));
  put('meta', 'main', { format: s.format, version: s.version, board: s.board, planner: s.planner ? { targets: s.planner.targets, ...(s.planner.old ? { old: s.planner.old } : {}) } : null });
  return out;
}
/** null when the workspace has never been started. */
export function join(list: Rec[]): State | null {
  const meta = list.find((r) => r.c === 'meta')?.data;
  if (!meta) return null;
  const of = (c: string) => list.filter((r) => r.c === c).sort((a, b) => a.data.n - b.data.n || (a.id < b.id ? -1 : 1)).map((r) => r.data.item);
  const s: any = { format: meta.format, version: meta.version, example: false, board: meta.board, log: of('log'), days: Object.fromEntries(list.filter((r) => r.c === 'days').map((r) => [r.id, r.data.item])) };
  for (const c in KEY) s[c] = of(c);
  if (meta.planner) s.planner = { ...meta.planner, lines: of('plan_lines'), proofs: of('plan_proofs') };
  return s;
}
/** The same text for the same content, whatever order the database gives the keys. */
export function text(x: any): string {
  if (Array.isArray(x)) return `[${x.map((y) => (y === undefined ? 'null' : text(y))).join()}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + text(x[k])).join()}}`;
  return JSON.stringify(x);
}
/** What counts as a change: the content. The place in the list moves when the other person adds or removes something. */
export const print = (data: any): string => text({ ...data, n: undefined });
export type Seen = Map<string, { text: string; v: number }>;
export type Change = { c: string; id: string; v: number; data: any };
export function changes(now: Map<string, Rec>, seen: Seen, versions: Map<string, number>): Change[] {
  const out: Change[] = [];
  for (const [k, r] of now) if (seen.get(k)?.text !== print(r.data)) out.push({ c: r.c, id: r.id, v: versions.get(k) ?? 0, data: r.data });
  for (const [k, x] of seen) if (!now.has(k)) { const i = k.indexOf('/'); out.push({ c: k.slice(0, i), id: k.slice(i + 1), v: x.v, data: null }); }
  return out;
}
