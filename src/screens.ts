/* The five screens and settings. They read the model and never change it. */
import * as V from './vision.js';
import * as M from './model.ts';
import { btn, cash, day, esc, head, line, meter, monthName, rows, tabs, tile, type Row } from './ui.ts';
import { prefs } from './store.ts';

let s: M.State;
export const view = { month: M.today().slice(0, 7), find: '' };
const isAll = () => prefs.scope === 'all';
const ids = () => (isAll() ? s.entities.map((e) => e.id) : [prefs.scope]);
const mine = (e: string) => ids().includes(e);
const nameOf = (e: string) => M.entity(s, e).name;
const where = (e: string) => (isAll() ? ' · ' + nameOf(e) : '');
export const sub = (t: string, d: string) => prefs.sub[t] ?? d;

/** Hand the current workspace to the screens and the Vision Board. */
export function use(state: M.State, save: () => void) {
  s = state;
  const me = s.entities.find((e) => e.kind === 'personal')!.id, p = M.position(s, me), $ = (n: number) => n / 100;
  const base = s.accounts.filter((a) => a.entity === me && a.cls === 'liability').reduce((n, a) => n + M.toUsd(s, a.baseline ?? 0, a.cur), 0);
  const goals = s.goals.map((g) => {
    const met = g.rules.map((r) => M.ruleMet(s, g, r)), got = M.saved(s, g.id);
    return { ...g, price: $(g.price), status: met.every(Boolean) ? 'Unlocked' : 'Locked', unlock: g.rules.map((r, i) => ({ text: r.text, met: met[i] })),
      foot: `<div class="goal-foot">${got ? `<div class="row-between"><span class="label">Set aside</span><span class="num-sm">${cash(got)} <span class="faint">/ ${cash(g.price)}</span></span></div>${meter(got / g.price)}` : ''}${btn('reserve', 'Update goal', g.id)}</div>` };
  });
  V.load(s.board, goals, { netWorth: $(p.netWorth), liquidNetWorth: $(p.liquidNetWorth), debt: $(p.debt), monthlyIncome: $(M.monthlyIncome(s).usd), debtBaseline: $(Math.max(base, p.debt)) }, s.days, period(), save);
}
export function period() {
  const t = M.today(), l = [...s.challenges].sort((a, b) => (a.start < b.start ? -1 : 1));
  return [...l].reverse().find((c) => c.start <= t) ?? l[0];
}

const pos = (date?: string) => (isAll() ? M.consolidated(s, date) : M.position(s, prefs.scope, date));
/** Flow of the chosen scope; the consolidated view weighs each entity by its share. */
function flowOf(month: string) {
  if (!isAll()) return M.flow(s, prefs.scope, month);
  const t = { income: 0, expense: 0, net: 0, invested: 0, moneyIn: 0, moneyOut: 0 };
  for (const e of s.entities) if (e.share !== null) { const f = M.flow(s, e.id, month); for (const k in t) t[k as keyof typeof t] += Math.round((f[k as keyof typeof t] * e.share) / 100); }
  return t;
}
const left = () => (isAll() ? s.entities.filter((e) => e.share === null) : []);
const leftNote = () => (left().length ? `<p class="hint">Not included until you confirm your share: ${esc(left().map((e) => e.name).join(', '))}. ${btn('go-settings', 'Confirm shares', '', 'text')}</p>` : '');
const versus = (now: number, was: number) => (was || now ? `${now === was ? 'Same as' : (now > was ? '+' : '-') + cash(Math.abs(now - was)) + ' vs'} last month` : '');

const top = (title: string) => `<header class="top"><h1 class="screen-title">${title}</h1>${tools()}</header>`;
export const tools = () => `<div class="tools"><label class="sr" for="scope">Entity</label><select id="scope" data-scope>
  <option value="all"${isAll() ? ' selected' : ''}>Consolidated</option>${s.entities.map((e) => `<option value="${e.id}"${e.id === prefs.scope ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
  <button type="button" class="icon" data-tab="settings" aria-label="Settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" stroke-linecap="round"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button></div>`;
const monthBar = () => `<div class="months"><button type="button" class="icon" data-month="-1" aria-label="Previous month">‹</button><span>${monthName(view.month)}</span><button type="button" class="icon" data-month="1" aria-label="Next month"${view.month >= M.today().slice(0, 7) ? ' disabled' : ''}>›</button></div>`;

/* ---------------------------------------------------------------- home */

function upcoming(days: number): Row[] {
  const until = M.addDays(M.today(), days);
  const due = ids().flatMap((e) => M.ahead(s, e, until)).map((d) => ({ date: d.date, row: { title: d.text, sub: `${d.late ? 'Late · ' : ''}${day(d.date)}${where(d.entity)}`, value: (d.usd > 0 ? '+' : '') + cash(d.usd), tone: (d.late ? 'late' : d.usd > 0 ? 'up' : '') as Row['tone'], act: d.type === 'bill' ? 'bill' : d.type === 'debt' ? 'pay-debt' : 'confirm', id: d.type === 'recurring' ? `${d.id}|${d.month}` : d.id } }));
  const tasks = s.tasks.filter((t) => !t.done && t.due <= until).map((t) => ({ date: t.due, row: { title: t.title, sub: `${t.due < M.today() ? 'Late · ' : ''}${day(t.due)}${t.contact ? ' · ' + M.contactName(s, t.contact) : ''}`, act: 'task', id: t.id, side: btn('done', 'Done', t.id) } }));
  return [...due, ...tasks].sort((a, b) => (a.date < b.date ? -1 : 1)).map((x) => x.row);
}

export function alerts(): string[] {
  const out: string[] = [], m = M.today().slice(0, 7);
  for (const e of s.entities.filter((x) => mine(x.id))) {
    const p = M.position(s, e.id), f = M.flow(s, e.id, m), n = e.name;
    const late = s.bills.filter((b) => b.entity === e.id && M.billStatus(s, b) === 'Overdue');
    const sum = (d: string) => late.filter((b) => b.dir === d).reduce((t, b) => t + M.toUsd(s, M.open(s, b), b.cur), 0);
    if (sum('in')) out.push(`${n}: ${cash(sum('in'))} overdue to collect.`);
    if (sum('out')) out.push(`${n}: ${cash(sum('out'))} overdue to pay.`);
    if (p.available < 0) out.push(`${n}: more money is set aside than you have. Short by ${cash(-p.available)}.`);
    if (M.forecast(s, e.id, 30) < 0) out.push(`${n}: cash would run out within 30 days.`);
    for (const a of s.accounts) if (a.entity === e.id && a.budget && (f.byCategory.get(a.id) ?? 0) > a.budget) out.push(`${n}: ${a.name} is ${cash(f.byCategory.get(a.id)! - a.budget)} over budget.`);
  }
  return out;
}

function history() {
  const live = s.txs.filter((t) => !t.void && mine(t.entity)).map((t) => t.date).sort()[0];
  if (!live) return [];
  const now = M.today().slice(0, 7), out: { x: string; y: number }[] = [];
  for (let i = 11; i >= 0; i--) { const m = M.addMonths(now, -i); if (m >= live.slice(0, 7)) out.push({ x: m, y: pos(i ? M.monthEnd(m) : M.today()).netWorth }); }
  return out;
}

export function home(): string {
  const p = pos(), m = M.today().slice(0, 7), f = flowOf(m), b = flowOf(M.addMonths(m, -1));
  const biz = !isAll() && M.entity(s, prefs.scope).kind === 'business';
  const ref = M.monthlyIncome(s).reference, t = V.dayTally(V.standardDay(M.today())), c = V.challenge();
  const next = s.goals.find((g) => !g.rules.every((r) => M.ruleMet(s, g, r))), warn = alerts();
  return `<div class="scroll"><header class="top"><h1 class="brand-title has-logo">${V.brandMark()}</h1>${tools()}</header>
    <div class="cols"><div>
    <section class="hero"><span class="label">${biz ? 'Book value' : 'Net worth'}</span><div class="num-lg">${cash(p.netWorth)}</div>${line(history())}</section>
    ${leftNote()}
    <div class="grid-2">${tile('Available cash', cash(p.available), p.reserved ? `${cash(p.reserved)} set aside` : 'Bank and cash', p.available < 0 ? 'late' : '')}${tile(biz ? 'Profit this month' : 'Kept this month', cash(f.net), versus(f.net, b.net))}
    ${tile('Collected', cash(f.income), versus(f.income, b.income))}${tile('Spent', cash(f.expense), versus(f.expense, b.expense))}</div>
    ${warn.length ? head('Needs attention') + `<ul class="alerts">${warn.slice(0, 4).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
    ${head('Next 14 days')}${rows(upcoming(14).slice(0, 7), 'Nothing due. Add what you expect to collect or pay with +.')}</div>
    <div>${head('Daily standard', `<span class="kicker">${esc(V.todayLabel())}</span>`)}
    <button type="button" class="card today" data-go="vision:today"><span><span class="num">${t.done}<span class="faint"> / ${t.eligible}</span></span><span class="s">done today</span></span><span><span class="num">${c.streak}</span><span class="s">day streak</span></span><span class="s">Open</span></button>
    ${biz ? '' : head('Personal position') + V.positionCards() + (ref ? '<p class="hint">Monthly income is your original reference figure. It switches to real collections after your first full month.</p>' : '')}
    ${next && !biz ? head('Next unlock') + `<button type="button" class="goal plainb" data-go="wealth:goals">${V.photo(next.image, next.name, { className: 'goal-media band', dim: true, children: `<div class="goal-over"><div class="gname">${esc(next.name)}</div></div>` })}</button>` : ''}</div></div></div>`;
}

/* ---------------------------------------------------------------- money */

function ledger(): string {
  const q = view.find.toLowerCase();
  const list = s.txs.filter((t) => mine(t.entity) && (q ? `${t.memo} ${t.kind} ${M.contactName(s, t.contact)} ${t.lines.map((l) => M.account(s, l.a).name).join(' ')}`.toLowerCase().includes(q) : t.date.slice(0, 7) === view.month)).reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 200);
  return `<input class="find" id="find" type="search" data-find placeholder="Search all movements" aria-label="Search all movements" value="${esc(view.find)}">${q ? '' : monthBar()}<div id="found">${rows(list.map((t) => {
    const a = M.account(s, t.lines[0].a), v = t.lines[0].amt;
    return { title: t.memo || t.kind, sub: `${day(t.date)} · ${t.kind}${t.void ? ' · voided' : ''}${where(t.entity)}`, value: (v > 0 && t.kind !== 'opening' ? '+' : '') + cash(v, a.cur), tone: t.void ? 'off' : t.kind === 'income' ? 'up' : '', act: 'tx', id: t.id };
  }), q ? 'No movements match.' : 'No movements this month.')}</div>`;
}

function categories(cls: 'income' | 'expense'): string {
  const per = ids().map((e) => ({ e, f: M.flow(s, e, view.month) })), total = per.reduce((n, x) => n + x.f[cls], 0);
  const cats = per.flatMap((x) => [...x.f.byCategory].map(([id, v]) => ({ a: M.account(s, id), v }))).filter((x) => x.a.cls === cls);
  for (const a of s.accounts) if (cls === 'expense' && a.budget && mine(a.entity) && !cats.some((x) => x.a === a)) cats.push({ a, v: 0 });
  cats.sort((a, b) => b.v - a.v);
  const top1 = cats[0]?.v || 1, src = new Map<string, number>();
  if (cls === 'income') for (const t of s.txs) if (!t.void && t.kind === 'income' && mine(t.entity) && t.date.slice(0, 7) === view.month) { const n = M.contactName(s, t.contact) || 'No contact'; src.set(n, (src.get(n) ?? 0) + t.lines[0].usd); }
  const rec = s.recurring.filter((r) => mine(r.entity) && r.dir === (cls === 'income' ? 'in' : 'out'));
  return `${monthBar()}<div class="big-n"><span class="label">${cls === 'income' ? 'Collected' : 'Spent'}</span><span class="num-lg">${cash(total)}</span></div>
    ${cats.length ? `<div class="card card-lg bars">${cats.map(({ a, v }) => `<div><div class="row-between"><span>${esc(a.name)}<span class="faint">${esc(where(a.entity))}</span></span><span class="num-sm">${cash(v)}${a.budget ? `<span class="faint"> / ${cash(a.budget)}</span>` : ''}</span></div>${meter(a.budget ? v / a.budget : v / top1, Boolean(a.budget && v > a.budget))}</div>`).join('')}</div>` : `<p class="empty">Nothing ${cls === 'income' ? 'collected' : 'spent'} this month.</p>`}
    ${src.size ? head('By source') + rows([...src].sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ title: n, value: cash(v) })), '') : ''}
    ${head('Recurring', btn('recurring', 'Add'))}${rows(rec.map((r) => ({ title: r.name, sub: `Day ${r.day}${r.off ? ' · Paused' : ''}${where(r.entity)}`, value: cash(r.amount, M.account(s, r.account).cur), tone: r.off ? 'off' : '', act: 'recurring', id: r.id })), 'Nothing repeats yet.')}`;
}

function bills(dir: 'in' | 'out'): string {
  const all = s.bills.filter((b) => b.dir === dir && mine(b.entity)), live = all.filter((b) => M.open(s, b)).sort((a, b) => (a.due < b.due ? -1 : 1));
  const usd = (l: M.Bill[]) => l.reduce((n, b) => n + M.toUsd(s, M.open(s, b), b.cur), 0), late = live.filter((b) => b.due < M.today());
  const row = (b: M.Bill): Row => ({ title: M.contactName(s, b.contact), sub: `${b.memo} · ${M.billStatus(s, b)} · ${day(b.due)}${where(b.entity)}`, value: cash(M.open(s, b) || b.amount, b.cur), tone: b.due < M.today() && M.open(s, b) ? 'late' : '', act: 'bill', id: b.id });
  return `<div class="grid-2">${tile(dir === 'in' ? 'To collect' : 'To pay', cash(usd(live)), `${live.length} open`)}${tile('Overdue', cash(usd(late)), `${late.length} late`, late.length ? 'late' : '')}</div>
    <p class="hint">${dir === 'in' ? 'Not income, cash or net worth until you collect it.' : 'Not an expense until you pay it.'}</p>
    ${head('Open', btn(dir === 'in' ? 'new-in' : 'new-out', 'Add'))}${rows(live.map(row), dir === 'in' ? 'Nobody owes you money.' : 'You have no bills to pay.')}
    ${all.length > live.length ? head('Closed') + rows(all.filter((b) => !M.open(s, b)).slice(-10).reverse().map(row), '') : ''}`;
}

function accounts(): string {
  const p = pos(), b = M.balances(s);
  const list = s.accounts.filter((a) => M.isCash(a) && mine(a.entity));
  return `<div class="grid-2">${tile('Available', cash(p.available), 'Free to use', p.available < 0 ? 'late' : '')}${tile('Set aside', cash(p.reserved), 'For your goals')}</div>${leftNote()}
    ${head('Bank and cash', btn('new-account', 'Add'))}${rows(list.map((a) => ({ title: a.name, sub: `${a.checked ? 'Reconciled ' + day(a.checked.date) : 'Not reconciled'}${where(a.entity)}`, value: cash(b.get(a.id)?.amt ?? 0, a.cur, true), act: 'account', id: a.id })), 'Add your first bank or cash account.')}`;
}

function plan(): string {
  const list = s.entities.filter((e) => mine(e.id) && (!isAll() || M.position(s, e.id).cash || M.ahead(s, e.id, M.addDays(M.today(), 90)).length));
  return `${head('Expected cash')}<div class="card card-lg tablewrap"><table><thead><tr><th>Entity</th><th>Today</th><th>30 days</th><th>60 days</th><th>90 days</th></tr></thead><tbody>${list.map((e) => `<tr><th>${esc(e.name)}</th><td>${cash(M.position(s, e.id).cash)}</td>${[30, 60, 90].map((d) => { const v = M.forecast(s, e.id, d); return `<td class="${v < 0 ? 'late' : ''}">${cash(v)}</td>`; }).join('')}</tr>`).join('') || '<tr><td colspan="5">Add an account to see your cash ahead.</td></tr>'}</tbody></table></div>
    <p class="hint">A projection from open bills, recurring items and minimum debt payments. Overdue collections are left out.</p>
    ${isAll() ? '<p class="hint">Choose one entity to set its monthly budget.</p>' : head('Monthly budget', btn('budget', 'Edit')) + rows(s.accounts.filter((a) => a.entity === prefs.scope && a.budget).map((a) => ({ title: a.name, value: cash(a.budget!) })), 'No budget yet.')}
    ${head('Next 90 days')}${rows(upcoming(90).slice(0, 30), 'Nothing expected yet.')}`;
}

export function moneyScreen(): string {
  const t = sub('money', 'ledger');
  const body = t === 'income' ? categories('income') : t === 'expenses' ? categories('expense') : t === 'collect' ? bills('in') : t === 'pay' ? bills('out') : t === 'accounts' ? accounts() : t === 'plan' ? plan() : ledger();
  return `<div class="scroll">${top('Money')}${tabs('money', t, [['ledger', 'Ledger'], ['income', 'Income'], ['expenses', 'Expenses'], ['collect', 'To collect'], ['pay', 'To pay'], ['accounts', 'Accounts'], ['plan', 'Plan']])}${body}</div>`;
}

/* ---------------------------------------------------------------- crm */

export function crm(): string {
  // opportunities belong to businesses, so Personal and Family show them all
  const one = !isAll() && M.entity(s, prefs.scope).kind === 'business';
  const t = sub('crm', 'pipeline'), deals = s.deals.filter((d) => !one || mine(d.entity)), usd = (l: M.Deal[]) => l.reduce((n, d) => n + M.toUsd(s, d.value, d.cur), 0);
  let body = '';
  if (t === 'pipeline') {
    const live = deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
    body = `<div class="grid-2">${tile('In progress', cash(usd(live)), `${live.length} open`)}${tile('Won', cash(usd(deals.filter((d) => d.stage === 'Won'))), `${deals.filter((d) => d.stage === 'Won').length} closed`)}</div>
      <p class="hint">Estimated values. A won opportunity counts as income only when you collect it.</p>${head('Pipeline', btn('new-deal', 'Add'))}
      <div class="board">${M.STAGES.map((st) => { const l = deals.filter((d) => d.stage === st); return `<section><header><span>${st}</span><span class="faint">${l.length ? cash(usd(l)) : ''}</span></header>${l.map((d) => `<article class="card deal"><button type="button" class="hit" data-do="deal" data-id="${d.id}"><span class="l"><span class="t">${esc(d.name)}</span><span class="s">${esc(M.contactName(s, d.contact))}${one ? '' : ' · ' + esc(nameOf(d.entity))}</span></span><span class="v">${cash(d.value, d.cur)}</span></button>
        <div class="row-between"><label class="sr" for="st-${d.id}">Stage of ${esc(d.name)}</label><select id="st-${d.id}" data-stage="${d.id}">${M.STAGES.map((x) => `<option${x === st ? ' selected' : ''}>${x}</option>`).join('')}</select>${st === 'Won' && !d.bill ? btn('deal-bill', 'Add to collect', d.id) : ''}</div></article>`).join('') || '<p class="empty">None</p>'}</section>`; }).join('')}</div>`;
  } else if (t === 'contacts') {
    const q = view.find.toLowerCase(), bal = (c: string, dir: string) => s.bills.filter((b) => b.contact === c && b.dir === dir).reduce((n, b) => n + (M.open(s, b) ? M.toUsd(s, M.open(s, b), b.cur) : 0), 0);
    body = `<input class="find" id="find" type="search" data-find placeholder="Search contacts" aria-label="Search contacts" value="${esc(view.find)}">${head('Contacts', btn('new-contact', 'Add'))}<div id="found">${rows([...s.contacts].filter((c) => `${c.name} ${c.company ?? ''} ${c.type}`.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => { const i = bal(c.id, 'in'), o = bal(c.id, 'out'); return { title: c.name, sub: [c.type, c.company, i ? 'owes you' : o ? 'you owe' : ''].filter(Boolean).join(' · '), value: i ? cash(i) : o ? cash(-o) : '', act: 'contact', id: c.id }; }), q ? 'No contacts match.' : 'Add clients, suppliers and creditors here.')}</div>`;
  } else {
    const row = (x: M.Task): Row => ({ title: x.title, sub: `${x.done ? 'Done ' + day(x.done) : (x.due < M.today() ? 'Late · ' : '') + day(x.due)}${x.contact ? ' · ' + M.contactName(s, x.contact) : ''}`, act: 'task', id: x.id, tone: x.done ? 'off' : '', side: btn('done', x.done ? 'Reopen' : 'Done', x.id) });
    const by = [...s.tasks].sort((a, b) => (a.due < b.due ? -1 : 1));
    body = `${head('Follow-ups', btn('new-task', 'Add'))}${rows(by.filter((x) => !x.done).map(row), 'No follow-ups pending.')}${by.some((x) => x.done) ? head('Done') + rows(by.filter((x) => x.done).slice(-10).map(row), '') : ''}`;
  }
  return `<div class="scroll">${top('CRM')}${tabs('crm', t, [['pipeline', 'Pipeline'], ['contacts', 'Contacts'], ['tasks', 'Follow-ups']])}${body}</div>`;
}

/* ---------------------------------------------------------------- wealth */

export function wealth(): string {
  const t = sub('wealth', 'worth'), p = pos(), b = M.balances(s), W = V.wealthParts();
  let body = '';
  if (t === 'goals') body = `${head('Net worth roadmap', '<span class="kicker">Personal</span>')}${W.roadmap}${head('Goals')}<div class="stack goals">${W.cards}</div>`;
  else if (t === 'debt') {
    const l = s.accounts.filter((a) => a.cls === 'liability' && mine(a.entity));
    body = `<div class="grid-2">${tile('Owed', cash(p.debt), 'All debt')}${tile('Consumer debt', cash(p.consumerDebt), 'Goal: $0')}</div>${leftNote()}${head('Debts', btn('new-debt', 'Add'))}
      ${l.length ? `<div class="stack">${l.map((a) => { const o = M.owed(s, a.id), base = Math.max(a.baseline ?? 0, o); return `<div class="card card-lg debt"><button type="button" class="hit" data-do="account" data-id="${a.id}"><span class="l"><span class="t">${esc(a.name)}</span><span class="s">${esc([M.contactName(s, a.contact), a.dueDay ? 'due day ' + a.dueDay : '', a.min ? 'minimum ' + cash(a.min, a.cur) : '', a.rate ? a.rate + '% a year' : ''].filter(Boolean).join(' · ') || 'Add creditor and due date')}${esc(where(a.entity))}</span></span><span class="v">${cash(o, a.cur)}</span></button>${meter(base ? (base - o) / base : 0)}<div class="row-between"><span class="s">${base ? Math.round(((base - o) / base) * 100) : 0}% cleared</span>${o > 0 ? btn('pay-debt', 'Record payment', a.id) : ''}</div></div>`; }).join('')}</div>` : '<p class="empty">No debt here.</p>'}`;
  } else {
    const val = (a: M.Account) => ({ title: a.name, sub: `${a.sub}${where(a.entity)}`, value: cash(Math.abs(b.get(a.id)?.amt ?? 0), a.cur), act: 'account', id: a.id });
    const own = s.accounts.filter((a) => a.cls === 'asset' && mine(a.entity) && b.get(a.id)?.amt);
    body = `<section class="hero"><span class="label">Net worth</span><div class="num-lg">${cash(p.netWorth)}</div>${line(history())}</section>${leftNote()}
      <div class="grid-2">${tile('You own', cash(p.assets), 'Confirmed')}${tile('You owe', cash(p.debt), 'All debt')}${tile('Liquid net worth', cash(p.liquidNetWorth), 'Cash minus short-term debt')}${tile('Estimated value', '~' + cash(p.estimated), 'Not in net worth')}</div>
      ${isAll() ? head('By entity') + rows(s.entities.map((e) => { const x = M.position(s, e.id), f = M.flow(s, e.id, M.today().slice(0, 7)); return { title: e.name, sub: `${e.share === null ? 'Share not confirmed' : e.share + '% yours'} · ${cash(f.net)} this month`, value: cash(x.netWorth), act: 'entity', id: e.id }; }), '') : ''}
      ${head('Assets', btn('new-asset', 'Add'))}${rows(own.filter((a) => !a.estimated).map(val), 'No assets yet.')}
      ${own.some((a) => a.estimated) ? head('Estimated') + rows(own.filter((a) => a.estimated).map(val), '') : ''}`;
  }
  return `<div class="scroll">${top('Wealth')}${tabs('wealth', t, [['worth', 'Net worth'], ['debt', 'Debt'], ['goals', 'Goals']])}${body}</div>`;
}

/* ---------------------------------------------------------------- vision */

export function vision(): string {
  const t = sub('vision', 'today'), sw = tabs('vision', t, [['today', 'Today'], ['life', 'Life'], ['business', 'Business']]);
  if (t !== 'today') return (t === 'life' ? V.screenLife() : V.screenBusiness()).replace('<div class="scroll">', `<div class="scroll">${sw}<div class="row-end">${btn(t === 'life' ? 'edit-life' : 'edit-business', 'Update progress')}</div>`);
  const c = period(), soon = c.end <= M.addDays(M.today(), 14) && !s.challenges.some((x) => x.start > c.end);
  return `<div class="scroll">${sw}<div class="cols"><div>${head('Daily standard', `<span class="kicker">${esc(V.todayLabel())}</span>`)}${V.standardCard()}</div>
    <div>${head('Mission map', `<span class="kicker">${day(c.start)} → ${day(c.end)}</span>`)}${V.missionMapCard()}${soon ? `<p class="hint">This period ends on ${day(c.end)}. ${btn('new-period', 'Set the next one', '', 'text')}</p>` : ''}</div></div></div>`;
}

/* ---------------------------------------------------------------- settings */

function report(): string {
  const m = view.month, f = flowOf(m), b = flowOf(M.addMonths(m, -1)), end = m === M.today().slice(0, 7) ? M.today() : M.monthEnd(m), p = pos(end), q = pos(M.monthEnd(M.addMonths(m, -1)));
  const biz = s.entities.filter((e) => e.kind === 'business' && mine(e.id)).map((e) => ({ e, f: M.flow(s, e.id, m) })).filter((x) => x.f.income || x.f.expense);
  const r = (n: string, a: number, z: number) => `<tr><th>${n}</th><td>${cash(a)}</td><td>${cash(z)}</td><td>${a - z > 0 ? '+' : ''}${cash(a - z)}</td></tr>`;
  const tax = biz.reduce((n, x) => n + Math.max(0, x.f.net) * ((x.e.taxRate ?? 0) / 100), 0);
  return `${monthBar()}${leftNote()}<div class="card card-lg tablewrap"><table><thead><tr><th>${isAll() ? 'Consolidated' : esc(nameOf(prefs.scope))}</th><th>${monthName(m).slice(0, 3)}</th><th>${monthName(M.addMonths(m, -1)).slice(0, 3)}</th><th>Change</th></tr></thead><tbody>
    ${r('Net worth', p.netWorth, q.netWorth)}${r('Cash', p.cash, q.cash)}${r('Debt', p.debt, q.debt)}${r('Income collected', f.income, b.income)}${r('Expenses', f.expense, b.expense)}${r('Kept', f.net, b.net)}${r('Invested', f.invested, b.invested)}${isAll() ? '' : r('From other entities', f.moneyIn, b.moneyIn) + r('To other entities', f.moneyOut, b.moneyOut)}</tbody></table></div>
    <p class="hint">Today: ${cash(pos().toCollect)} to collect, ${cash(pos().toPay)} to pay, ${cash(pos().reserved)} set aside.</p>
    ${biz.length ? head('Business results') + rows(biz.map((x) => ({ title: x.e.name, sub: `${cash(x.f.income)} in · ${cash(x.f.expense)} out${x.f.income ? ` · ${Math.round((x.f.net / x.f.income) * 100)}% margin` : ''}`, value: cash(x.f.net), tone: x.f.net < 0 ? 'late' : 'up' })), '') + (tax ? `<p class="hint">Estimated tax: ${cash(Math.round(tax))}. Confirm it with your accountant.</p>` : '') : ''}
    ${head('Alerts today')}${alerts().length ? `<ul class="alerts">${alerts().map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="empty">No alerts.</p>'}
    ${head('Decisions', btn('new-decision', 'Add'))}${rows([...s.decisions].reverse().map((d) => ({ title: d.title, sub: `${day(d.date)} · ${d.reason}`, value: d.verdict })), 'Record important money decisions and why.')}`;
}

export function settings(pin: boolean): string {
  const t = sub('settings', 'report');
  const opt = (a: string, title: string, about: string): Row => ({ title, sub: about, act: a });
  const body = t === 'report' ? report()
    : t === 'entities' ? head('Entities', btn('entity', 'Add')) + rows(s.entities.map((e) => ({ title: e.name, sub: [e.kind, e.legal].filter(Boolean).join(' · '), value: e.share === null ? 'Set share' : e.share + '%', act: 'entity', id: e.id })), '')
      + head('Exchange rates', btn('rate', 'Add')) + rows([...s.rates].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((r) => ({ title: `1 USD = ${r.perUsd} ${r.cur}`, sub: `${day(r.date)} · ${r.source}` })), 'Add a rate to use pesos or euros.')
      : head('Your data') + rows([opt('csv', 'Export the ledger', 'CSV for Excel or Google Sheets'), opt('backup', 'Download a backup', 'Everything, in one file'), opt('restore', 'Restore a backup', 'Replaces what is here'), opt('days', 'Import daily record', 'Adds days, keeps the ones you have')], '')
      + head('Access') + rows([opt('pin', pin ? 'Change PIN' : 'Set a PIN', 'For this device'), ...(pin ? [opt('lock', 'Lock now', 'Asks for your PIN')] : []), opt('restart', s.example ? 'Leave the example' : 'Start over', s.example ? 'Then load your own data' : 'Erases this device. Download a backup first')], '')
      + head('Change history') + rows([...s.log].reverse().slice(0, 25).map((l) => ({ title: l.what, sub: new Date(l.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) })), 'No changes yet.');
  return `<div class="scroll">${top('Settings')}${tabs('settings', t, [['report', 'Report'], ['entities', 'Entities'], ['data', 'Data']])}${body}</div>`;
}
