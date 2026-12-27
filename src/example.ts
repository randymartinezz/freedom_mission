/* Invented records, dated around today, to look around before using real ones. */
import * as M from './model.ts';
import * as P from './planner.ts';
import * as H from './habits.ts';
import board from './example-board.json';

export function example(): { personal: M.State; shared: M.State } {
  const now = M.today(), m0 = now.slice(0, 7), first = M.addMonths(m0, -5) + '-01';
  const s = M.complete(M.fromBoard({ format: 'freedom-mission', board: structuredClone(board), days: {}, companies: ['Mvrtin Grow®', 'Verano Desert®'], challenge: { start: '2026-10-09', end: '2026-12-31' } }, now));
  s.example = true;
  const me = M.main(s).id, mg = s.entities.find((x) => x.name.startsWith('Mvrtin'))!.id, cat = (e: string, cls: M.Cls, n: string) => M.named(s, e, cls, n);
  M.setRate(s, first, 'DOP', 60, 'Ejemplo');
  const acc = (e: string, name: string, sub: string, value: number, more: Partial<M.Account> = {}) => M.addAccount(s, { entity: e, name, cls: 'asset', sub, cur: 'USD', ...more }, value * 100, first).id;
  const bank = acc(me, 'Banco principal', 'bank', 2400), pesos = acc(me, 'Cuenta en pesos', 'bank', 45000, { cur: 'DOP' }), card = acc(me, 'Tarjeta', 'card', 2500, { cls: 'liability', shortTerm: true, consumer: true, baseline: 250000, min: 15000, dueDay: 20 }), biz = acc(mg, 'Banco del negocio', 'bank', 900);
  acc(me, 'Vehículo', 'property', 12000);
  const ana = { id: M.uid(), name: 'Ana Ejemplo', type: 'Cliente' }; s.contacts.push(ana);
  const put = (dir: 'in' | 'out', e: string, a: string, c: string, d: string, v: number, memo: string) => { if (d <= now) return M.move(s, dir, { entity: e, date: d, account: a, category: cat(e, dir === 'in' ? 'income' : 'expense', c), amount: v * 100, memo, contact: dir === 'in' && e === mg ? ana.id : undefined }); };
  for (let i = -5; i <= 0; i++) {
    const m = M.addMonths(m0, i), k = i + 5;
    put('in', me, bank, 'Salario', `${m}-01`, 1800, 'Salario'); put('in', me, bank, 'Comisiones', `${m}-15`, 500 + k * 90, 'Comisiones');
    put('out', me, bank, 'Comida', `${m}-08`, 240 + (k % 3) * 25, 'Comida'); put('out', me, pesos, 'Transporte', `${m}-10`, 5200, 'Combustible'); put('out', me, card, 'Suscripciones', `${m}-05`, 48, 'Suscripciones');
    put('in', mg, biz, 'Servicios', `${m}-12`, 650 + k * 170, 'Proyecto web');
    if (`${m}-18` <= now) M.payDebt(s, { date: `${m}-18`, debt: card, from: bank, principal: 28000, interest: 2200, memo: 'Pago de tarjeta' });
  }
  s.bills.push({ id: M.uid(), dir: 'in', entity: me, contact: ana.id, memo: 'Préstamo', amount: 35000, cur: 'USD', issued: M.addDays(now, -40), due: M.addDays(now, -9) });

  const u = M.blank('shared'), home = M.main(u).id; u.example = true;
  const spend = (c: string, d: string, v: number, memo: string) => (d <= now ? M.spendOwn(u, { entity: home, date: d, category: M.named(u, home, 'expense', c), amount: v * 100, memo, cur: 'USD' }) : undefined);
  for (let i = -2; i <= 0; i++) { const m = M.addMonths(m0, i); spend('Vivienda', `${m}-02`, 700, 'Alquiler'); spend('Supermercado', `${m}-06`, 210, 'Supermercado'); spend('Restaurantes', `${m}-14`, 95, 'Cena'); }

  // each plan repeats what its invented ledger already shows, so it adds no figures of its own
  const seen = (w: M.State, e: string, kind: 'income' | 'expense', life: string[]) => {
    for (const [id, usd] of M.flow(w, e, M.addMonths(m0, -1)).byCategory) {
      const c = M.account(w, id); if (c.cls !== kind) continue;
      const l = P.add(w, kind, m0, { name: M.es(c.name), amount: usd, cur: 'USD', category: M.es(c.name), ...(kind === 'expense' ? { level: life.includes(c.name) ? 'life' : 'min' } : {}) }, true), t = w.txs.find((x) => x.date.startsWith(m0) && x.kind === kind && x.lines.some((y) => y.a === id));
      if (t) P.link(w, l, m0, t.id);
    }
  };
  seen(s, me, 'income', []); seen(s, me, 'expense', ['Suscripciones']); seen(u, home, 'expense', ['Restaurantes']);
  const pay = P.plan(s).lines[0], t0 = P.termsOn(pay, m0)!;
  pay.sharedAs = P.share(u, undefined, 'randy', m0, { name: 'Ingreso de Randy', planned: t0.amount, received: P.done(s, pay, m0).reduce((n, d) => n + d.usd, 0), date: now });

  const back = (w: M.State, list: H.Habit[], who: H.Slot[]) => {
    const start = M.addDays(now, -34);
    for (const h of list) { h.start = start; h.days = { [start]: Object.values(h.days)[0] }; }
    list.forEach((h, k) => { for (let i = 34; i >= 0; i--) { const d = M.addDays(now, -i); if (H.due(h, d)) who.forEach((p, j) => { if (i ? (i * 7 + k * 3 + j * 5) % 11 > 1 || i < 6 : (k + j) % 2 === 0) w.marks!.push({ id: H.markId(h.id, d, p), at: d }); }); } });
  };
  back(u, u.habits!, ['randy', 'sol']);
  s.habits!.push({ id: M.uid(), name: 'Tomar agua', category: 'Salud', criteria: 'Ocho vasos.', days: { [now]: [0, 1, 2, 3, 4, 5, 6] }, start: now });
  back(s, s.habits!, ['randy']);
  s.aims!.push({ id: M.uid(), title: 'Fondo de emergencia', category: 'Financiera', priority: 'Alta', due: M.addDays(now, 180), kind: 'money', metric: 'cash', base: 0, target: 1500000, history: [], created: first });
  u.aims!.push({ id: M.uid(), title: 'Primer viaje juntos', category: 'Viaje', priority: 'Alta', due: M.addDays(now, 150), kind: 'count', unit: '%', base: 0, target: 100, history: [{ date: first, value: 0 }, { date: now, value: 35 }], created: first });
  s.log = []; u.log = [];
  s.wishes!.push({ id: 'ej-1', name: 'Reloj de ejemplo', category: 'Relojes', specs: 'Esfera oscura', year: String(Number(now.slice(0, 4)) + 1), priority: 1, status: 'Planificado', collection: true }, { id: 'ej-2', name: 'Auto de ejemplo', category: 'Automóviles', specs: 'Exterior blanco', year: String(Number(now.slice(0, 4)) + 1), priority: 2, status: 'Planificado', price: 5000000 }, { id: 'ej-3', name: 'Villa de ejemplo', category: 'Propiedades', status: 'Aspiracional', price: 60000000 });
  return { personal: s, shared: u };
}
