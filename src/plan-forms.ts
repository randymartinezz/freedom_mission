/* Forms for the Planner. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { btn, cash, cents, day, monthName, plain, rows, type Field, type Form, type Values } from './ui.ts';
import { keepRates, rateFields } from './forms.ts';
import { pv } from './plan-screen.ts';

let s: M.State;
export const use = (state: M.State) => { s = state; };
const NEW = '+';
const WHO: [string, string][] = [['randy', 'Randy'], ['sol', 'Sol']];
const find = (id: string) => P.plan(s).lines.find((l) => l.id === id)!;
const past = () => pv.month < M.today().slice(0, 7);

function categories(kind: P.Line['kind']): [string, string][] {
  const home = new Set(s.entities.filter((e) => e.kind !== 'business').map((e) => e.id));
  const used = P.plan(s).lines.filter((l) => l.kind === kind).flatMap((l) => Object.values(l.terms).map((t) => t.category));
  const names = [...new Set([...s.accounts.filter((a) => a.cls === kind && home.has(a.entity)).map((a) => a.name), ...used])].filter((n) => !n.startsWith('Contribution')).sort((a, b) => a.localeCompare(b));
  return [...names.map((n) => [n, n] as [string, string]), [NEW, '+ New category']];
}
const fields = (v: Values, kind: P.Line['kind'], owner: P.Owner): Field[] => [
  { n: 'amount', label: kind === 'income' ? 'Expected amount' : 'Planned amount', t: 'money' },
  { n: 'name', label: 'Name' }, { n: 'cur', label: 'Currency', t: 'select', o: M.CURS.map((c) => [c, c]), v: 'USD' }, ...rateFields([(v.cur || 'USD') as M.Cur], M.today()),
  { n: 'category', label: 'Category', t: 'select', o: categories(kind) }, ...(v.category === NEW ? [{ n: 'categoryNew', label: 'New category' } as Field] : []),
  { n: 'day', label: 'Day of the month', t: 'number', opt: true },
  ...(owner === 'shared' ? [
    { n: 'payer', label: 'Who pays it', t: 'select', opt: true, o: WHO } as Field,
    { n: 'mode', label: 'Split by', t: 'select', o: [['percent', 'Percent'], ['amount', 'Amount']], v: 'percent' } as Field,
    { n: 'part', label: v.mode === 'amount' ? `Randy covers (${v.cur || 'USD'})` : 'Randy covers (%)', t: 'number', v: P.plan(s).share === null ? undefined : v.mode === 'amount' ? undefined : String(P.plan(s).share), hint: 'Sol covers the rest' } as Field] : [])
];
function termsOf(v: Values, owner: P.Owner): P.Terms {
  const amount = cents(v.amount), category = v.category === NEW ? v.categoryNew?.trim() : v.category;
  if (!category) throw new Error('Choose a category');
  keepRates(v, [v.cur as M.Cur], M.today());
  const n = Number(v.part);
  if (owner === 'shared' && (!v.part?.trim() || !(n >= 0))) throw new Error('Enter what Randy covers');
  return { name: (v.name ?? '').trim(), amount, cur: v.cur as M.Cur, category, ...(v.day ? { day: Number(v.day) } : {}),
    ...(owner === 'shared' ? { ...(v.payer ? { payer: v.payer as P.Who } : {}), split: v.mode === 'amount' ? { mode: 'amount', randy: cents(v.part, 'part') } : { mode: 'percent', randy: n } } : {}) };
}

export function add(kind: P.Line['kind'], owner: P.Owner): Form {
  return {
    title: kind === 'income' ? 'New income' : 'New expense', what: 'Added to the plan', button: 'Add to the plan', values: { owner, cur: 'USD' },
    fields: (v) => [...fields(v, kind, v.owner as P.Owner),
      { n: 'owner', label: kind === 'income' ? 'Whose income' : 'Whose expense', t: 'select', o: kind === 'income' ? WHO : [...WHO, ['shared', 'Shared household']] },
      past() ? { n: 'x', label: `Only for ${monthName(pv.month)}, because that month is closed.`, t: 'note' } : { n: 'every', label: 'Repeats every month', t: 'check', v: '1' }],
    submit: (v) => { P.add(s, kind, v.owner as P.Owner, pv.month, termsOf(v, v.owner as P.Owner), Boolean(v.every)); }
  };
}

const LATER: [string, string][] = [['later', 'This and later months'], ['only', 'This month only']];
export function line(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, got = P.done(s, l, pv.month), sum = got.reduce((n, d) => n + d.usd, 0), many = P.repeats(l) && !past();
  const open = pv.month <= M.today().slice(0, 7), said = l.kind === 'income' ? 'Received' : 'Paid';
  return {
    title: t.name, button: 'Save changes', what: 'Plan updated',
    values: { amount: plain(t.amount), name: t.name, cur: t.cur, category: t.category, day: String(t.day ?? ''), payer: t.payer ?? '', mode: t.split?.mode ?? 'percent', part: t.split ? (t.split.mode === 'amount' ? String(t.split.randy / 100) : String(t.split.randy)) : '' },
    fields: (v) => [...fields(v, l.kind, l.owner), ...(many ? [{ n: 'scope', label: 'Apply to', t: 'select', o: LATER, v: 'later' } as Field] : [])],
    submit: (v) => P.edit(l, pv.month, termsOf(v, l.owner), many && v.scope !== 'only'),
    extra: () => `<div class="more"><span class="label">${said} in ${monthName(pv.month)}: ${cash(sum)}</span>
      ${rows(got.map((d) => ({ title: d.tx ? d.tx.memo || d.tx.kind : 'Confirmed by hand', sub: `${day(d.date)}${d.tx ? ' · Money' : ''}`, value: cash(d.usd), act: d.tx ? 'tx' : undefined, id: d.tx?.id, side: d.proof ? btn('plan-unlink', d.tx ? 'Unlink' : 'Remove', d.proof.id) : '' })), open ? `Nothing ${said.toLowerCase()} yet.` : 'This month has not started.')}
      <div>${open ? btn('plan-link', 'Link from Money', id) + btn('plan-record', 'Record in Money', id) + (P.byHand(l, t) ? btn('plan-confirm', 'Confirm by hand', id) : '') : ''}${btn('plan-remove', 'Remove', id)}</div></div>`
  };
}
export function remove(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, many = P.repeats(l) && !past();
  return {
    title: `Remove ${t.name}?`, button: 'Remove', what: 'Removed from the plan',
    fields: () => [...(many ? [{ n: 'scope', label: 'Remove from', t: 'select', o: LATER, v: 'later' } as Field] : []), { n: 'x', label: 'Earlier months keep it. Movements recorded in Money are not deleted.', t: 'note' }],
    submit: (v) => P.remove(s, l, pv.month, many && v.scope !== 'only')
  };
}
export function link(id: string): Form {
  const l = find(id), list = P.candidates(s, l, pv.month);
  return {
    title: 'Link from Money', fields: () => [{ n: 'x', label: 'Choose the movement that matches. It is linked, not copied.', t: 'note' }],
    extra: () => `<div class="more">${rows(list.slice(0, 30).map((t) => ({ title: t.memo || t.kind, sub: `${day(t.date)} · ${M.entity(s, t.entity).name}`, value: cash(P.moved(s, t, l.kind)), act: 'plan-pick', id: `${id}|${t.id}` })), 'No movements left to link around this month.')}</div>`
  };
}
export function record(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, ok = P.places(l), left = Math.max(0, t.amount - (t.cur === 'USD' ? P.done(s, l, pv.month).reduce((n, d) => n + d.usd, 0) : 0));
  return {
    title: t.name, button: 'Record in Money', what: 'Recorded in Money', values: { amount: plain(left || t.amount), date: M.today() },
    fields: (v) => {
      const o = s.accounts.filter((a) => ok.includes(M.entity(s, a.entity).kind) && (M.isCash(a) || (l.kind === 'expense' && a.sub === 'card'))).map((a) => [a.id, `${M.entity(s, a.entity).name} · ${a.name}${a.cur === 'USD' ? '' : ` (${a.cur})`}`] as [string, string]);
      if (!o.length) return [{ n: 'x', label: `Add a ${ok.map((k) => (k === 'family' ? 'Family' : 'Personal')).join(' or ')} account in Money first.${P.byHand(l, t) ? ' Or confirm it by hand.' : ''}`, t: 'note' }];
      if (!v.account) v.account = (s.accounts.find((a) => o.some(([k]) => k === a.id) && a.cur === t.cur) ?? { id: o[0][0] }).id;
      const cur = M.account(s, v.account).cur;
      return [{ n: 'amount', label: `Amount in ${cur}`, t: 'money' }, { n: 'account', label: l.kind === 'income' ? 'Received in' : 'Paid from', t: 'select', o }, { n: 'date', label: 'Date', t: 'date', max: M.today() }, ...rateFields([cur], v.date || M.today()), { n: 'x', label: `One movement in Money, under ${t.category}, already linked to your plan.`, t: 'note' }];
    },
    submit: (v) => {
      if (!v.account) throw new Error('Add an account first');
      keepRates(v, [M.account(s, v.account).cur], v.date);
      P.record(s, l, pv.month, { account: v.account, amount: cents(v.amount), date: v.date });
    }
  };
}
export function confirm(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!;
  return {
    title: t.name, button: 'Confirm', what: 'Confirmed in the plan', values: { amount: plain(t.amount), date: M.today() },
    fields: () => [{ n: 'amount', label: `Amount in ${t.cur}`, t: 'money' }, { n: 'date', label: 'Date', t: 'date', max: M.today() }, { n: 'x', label: "For Sol's own money, which Money does not track. It stays in the plan and does not change your accounts.", t: 'note' }],
    submit: (v) => P.confirm(s, l, pv.month, cents(v.amount), v.date)
  };
}
export function loose(key: string): Form {
  const list = P.month(s, pv.month).loose[key as 'income'], kind = key === 'income' ? 'income' : 'expense';
  return {
    title: 'Not in the plan', fields: () => [{ n: 'x', label: 'These movements from Money already count in your actual figures. Tap one to match it with the plan.', t: 'note' }],
    extra: () => `<div class="more">${rows(list.map((t) => ({ title: t.memo || t.kind, sub: `${day(t.date)} · ${M.entity(s, t.entity).name}`, value: cash(P.moved(s, t, kind)), act: 'plan-assign', id: `${kind}|${t.id}` })), 'Everything is matched.')}</div>`
  };
}
export function assign(key: string): Form {
  const [kind, id] = key.split('|') as [P.Line['kind'], string], t = s.txs.find((x) => x.id === id)!, place = M.entity(s, t.entity).kind;
  const fit = P.month(s, pv.month).rows.filter((r) => r.line.kind === kind && P.places(r.line).includes(place));
  const usd = P.moved(s, t, kind), cat = t.lines.map((l) => M.account(s, l.a)).find((a) => a.cls === kind)?.name ?? 'Other', owner: P.Owner = place === 'family' ? 'shared' : 'randy';
  const canAdd = owner === 'randy' || P.plan(s).share !== null;
  return {
    title: t.memo || t.kind, button: 'Match', what: 'Matched with the plan',
    fields: () => [{ n: 'x', label: `${day(t.date)} · ${M.entity(s, t.entity).name} · ${cash(usd, 'USD', true)}`, t: 'note' },
      { n: 'line', label: 'Belongs to', t: 'select', o: [...fit.map((r) => [r.line.id, `${r.t.name} (${P.NAMES[r.line.owner]})`] as [string, string]), ...(canAdd ? [[NEW, 'New item, this month only'] as [string, string]] : [])] },
      ...(canAdd ? [] : [{ n: 'y', label: 'To add it as a new shared item, first set the household share in Savings and shares.', t: 'note' } as Field])],
    submit: (v) => {
      if (!v.line) throw new Error('Choose where it belongs');
      const l = v.line === NEW ? P.add(s, kind, owner, pv.month, { name: t.memo || cat, amount: usd, cur: 'USD', category: cat, ...(owner === 'shared' ? { split: { mode: 'percent', randy: P.plan(s).share! } } : {}) }, false) : find(v.line);
      P.link(s, l, pv.month, id);
    }
  };
}
export function targets(): Form {
  const a = P.targetOn(s, 'randy', pv.month), b = P.targetOn(s, 'sol', pv.month), share = P.plan(s).share;
  const f = (n: string, label: string): Field => ({ n, label, t: 'number', opt: true });
  return {
    title: 'Savings and shares', what: 'Targets saved', values: { rs: plain(a.savings), ri: plain(a.investment), ss: plain(b.savings), si: plain(b.investment), share: share === null ? '' : String(share) },
    fields: () => [{ n: 'x', label: `Monthly goals in USD, ${past() ? `only for ${monthName(pv.month)}` : `from ${monthName(pv.month)} on`}. They are added to break-even to set the income target.`, t: 'note' },
      f('rs', 'Randy saves'), f('ri', 'Randy invests'), f('ss', 'Sol saves'), f('si', 'Sol invests'),
      { n: 'y', label: 'Usual household split. It fills in new shared expenses and divides Family spending that is not in the plan.', t: 'note' }, { ...f('share', 'Randy covers (%)'), hint: 'Sol covers the rest' }],
    submit: (v) => {
      const n = (x: string) => (x?.trim() ? cents(x, 'goal') : 0), p = v.share?.trim() ? Number(v.share) : null;
      if (p !== null && !(p >= 0 && p <= 100)) throw new Error("Randy's share goes from 0 to 100");
      P.setTarget(s, 'randy', pv.month, { savings: n(v.rs), investment: n(v.ri) }); P.setTarget(s, 'sol', pv.month, { savings: n(v.ss), investment: n(v.si) });
      P.plan(s).share = p;
    }
  };
}
/** Plan lines that follow the recurring items Money already has. */
export function bring(): Form {
  const list = P.fromMoney(s), shared = list.some((r) => M.entity(s, r.entity).kind === 'family');
  return {
    title: 'Bring in from Money', button: 'Bring in', what: 'Recurring items added to the plan', values: { ...Object.fromEntries(list.map((r) => ['r' + r.id, '1'])), ...(P.plan(s).share === null ? {} : { share: String(P.plan(s).share) }) },
    fields: () => [{ n: 'x', label: 'When you confirm one of these in Money, the plan marks it as done. Nothing is copied.', t: 'note' }, ...list.map((r): Field => ({ n: 'r' + r.id, label: `${r.name} · ${cash(r.amount, M.account(s, r.account).cur)}`, t: 'check' })),
      ...(shared ? [{ n: 'share', label: 'Randy covers (%)', t: 'number', hint: 'For household items. Sol covers the rest.' } as Field] : [])],
    submit: (v) => {
      const m = past() ? M.today().slice(0, 7) : pv.month, pickd = list.filter((r) => v['r' + r.id]);
      if (!pickd.length) throw new Error('Choose at least one');
      for (const r of pickd) {
        const fam = M.entity(s, r.entity).kind === 'family';
        if (fam && !v.share?.trim()) throw new Error('Enter what Randy covers');
        P.add(s, r.dir === 'in' ? 'income' : 'expense', fam ? 'shared' : 'randy', m, { name: r.name, amount: r.amount, cur: M.account(s, r.account).cur, category: M.account(s, r.category).name, day: r.day, ...(fam ? { split: { mode: 'percent', randy: Number(v.share) } } : {}) }, true, r.id);
      }
    }
  };
}
