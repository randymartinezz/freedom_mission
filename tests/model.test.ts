import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';

const file = () => ({ format: 'freedom-mission', companies: ['Alpha', 'Beta'], challenge: { start: '2026-01-01', end: '2026-12-31' },
  board: { balance: { assets: [{ label: 'Car', value: 18000 }, { label: 'Cash', value: 3000, liquid: true }], debts: [{ label: 'Card', value: 6000, shortTerm: true }],
    estimatedEquity: [{ label: 'Alpha', value: 10000 }], monthlyIncome: 4000 }, businesses: [],
    goals: [{ id: 'g', name: 'G', price: 6000, unlock: ['Consumer Debt = $0', '$1,000 fully saved in cash', '$10,000 Net Worth', '$50,000 Liquid Net Worth', 'No financing'] }] } });
const T = M.today(), MO = T.slice(0, 7);
function start() {
  const s = M.fromBoard(file(), M.addDays(T, -100));
  const e = (n: string) => s.entities.find((x) => x.name === n)!.id;
  const a = (en: string, n: string) => s.accounts.find((x) => x.entity === e(en) && x.name === n)!.id;
  const biz = M.addAccount(s, { entity: e('Alpha'), name: 'Bank', cls: 'asset', sub: 'bank', cur: 'USD' }, 0, T).id;
  return { s, e, a, biz };
}
const balanced = (s: M.State) => s.txs.every((t) => t.lines.reduce((n, l) => n + l.usd, 0) === 0);

test('opening figures match the original app', () => {
  const { s, e } = start(), p = M.position(s, e('Personal'));
  assert.deepEqual([p.netWorth, p.liquidNetWorth, p.debt, p.estimated], [1500000, -300000, 600000, 1000000]);
  assert.deepEqual(M.monthlyIncome(s), { usd: 400000, reference: true });
});
test('a transfer between entities is never income and cancels out', () => {
  const { s, e, a, biz } = start();
  s.entities.forEach((x) => (x.share = 100));
  const before = M.consolidated(s).netWorth;
  const r = M.transfer(s, { date: T, from: a('Personal', 'Cash'), to: biz, amount: 50000, memo: '' });
  assert.equal(r[0].kind, 'contribution');
  for (const n of ['Personal', 'Alpha']) { const f = M.flow(s, e(n), MO); assert.equal(f.income + f.expense, 0); }
  assert.equal(M.flow(s, e('Alpha'), MO).moneyIn, 50000);
  assert.equal(M.consolidated(s).netWorth, before);
  M.voidTx(s, r[1].id, 'x');
  assert.ok(r.every((t) => t.void)); assert.ok(balanced(s));
});
test('businesses stay out until ownership is confirmed, then count by share', () => {
  const { s, e, a, biz } = start();
  M.move(s, 'in', { entity: e('Alpha'), date: T, account: biz, category: a('Alpha', 'Ventas'), amount: 100000, memo: '' });
  assert.equal(M.consolidated(s).netWorth, 1500000);
  M.entity(s, e('Alpha')).share = 40;
  assert.equal(M.consolidated(s).netWorth, 1540000);
});
test('money to collect counts only when collected, in parts, never beyond', () => {
  const { s, e, a, biz } = start();
  const b: M.Bill = { id: 'b', dir: 'in', entity: e('Alpha'), contact: '', memo: 'Site', amount: 100000, cur: 'USD', issued: T, due: M.addDays(T, 10) };
  s.bills.push(b);
  let p = M.position(s, e('Alpha'));
  assert.deepEqual([p.toCollect, p.netWorth, M.flow(s, e('Alpha'), MO).income], [100000, 0, 0]);
  const t = M.settle(s, b, { date: T, account: biz, category: a('Alpha', 'Ventas'), amount: 40000 });
  p = M.position(s, e('Alpha'));
  assert.deepEqual([p.toCollect, p.netWorth, M.billStatus(s, b)], [60000, 40000, 'Partial']);
  assert.equal(M.forecast(s, e('Alpha'), 30), 100000);
  assert.throws(() => M.settle(s, b, { date: T, account: biz, category: a('Alpha', 'Ventas'), amount: 60001 }));
  M.voidTx(s, t.id, 'x'); assert.equal(M.open(s, b), 100000);
  b.due = M.addDays(T, -1); assert.equal(M.forecast(s, e('Alpha'), 30), 0);
});
test('card spending is one expense, paying the card is none, interest is', () => {
  const { s, e, a } = start(), me = e('Personal'), card = a('Personal', 'Card'), cash = a('Personal', 'Cash');
  M.move(s, 'out', { entity: me, date: T, account: card, category: a('Personal', 'Comida'), amount: 10000, memo: '' });
  assert.equal(M.owed(s, card), 610000);
  M.payDebt(s, { date: T, debt: card, from: cash, principal: 10000, interest: 500, memo: '' });
  assert.equal(M.owed(s, card), 600000); assert.equal(M.flow(s, me, MO).expense, 10500);
  assert.throws(() => M.payDebt(s, { date: T, debt: card, from: cash, principal: 600001, interest: 0, memo: '' }));
});
test('other currencies keep the original amount and use the rate of the day', () => {
  const { s, e, a } = start(), me = e('Personal');
  assert.throws(() => M.addAccount(s, { entity: me, name: 'Pesos', cls: 'asset', sub: 'bank', cur: 'DOP' }, 600000, T), /tasa de cambio/);
  s.accounts = s.accounts.filter((x) => x.name !== 'Pesos');
  M.setRate(s, M.addDays(T, -50), 'DOP', 60, 'bank');
  const dop = M.addAccount(s, { entity: me, name: 'Pesos', cls: 'asset', sub: 'bank', cur: 'DOP' }, 600000, M.addDays(T, -50));
  assert.equal(M.position(s, me).cash, 310000);
  M.setRate(s, T, 'DOP', 50, 'bank');
  assert.equal(M.position(s, me).cash, 312000); assert.equal(M.position(s, me, M.addDays(T, -1)).cash, 310000);
  M.transfer(s, { date: T, from: dop.id, to: a('Personal', 'Cash'), amount: 100000, received: 1900, memo: '' });
  assert.equal(M.flow(s, me, MO).income, 0); assert.ok(balanced(s));
  assert.match(M.csv(s), /"DOP","-1000","-20","50"/);
});
test('invalid records are refused', () => {
  const { s, e, a, biz } = start(), n = s.txs.length;
  assert.throws(() => M.post(s, { entity: e('Personal'), date: T, kind: 'x', memo: '', lines: [{ a: a('Personal', 'Cash'), amt: 1, usd: 1 }, { a: biz, amt: -1, usd: -1 }] }), /mezclar/);
  assert.throws(() => M.post(s, { entity: e('Personal'), date: T, kind: 'x', memo: '', lines: [{ a: a('Personal', 'Cash'), amt: 1, usd: 1 }, { a: a('Personal', 'Comida'), amt: -1, usd: -2 }] }), /cuadran/);
  assert.throws(() => M.move(s, 'out', { entity: e('Personal'), date: M.addDays(T, 1), account: a('Personal', 'Cash'), category: a('Personal', 'Comida'), amount: 1, memo: '' }));
  assert.equal(s.txs.length, n);
});
test('recurring items and debt minimums project, and stop once confirmed', () => {
  const { s, e, a } = start(), me = e('Personal'), cash = a('Personal', 'Cash');
  const base = M.forecast(s, me, 90);
  s.recurring.push({ id: 'r', dir: 'out', entity: me, name: 'Rent', amount: 10000, account: cash, category: a('Personal', 'Vivienda'), day: 31, from: T, skipped: [] });
  const due = M.ahead(s, me, M.addDays(T, 90)).filter((d) => d.id === 'r');
  assert.ok(due.length >= 3 && due.every((d) => d.date.slice(0, 7) === d.month));
  assert.equal(M.forecast(s, me, 90), base - 10000 * due.length);
  M.move(s, 'out', { entity: me, date: T, account: cash, category: a('Personal', 'Vivienda'), amount: 10000, memo: 'Rent', ref: 'r', month: due[0].month });
  assert.equal(M.forecast(s, me, 90), base - 10000 * due.length);
  Object.assign(M.account(s, a('Personal', 'Card')), { min: 400000, dueDay: 28 });
  assert.equal(M.ahead(s, me, M.addDays(T, 120)).filter((d) => d.type === 'debt').reduce((n, d) => n + d.usd, 0), -600000);
});
test('goals read real figures and reserved money leaves what is available', () => {
  const { s, e, a } = start(), g = s.goals[0], cash = a('Personal', 'Cash');
  assert.deepEqual(g.rules.map((r) => M.ruleMet(s, g, r)), [false, false, true, false, false]);
  M.reserve(s, 'g', cash, 100000);
  assert.ok(M.ruleMet(s, g, g.rules[1])); assert.equal(M.position(s, e('Personal')).available, 200000);
  assert.throws(() => M.reserve(s, 'h', cash, 200001));
});
test('backup survives a round trip and refuses a broken file', () => {
  const { s } = start(), copy = JSON.parse(JSON.stringify(s));
  assert.deepEqual(M.check(copy), copy);
  copy.txs[0].lines[0].usd++; assert.throws(() => M.check(copy));
  s.txs[0].memo = '=1+1'; assert.match(M.csv(s), /"'=1\+1"/);
});
test('la meta de patrimonio empieza en 100,000 y nunca falta menos de cero', () => {
  const s = M.blank('personal'); assert.deepEqual(M.milestone(s, 2500000), { target: 10000000, part: 0.25, left: 7500000 }); assert.deepEqual(M.milestone(s, -100), { target: 10000000, part: 0, left: 10000100 }); assert.deepEqual(M.milestone(s, 12000000), { target: 10000000, part: 1, left: 0 });
  s.board.roadmap = [100000, 250000]; assert.equal(M.milestone(s, 12000000).target, 25000000);
});
