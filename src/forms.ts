/* Every form in the app. Each one ends in a single call to the model. */
import * as M from './model.ts';
import { btn, cash, cents, day, esc, plain, rows, type Field, type Form, type Values } from './ui.ts';
import { prefs } from './store.ts';

let s: M.State;
export const use = (state: M.State) => { s = state; };

const NEW = '+';
const CASH_KINDS: [string, string][] = [['bank', 'Bank account'], ['cash', 'Cash']];
const CUR: [string, string][] = M.CURS.map((c) => [c, c]);
export const entities = (): [string, string][] => s.entities.map((e) => [e.id, e.name]);
const accts = (test: (a: M.Account) => boolean, full = false): [string, string][] =>
  s.accounts.filter(test).map((a) => [a.id, `${full ? M.entity(s, a.entity).name + ' · ' : ''}${a.name}${a.cur === 'USD' ? '' : ` (${a.cur})`}`]);
const contacts = (): [string, string][] => [...s.contacts].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name] as [string, string]).concat([[NEW, '+ New contact']]);

const contactFields = (v: Values, label = 'Contact', opt = true): Field[] => [
  { n: 'contact', label, t: 'select', o: contacts(), opt },
  ...(v.contact === NEW ? [{ n: 'contactNew', label: 'New contact name' }] : [])
];
function contactOf(v: Values, type: string): string | undefined {
  if (v.contact !== NEW) return v.contact || undefined;
  if (!v.contactNew?.trim()) throw new Error('Enter the contact name');
  const c = { id: M.uid(), name: v.contactNew.trim(), type };
  s.contacts.push(c);
  return c.id;
}
const categoryFields = (v: Values, dir: string, e: string): Field[] => {
  const o = accts((a) => a.entity === e && a.cls === (dir === 'in' ? 'income' : 'expense')).concat([[NEW, '+ New category']]);
  if (v.category && !o.some(([k]) => k === v.category)) v.category = '';
  return [{ n: 'category', label: 'Category', t: 'select', o }, ...(v.category === NEW ? [{ n: 'categoryNew', label: 'New category name' }] : [])];
};
function categoryOf(v: Values, dir: string, e: string): string {
  if (v.category === NEW) {
    if (!v.categoryNew?.trim()) throw new Error('Enter the category name');
    return M.named(s, e, dir === 'in' ? 'income' : 'expense', v.categoryNew);
  }
  if (!v.category) throw new Error('Choose a category');
  return v.category;
}
const rateFields = (curs: M.Cur[], date: string): Field[] => [...new Set(curs)].filter((c) => c !== 'USD').flatMap((c): Field[] => [
  { n: 'rate' + c, label: `${c} for 1 USD`, t: 'number', v: String(M.rateOn(s, c, date) ?? ''), hint: 'Saved with this date' },
  { n: 'source' + c, label: `${c} rate source`, v: s.rates.filter((r) => r.cur === c).pop()?.source ?? '' }
]);
function keepRates(v: Values, curs: M.Cur[], date: string) {
  for (const c of new Set(curs)) if (c !== 'USD') {
    if (!v['source' + c]?.trim()) throw new Error('Enter where the exchange rate comes from');
    if (Number(v['rate' + c]) !== M.rateOn(s, c, date)) M.setRate(s, date, c, Number(v['rate' + c]), v['source' + c].trim());
  }
}
const dateField = (label = 'Date'): Field => ({ n: 'date', label, t: 'date', v: M.today(), max: M.today() });
const need = (v: string | undefined, what: string) => { if (!v?.trim()) throw new Error(what); return v.trim(); };
const pickCash = (v: Values, e: string, more?: (a: M.Account) => boolean): [string, string][] => {
  const o = accts((a) => a.entity === e && (M.isCash(a) || Boolean(more?.(a))));
  if (!o.some(([k]) => k === v.account)) v.account = o.some(([k]) => k === prefs.last[e]) ? prefs.last[e] : o[0]?.[0] ?? '';
  return o;
};

/* ---------------------------------------------------------------- money */

const MORE: [string, string][] = [['new-in', 'To collect'], ['new-out', 'To pay'], ['pay-debt', 'Debt payment'], ['buy', 'Buy an asset'], ['new-deal', 'Opportunity'], ['new-contact', 'Contact'], ['new-task', 'Follow-up']];

export function quick(e: string, dir = 'out'): Form {
  return {
    title: 'Add', values: { dir, entity: e }, what: 'Movement recorded',
    fields: (v) => {
      const seg: Field = { n: 'dir', label: 'Type', t: 'seg', o: [['out', 'Expense'], ['in', 'Income'], ['move', 'Transfer']] };
      if (v.dir === 'move') {
        const all = accts(M.isCash, true), a = M.account(s, v.from), b = M.account(s, v.to);
        if (all.length < 2) return [seg, { n: 'x', label: 'A transfer needs two bank or cash accounts.', t: 'note' }];
        const cross = a && b && a.entity !== b.entity;
        return [seg, { n: 'amount', label: `Amount${a ? ' in ' + a.cur : ''}`, t: 'money' }, { n: 'from', label: 'From', t: 'select', o: all }, { n: 'to', label: 'To', t: 'select', o: all },
          ...(a && b && a.cur !== b.cur ? [{ n: 'received', label: `Received in ${b.cur}`, t: 'money' } as Field] : []),
          dateField(), ...(a && b ? rateFields([a.cur, b.cur], v.date || M.today()) : []), { n: 'memo', label: 'Note', opt: true },
          ...(cross ? [{ n: 'x', label: 'Between entities: recorded on both sides and never counted as income or expense.', t: 'note' } as Field] : [])];
      }
      const pay = pickCash(v, v.entity, v.dir === 'out' ? (a) => a.cls === 'liability' && a.sub === 'card' : undefined);
      const who: Field = { n: 'entity', label: 'Entity', t: 'select', o: entities() };
      if (!pay.length) return [seg, who, { n: 'x', label: 'This entity has no bank or cash account yet.', t: 'note' }];
      const cur = M.account(s, v.account)?.cur ?? 'USD';
      return [seg, { n: 'amount', label: `Amount in ${cur}`, t: 'money' }, ...categoryFields(v, v.dir, v.entity),
        { n: 'account', label: v.dir === 'in' ? 'Received in' : 'Paid from', t: 'select', o: pay }, who, dateField(), ...rateFields([cur], v.date || M.today()),
        ...contactFields(v), { n: 'memo', label: 'Note', opt: true }];
    },
    submit: (v) => {
      const date = v.date;
      if (v.dir === 'move') {
        const a = M.account(s, need(v.from, 'Choose where the money leaves')), b = M.account(s, need(v.to, 'Choose where the money arrives'));
        keepRates(v, [a.cur, b.cur], date);
        M.transfer(s, { date, from: a.id, to: b.id, amount: cents(v.amount), received: a.cur === b.cur ? undefined : cents(v.received, 'received amount'), memo: v.memo || 'Transfer' });
        return;
      }
      const a = M.account(s, need(v.account, 'Add an account first')), dir = v.dir as 'in' | 'out', amount = cents(v.amount);
      keepRates(v, [a.cur], date);
      const category = categoryOf(v, dir, v.entity);
      M.move(s, dir, { entity: v.entity, date, account: a.id, category, amount, memo: v.memo || M.account(s, category).name, contact: contactOf(v, dir === 'in' ? 'Client' : 'Supplier') });
      prefs.last[v.entity] = a.id;
    },
    extra: () => `<div class="more"><span class="label">More</span><div>${MORE.map(([a, n]) => btn(a, n)).join('')}${btn('new-account', 'Account')}</div></div>`
  };
}

export function accountForm(e: string, group: 'cash' | 'asset' | 'debt'): Form {
  return {
    title: group === 'cash' ? 'New account' : group === 'asset' ? 'New asset' : 'New debt', values: { entity: e, cur: 'USD' }, what: 'Account added',
    fields: (v) => [
      { n: 'name', label: group === 'debt' ? 'Debt name' : 'Name' },
      { n: 'sub', label: 'Type', t: 'select', o: group === 'cash' ? CASH_KINDS : group === 'asset' ? [['property', 'Property or vehicle'], ['investment', 'Investment'], ['other', 'Other']] : [['card', 'Credit card'], ['loan', 'Loan']], v: group === 'cash' ? 'bank' : group === 'asset' ? 'property' : 'card' },
      { n: 'entity', label: 'Entity', t: 'select', o: entities() }, { n: 'cur', label: 'Currency', t: 'select', o: CUR },
      { n: 'value', label: group === 'debt' ? 'Balance owed today' : group === 'cash' ? 'Balance today' : 'Value today', t: 'money', v: '0' },
      ...rateFields([v.cur as M.Cur], M.today()),
      ...(group === 'asset' ? [{ n: 'estimated', label: 'This value is an estimate. Leave it out of net worth.', t: 'check' } as Field] : []),
      ...(group === 'debt' ? debtFields(v) : [])
    ],
    submit: (v) => {
      const value = cents(v.value, 'value'), cur = v.cur as M.Cur;
      keepRates(v, [cur], M.today());
      M.addAccount(s, { entity: v.entity, name: need(v.name, 'Enter a name'), cls: group === 'debt' ? 'liability' : 'asset', sub: v.sub, cur, estimated: Boolean(v.estimated), ...(group === 'debt' ? { ...debtOf(v), baseline: value } : {}) }, value, M.today());
    }
  };
}
const debtFields = (v: Values): Field[] => [...contactFields(v, 'Creditor'),
  { n: 'min', label: 'Minimum monthly payment', t: 'money', opt: true }, { n: 'dueDay', label: 'Payment day (1 to 31)', t: 'number', opt: true }, { n: 'rate', label: 'Yearly interest %', t: 'number', opt: true },
  { n: 'shortTerm', label: 'Due within a year', t: 'check' }, { n: 'consumer', label: 'Consumer debt', t: 'check' }];
function debtOf(v: Values): Partial<M.Account> {
  const d = v.dueDay ? Number(v.dueDay) : undefined, r = v.rate ? Number(v.rate) : undefined;
  if (d !== undefined && !(Number.isInteger(d) && d >= 1 && d <= 31)) throw new Error('The payment day goes from 1 to 31');
  if (r !== undefined && !(r >= 0)) throw new Error('Enter a valid interest rate');
  return { contact: contactOf(v, 'Creditor'), min: v.min ? cents(v.min, 'minimum') : undefined, dueDay: d, rate: r, shortTerm: Boolean(v.shortTerm), consumer: Boolean(v.consumer) };
}

export function accountView(id: string): Form {
  const a = M.account(s, id), debt = a.cls === 'liability', bal = M.balances(s).get(id)?.amt ?? 0;
  const moves = s.txs.filter((t) => t.lines.some((l) => l.a === id)).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 12);
  return {
    title: a.name, button: 'Save changes', what: 'Account updated',
    values: { name: a.name, contact: a.contact ?? '', min: plain(a.min), dueDay: String(a.dueDay ?? ''), rate: String(a.rate ?? ''), shortTerm: a.shortTerm ? '1' : '', consumer: a.consumer ? '1' : '', estimated: a.estimated ? '1' : '' },
    fields: (v) => [{ n: 'x', label: `${M.entity(s, a.entity).name} · ${debt ? 'Owed' : 'Balance'} ${cash(debt ? -bal : bal, a.cur, true)}${a.checked ? ` · Reconciled ${day(a.checked.date)}` : M.isCash(a) ? ' · Not reconciled yet' : ''}`, t: 'note' },
      { n: 'name', label: 'Name' }, ...(debt ? debtFields(v) : !M.isCash(a) ? [{ n: 'estimated', label: 'This value is an estimate. Leave it out of net worth.', t: 'check' } as Field] : [])],
    submit: (v) => { Object.assign(a, { name: need(v.name, 'Enter a name'), estimated: Boolean(v.estimated) }, debt ? debtOf(v) : {}); },
    extra: () => `<div class="more"><div>${M.isCash(a) ? btn('reconcile', 'Reconcile', id) : debt ? btn('pay-debt', 'Record a payment', id) : ''}${M.isCash(a) ? '' : btn('revalue', debt ? 'Correct the balance' : 'Update the value', id)}</div>
      <span class="label">Latest movements</span>${rows(moves.map((t) => ({ title: t.memo, sub: `${day(t.date)}${t.void ? ' · Voided' : ''}`, value: cash(t.lines.find((l) => l.a === id)!.amt, a.cur, true), tone: t.void ? 'off' : '', act: 'tx', id: t.id })), 'No movements yet.')}</div>`
  };
}
export function reconcile(id: string): Form {
  const a = M.account(s, id), bal = M.balances(s).get(id)?.amt ?? 0;
  return {
    title: 'Reconcile ' + a.name, button: 'Confirm', what: 'Account reconciled',
    fields: () => [{ n: 'x', label: `Freedom Mission shows ${cash(bal, a.cur, true)}. Enter what your bank or cash count shows.`, t: 'note' }, { n: 'real', label: `Real balance in ${a.cur}`, t: 'money' }],
    submit: (v) => {
      const real = cents(v.real, 'balance');
      if (real !== bal) throw new Error(`There is a difference of ${cash(real - bal, a.cur, true)}. Record the missing movement, or void the wrong one, and try again.`);
      a.checked = { date: M.today(), balance: real };
    }
  };
}
export function revalue(id: string): Form {
  const a = M.account(s, id);
  return {
    title: a.name, button: 'Update', what: 'Value updated', values: {},
    fields: () => [{ n: 'value', label: `${a.cls === 'liability' ? 'Balance owed' : 'Value'} in ${a.cur}`, t: 'money' }, dateField(), ...rateFields([a.cur], M.today()), { n: 'reason', label: 'Reason or source' }],
    submit: (v) => { keepRates(v, [a.cur], v.date); if (!M.setValue(s, a, cents(v.value, 'value'), v.date, need(v.reason, 'Enter the reason or source'), 'revaluation')) throw new Error('That is already the value'); }
  };
}
export function payDebt(id: string): Form {
  const debts = () => accts((a) => a.cls === 'liability' && M.owed(s, a.id) > 0, true);
  return {
    title: 'Debt payment', values: { debt: id }, button: 'Record payment', what: 'Debt payment recorded',
    fields: (v) => {
      const o = debts();
      if (!o.length) return [{ n: 'x', label: 'There is no debt with a balance.', t: 'note' }];
      if (!o.some(([k]) => k === v.debt)) v.debt = o[0][0];
      const d = M.account(s, v.debt), from = pickCash(v, d.entity).filter(([k]) => M.account(s, k).cur === d.cur);
      if (!from.some(([k]) => k === v.account)) v.account = from[0]?.[0] ?? '';
      return [{ n: 'debt', label: 'Debt', t: 'select', o }, { n: 'principal', label: `Lowers the debt (${d.cur})`, t: 'money', hint: `Owed: ${cash(M.owed(s, d.id), d.cur, true)}` },
        { n: 'interest', label: 'Interest and fees', t: 'money', opt: true, hint: 'Only this part is an expense' },
        from.length ? { n: 'account', label: 'Paid from', t: 'select', o: from } : { n: 'x', label: `Add a ${d.cur} account to this entity first.`, t: 'note' }, dateField(), ...rateFields([d.cur], v.date || M.today())];
    },
    submit: (v) => {
      const d = M.account(s, need(v.debt, 'Choose a debt')); keepRates(v, [d.cur], v.date);
      M.payDebt(s, { date: v.date, debt: d.id, from: need(v.account, 'Choose an account'), principal: v.principal ? cents(v.principal) : 0, interest: v.interest ? cents(v.interest, 'interest') : 0, memo: d.name + ' payment' });
    }
  };
}
export function buy(e: string): Form {
  return {
    title: 'Buy an asset', values: { entity: e }, button: 'Record purchase', what: 'Asset bought',
    fields: (v) => {
      const o = pickCash(v, v.entity), cur = M.account(s, v.account)?.cur ?? 'USD';
      return [{ n: 'entity', label: 'Entity', t: 'select', o: entities() }, { n: 'name', label: 'What you bought' }, { n: 'sub', label: 'Type', t: 'select', o: [['investment', 'Investment'], ['property', 'Property or vehicle'], ['other', 'Other']], v: 'investment' },
        { n: 'amount', label: `Amount in ${cur}`, t: 'money', hint: 'Money becomes an asset. It is not an expense.' }, ...(o.length ? [{ n: 'account', label: 'Paid from', t: 'select', o } as Field] : [{ n: 'x', label: 'Add a bank or cash account first.', t: 'note' } as Field]), dateField(), ...rateFields([cur], v.date || M.today())];
    },
    submit: (v) => {
      const c = M.account(s, need(v.account, 'Add an account first')); keepRates(v, [c.cur], v.date);
      const x = M.addAccount(s, { entity: v.entity, name: need(v.name, 'Enter what you bought'), cls: 'asset', sub: v.sub, cur: c.cur }, 0, v.date);
      M.buyAsset(s, { date: v.date, from: c.id, asset: x.id, amount: cents(v.amount), memo: x.name });
    }
  };
}

/* ---------------------------------------------------------------- bills, recurring, plan */

export function billForm(dir: 'in' | 'out', e: string, contact = '', deal?: M.Deal): Form {
  return {
    title: dir === 'in' ? 'Money to collect' : 'Bill to pay', what: dir === 'in' ? 'Collection added' : 'Bill added',
    values: { entity: deal?.entity ?? e, contact: deal?.contact ?? contact, memo: deal?.name ?? '', amount: plain(deal?.value), cur: deal?.cur ?? 'USD' },
    fields: (v) => [{ n: 'amount', label: 'Amount', t: 'money' }, { n: 'cur', label: 'Currency', t: 'select', o: CUR }, ...rateFields([v.cur as M.Cur], M.today()), ...contactFields(v, dir === 'in' ? 'Who owes you' : 'Who you owe', false), { n: 'memo', label: 'What for' },
      { n: 'due', label: dir === 'in' ? 'Expected on' : 'Due on', t: 'date', v: M.addDays(M.today(), 15) }, { n: 'entity', label: 'Entity', t: 'select', o: entities() }, { n: 'x', label: dir === 'in' ? 'It becomes income only when you collect it.' : 'It becomes an expense only when you pay it.', t: 'note' }],
    submit: (v) => {
      const amount = cents(v.amount); if (!amount) throw new Error('Enter an amount above zero');
      keepRates(v, [v.cur as M.Cur], M.today());
      const b: M.Bill = { id: M.uid(), dir, entity: v.entity, contact: need(contactOf(v, dir === 'in' ? 'Client' : 'Supplier'), 'Choose a contact'), memo: need(v.memo, 'Enter what it is for'), amount, cur: v.cur as M.Cur, issued: M.today(), due: need(v.due, 'Choose a date') };
      s.bills.push(b);
      if (deal) deal.bill = b.id;
    }
  };
}
export function settle(id: string): Form {
  const b = s.bills.find((x) => x.id === id)!, left = M.open(s, b), done = b.dir === 'in';
  const paid = s.txs.filter((t) => t.ref === id);
  return {
    title: b.memo, button: done ? 'Mark as collected' : 'Mark as paid', what: done ? 'Payment collected' : 'Bill paid', values: { amount: plain(left) },
    fields: (v) => {
      const info: Field = { n: 'x', label: `${M.contactName(s, b.contact)} · ${M.entity(s, b.entity).name} · ${cash(left, b.cur, true)} of ${cash(b.amount, b.cur, true)} left · Due ${day(b.due)}`, t: 'note' };
      if (!left) return [info];
      const o = accts((a) => a.entity === b.entity && a.cur === b.cur && (M.isCash(a) || (!done && a.sub === 'card')));
      if (!o.some(([k]) => k === v.account)) v.account = o[0]?.[0] ?? '';
      return [info, { n: 'amount', label: `Amount ${done ? 'collected' : 'paid'}`, t: 'money' }, ...categoryFields(v, b.dir, b.entity),
        o.length ? { n: 'account', label: done ? 'Received in' : 'Paid from', t: 'select', o } : { n: 'y', label: `Add a ${b.cur} account to this entity first.`, t: 'note' }, dateField(), ...rateFields([b.cur], v.date || M.today())];
    },
    submit: left ? (v) => { keepRates(v, [b.cur], v.date); M.settle(s, b, { date: v.date, account: need(v.account, 'Choose an account'), category: categoryOf(v, b.dir, b.entity), amount: cents(v.amount) }); } : undefined,
    extra: () => `<div class="more"><div>${left && !b.cancelled ? btn('move-bill', 'Change date', id) + btn('cancel-bill', 'Cancel it', id) : ''}</div>${paid.length ? `<span class="label">Payments</span>${rows(paid.map((t) => ({ title: day(t.date), sub: t.void ? 'Voided' : '', value: cash(Math.abs(t.lines[0].amt), b.cur, true), tone: t.void ? 'off' : '', act: 'tx', id: t.id })), '')}` : ''}</div>`
  };
}
export function moveBill(id: string): Form {
  const b = s.bills.find((x) => x.id === id)!;
  return { title: 'Change date', what: 'Date changed', values: { due: b.due }, fields: () => [{ n: 'due', label: 'New date', t: 'date' }], submit: (v) => { b.due = need(v.due, 'Choose a date'); } };
}
export function recurring(e: string, id = ''): Form {
  const r = s.recurring.find((x) => x.id === id);
  return {
    title: r ? r.name : 'Recurring', what: 'Recurring item saved',
    values: r ? { dir: r.dir, entity: r.entity, name: r.name, amount: plain(r.amount), account: r.account, category: r.category, day: String(r.day), off: r.off ? '1' : '' } : { dir: 'out', entity: e },
    fields: (v) => {
      const o = pickCash(v, v.entity, v.dir === 'out' ? (a) => a.sub === 'card' : undefined);
      return [{ n: 'dir', label: 'Type', t: 'seg', o: [['out', 'Expense'], ['in', 'Income']] }, { n: 'name', label: 'Name' }, { n: 'amount', label: `Amount in ${M.account(s, v.account)?.cur ?? 'USD'}`, t: 'money' },
        { n: 'day', label: 'Day of the month (1 to 31)', t: 'number' }, { n: 'entity', label: 'Entity', t: 'select', o: entities() }, ...categoryFields(v, v.dir, v.entity),
        o.length ? { n: 'account', label: 'Account', t: 'select', o } : { n: 'x', label: 'Add a bank or cash account first.', t: 'note' }, ...(r ? [{ n: 'off', label: 'Paused', t: 'check' } as Field] : [])];
    },
    submit: (v) => {
      const d = Number(v.day); if (!(Number.isInteger(d) && d >= 1 && d <= 31)) throw new Error('The day goes from 1 to 31');
      const x = { dir: v.dir as 'in' | 'out', entity: v.entity, name: need(v.name, 'Enter a name'), amount: cents(v.amount), account: need(v.account, 'Choose an account'), category: categoryOf(v, v.dir, v.entity), day: d, off: Boolean(v.off) };
      if (r) Object.assign(r, x); else s.recurring.push({ ...x, id: M.uid(), from: M.today(), skipped: [] });
    }
  };
}
export function confirmRecurring(key: string): Form {
  const [id, month] = key.split('|'), r = s.recurring.find((x) => x.id === id)!, a = M.account(s, r.account);
  return {
    title: r.name, button: r.dir === 'in' ? 'Confirm collected' : 'Confirm paid', what: 'Recurring item confirmed', values: { amount: plain(r.amount) },
    fields: (v) => [{ n: 'amount', label: `Amount in ${a.cur}`, t: 'money' }, dateField(), ...rateFields([a.cur], v.date || M.today()), { n: 'x', label: `${M.entity(s, r.entity).name} · ${a.name}`, t: 'note' }],
    submit: (v) => { keepRates(v, [a.cur], v.date); M.move(s, r.dir, { entity: r.entity, date: v.date, account: r.account, category: r.category, amount: cents(v.amount), memo: r.name, ref: r.id, month }); },
    extra: () => `<div class="more"><div>${btn('skip', 'Skip this month', key)}${btn('recurring', 'Edit', id)}</div></div>`
  };
}
export function budget(e: string): Form {
  const list = s.accounts.filter((a) => a.entity === e && a.cls === 'expense');
  return {
    title: 'Monthly budget', what: 'Budget saved', values: Object.fromEntries(list.map((a) => [a.id, plain(a.budget)])),
    fields: () => [{ n: 'x', label: `${M.entity(s, e).name}, in USD. Leave blank for no limit.`, t: 'note' }, ...list.map((a): Field => ({ n: a.id, label: a.name, t: 'number', opt: true }))],
    submit: (v) => { for (const a of list) a.budget = v[a.id] ? cents(v[a.id], 'budget') : undefined; }
  };
}
export function txView(id: string): Form {
  const t = s.txs.find((x) => x.id === id)!;
  return {
    title: t.memo || t.kind, button: 'Void this record', what: 'Record voided',
    fields: () => [{ n: 'x', label: `${M.entity(s, t.entity).name} · ${day(t.date)} · ${t.kind}${t.contact ? ' · ' + M.contactName(s, t.contact) : ''}`, t: 'note' },
      ...(t.void ? [{ n: 'y', label: `Voided ${day(t.void.at.slice(0, 10))}: ${t.void.reason}`, t: 'note' } as Field] : [{ n: 'reason', label: 'Reason to void it', hint: `It stays visible and stops counting.${t.pair ? ' The linked record is voided too.' : ''}` }])],
    submit: t.void ? undefined : (v) => M.voidTx(s, id, need(v.reason, 'Enter the reason')),
    extra: () => `<div class="more"><span class="label">Both sides</span>${rows(t.lines.map((l) => { const a = M.account(s, l.a), c = a.cls === 'asset' || a.cls === 'liability' ? a.cur : 'USD'; return { title: a.name, sub: c === 'USD' ? a.cls : `${a.cls} · ${cash(l.usd, 'USD', true)}`, value: cash(c === 'USD' ? l.usd : l.amt, c, true) }; }), '')}</div>`
  };
}

/* ---------------------------------------------------------------- CRM */

const TYPES: [string, string][] = ['Client', 'Lead', 'Supplier', 'Creditor', 'Partner', 'Family', 'Other'].map((x) => [x, x]);
export function contactForm(id = ''): Form {
  const c = s.contacts.find((x) => x.id === id);
  return {
    title: c ? 'Edit contact' : 'New contact', what: 'Contact saved', values: c ? { name: c.name, type: c.type, company: c.company ?? '', phone: c.phone ?? '', email: c.email ?? '', notes: c.notes ?? '' } : { type: 'Lead' },
    fields: () => [{ n: 'name', label: 'Name' }, { n: 'type', label: 'Type', t: 'select', o: TYPES }, { n: 'company', label: 'Company', opt: true }, { n: 'phone', label: 'Phone', t: 'tel', opt: true }, { n: 'email', label: 'Email', t: 'email', opt: true }, { n: 'notes', label: 'Notes', t: 'area', opt: true }],
    submit: (v) => { const x = { name: need(v.name, 'Enter a name'), type: v.type, company: v.company, phone: v.phone, email: v.email, notes: v.notes }; if (c) Object.assign(c, x); else s.contacts.push({ id: M.uid(), ...x }); }
  };
}
export function contactView(id: string): Form {
  const c = s.contacts.find((x) => x.id === id)!;
  const bills = s.bills.filter((b) => b.contact === id && M.open(s, b)), txs = s.txs.filter((t) => t.contact === id && !t.void).sort((a, b) => (a.date < b.date ? 1 : -1));
  const total = (cls: M.Cls) => txs.reduce((n, t) => n + t.lines.filter((l) => M.account(s, l.a).cls === cls).reduce((m, l) => m + Math.abs(l.usd), 0), 0);
  const debts = s.accounts.filter((a) => a.contact === id && a.cls === 'liability' && M.owed(s, a.id) > 0);
  return {
    title: c.name, fields: () => [{ n: 'x', label: [c.type, c.company].filter(Boolean).join(' · '), t: 'note' }, ...(c.notes ? [{ n: 'y', label: c.notes, t: 'note' } as Field] : [])],
    extra: () => `<div class="more"><div>${c.phone ? `<a class="mini" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a class="mini" href="mailto:${esc(encodeURIComponent(c.email).replace('%40', '@'))}">${esc(c.email)}</a>` : ''}${btn('edit-contact', 'Edit', id)}${btn('new-task', 'Follow-up', id)}${btn('new-deal', 'Opportunity', id)}${btn('new-in', 'To collect', id)}</div>
      <div class="grid-2"><div class="card tile"><span class="label">Collected</span><span class="num">${cash(total('income'))}</span></div><div class="card tile"><span class="label">Paid to them</span><span class="num">${cash(total('expense'))}</span></div></div>
      <span class="label">Open</span>${rows([
        ...bills.map((b) => ({ title: b.memo, sub: `${b.dir === 'in' ? 'Owes you' : 'You owe'} · ${M.billStatus(s, b)} · ${day(b.due)}`, value: cash(M.open(s, b), b.cur), tone: (b.due < M.today() ? 'late' : '') as 'late' | '', act: 'bill', id: b.id })),
        ...debts.map((a) => ({ title: a.name, sub: 'Debt', value: cash(M.owed(s, a.id), a.cur), act: 'account', id: a.id })),
        ...s.deals.filter((d) => d.contact === id && d.stage !== 'Won' && d.stage !== 'Lost').map((d) => ({ title: d.name, sub: d.stage, value: cash(d.value, d.cur), act: 'deal', id: d.id })),
        ...s.tasks.filter((t) => t.contact === id && !t.done).map((t) => ({ title: t.title, sub: `Follow-up · ${day(t.due)}`, act: 'task', id: t.id }))], 'Nothing open.')}
      <span class="label">History</span>${rows(txs.slice(0, 15).map((t) => ({ title: t.memo, sub: `${day(t.date)} · ${M.entity(s, t.entity).name}`, value: cash(Math.abs(t.lines[0].usd)), act: 'tx', id: t.id })), 'No movements yet.')}</div>`
  };
}
export function dealForm(e: string, id = '', contact = ''): Form {
  const d = s.deals.find((x) => x.id === id);
  return {
    title: d ? d.name : 'New opportunity', what: 'Opportunity saved',
    values: d ? { name: d.name, contact: d.contact, value: plain(d.value), cur: d.cur, stage: d.stage, entity: d.entity } : { entity: e, contact, cur: 'USD', stage: 'Lead' },
    fields: (v) => [{ n: 'name', label: 'What you are selling' }, ...contactFields(v, 'Contact', false), { n: 'value', label: 'Estimated value', t: 'money' }, { n: 'cur', label: 'Currency', t: 'select', o: CUR }, ...rateFields([v.cur as M.Cur], M.today()),
      { n: 'stage', label: 'Stage', t: 'select', o: M.STAGES.map((x) => [x, x]) }, { n: 'entity', label: 'Business', t: 'select', o: entities() }],
    submit: (v) => {
      keepRates(v, [v.cur as M.Cur], M.today());
      const x = { name: need(v.name, 'Enter what you are selling'), contact: need(contactOf(v, 'Lead'), 'Choose a contact'), value: cents(v.value, 'value'), cur: v.cur as M.Cur, stage: v.stage as M.Deal['stage'], entity: v.entity };
      if (d) Object.assign(d, x, d.stage === x.stage ? {} : { since: M.today() }); else s.deals.push({ id: M.uid(), since: M.today(), ...x });
    },
    extra: () => (d?.stage === 'Won' ? `<div class="more"><div>${d.bill ? btn('bill', 'See the collection', d.bill) : btn('deal-bill', 'Add it to collect', d.id)}</div></div>` : '')
  };
}
export function taskForm(id = '', contact = ''): Form {
  const t = s.tasks.find((x) => x.id === id);
  return {
    title: t ? 'Follow-up' : 'New follow-up', what: 'Follow-up saved', values: t ? { title: t.title, due: t.due, contact: t.contact ?? '' } : { contact },
    fields: (v) => [{ n: 'title', label: 'What to do' }, { n: 'due', label: 'When', t: 'date', v: M.addDays(M.today(), 1) }, ...contactFields(v)],
    submit: (v) => { const x = { title: need(v.title, 'Enter what to do'), due: need(v.due, 'Choose a date'), contact: contactOf(v, 'Lead') }; if (t) Object.assign(t, x); else s.tasks.push({ id: M.uid(), ...x }); }
  };
}

/* ---------------------------------------------------------------- goals, vision, settings */

export function reserveForm(goal: string): Form {
  const g = s.goals.find((x) => x.id === goal)!, me = s.entities.find((e) => e.kind === 'personal')!.id;
  const manual = g.rules.map((r, i) => [r, i] as const).filter(([r]) => !r.metric);
  const now = (a: string) => s.reserves.find((r) => r.goal === goal && r.account === a)?.amount;
  return {
    title: g.name, what: 'Goal updated', values: Object.fromEntries(manual.map(([r, i]) => ['r' + i, r.met ? '1' : ''])),
    fields: (v) => {
      const o = pickCash(v, me), a = M.account(s, v.account);
      return [{ n: 'x', label: `${cash(M.saved(s, goal))} set aside of ${cash(g.price)}`, t: 'note' },
        ...(o.length ? [{ n: 'account', label: 'Account', t: 'select', o } as Field, { n: 'set' + v.account, label: `Total set aside there (${a.cur})`, t: 'money', v: plain(now(v.account)) || '0', hint: 'The money stays in the account and leaves your available cash.' } as Field] : []),
        ...manual.map(([r, i]): Field => ({ n: 'r' + i, label: r.text, t: 'check' }))];
    },
    submit: (v) => { if (v.account) M.reserve(s, goal, v.account, cents(v['set' + v.account] || '0')); for (const [r, i] of manual) r.met = Boolean(v['r' + i]); }
  };
}
const num = (x: string) => { const n = Number(x); if (x === '' || !(n >= 0)) throw new Error('Enter a valid number'); return n; };
export function lifeForm(): Form {
  const list = s.board.vision as any[];
  return {
    title: 'Update Life', what: 'Vision Board updated',
    values: Object.fromEntries(list.flatMap((g) => [[g.id, String(g.current ?? '')], [g.id + 'S', g.status ?? ''], [g.id + 'F', String(g.from ?? '')], [g.id + 'R', g.reading?.title ?? '']])),
    fields: () => list.flatMap((g): Field[] => g.metric ? [] : [
      ...(g.kind === 'status' ? [] : [{ n: g.id, label: `${g.name}: current${g.kind === 'kg' ? ' weight, kg' : ''}`, t: 'number', opt: true } as Field]),
      ...(g.direction === 'down' ? [{ n: g.id + 'F', label: `${g.name}: starting weight, kg`, t: 'number', opt: true } as Field] : []),
      ...('reading' in g ? [{ n: g.id + 'R', label: 'Reading now', opt: true } as Field] : []),
      { n: g.id + 'S', label: `${g.name}: status`, t: 'select', opt: true, o: [['not_started', 'Not started'], ['in_progress', 'In progress'], ['completed', 'Completed']] }]),
    submit: (v) => { for (const g of list) if (!g.metric) {
      if (g.kind !== 'status') g.current = v[g.id] === '' ? null : num(v[g.id]);
      if (g.direction === 'down') g.from = v[g.id + 'F'] === '' ? null : num(v[g.id + 'F']);
      if ('reading' in g) g.reading = v[g.id + 'R'].trim() ? { title: v[g.id + 'R'].trim(), status: 'In progress' } : null;
      if (v[g.id + 'S']) g.status = v[g.id + 'S']; else if (g.kind === 'status') g.status = 'not_started'; else delete g.status;
    } }
  };
}
export function businessForm(): Form {
  const list = s.board.businesses as any[];
  return {
    title: 'Update Business', what: 'Vision Board updated',
    values: Object.fromEntries(list.flatMap((b, i) => [[`v${i}`, String(b.value)], [`a${i}`, b.action], ...b.milestones.map((m: any, j: number) => [`m${i}_${j}`, m.done ? '1' : '']), ...b.money.map((m: any, j: number) => [`$${i}_${j}`, String(m.value)])])),
    fields: () => list.flatMap((b, i): Field[] => [{ n: `v${i}`, label: `${b.name}: ${b.unit}`, t: 'number' }, ...b.money.map((m: any, j: number): Field => ({ n: `$${i}_${j}`, label: `${b.name}: ${m.label.toLowerCase()} in USD`, t: 'number' })),
      ...b.milestones.flatMap((m: any, j: number): Field[] => (m.done === undefined ? [] : [{ n: `m${i}_${j}`, label: m.name, t: 'check' }])), { n: `a${i}`, label: b.nextLabel ?? 'Next action' }]),
    submit: (v) => list.forEach((b, i) => { b.value = num(v[`v${i}`]); b.action = v[`a${i}`]; b.money.forEach((m: any, j: number) => { m.value = num(v[`$${i}_${j}`]); }); b.milestones.forEach((m: any, j: number) => { if (m.done !== undefined) m.done = Boolean(v[`m${i}_${j}`]); }); })
  };
}
export function periodForm(): Form {
  const y = Number(M.today().slice(0, 4)) + 1;
  return {
    title: 'New period', what: 'New period added', values: { start: `${y}-01-01`, end: `${y}-03-31` },
    fields: () => [{ n: 'start', label: 'First day', t: 'date' }, { n: 'end', label: 'Last day', t: 'date' }, { n: 'x', label: 'Your current record stays saved.', t: 'note' }],
    submit: (v) => {
      if (!v.start || v.end < v.start || v.end > M.addDays(v.start, 370)) throw new Error('Choose a period of up to a year');
      if (s.challenges.some((c) => v.start <= c.end && v.end >= c.start)) throw new Error('It overlaps with another period');
      s.challenges.push({ start: v.start, end: v.end });
    }
  };
}
export function entityForm(id = ''): Form {
  const e = s.entities.find((x) => x.id === id);
  return {
    title: e ? e.name : 'New business', what: e ? 'Entity updated' : 'Business added', values: e ? { name: e.name, share: e.share === null ? '' : String(e.share), legal: e.legal ?? '', tax: String(e.taxRate ?? '') } : {},
    fields: () => [{ n: 'name', label: 'Name' }, ...(e?.kind === 'personal' ? [] : [{ n: 'share', label: e?.kind === 'family' ? 'Your share of this, %' : 'Your ownership, %', t: 'number', opt: true, hint: 'Blank keeps it out of your consolidated net worth.' } as Field]),
      ...(e && e.kind !== 'business' ? [] : [{ n: 'legal', label: 'Legal structure', opt: true, hint: 'For example: LLC, SRL, not registered' } as Field]), { n: 'tax', label: 'Estimated tax on profit, %', t: 'number', opt: true, hint: 'Only for estimates. Confirm it with your accountant.' }],
    submit: (v) => {
      const p = (x: string | undefined) => { if (!x) return null; const n = Number(x); if (!(n >= 0 && n <= 100)) throw new Error('A percentage goes from 0 to 100'); return n; };
      const name = need(v.name, 'Enter a name'), x = e ?? M.addEntity(s, 'business', name);
      x.name = name; if (x.kind !== 'personal') x.share = p(v.share); x.legal = v.legal; x.taxRate = p(v.tax) ?? undefined;
    }
  };
}
export function rateForm(): Form {
  return {
    title: 'Exchange rate', what: 'Exchange rate saved', values: { cur: 'DOP' },
    fields: (v) => [{ n: 'cur', label: 'Currency', t: 'select', o: CUR.slice(1) }, { n: 'rate', label: `${v.cur} for 1 USD`, t: 'number' }, dateField(), { n: 'source', label: 'Source', hint: 'For example: Banco Central' }],
    submit: (v) => M.setRate(s, v.date, v.cur as M.Cur, Number(v.rate), need(v.source, 'Enter the source'))
  };
}
export function decisionForm(e: string): Form {
  return {
    title: 'New decision', what: 'Decision recorded', values: { entity: e },
    fields: () => [{ n: 'title', label: 'What was decided' }, { n: 'verdict', label: 'Conclusion', t: 'select', o: ['Approve', 'Postpone', 'Reject', 'Needs information'].map((x) => [x, x]) }, { n: 'reason', label: 'Reason, with figures', t: 'area' }, { n: 'entity', label: 'Entity', t: 'select', o: entities() }],
    submit: (v) => { s.decisions.push({ id: M.uid(), date: M.today(), title: need(v.title, 'Enter the decision'), verdict: need(v.verdict, 'Choose a conclusion'), reason: need(v.reason, 'Enter the reason'), entity: v.entity }); }
  };
}
