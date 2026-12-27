import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';
import * as P from '../src/planner.ts';
import * as R from '../src/records.ts';

function full() {
  const s = M.blank('personal'), T = M.today(), e = M.main(s).id;
  const a = M.addAccount(s, { entity: e, name: 'A', cls: 'asset', sub: 'bank', cur: 'USD' }, 90000, T);
  M.setRate(s, T, 'DOP', 60, 'x'); s.reserves.push({ goal: 'g', account: a.id, amount: 5 }); s.days[T] = { items: { a: 1 }, saved: true };
  P.add(s, 'expense', T.slice(0, 7), { name: 'x', amount: 5, cur: 'USD', category: 'Food', level: 'min' }, true); s.habits!.push({ id: 'h', name: 'h', category: 'x', days: { [T]: [1] }, start: T }); s.marks!.push({ id: `h|${T}|randy`, at: 'x' }); s.reminders!.push({ id: 'h', time: '06:00' }); s.log.push({ at: 'x', what: 'y' }, { at: 'x', what: 'z' });
  return { s, a };
}
const stored = (m: Map<string, R.Rec>) => new Map([...m].map(([k, r]) => [k, { text: R.print(r.data), v: 1 }]));
test('a workspace survives being stored as records in any order', () => {
  const { s } = full(), back = R.join([...R.split(s).values()].reverse())!;
  assert.equal(R.text(back), R.text({ ...s }));
  assert.equal(R.join([]), null);
});
test('only what changed is sent, with the version last seen', () => {
  const { s, a } = full(), seen = stored(R.split(s));
  assert.equal(R.changes(R.split(s), seen, new Map()).length, 0);
  M.account(s, a.id).name = 'B'; s.reserves = [];
  const c = R.changes(R.split(s), seen, new Map([[`accounts/${a.id}`, 7]]));
  assert.deepEqual(c.map((x) => [x.c, x.v, x.data === null]).sort(), [['accounts', 7, false], ['reserves', 1, true]]);
});
test('empty workspaces hold no figures and every total works on them', () => {
  for (const k of ['personal', 'shared'] as const) { const s = M.blank(k); assert.equal(s.txs.length + s.goals.length + s.accounts.filter((a) => a.cls === 'asset').length, 0); assert.equal(M.consolidated(s).netWorth, 0); assert.equal(M.monthlyIncome(s).usd, 0); }
});
test('dos personas a la vez: lo del otro no se reescribe ni choca', () => {
  const s = M.blank('shared'), T = M.today(), at = '2026-01-01T00:00:00.000Z';
  s.marks = ['a', 'b', 'c'].map((h, i) => ({ id: `${h}|${T}|${i === 0 ? 'randy' : 'sol'}`, at })); s.log = [{ at, what: 'x', by: 'randy' }] as any;
  const seen = stored(R.split(s)); s.marks.shift(); s.log.push({ at, what: 'y', by: 'sol' } as any);
  assert.deepEqual(R.changes(R.split(s), seen, new Map()).map((x) => [x.c, x.id, x.data === null]).sort(), [['log', `${at}|sol|0`, false], ['marks', `a|${T}|randy`, true]]);
  s.log.push({ at, what: 'z', by: 'sol' } as any); assert.equal(R.join([...R.split(s).values()])!.log.length, 3);
});
