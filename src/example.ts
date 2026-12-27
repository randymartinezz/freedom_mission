/* Invented records, dated around today, to try the app before using real ones. */
import * as M from './model.ts';
import board from './example-board.json';

export function example(): M.State {
  const now = M.today(), m0 = now.slice(0, 7);
  const s = M.fromBoard({
    format: 'freedom-mission', board: structuredClone(board), days: {},
    companies: ['Mvrtin Grow®', 'Music Blend Pro™', 'My Mission®', 'Verano Desert®', 'Verano Estates®', 'Martin Capital LLC'],
    challenge: { start: '2026-10-09', end: '2026-12-31' }
  }, now);
  s.example = true;
  const e = (n: string) => s.entities.find((x) => x.name.startsWith(n))!.id;
  const cat = (en: string, cls: M.Cls, n: string) => M.named(s, en, cls, n);
  const me = e('Personal'), fam = e('Family'), mg = e('Mvrtin'), vd = e('Verano Desert');
  const first = M.addMonths(m0, -5) + '-01';
  M.setRate(s, first, 'DOP', 60, 'Example');
  M.setRate(s, m0 + '-01', 'DOP', 62, 'Example');
  const acc = (en: string, name: string, sub: string, value: number, more: Partial<M.Account> = {}) =>
    M.addAccount(s, { entity: en, name, cls: 'asset', sub, cur: 'USD', ...more }, value * 100, first).id;
  const bank = acc(me, 'Main bank', 'bank', 2400), pesos = acc(me, 'Peso account', 'bank', 45000, { cur: 'DOP' });
  acc(me, 'Car', 'property', 12000);
  const card = acc(me, 'Credit card', 'card', 2500, { cls: 'liability', shortTerm: true, consumer: true, baseline: 250000, min: 15000, dueDay: 20 });
  const home = acc(fam, 'Household account', 'bank', 600);
  const biz = acc(mg, 'Business bank', 'bank', 900), events = acc(vd, 'Events account', 'bank', 1500);
  M.entity(s, mg).share = 100;

  const person = (name: string, type: string, company = '') => { const c = { id: M.uid(), name, type, company }; s.contacts.push(c); return c.id; };
  const ana = person('Ana Example', 'Client', 'Coral Studio'), leo = person('Leo Sample', 'Client', 'Sample Dental'),
    mia = person('Mia Demo', 'Lead', 'Demo Fitness'), ivo = person('Ivo Test', 'Lead', 'Test Realty'), ven = person('Example Sound Rental', 'Supplier');

  const put = (dir: 'in' | 'out', en: string, a: string, c: string, d: string, v: number, memo: string, contact?: string) => {
    if (d <= now) M.move(s, dir, { entity: en, date: d, account: a, category: cat(en, dir === 'in' ? 'income' : 'expense', c), amount: v * 100, memo, contact });
  };
  for (let i = -5; i <= 0; i++) {
    const m = M.addMonths(m0, i), k = i + 5;
    put('in', me, bank, 'Salary', `${m}-01`, 1800, 'Monthly salary');
    put('in', me, bank, 'Commissions', `${m}-15`, 500 + k * 90, 'Sales commissions');
    put('out', me, bank, 'Food', `${m}-08`, 240 + (k % 3) * 25, 'Food');
    put('out', me, pesos, 'Transport', `${m}-10`, 5200, 'Fuel');
    put('out', me, card, 'Subscriptions', `${m}-05`, 48, 'Subscriptions');
    put('in', mg, biz, 'Services', `${m}-12`, 650 + k * 170, 'Web project', k % 2 ? ana : leo);
    put('out', mg, biz, 'Software', `${m}-03`, 95, 'Tools');
    put('out', fam, home, 'Groceries', `${m}-09`, 380, 'Groceries');
    if (`${m}-02` <= now) M.transfer(s, { date: `${m}-02`, from: bank, to: home, amount: 60000, memo: 'Household contribution' });
    put('in', fam, home, 'Contribution · Sol', `${m}-02`, 300, 'Household contribution');
    if (`${m}-18` <= now) M.payDebt(s, { date: `${m}-18`, debt: card, from: bank, principal: 28000, interest: 2200, memo: 'Card payment' });
  }
  put('out', vd, events, 'Operations', M.addDays(now, -35), 700, 'Venue deposit', ven);
  M.account(s, cat(me, 'expense', 'Food')).budget = 26000;
  M.account(s, cat(me, 'expense', 'Transport')).budget = 10000;
  s.bills.push(
    { id: M.uid(), dir: 'in', entity: mg, contact: ana, memo: 'Website, final payment', amount: 120000, cur: 'USD', issued: M.addDays(now, -20), due: M.addDays(now, 6) },
    { id: M.uid(), dir: 'in', entity: mg, contact: leo, memo: 'Monthly support', amount: 35000, cur: 'USD', issued: M.addDays(now, -40), due: M.addDays(now, -9) },
    { id: M.uid(), dir: 'out', entity: vd, contact: ven, memo: 'Sound equipment', amount: 42000, cur: 'USD', issued: M.addDays(now, -5), due: M.addDays(now, 11) });
  s.recurring.push(
    { id: M.uid(), dir: 'in', entity: me, name: 'Monthly salary', amount: 180000, account: bank, category: cat(me, 'income', 'Salary'), day: 1, from: M.addDays(now, 1), skipped: [] },
    { id: M.uid(), dir: 'out', entity: mg, name: 'Tools', amount: 9500, account: biz, category: cat(mg, 'expense', 'Software'), day: 3, from: M.addDays(now, 1), skipped: [] });
  const deal = (contact: string, name: string, value: number, stage: M.Deal['stage']) => s.deals.push({ id: M.uid(), entity: mg, contact, name, value: value * 100, cur: 'USD', stage, since: M.addDays(now, -12) });
  deal(mia, 'Booking website', 1500, 'Proposal'); deal(ivo, 'Property landing page', 900, 'Contacted'); deal(leo, 'Online campaign', 600, 'Lead'); deal(ana, 'Website redesign', 2400, 'Won');
  s.tasks.push({ id: M.uid(), title: 'Follow up on the proposal', due: now, contact: mia, entity: mg }, { id: M.uid(), title: 'Ask about the late payment', due: M.addDays(now, 1), contact: leo, entity: mg });
  M.reserve(s, 'dads-car', bank, 60000);
  s.log = [];
  return s;
}
