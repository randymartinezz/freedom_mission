/* The Planner tab: one month, read like a small spreadsheet. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { btn, cash, esc, meter, monthName, tabs } from './ui.ts';
import { prefs } from './store.ts';

let s: M.State;
export const use = (state: M.State) => { s = state; };
export const pv = { month: M.today().slice(0, 7) };
const now = () => M.today().slice(0, 7);
type View = 'combined' | P.Who;
const views: View[] = ['combined', 'randy', 'sol'];
export const viewNow = (): View => (views.includes(prefs.sub.planner as View) ? (prefs.sub.planner as View) : 'combined');

const tone = (n: number) => (n < 0 ? 'late' : n > 0 ? 'up' : '');
const signed = (n: number) => (n > 0 ? '+' : '') + cash(n);

function monthPicker(): string {
  const y = Number(pv.month.slice(0, 4)), first = Math.min(y, ...P.plan(s).lines.map((l) => Number(l.from.slice(0, 4))), Number(now().slice(0, 4)) - 1), last = Math.max(y, Number(now().slice(0, 4)) + 3);
  const names = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString('en-US', { month: 'long' }));
  return `<div class="months"><button type="button" class="icon" data-plan="-1" aria-label="Previous month">‹</button><div class="pick">
    <label class="sr" for="pm">Month</label><select id="pm" data-plan-month>${names.map((n, i) => { const v = String(i + 1).padStart(2, '0'); return `<option value="${v}"${pv.month.slice(5) === v ? ' selected' : ''}>${n}</option>`; }).join('')}</select>
    <label class="sr" for="py">Year</label><select id="py" data-plan-year>${Array.from({ length: last - first + 1 }, (_, i) => first + i).map((v) => `<option${v === y ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
    <button type="button" class="icon" data-plan="1" aria-label="Next month">›</button></div>
    ${pv.month === now() ? '' : `<p class="hint center">${pv.month < now() ? 'Closed month. Changes here stay in this month.' : 'Future month, carried forward from your plan.'} ${btn('plan-today', 'Go to this month', '', 'text')}</p>`}`;
}

const goalBar = (name: string, target: number, received: number, left: number, note: string) => `<div><div class="row-between"><span>${name}</span><span class="num-sm">${cash(target)}</span></div>${meter(target ? received / target : 0)}
  <div class="row-between"><span class="s">${note}</span><span class="s">${!target ? 'Not set' : left ? `${cash(left)} to go` : 'Reached'}</span></div></div>`;

function overview(x: P.Sum, v: View): string {
  const r = (n: string, a: number, b: number, c = false) => `<tr${c ? ' class="sum"' : ''}><th>${n}</th><td class="${c ? tone(a) : ''}">${c ? signed(a) : cash(a)}</td><td class="${c ? tone(b) : ''}">${c ? signed(b) : cash(b)}</td></tr>`;
  return `<section class="hero"><span class="label">${x.projected < 0 ? 'Projected deficit' : 'Projected surplus'}</span><div class="num-lg ${x.projected < 0 ? 'late' : ''}">${cash(x.projected)}</div></section>
    <div class="card card-lg gridtable"><table><thead><tr><th>${monthName(pv.month).split(' ')[0]}</th><th>Planned</th><th>Actual</th></tr></thead><tbody>
    ${r('Income', x.expected, x.received)}${v === 'combined' ? r('Expenses', x.breakEven, x.paid) : `<tr><th>Own expenses</th><td>${cash(x.personal)}</td><td></td></tr><tr><th>Household part</th><td>${cash(x.shared)}</td><td></td></tr>` + r('Total expenses', x.breakEven, x.paid)}
    ${r(x.projected < 0 || x.actual < 0 ? 'Surplus or deficit' : 'Surplus', x.projected, x.actual, true)}</tbody></table></div>
    <div class="card card-lg bars">${goalBar('Break-even', x.breakEven, x.received, x.toBreakEven, 'Income that covers every expense')}${goalBar('Income target', x.target, x.received, x.toTarget, x.goal ? `Includes ${cash(x.goal)} to save and invest` : 'Same as break-even until you add savings')}</div>`;
}

function people(m: P.Month): string {
  const r = (n: string, f: (x: P.Sum) => number, sum = false) => `<tr${sum ? ' class="sum"' : ''}><th>${n}</th>${[m.randy, m.sol, m.all].map((x) => { const v = f(x); return `<td class="${sum ? tone(v) : ''}">${cash(Math.round(v / 100) * 100)}</td>`; }).join('')}</tr>`;
  return `<div class="section"><span class="label">Side by side</span></div><div class="card card-lg gridtable four"><table><thead><tr><th>Planned</th><th>Randy</th><th>Sol</th><th>Total</th></tr></thead><tbody>
    ${r('Income', (x) => x.expected)}${r('Own expenses', (x) => x.personal)}${r('Household part', (x) => x.shared)}${r('Break-even', (x) => x.breakEven)}${r('Result', (x) => x.projected, true)}${r('Income target', (x) => x.target)}</tbody></table></div>`;
}

type G = { title: string; kind: P.Line['kind']; owner: P.Owner; empty: string };
function group(m: P.Month, v: View, g: G): string {
  const part = g.owner === 'shared' && v !== 'combined', w = v as P.Who;
  const val = (r: P.Row) => (part ? r.mine[w] : r);
  const list = m.rows.filter((r) => r.line.kind === g.kind && r.line.owner === g.owner).sort((a, b) => (a.t.day ?? 99) - (b.t.day ?? 99));
  const key = g.kind === 'income' ? (g.owner === 'randy' ? 'income' : '') : g.owner === 'sol' ? '' : g.owner, loose = key ? m.loose[key as 'income'] : [];
  const all = key ? m.looseUsd[key as 'income'] : 0, share = P.plan(s).share, looseUsd = part ? (share === null ? 0 : v === 'randy' ? Math.round((all * share) / 100) : all - Math.round((all * share) / 100)) : all;
  const p = list.reduce((n, r) => n + val(r).planned, 0), a = list.reduce((n, r) => n + val(r).actual, 0) + looseUsd;
  return `<div class="section"><span class="label">${g.title}</span>${btn(g.kind === 'income' ? 'plan-income' : 'plan-expense', 'Add', g.owner)}</div>
    <div class="card gridtable sheetlike"><table><thead><tr><th>${part ? `${P.NAMES[w]}'s part` : 'Item'}</th><th>Planned</th><th>Actual</th></tr></thead><tbody>
    ${list.map((r) => { const t = r.t, x = val(r); const about = [t.category === t.name ? '' : t.category, t.day ? 'day ' + t.day : '', t.cur === 'USD' ? '' : cash(t.amount, t.cur), g.owner === 'shared' ? (part ? `of ${cash(r.planned)}` : `Randy ${cash(r.mine.randy.planned)}, Sol ${cash(r.mine.sol.planned)}`) : '', t.payer ? `${P.NAMES[t.payer]} pays` : '', P.repeats(r.line) ? '' : 'once'].filter(Boolean).join(' · ');
      return `<tr><th><button type="button" class="cell" data-do="plan-line" data-id="${r.line.id}"><span class="t">${esc(t.name)}</span>${about ? `<span class="s">${esc(about)}</span>` : ''}</button></th><td>${cash(x.planned)}</td><td class="${x.actual ? '' : 'none'}">${x.actual ? cash(x.actual) : '–'}</td></tr>`; }).join('')}
    ${loose.length ? `<tr><th><button type="button" class="cell" data-do="plan-loose" data-id="${key}"><span class="t">Not in the plan</span><span class="s">${loose.length} from Money${part && share === null ? ' · share not set' : ''}</span></button></th><td class="none">–</td><td>${cash(looseUsd)}</td></tr>` : ''}
    ${list.length || loose.length ? `<tr class="sum"><th>Total</th><td>${cash(p)}</td><td>${cash(a)}</td></tr>` : `<tr><th colspan="3" class="void">${g.empty}</th></tr>`}</tbody></table></div>`;
}

export function planner(settings: string): string {
  const v = viewNow(), m = P.month(s, pv.month), x = v === 'combined' ? m.all : m[v], waiting = P.fromMoney(s).length;
  const own = (o: P.Who) => ({ title: v === 'combined' ? `${P.NAMES[o]}'s expenses` : 'Personal expenses', kind: 'expense' as const, owner: o, empty: 'No expenses yet.' });
  const inc = (o: P.Who) => ({ title: v === 'combined' ? `${P.NAMES[o]}'s income` : 'Income', kind: 'income' as const, owner: o, empty: 'No income yet.' });
  const who: P.Who[] = v === 'combined' ? ['randy', 'sol'] : [v];
  return `<div class="scroll"><header class="top"><h1 class="screen-title">Planner</h1>${settings}</header>
    ${tabs('planner', v, [['combined', 'Combined'], ['randy', 'Randy'], ['sol', 'Sol']])}${monthPicker()}
    <div class="cols"><div>${overview(x, v)}
    ${m.unsplit ? `<p class="hint">${cash(m.unsplit)} of household spending in Money has no agreed share, so it counts only in Combined. ${btn('plan-targets', 'Set the share', '', 'text')}</p>` : ''}
    <div class="row-end after">${btn('plan-targets', 'Savings and shares')}</div>${v === 'combined' ? people(m) : ''}
    ${waiting ? `<div class="section"><span class="label">Already in Money</span></div><div class="card card-lg bring"><span>${waiting} recurring ${waiting === 1 ? 'item is' : 'items are'} not in your plan.</span>${btn('plan-bring', 'Bring in')}</div>` : ''}</div>
    <div>${who.map((o) => group(m, v, inc(o))).join('')}${who.map((o) => group(m, v, own(o))).join('')}${group(m, v, { title: 'Household expenses', kind: 'expense', owner: 'shared', empty: 'No shared expenses yet.' })}</div></div></div>`;
}
