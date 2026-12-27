import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';
import * as P from '../src/planner.ts';
import * as R from '../src/review.ts';
import * as A from '../src/aims.ts';

const T = M.today(), NOW = T.slice(0, 7), next = (n: number) => M.addMonths(NOW, n);
const t = (name: string, amount: number, more: Partial<P.Terms> = {}): P.Terms => ({ name, amount, cur: 'USD', category: 'Otros', level: 'min', ...more });
function start(space: 'personal' | 'shared' = 'personal') {
  const s = M.blank(space), e = M.main(s).id, cash = M.addAccount(s, { entity: e, name: 'Caja', cls: 'asset', sub: 'cash', cur: 'USD' }, 500000, M.addDays(T, -200)).id;
  const spend = (n: number, d = T) => M.move(s, 'out', { entity: e, date: d, account: cash, category: M.named(s, e, 'expense', 'Otros'), amount: n, memo: 'x' });
  return { s, e, cash, spend };
}
const base = () => {
  const x = start(), { s } = x, pay = P.add(s, 'income', NOW, t('Pago', 300000), true);
  const rent = P.add(s, 'expense', NOW, t('Alquiler', 100000), true); P.add(s, 'expense', NOW, t('Cenas', 40000, { level: 'life' }), true);
  P.setTarget(s, NOW, { savings: 20000, investment: 10000 });
  return { ...x, pay, rent };
};

test('equilibrio, resultado y meta cuentan cada gasto una vez', () => {
  const { s } = base(); P.add(s, 'expense', NOW, t('Reparación', 50000), false); const m = P.month(s, NOW);
  assert.deepEqual([m.base, m.budget, m.projected, m.goal], [140000, 190000, 110000, 220000]); assert.deepEqual([P.month(s, next(1)).base, P.month(s, next(1)).budget], [140000, 140000]);
});
test('subir un gasto solo este mes no sube el equilibrio, y los registros con nivel anterior siguen iguales', () => {
  const { s, rent } = base(); P.edit(rent, NOW, t('Alquiler', 130000), false); const m = P.month(s, NOW); assert.deepEqual([m.base, m.budget], [140000, 170000]); assert.equal(P.plan(s).lines[2].terms[NOW].level, 'life');
});
test('lo proyectado no es recibido', () => {
  const { s, pay, cash } = base(); assert.equal(P.month(s, NOW).received, 0); P.record(s, pay, NOW, { account: cash, amount: 120000, date: T }); assert.equal(P.month(s, NOW).received, 120000);
});
test('un movimiento registrado desde el plan existe una sola vez', () => {
  const { s, rent, cash, e } = base(), n = s.txs.length, tx = P.record(s, rent, NOW, { account: cash, amount: 95000, date: T });
  assert.equal(s.txs.length, n + 1); assert.equal(P.month(s, NOW).spent, 95000); assert.equal(M.flow(s, e, NOW).expense, 95000);
  assert.throws(() => P.link(s, rent, NOW, tx.id), /ya está/);
  M.voidTx(s, tx.id, 'x'); assert.equal(P.month(s, NOW).spent, 0);
});
test('lo que no estaba en el plan cuenta, y sigue contando una vez al ubicarlo', () => {
  const { s, rent, spend } = base(), x = spend(90000);
  assert.equal(P.month(s, NOW).spent, 90000); P.link(s, rent, NOW, x.id);
  const m = P.month(s, NOW); assert.deepEqual([m.spent, m.looseUsd.expense], [90000, 0]);
});
test('los negocios y las transferencias no entran al plan personal', () => {
  const { s, cash } = base(), b = M.addEntity(s, 'business', 'N').id, a = M.addAccount(s, { entity: b, name: 'B', cls: 'asset', sub: 'bank', cur: 'USD' }, 0, T).id;
  M.move(s, 'in', { entity: b, date: T, account: a, category: M.named(s, b, 'income', 'Ventas'), amount: 90000, memo: '' }); M.transfer(s, { date: T, from: cash, to: a, amount: 5000, memo: '' });
  const m = P.month(s, NOW); assert.deepEqual([m.received, m.spent], [0, 0]);
});
test('compartir un ingreso envía nombre y montos, nada más', () => {
  const us = M.blank('shared'), id = P.share(us, undefined, 'randy', NOW, { name: 'Ingreso', planned: 200000, received: 50000, date: T });
  assert.equal(P.share(us, id, 'randy', NOW, { name: 'Ingreso', planned: 200000, received: 80000, date: T }), id);
  const m = P.month(us, NOW); assert.deepEqual([m.expected, m.received, us.txs.length, P.plan(us).lines.length], [200000, 80000, 0, 1]);
  P.share(us, id, 'randy', next(1), { name: 'Ingreso', planned: 210000, received: 0, date: T });
  assert.deepEqual([P.month(us, NOW).expected, P.month(us, next(1)).expected, P.month(us, next(2)).expected], [200000, 210000, 0]);
  assert.equal(R.between(us, NOW + '-01', T).income, 80000);
  assert.deepEqual(Object.keys(P.plan(us).proofs[0]).sort(), ['amount', 'cur', 'date', 'id', 'line', 'month']);
});
test('un gasto del hogar pagado con dinero propio no crea deuda ni duplica', () => {
  const mine = start(), us = M.blank('shared'), h = M.main(us).id, pair = 'p';
  M.gaveHome(mine.s, { date: T, account: mine.cash, amount: 70000, memo: 'x', pair }); M.spendOwn(us, { entity: h, date: T, category: M.named(us, h, 'expense', 'Vivienda'), amount: 70000, memo: 'Alquiler', cur: 'USD', pair });
  assert.equal(M.flow(us, h, NOW).expense, 70000); assert.equal(M.flow(mine.s, mine.e, NOW).expense, 0); assert.equal(M.position(mine.s, mine.e).cash, 430000);
  const p = M.position(us, h); assert.deepEqual([p.netWorth, p.debt, p.toPay], [0, 0, 0]);
  assert.equal(JSON.stringify(us).includes(mine.cash), false);
});
test('lo recurrente sigue adelante y los meses cerrados no cambian', () => {
  const { s } = base(), l = P.add(s, 'expense', NOW, t('Net', 5000), true); l.from = next(-3); l.terms = { [next(-3)]: t('Net', 5000) };
  P.edit(l, NOW, t('Net', 7000), true); assert.deepEqual([-3, -1, 0, 6].map((n) => P.termsOn(l, next(n))!.amount), [5000, 5000, 7000, 7000]);
  P.edit(l, next(-2), t('Net', 1), true); assert.deepEqual([-3, -2, -1, 0].map((n) => P.termsOn(l, next(n))!.amount), [5000, 1, 5000, 7000]);
  P.remove(s, l, next(1), true); assert.deepEqual([0, 1].map((n) => Boolean(P.termsOn(l, next(n)))), [true, false]);
  assert.equal(P.termsOn(P.add(s, 'expense', next(-1), t('Viejo', 1), true), NOW), null);
  P.setTarget(s, next(-2), { savings: 5, investment: 0 }); assert.deepEqual([-2, -1, 0].map((n) => P.targetOn(s, next(n)).savings), [5, 0, 20000]);
});
test('un plan con división anterior se convierte sin perder el original ni cargar lo de Sol', () => {
  const old: any = { lines: [{ id: 'a', kind: 'expense', owner: 'shared', from: NOW, skip: [], only: {}, terms: { [NOW]: { name: 'Renta', amount: 100, cur: 'USD', category: 'x', payer: 'randy', split: { mode: 'percent', randy: 50 } } } }, { id: 'b', kind: 'expense', owner: 'sol', from: NOW, skip: [], only: {}, terms: { [NOW]: { name: 'Sol', amount: 7, cur: 'USD', category: 'x' } } }], proofs: [{ id: 'q', line: 'b', month: NOW, amount: 7, cur: 'USD', date: T }], targets: { randy: { [NOW]: { savings: 3, investment: 0 } }, sol: {} }, share: 50 };
  const s = M.blank('personal'); s.planner = JSON.parse(JSON.stringify(old)); P.ready(s);
  const m = P.month(s, NOW); assert.deepEqual([m.budget, m.savings, P.plan(s).lines.length, P.plan(s).proofs.length], [100, 3, 1, 0]);
  assert.deepEqual(P.plan(s).old, old); assert.equal(JSON.stringify(P.plan(s).lines).includes('split'), false);
  const again = JSON.stringify(s.planner); P.ready(s); assert.equal(JSON.stringify(s.planner), again);
});
test('pesos y euros se planifican en su moneda y se reportan en dólares', () => {
  const { s } = start(); M.setRate(s, T, 'DOP', 60, 'x'); P.add(s, 'expense', NOW, t('Luz', 600000, { cur: 'DOP' }), true); assert.equal(P.month(s, NOW).budget, 10000);
});
test('el cierre conserva cada versión y pide motivo para corregir', () => {
  const { s, spend } = start(), m = next(-1), d = m + '-10'; spend(1000, d);
  assert.throws(() => R.close(s, NOW, 'randy'), /termina/); R.close(s, m, 'randy'); assert.equal(R.drifted(s, m), false);
  spend(500, d); assert.equal(R.drifted(s, m), true); assert.throws(() => R.close(s, m, 'randy'), /motivo/); R.close(s, m, 'sol', 'Faltaba un gasto');
  const c = R.closing(s, m)!; assert.deepEqual(c.versions.map((v) => v.data.expense), [1000, 1500]); assert.equal(R.drifted(s, m), false);
});
test('las metas de dinero leen lo real y las demás avanzan a mano', () => {
  const { s, e } = start(), a: A.Aim = { id: 'a', title: 'x', category: 'x', priority: 'Alta', kind: 'money', metric: 'cash', base: 0, target: 1000000, history: [], created: T };
  assert.equal(A.state(s, a).progress, 0.5);
  s.bills.push({ id: 'b', dir: 'in', entity: e, contact: '', memo: '', amount: 900000, cur: 'USD', issued: T, due: T }); assert.equal(A.state(s, a).progress, 0.5);
  const b: A.Aim = { ...a, kind: 'count', metric: undefined, base: 85, target: 70 }; assert.equal(A.state(s, b).label, 'Por empezar'); A.setValue(b, 77.5); A.setValue(b, 77.5); assert.deepEqual([A.state(s, b).progress, b.history.length], [0.5, 1]);
});
test('lo comprometido suma pagos y mínimos próximos', () => {
  const { s, e } = start(); s.bills.push({ id: 'b', dir: 'out', entity: e, contact: '', memo: '', amount: 5000, cur: 'USD', issued: T, due: M.addDays(T, 5) }, { id: 'c', dir: 'out', entity: e, contact: '', memo: '', amount: 9000, cur: 'USD', issued: T, due: M.addDays(T, 50) });
  assert.equal(M.committed(s, e), 5000);
});
