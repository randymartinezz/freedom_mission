import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';
import * as W from '../src/wishes.ts';
import * as R from '../src/records.ts';

const T = M.today();
function start() {
  const s = M.blank('personal'), e = M.main(s).id, cash = M.addAccount(s, { entity: e, name: 'Caja', cls: 'asset', sub: 'cash', cur: 'USD' }, 1000000, T).id;
  W.save(s, { id: 'b', name: 'B', category: 'Automóviles', year: '2027', priority: 2, status: 'Planificado' });
  W.save(s, { id: 'a', name: 'A', category: 'Relojes', year: '2027', priority: 1, status: 'Planificado', collection: true });
  W.save(s, { id: 'v', name: 'V', category: 'Propiedades', price: 100000000, status: 'Aspiracional' });
  return { s, e, cash, w: (id: string) => s.wishes!.find((x) => x.id === id)! };
}
test('el orden sigue la prioridad y una ficha compartida es el mismo registro', () => {
  const { s, w } = start(); assert.deepEqual(W.next(s).map((x) => x.id), ['a', 'b']); assert.equal(W.collection(s, 'Relojes')[0], w('a')); assert.deepEqual(W.collection(s, 'Automóviles'), []);
  assert.throws(() => W.save(s, { ...w('v'), priority: 1 }), /prioridad/);
});
test('nada aspiracional suma al patrimonio y sin precio no hay cifras inventadas', () => {
  const { s, e, w } = start(); assert.equal(M.position(s, e).netWorth, 1000000); assert.deepEqual(W.fund(s, w('a')), { reserved: 0 }); assert.deepEqual(W.fund(s, w('v')), { reserved: 0, left: 100000000, part: 0 });
});
test('el avance es dinero apartado de verdad', () => {
  const { s, e, cash, w } = start(); W.setAside(s, w('v'), cash, 500000);
  assert.deepEqual(W.fund(s, w('v')), { reserved: 500000, left: 99500000, part: 0.005 }); assert.equal(w('v').status, 'En financiación');
  const p = M.position(s, e); assert.deepEqual([p.netWorth, p.available], [1000000, 500000]); assert.throws(() => W.setAside(s, w('a'), cash, 600000));
});
test('adquirir cuenta una sola vez, sea comprado, agregado o ya existente', () => {
  const { s, e, cash, w } = start(); W.setAside(s, w('a'), cash, 300000); W.acquire(s, w('a'), { how: 'buy', from: cash, amount: 400000, date: T });
  let p = M.position(s, e); assert.deepEqual([p.netWorth, p.cash, p.reserved], [1000000, 600000, 0]); assert.equal(M.flow(s, e, T.slice(0, 7)).expense, 0); assert.equal(W.next(s).length, 1);
  assert.throws(() => W.acquire(s, w('a'), { how: 'value', amount: 1, date: T }), /Ya está/);
  const x = M.addAccount(s, { entity: e, name: 'X', cls: 'asset', sub: 'property', cur: 'USD' }, 700000, T).id; W.acquire(s, w('b'), { how: 'link', account: x }); p = M.position(s, e); assert.equal(p.netWorth, 1700000);
  assert.throws(() => W.acquire(s, w('v'), { how: 'link', account: x }), /vinculado/); W.acquire(s, w('v'), { how: 'value', amount: 100, date: T }); assert.equal(M.position(s, e).netWorth, 1700100);
});
test('una meta anterior con requisitos y su adquisición usan el mismo apartado', () => {
  const { s, cash, w } = start(); w('a').goal = 'viejo'; M.reserve(s, 'viejo', cash, 1000); assert.equal(W.fund(s, w('a')).reserved, 1000); W.remove(s, w('a')); assert.equal(s.reserves.length, 0);
  assert.equal(R.join([...R.split(s).values()])!.wishes!.length, 2);
});
