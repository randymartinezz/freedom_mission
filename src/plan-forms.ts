/* Forms for the monthly plan. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { btn, cash, cents, day, monthName, plain, rows, type Field, type Form, type Values } from './ui.ts';
import { curOf, keepRates, payOptions, rateFields, spend } from './forms.ts';
import { pv } from './plan-screen.ts';
import { ctx, now, ours } from './ctx.ts';

const NEW = '+', { es } = M, s = () => now();
const find = (id: string) => P.plan(s()).lines.find((l) => l.id === id)!;
const past = () => pv.month < M.today().slice(0, 7);
const LEVELS: [string, string][] = [['min', 'Indispensable'], ['life', 'Estilo de vida']];
const LATER: [string, string][] = [['later', 'Este mes y los siguientes'], ['only', 'Solo este mes']];

function categories(kind: P.Line['kind']): [string, string][] {
  const home = new Set(s().entities.filter((e) => e.kind !== 'business').map((e) => e.id)), used = P.plan(s()).lines.filter((l) => l.kind === kind).flatMap((l) => Object.values(l.terms).map((t) => t.category));
  const names = [...new Set([...s().accounts.filter((a) => a.cls === kind && home.has(a.entity)).map((a) => es(a.name)), ...used.map(es)])].sort((a, b) => a.localeCompare(b));
  return [...names.map((n) => [n, n] as [string, string]), [NEW, '+ Nueva categoría']];
}
const fields = (v: Values, kind: P.Line['kind']): Field[] => [
  { n: 'amount', label: kind === 'income' ? 'Ingreso proyectado' : 'Presupuesto', t: 'money' }, { n: 'name', label: 'Nombre' },
  ...(kind === 'expense' ? [{ n: 'level', label: 'Nivel', t: 'seg', o: LEVELS, v: 'min' } as Field] : []),
  { n: 'cur', label: 'Moneda', t: 'select', o: M.CURS.map((c) => [c, c]), v: 'USD' }, ...rateFields([(v.cur || 'USD') as M.Cur], M.today()),
  { n: 'category', label: 'Categoría', t: 'select', o: categories(kind) }, ...(v.category === NEW ? [{ n: 'categoryNew', label: 'Nombre de la categoría' } as Field] : []), { n: 'day', label: 'Día del mes', t: 'number', opt: true }];
function termsOf(v: Values, kind: P.Line['kind']): P.Terms {
  const amount = cents(v.amount), category = v.category === NEW ? v.categoryNew?.trim() : v.category;
  if (!category) throw new Error('Elige una categoría');
  keepRates(v, [v.cur as M.Cur], M.today());
  return { name: (v.name ?? '').trim(), amount, cur: v.cur as M.Cur, category, ...(v.day ? { day: Number(v.day) } : {}), ...(kind === 'expense' ? { level: v.level as P.Level } : {}) };
}
const WHAT: [string, string][] = [['income', 'Ingreso'], ['min', 'Indispensable'], ['life', 'Estilo de vida']];
/** Everything the + does here: a line of the plan, or a door to the rest. */
export function add(): Form {
  const of = (v: Values): P.Line['kind'] => (v.what === 'income' ? 'income' : 'expense'), wait = P.fromMoney(s()).length;
  return {
    title: 'Agregar al plan', what: 'Agregado al plan', button: 'Agregar', values: { cur: 'USD', every: '1', what: 'min' },
    fields: (v) => [{ n: 'what', label: 'Qué agregas', t: 'seg', o: WHAT }, ...fields(v, of(v)).filter((f) => f.n !== 'level'), past() ? { n: 'x', label: `Solo para ${monthName(pv.month)}, porque ese mes ya cerró.`, t: 'note' } : { n: 'every', label: 'Se repite cada mes', t: 'check' }],
    submit: (v) => { P.add(s(), of(v), pv.month, termsOf({ ...v, level: v.what === 'life' ? 'life' : 'min' }, of(v)), Boolean(v.every)); },
    extra: () => `<div class="more"><div>${btn('money-quick', 'Registrar en Dinero')}${btn('plan-targets', 'Ahorro e inversión')}${wait ? btn('plan-bring', `Traer de Dinero (${wait})`) : ''}</div></div>`
  };
}
export function line(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, got = P.done(s(), l, pv.month), sum = got.reduce((n, d) => n + d.usd, 0), many = P.repeats(l) && !past() && !l.by, open = pv.month <= M.today().slice(0, 7), inn = l.kind === 'income', theirs = l.by && l.by !== ctx.me;
  return {
    title: t.name, button: 'Guardar cambios', what: 'Plan actualizado',
    values: { amount: plain(t.amount), name: t.name, cur: t.cur, category: es(t.category), day: String(t.day ?? ''), level: t.level ?? 'min' },
    fields: (v) => l.by ? [{ n: 'x', label: `${theirs ? 'Tu pareja compartió' : 'Compartiste'} este ingreso: ${cash(t.amount)} proyectados y ${cash(sum)} recibidos en ${monthName(pv.month)}. ${theirs ? 'Solo quien lo comparte puede cambiarlo.' : 'Cámbialo desde tu Planificador personal.'}`, t: 'note' }]
      : [...fields(v, l.kind), ...(many ? [{ n: 'scope', label: 'Aplicar a', t: 'select', o: LATER, v: 'later' } as Field] : [])],
    submit: l.by ? undefined : (v) => P.edit(l, pv.month, termsOf(v, l.kind), many && v.scope !== 'only'),
    extra: () => l.by ? (theirs ? '' : `<div class="more"><div>${btn('plan-remove', 'Dejar de compartir', id)}</div></div>`) : `<div class="more"><span class="label">${inn ? 'Recibido' : 'Pagado'} en ${monthName(pv.month)}: ${cash(sum)}</span>
      ${rows(got.map((d) => ({ title: d.tx ? es(d.tx.memo || d.tx.kind) : 'Declarado', sub: `${day(d.date)}${d.tx ? ' · Dinero' : ''}`, value: cash(d.usd), act: d.tx ? 'tx' : undefined, id: d.tx?.id, side: d.proof ? btn('plan-unlink', 'Desvincular', d.proof.id) : '' })), open ? 'Nada todavía.' : 'Este mes no ha empezado.')}
      <div>${open ? btn('plan-record', 'Registrar en Dinero', id) + btn('plan-link', 'Vincular de Dinero', id) : ''}${inn && !ours() ? btn('plan-share', l.sharedAs ? 'Actualizar en pareja' : 'Compartir en pareja', id) : ''}${btn('plan-remove', 'Quitar', id)}</div></div>`
  };
}
export function remove(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, many = P.repeats(l) && !past();
  return { title: `¿Quitar ${t.name}?`, button: 'Quitar', what: 'Quitado del plan', values: {},
    fields: () => [...(many ? [{ n: 'scope', label: 'Quitar de', t: 'select', o: LATER, v: 'later' } as Field] : []), { n: 'x', label: 'Los meses anteriores lo conservan. Los movimientos de Dinero no se borran.', t: 'note' }], submit: (v) => P.remove(s(), l, pv.month, many && v.scope !== 'only') };
}
export function link(id: string): Form {
  const l = find(id), list = P.candidates(s(), l, pv.month);
  return { title: 'Vincular de Dinero', values: {}, fields: () => [{ n: 'x', label: 'Elige el movimiento que corresponde. Se vincula, no se copia.', t: 'note' }],
    extra: () => `<div class="more">${rows(list.slice(0, 30).map((t) => ({ title: es(t.memo || t.kind), sub: day(t.date), value: cash(P.moved(s(), t, l.kind)), act: 'plan-pick', id: `${id}|${t.id}` })), 'No quedan movimientos por vincular cerca de este mes.')}</div>` };
}
export function record(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, inn = l.kind === 'income';
  return {
    title: t.name, button: 'Registrar en Dinero', what: 'Registrado en Dinero', values: { amount: plain(t.amount), date: M.today() },
    fields: (v) => {
      const o: [string, string][] = [...(inn ? [] : payOptions()), ...s().accounts.filter((a) => M.entity(s(), a.entity).kind !== 'business' && (M.isCash(a) || (!inn && a.sub === 'card'))).map((a) => [a.id, `${es(a.name)}${a.cur === 'USD' ? '' : ` (${a.cur})`}`] as [string, string])];
      if (!o.length) return [{ n: 'x', label: 'Primero agrega una cuenta en Dinero.', t: 'note' }];
      if (!v.account) v.account = (o.find(([k]) => curOf(k, t.cur) === t.cur) ?? o[0])[0];
      const cur = curOf(v.account, t.cur);
      return [{ n: 'amount', label: `Monto en ${cur}`, t: 'money' }, { n: 'account', label: inn ? 'Entró en' : 'Pagado con', t: 'select', o }, { n: 'date', label: 'Fecha', t: 'date', max: M.today() }, ...rateFields([cur], v.date || M.today()), { n: 'x', label: `Es un solo movimiento en Dinero, en ${es(t.category)}, ya vinculado al plan.`, t: 'note' }];
    },
    submit: (v) => {
      if (!v.account) throw new Error('Primero agrega una cuenta');
      const cur = curOf(v.account, t.cur), amount = cents(v.amount); keepRates(v, [cur], v.date);
      if (v.account !== 'own' && !v.account.startsWith('mine:')) { P.record(s(), l, pv.month, { account: v.account, amount, date: v.date }); return; }
      const e = M.main(s()).id, tx = spend({ entity: e, date: v.date, account: v.account, category: M.named(s(), e, 'expense', t.category), amount, memo: t.name, cur });
      P.plan(s()).proofs.push({ id: M.uid(), line: id, month: pv.month, tx: tx.id });
    }
  };
}
/** The only door from a private plan to the household: a name, an amount and what arrived. */
export function share(id: string): Form {
  const l = find(id), t = P.termsOn(l, pv.month)!, usd = M.toUsd(s(), t.amount, t.cur), got = P.done(s(), l, pv.month).reduce((n, d) => n + d.usd, 0);
  return {
    title: 'Compartir en pareja', button: 'Compartir', what: 'Compartido en pareja', values: { name: t.name, planned: plain(usd), received: plain(got) || '0' },
    fields: () => [{ n: 'x', label: `Elige qué ve tu pareja en ${monthName(pv.month)}. Solo se envían este nombre y estos montos: ni la cuenta, ni el movimiento, ni tus otros ingresos.`, t: 'note' }, { n: 'name', label: 'Nombre visible' }, { n: 'planned', label: 'Proyectado (USD)', t: 'money' }, { n: 'received', label: 'Recibido (USD)', t: 'money' }],
    submit: (v) => { l.sharedAs = P.share(ctx.shared, l.sharedAs, ctx.me, pv.month, { name: (v.name ?? '').trim(), planned: cents(v.planned), received: cents(v.received || '0'), date: M.today() }); }
  };
}
export function loose(kind: 'income' | 'expense'): Form {
  const list = P.month(s(), pv.month).loose[kind];
  return { title: 'Fuera del plan', values: {}, fields: () => [{ n: 'x', label: 'Estos movimientos de Dinero ya cuentan en lo real. Toca uno para ubicarlo en el plan.', t: 'note' }],
    extra: () => `<div class="more">${rows(list.map((t) => ({ title: es(t.memo || t.kind), sub: day(t.date), value: cash(P.moved(s(), t, kind)), act: 'plan-assign', id: `${kind}|${t.id}` })), 'Todo está ubicado.')}</div>` };
}
export function assign(key: string): Form {
  const [kind, id] = key.split('|') as [P.Line['kind'], string], t = s().txs.find((x) => x.id === id)!, fit = P.month(s(), pv.month).rows.filter((r) => r.line.kind === kind && !r.line.by), usd = P.moved(s(), t, kind), cat = es(t.lines.map((l) => M.account(s(), l.a)).find((a) => a.cls === kind)?.name ?? 'Otros');
  return {
    title: es(t.memo || t.kind), button: 'Ubicar', what: 'Ubicado en el plan', values: {},
    fields: (v) => [{ n: 'x', label: `${day(t.date)} · ${cash(usd, 'USD', true)}`, t: 'note' }, { n: 'line', label: 'Corresponde a', t: 'select', o: [...fit.map((r) => [r.line.id, r.t.name] as [string, string]), [NEW, 'Nuevo, solo este mes']] }, ...(v.line === NEW && kind === 'expense' ? [{ n: 'level', label: 'Nivel', t: 'seg', o: LEVELS, v: 'min' } as Field] : [])],
    submit: (v) => {
      if (!v.line) throw new Error('Elige a qué corresponde');
      const l = v.line === NEW ? P.add(s(), kind, pv.month, { name: es(t.memo) || cat, amount: usd, cur: 'USD', category: cat, ...(kind === 'expense' ? { level: v.level as P.Level } : {}) }, false) : find(v.line);
      P.link(s(), l, pv.month, id);
    }
  };
}
export function targets(): Form {
  const a = P.targetOn(s(), pv.month);
  return {
    title: 'Ahorro e inversión', what: 'Objetivos guardados', values: { savings: plain(a.savings), investment: plain(a.investment) },
    fields: () => [{ n: 'x', label: `Al mes, en USD, ${past() ? `solo para ${monthName(pv.month)}` : `desde ${monthName(pv.month)}`}. Se suman al estilo de vida para formar el nivel de crecimiento.`, t: 'note' }, { n: 'savings', label: 'Ahorro', t: 'number', opt: true }, { n: 'investment', label: 'Inversión', t: 'number', opt: true }],
    submit: (v) => { const n = (x: string) => (x?.trim() ? cents(x) : 0); P.setTarget(s(), pv.month, { savings: n(v.savings), investment: n(v.investment) }); }
  };
}
export function bring(): Form {
  const list = P.fromMoney(s());
  return {
    title: 'Traer de Dinero', button: 'Traer', what: 'Recurrentes agregados al plan', values: Object.fromEntries(list.map((r) => ['r' + r.id, '1'])),
    fields: () => [{ n: 'x', label: 'Cuando confirmes uno en Dinero, el plan lo marcará solo. Nada se copia.', t: 'note' }, ...list.map((r): Field => ({ n: 'r' + r.id, label: `${r.name} · ${cash(r.amount, M.account(s(), r.account).cur)}`, t: 'check' }))],
    submit: (v) => {
      const m = past() ? M.today().slice(0, 7) : pv.month, on = list.filter((r) => v['r' + r.id]);
      if (!on.length) throw new Error('Elige al menos uno');
      for (const r of on) P.add(s(), r.dir === 'in' ? 'income' : 'expense', m, { name: r.name, amount: r.amount, cur: M.account(s(), r.account).cur, category: es(M.account(s(), r.category).name), day: r.day, ...(r.dir === 'out' ? { level: 'min' } : {}) }, true, { rec: r.id });
    }
  };
}
