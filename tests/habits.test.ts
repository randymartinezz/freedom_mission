import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.ts';
import * as H from '../src/habits.ts';

const T = M.today(), ago = (n: number) => M.addDays(T, -n), wd = (d: string) => new Date(d + 'T12:00:00').getDay();
const habit = (days = [0, 1, 2, 3, 4, 5, 6], start = ago(20), id = 'h'): H.Habit => ({ id, name: id, category: 'x', days: { [start]: days }, start });
function set(h: H.Habit[], randy: number[], sol: number[]) {
  const s = M.blank('shared'); s.habits = h; s.marks = h.flatMap((x) => [...randy.map((n) => H.markId(x.id, ago(n), 'randy')), ...sol.map((n) => H.markId(x.id, ago(n), 'sol'))]).map((id) => ({ id, at: '' }));
  return s;
}
test('la configuración inicial trae los cinco hábitos, una sola vez', () => {
  const a = H.starters(T), b = H.starters(T);
  assert.deepEqual(a.map((h) => [h.name, Object.values(h.days)[0].length]), [['Entrenar', 5], ['Mvrtin Grow®', 5], ['Prospectar', 5], ['Leer', 7], ['Agradecer', 7]]);
  assert.equal(new Set([...a, ...b].map((h) => h.id)).size, 5); assert.deepEqual(M.blank('shared').habits!.length, 5); assert.equal(M.blank('personal').habits!.length, 0);
});
test('cada día distingue a los dos, a uno, a ninguno y lo pendiente', () => {
  const s = set([habit()], [0, 1, 2], [1, 3]), h = s.habits![0];
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => H.status(s, h, ago(n))), ['pending', 'both', 'randy', 'sol', 'none']);
  assert.equal(H.status(s, h, ago(30)), 'rest'); s.marks!.push({ id: H.markId('h', T, 'sol'), at: '' }); assert.equal(H.status(s, h, T), 'both');
});
test('hoy pendiente no rompe la racha y un día perdido sí', () => {
  const s = set([habit()], [1, 2, 3, 5, 6, 7, 8], [1, 2]), l = s.habits!;
  assert.deepEqual(H.mine(s, l, 'randy'), { now: 3, best: 4 }); assert.deepEqual(H.couple(s), { now: 2, best: 2 });
});
test('los descansos no suman, no rompen y no cuentan como fallo', () => {
  const off = wd(ago(2)), s = set([habit([0, 1, 2, 3, 4, 5, 6].filter((d) => d !== off), ago(4))], [1, 3, 4], [1, 3, 4]), l = s.habits!;
  assert.equal(H.status(s, l[0], ago(2)), 'rest'); assert.equal(H.couple(s).now, 3); assert.deepEqual(H.rate(s, l, 'randy', ago(4), T), { done: 3, due: 3 });
});
test('la racha de pareja pide todos los hábitos del día a los dos', () => {
  const s = set([habit(undefined, undefined, 'a'), habit(undefined, undefined, 'b')], [1, 2], [1, 2]);
  assert.equal(H.couple(s).now, 2); s.marks = s.marks!.filter((m) => m.id !== H.markId('b', ago(1), 'sol'));
  assert.equal(H.couple(s).now, 0); assert.equal(H.dayStatus(s, ago(1)), 'randy'); assert.equal(H.couple(s, [s.habits![0]]).now, 2);
});
test('cambiar los días o archivar conserva lo anterior', () => {
  const s = set([habit()], [1, 2, 3], [1, 2, 3]), h = s.habits![0], day = wd(ago(1));
  H.edit(h, { name: 'Nuevo', category: 'x', days: [(day + 3) % 7], start: h.start });
  assert.equal(H.due(h, ago(1)), true); assert.equal(H.status(s, h, ago(1)), 'both'); assert.equal(s.marks!.length, 6);
  h.archived = T; assert.equal(H.due(h, T), false); assert.equal(H.couple(s).now, 3); assert.equal(H.due(h, ago(3)), true);
});
test('solo se marca lo propio, hoy o ayer, y nunca en descanso', () => {
  const s = set([habit()], [], []), h = s.habits![0];
  H.toggle(s, h, T, 'sol'); assert.deepEqual([H.did(s, 'h', T, 'sol'), H.did(s, 'h', T, 'randy')], [true, false]); H.toggle(s, h, T, 'sol'); assert.equal(s.marks!.length, 0);
  assert.throws(() => H.toggle(s, h, ago(2), 'sol')); assert.throws(() => H.toggle(s, h, M.addDays(T, 1), 'sol')); h.archived = T; assert.throws(() => H.toggle(s, h, T, 'sol'), /descanso/);
});
test('el recordatorio repite en los días del hábito y en su zona horaria', () => {
  const f = H.calendarFile(habit([1, 3]), '06:30'); assert.match(f, /TZID=America\/Santo_Domingo:\d{8}T063000/); assert.match(f, /BYDAY=MO,WE/);
});
test('el estándar anterior pasa a hábitos con su historial, una sola vez y sin repetir lo de la pareja', () => {
  const s = M.blank('personal'), us = M.blank('shared'), mon = H.monday(T), wk = (n: number) => M.addDays(mon, -7 + n);
  s.challenges = [{ start: wk(-14), end: M.addDays(T, 40) }]; s.board.standard = [{ id: 'build', name: 'Martin Capital', desc: 'Future wealth' }, { id: 'train', name: 'Train', na: true }];
  s.days = { [wk(0)]: { items: { build: 1, train: 1 }, saved: true }, [wk(1)]: { items: { build: 1, train: 2 }, saved: true }, [wk(2)]: { build: 1 } }; const raw = JSON.stringify(s.days);
  assert.equal(H.unify(s, us, 'randy'), true); const again = JSON.stringify([s.habits, s.marks]); assert.equal(H.unify(s, us, 'randy'), false); assert.equal(JSON.stringify([s.habits, s.marks]), again); assert.equal(JSON.stringify(s.days), raw);
  assert.deepEqual(s.habits!.map((h) => [h.name, Boolean(h.archived)]), [['Martin Capital', false], ['Entrenar', true]]);
  const at = (n: number) => H.dot(s, s.habits!, ['randy'], wk(n)); assert.deepEqual([at(0), at(1), at(2), at(3), at(6), at(-15)], ['done', 'done', 'part', 'miss', 'rest', 'before']);
  s.days[wk(3)] = { items: { build: 1, train: 1 }, saved: true }; assert.equal(H.unify(s, us, 'randy'), true); assert.equal(at(3), 'done'); assert.equal(s.habits!.length, 2);
  assert.equal(H.unify(M.blank('personal'), us, 'sol'), false);
});
test('el mapa distingue parcial, pendiente, futuro y descanso entre dos personas', () => {
  const s = set([habit(undefined, ago(3))], [1, 2], [1]), l = s.habits!, k = (d: string) => H.dot(s, l, H.SLOTS, d);
  assert.deepEqual([k(ago(4)), k(ago(3)), k(ago(2)), k(ago(1)), k(T), k(M.addDays(T, 1))], ['before', 'miss', 'part', 'done', 'pending', 'future']);
});
test('el saludo sigue la hora local de cada persona', async () => {
  const { greeting } = await import('../src/workspace.ts'), { ctx } = await import('../src/ctx.ts'), at = (h: string) => greeting(new Date(`2026-12-27T${h}:00Z`));
  ctx.me = 'randy'; assert.deepEqual(['08:59', '09:00', '15:59', '16:00', '22:59', '23:00'].map((h) => at(h).split(',')[0]), ['Buenas noches', 'Buenos días', 'Buenos días', 'Buenas tardes', 'Buenas tardes', 'Buenas noches']);
  ctx.me = 'sol'; assert.equal(at('12:00'), 'Buenos días, Sol.'); ctx.me = 'randy';
});
