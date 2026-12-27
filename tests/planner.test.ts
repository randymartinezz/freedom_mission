import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';
import * as P from '../src/planner.ts';

const NOW = M.today().slice(0, 7), next = (n: number) => M.addMonths(NOW, n), T = M.today();
const t = (name: string, amount: number, more: Partial<P.Terms> = {}): P.Terms => ({ name, amount, cur: 'USD', category: 'Other', ...more });
function start() {
  const s = M.fromBoard({ format: 'freedom-mission', companies: ['Alpha'], challenge: { start: '2026-01-01', end: '2026-12-31' }, board: { balance: { assets: [{ label: 'Cash', value: 5000, liquid: true }], debts: [{ label: 'Card', value: 900 }], estimatedEquity: [], monthlyIncome: 0 }, businesses: [], goals: [] } }, M.addDays(T, -200));
  const e = (k: M.Kind) => s.entities.find((x) => x.kind === k)!.id, me = e('personal'), fam = e('family');
  const cash = s.accounts.find((a) => a.name === 'Cash')!.id;
  const home = M.addAccount(s, { entity: fam, name: 'Home', cls: 'asset', sub: 'bank', cur: 'USD' }, 100000, M.addDays(T, -200)).id;
  const spend = (en: string, a: string, n: number, dir: 'in' | 'out' = 'out') => M.move(s, dir, { entity: en, date: T, account: a, category: M.named(s, en, dir === 'in' ? 'income' : 'expense', 'Other'), amount: n, memo: 'x' });
  return { s, me, fam, cash, home, spend };
}
const base = () => {
  const x = start(), { s } = x;
  const pay = P.add(s, 'income', 'randy', NOW, t('Pay', 300000), true), sol = P.add(s, 'income', 'sol', NOW, t('Sol pay', 200000), true);
  P.add(s, 'expense', 'randy', NOW, t('Gym', 50000), true); P.add(s, 'expense', 'sol', NOW, t('Phone', 30000), true);
  const rent = P.add(s, 'expense', 'shared', NOW, t('Rent', 100000, { payer: 'randy', split: { mode: 'percent', randy: 60 } }), true);
  const food = P.add(s, 'expense', 'shared', NOW, t('Food', 40001, { split: { mode: 'amount', randy: 10000 } }), true);
  return { ...x, pay, sol, rent, food };
};

test('break-even per person includes the agreed part, and combined counts shared once', () => {
  const { s } = base(), m = P.month(s, NOW);
  assert.deepEqual([m.randy.breakEven, m.sol.breakEven, m.all.breakEven], [50000 + 60000 + 10000, 30000 + 40000 + 30001, 50000 + 30000 + 100000 + 40001]);
  assert.equal(m.randy.projected, 300000 - 120000);
  assert.equal(m.all.projected, 500000 - 220001);
});
test('income target adds savings and investment, and asks only for what is missing', () => {
  const { s, cash, pay } = base();
  P.setTarget(s, 'randy', NOW, { savings: 20000, investment: 10000 });
  P.record(s, pay, NOW, { account: cash, amount: 130000, date: T });
  const m = P.month(s, NOW);
  assert.deepEqual([m.randy.target, m.randy.toBreakEven, m.randy.toTarget], [150000, 0, 20000]);
  assert.equal(m.all.target, 220001 + 30000); assert.equal(m.sol.target, m.sol.breakEven);
});
test('recording from the plan creates one Money record and never counts twice', () => {
  const { s, cash, rent, me } = base(), n = s.txs.length;
  const tx = P.record(s, rent, NOW, { account: cash, amount: 100000, date: T });
  assert.equal(s.txs.length, n + 1);
  let m = P.month(s, NOW);
  assert.deepEqual([m.all.paid, m.randy.paid, m.sol.paid, m.looseUsd.randy], [100000, 60000, 40000, 0]);
  assert.equal(M.flow(s, me, NOW).expense, 100000);
  assert.throws(() => P.link(s, rent, NOW, tx.id), /already/);
  M.voidTx(s, tx.id, 'x'); m = P.month(s, NOW); assert.equal(m.all.paid, 0);
});
test('an existing movement counts while loose and stays one once linked', () => {
  const { s, fam, home, spend, food } = base();
  const x = spend(fam, home, 38000);
  let m = P.month(s, NOW);
  assert.deepEqual([m.all.paid, m.unsplit, m.randy.paid + m.sol.paid], [38000, 38000, 0]);
  P.plan(s).share = 50; m = P.month(s, NOW); assert.deepEqual([m.randy.paid, m.sol.paid, m.unsplit], [19000, 19000, 0]);
  assert.equal(P.candidates(s, food, NOW)[0].id, x.id);
  P.link(s, food, NOW, x.id); m = P.month(s, NOW);
  assert.equal(m.all.paid, 38000); assert.equal(m.looseUsd.shared, 0); assert.equal(m.randy.paid, Math.round(38000 * 10000 / 40001));
});
test('household transfers, contributions and business money are not income or spending here', () => {
  const { s, cash, home, fam, spend } = base();
  M.transfer(s, { date: T, from: cash, to: home, amount: 60000, memo: '' });
  spend(fam, home, 30000, 'in');
  const biz = M.addAccount(s, { entity: s.entities.find((e) => e.kind === 'business')!.id, name: 'B', cls: 'asset', sub: 'bank', cur: 'USD' }, 0, T);
  spend(biz.entity, biz.id, 90000, 'in'); spend(biz.entity, biz.id, 10000);
  const m = P.month(s, NOW); assert.deepEqual([m.all.received, m.all.paid], [0, 0]);
});
test("Sol's money is hers: confirmed by hand, never from Randy's accounts", () => {
  const { s, cash, sol, pay } = base();
  assert.throws(() => P.record(s, sol, NOW, { account: cash, amount: 1, date: T }), /belongs/);
  assert.throws(() => P.confirm(s, pay, NOW, 1, T), /Money/);
  const n = s.txs.length; P.confirm(s, sol, NOW, 150000, T);
  const m = P.month(s, NOW); assert.deepEqual([m.sol.received, m.randy.received, s.txs.length], [150000, 0, n]);
});
test('recurring lines carry forward and closed months never change', () => {
  const { s } = base(), l = P.add(s, 'expense', 'randy', NOW, t('Net', 5000), true);
  l.from = next(-3); l.terms = { [next(-3)]: t('Net', 5000) };
  P.edit(l, NOW, t('Net', 7000), true);
  assert.deepEqual([-3, -1, 0, 6].map((n) => P.termsOn(l, next(n))!.amount), [5000, 5000, 7000, 7000]);
  P.edit(l, next(2), t('Net', 9000), false);
  assert.deepEqual([1, 2, 3].map((n) => P.termsOn(l, next(n))!.amount), [7000, 9000, 7000]);
  P.edit(l, next(-2), t('Net', 1), true);
  assert.deepEqual([-3, -2, -1, 0].map((n) => P.termsOn(l, next(n))!.amount), [5000, 1, 5000, 7000]);
  P.remove(s, l, next(1), true);
  assert.deepEqual([-3, 0, 1, 5].map((n) => Boolean(P.termsOn(l, next(n)))), [true, true, false, false]);
  const old = P.add(s, 'expense', 'randy', next(-1), t('Old', 1000), true);
  assert.equal(P.termsOn(old, NOW), null);
  P.setTarget(s, 'sol', NOW, { savings: 100, investment: 0 }); P.setTarget(s, 'sol', next(-2), { savings: 5, investment: 0 });
  assert.deepEqual([-2, -1, 0].map((n) => P.targetOn(s, 'sol', next(n)).savings), [5, 0, 0]);
});
test('a confirmed recurring item in Money fulfils its line by itself', () => {
  const { s, me, cash } = start(), cat = M.named(s, me, 'expense', 'Housing');
  s.recurring.push({ id: 'r', dir: 'out', entity: me, name: 'Rent', amount: 20000, account: cash, category: cat, day: 5, from: T, skipped: [] });
  assert.equal(P.fromMoney(s).length, 1);
  const l = P.add(s, 'expense', 'randy', NOW, t('Rent', 20000), true, 'r');
  M.move(s, 'out', { entity: me, date: T, account: cash, category: cat, amount: 21000, memo: '', ref: 'r', month: NOW });
  const m = P.month(s, NOW); assert.deepEqual([m.rows[0].actual, m.all.paid, m.looseUsd.randy, P.fromMoney(s).length], [21000, 21000, 0, 0]);
  P.record(s, l, NOW, { account: cash, amount: 100, date: T }); assert.equal(P.month(s, NOW).all.paid, 21100);
});
test('pesos and euros plan in their currency and report in dollars', () => {
  const { s } = start(); M.setRate(s, T, 'DOP', 60, 'x');
  P.add(s, 'expense', 'shared', NOW, t('Luz', 600000, { cur: 'DOP', split: { mode: 'amount', randy: 150000 } }), true);
  const m = P.month(s, NOW); assert.deepEqual([m.all.breakEven, m.randy.breakEven, m.sol.breakEven], [10000, 2500, 7500]);
});
test('bad plans are refused, older workspaces still open', () => {
  const { s } = start(), sp = (mode: any, randy: number) => () => P.add(s, 'expense', 'shared', NOW, t('x', 100, { split: { mode, randy } }), true);
  assert.throws(sp('percent', 101)); assert.throws(sp('amount', 101)); assert.throws(() => P.add(s, 'income', 'shared', NOW, t('x', 1), true)); assert.throws(() => P.add(s, 'expense', 'sol', NOW, t('x', 0), true));
  delete s.planner; const old = JSON.parse(JSON.stringify(s));
  assert.equal(P.month(M.check(old), NOW).all.breakEven, 0);
  assert.ok(P.sound(P.empty())); assert.ok(!P.sound({ lines: [{}] }));
});
