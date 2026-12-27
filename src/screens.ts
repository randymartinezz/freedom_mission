/* The main screens. They read the model and never change it. */
import * as V from './vision.js';
import * as M from './model.ts';
import * as P from './planner.ts';
import * as H from './habits.ts';
import * as A from './aims.ts';
import * as AS from './aim-screen.ts';
import * as HS from './habit-screen.ts';
import * as RS from './review-screen.ts';
import * as WS from './wish-screen.ts';
import { levels } from './plan-screen.ts';
import { btn, cash, day, esc, head, line, meter, monthName, rows, tabs, tile, type Row } from './ui.ts';
import { ctx, now, ours, rich } from './ctx.ts';
import { prefs } from './store.ts';

const { es } = M, s = () => now();
export const view = { month: M.today().slice(0, 7), find: '' };
const isAll = () => prefs.scope === 'all';
const ids = () => (isAll() ? s().entities.map((e) => e.id) : [prefs.scope]), mine = (e: string) => ids().includes(e);
const nameOf = (e: string) => es(M.entity(s(), e).name), where = (e: string) => (isAll() ? ' · ' + nameOf(e) : '');
export const sub = (t: string, d: string) => prefs.sub[t] ?? d;

/** The private board always draws from the private workspace. */
export function use(save: () => void) {
  const p = ctx.personal, me = M.main(p).id, x = M.position(p, me), $ = (n: number) => n / 100, base = p.accounts.filter((a) => a.entity === me && a.cls === 'liability').reduce((n, a) => n + M.toUsd(p, a.baseline ?? 0, a.cur), 0);
  const goals = p.goals.map((g) => {
    const met = g.rules.map((r) => M.ruleMet(p, g, r)), got = M.saved(p, g.id);
    return { ...g, price: $(g.price), status: met.every(Boolean) ? 'Desbloqueada' : 'Bloqueada', unlock: g.rules.map((r, i) => ({ text: r.text, met: met[i] })),
      foot: `<div class="goal-foot">${got ? `<div class="row-between"><span class="label">Apartado</span><span class="num-sm">${cash(got)} <span class="faint">/ ${cash(g.price)}</span></span></div>${meter(got / g.price)}` : ''}${btn('reserve', 'Actualizar meta', g.id)}</div>` };
  });
  V.load(p.board, goals, { netWorth: $(x.netWorth), liquidNetWorth: $(x.liquidNetWorth), debt: $(x.debt), monthlyIncome: $(M.monthlyIncome(p).usd), debtBaseline: $(Math.max(base, x.debt)) }, p.days, period(), save);
}
export function period() { const t = M.today(), l = [...ctx.personal.challenges].sort((a, b) => (a.start < b.start ? -1 : 1)); return [...l].reverse().find((c) => c.start <= t) ?? l[0]; }

const pos = (date?: string) => (isAll() ? M.consolidated(s(), date) : M.position(s(), prefs.scope, date));
function flowOf(month: string) {
  if (!isAll()) return M.flow(s(), prefs.scope, month);
  const t = { income: 0, expense: 0, net: 0, invested: 0, moneyIn: 0, moneyOut: 0 };
  for (const e of s().entities) if (e.share !== null) { const f = M.flow(s(), e.id, month); for (const k in t) t[k as keyof typeof t] += Math.round((f[k as keyof typeof t] * e.share) / 100); }
  return t;
}
const left = () => (isAll() ? s().entities.filter((e) => e.share === null) : []);
const leftNote = () => (left().length ? `<p class="hint">No se incluyen hasta que confirmes tu participación: ${esc(left().map((e) => es(e.name)).join(', '))}. ${btn('go-entities', 'Confirmar', '', 'text')}</p>` : '');
const versus = (a: number, b: number) => (b || a ? (a === b ? 'Igual que el mes pasado' : `${a > b ? '+' : '-'}${cash(Math.abs(a - b))} vs. mes pasado`) : '');
const gear = `<button type="button" class="icon" data-tab="settings" aria-label="Informes y ajustes"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" stroke-linecap="round"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button>`;
const tools = () => `<div class="tools">${s().entities.length > 1 ? `<label class="sr" for="scope">Entidad</label><select id="scope" data-scope><option value="all"${isAll() ? ' selected' : ''}>Consolidado</option>${s().entities.map((e) => `<option value="${e.id}"${e.id === prefs.scope ? ' selected' : ''}>${esc(es(e.name))}</option>`).join('')}</select>` : ''}${gear}</div>`;
export const top = (title: string, pick = true) => `<header class="top"><h1 class="screen-title">${title}</h1>${pick ? tools() : `<div class="tools">${gear}</div>`}</header>`;
const monthBar = () => `<div class="months"><button type="button" class="icon" data-month="-1" aria-label="Mes anterior">‹</button><span>${monthName(view.month)}</span><button type="button" class="icon" data-month="1" aria-label="Mes siguiente"${view.month >= M.today().slice(0, 7) ? ' disabled' : ''}>›</button></div>`;

/* ---------------------------------------------------------------- inicio */

function upcoming(days: number): Row[] {
  const until = M.addDays(M.today(), days);
  return ids().flatMap((e) => M.ahead(s(), e, until)).sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => ({ title: d.text, sub: `${d.late ? 'Atrasado · ' : ''}${day(d.date)}${where(d.entity)}`, value: (d.usd > 0 ? '+' : '') + cash(d.usd), tone: d.late ? 'late' : d.usd > 0 ? 'up' : '', act: d.type === 'bill' ? 'bill' : d.type === 'debt' ? 'pay-debt' : 'confirm', id: d.type === 'recurring' ? `${d.id}|${d.month}` : d.id }));
}
export function alerts(all = false): string[] {
  const out: string[] = [], m = M.today().slice(0, 7), many = s().entities.length > 1;
  for (const e of s().entities.filter((x) => all || mine(x.id))) {
    const p = M.position(s(), e.id), f = M.flow(s(), e.id, m), n = many ? es(e.name) + ': ' : '', late = s().bills.filter((b) => b.entity === e.id && M.billStatus(s(), b) === 'Overdue'), sum = (d: string) => late.filter((b) => b.dir === d).reduce((t, b) => t + M.toUsd(s(), M.open(s(), b), b.cur), 0);
    if (sum('in')) out.push(`${n}hay ${cash(sum('in'))} por cobrar vencidos.`);
    if (sum('out')) out.push(`${n}hay ${cash(sum('out'))} por pagar vencidos.`);
    if (p.available < 0) out.push(`${n}apartaste más dinero del que tienes. Faltan ${cash(-p.available)}.`);
    if (M.forecast(s(), e.id, 30) < 0) out.push(`${n}el efectivo no alcanzaría para los próximos 30 días.`);
    for (const a of s().accounts) if (a.entity === e.id && a.budget && (f.byCategory.get(a.id) ?? 0) > a.budget) out.push(`${n}${es(a.name)} pasó su límite por ${cash(f.byCategory.get(a.id)! - a.budget)}.`);
  }
  return out.map((x) => x[0].toUpperCase() + x.slice(1));
}
function history(of: 'netWorth' | 'cash' = 'netWorth') {
  const live = s().txs.filter((t) => !t.void && mine(t.entity)).map((t) => t.date).sort()[0], t = M.today().slice(0, 7), out: { x: string; y: number }[] = [];
  if (live) for (let i = 11; i >= 0; i--) { const m = M.addMonths(t, -i); if (m >= live.slice(0, 7)) out.push({ x: m, y: pos(i ? M.monthEnd(m) : M.today())[of] }); }
  return out;
}
const goalsNow = () => {
  const l = AS.sorted().filter((a) => !a.paused && A.state(s(), a).progress < 1).slice(0, 3), g = ours() || !rich() ? undefined : ctx.personal.goals.find((x) => !x.rules.every((r) => M.ruleMet(ctx.personal, x, r)));
  return (l.length ? head('Metas') + `<div class="card card-lg bars">${l.map((a) => { const x = A.state(s(), a); return `<button type="button" class="plainb" data-do="aim" data-id="${a.id}"><span class="row-between"><span>${esc(a.title)}</span><span class="num-sm">${Math.round(x.progress * 100)}%</span></span>${meter(x.progress)}</button>`; }).join('')}</div>` : '')
    + (ours() || !rich() ? '' : WS.teaser() || (g ? head('Próximo desbloqueo') + `<button type="button" class="goal plainb" data-go="wealth:next">${V.photo(g.image, g.name, { className: 'goal-media band', dim: true, children: `<div class="goal-over"><div class="gname">${esc(V.own(g.name))}</div></div>` })}</button>` : ''));
};
const habitTile = (label: string, r: H.Rate, to: string, extra = '') => `<button type="button" class="card tile" data-go="vision:today" data-track-go="${to}"><span class="label">${label}</span><span class="num">${r.done}<span class="faint"> / ${r.due}</span></span><span class="s">${extra || H.pct(r)}</span></button>`;

function homeOurs(): string {
  const t = M.today(), x = P.month(s(), t.slice(0, 7)), list = H.active(s()), c = H.couple(s()), warn = alerts();
  return `<div class="cols"><div><section class="hero"><span class="label">Gastos del hogar en ${monthName(t.slice(0, 7)).split(' ')[0].toLowerCase()}</span><div class="num-lg">${cash(x.spent)}</div><span class="s">${x.budget ? `De ${cash(x.budget)} presupuestados, su punto de equilibrio` : 'Aún no hay presupuesto del mes'}</span></section>
    <div class="grid-2">${tile('Ingreso recibido', cash(x.received), 'Solo lo compartido')}${tile('Ingreso proyectado', cash(x.expected), 'Aún no es dinero recibido')}</div>
    ${head('Niveles del mes')}${levels(x)}${warn.length ? head('Requiere atención') + `<ul class="alerts">${warn.slice(0, 3).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}</div>
    <div>${head('Constancia en pareja')}<div class="card streak"><span class="num-lg">${c.now}</span><span><b>días seguidos los dos</b><span class="s">Mejor racha: ${c.best}</span></span></div><div class="grid-2 gap">${H.SLOTS.map((w) => habitTile(`${H.WHO[w]} hoy`, H.today(s(), list, w), 'shared', `${H.pct(H.rate(s(), list, w, H.monday(t), t))} esta semana`)).join('')}</div>${goalsNow()}</div></div>`;
}
export function home(): string {
  const head1 = `<header class="top"><h1 class="brand-title has-logo">${V.brandMark()}</h1>${tools()}</header>`;
  if (ours()) return `<div class="scroll">${head1}${homeOurs()}</div>`;
  const p = pos(), m = M.today().slice(0, 7), f = flowOf(m), b = flowOf(M.addMonths(m, -1)), biz = !isAll() && M.entity(s(), prefs.scope).kind === 'business', warn = alerts(), next = upcoming(14).slice(0, 5);
  return `<div class="scroll">${head1}<div class="cols"><div><section class="hero"><span class="label">${!rich() ? 'Liquidez' : biz ? 'Valor en libros' : 'Patrimonio'}</span><div class="num-lg">${cash(rich() ? p.netWorth : p.cash)}</div>${line(history(rich() ? 'netWorth' : 'cash'))}</section>${leftNote()}
    <div class="grid-2">${!rich() ? tile('Comprometido', cash(ids().reduce((n, e) => n + M.committed(s(), e), 0)), 'Próximos 30 días') : tile('Liquidez disponible', cash(p.available), p.reserved ? `${cash(p.reserved)} apartados` : 'Banco y efectivo', p.available < 0 ? 'late' : '')}${tile(f.net < 0 ? 'Déficit del mes' : 'Superávit del mes', cash(f.net), versus(f.net, b.net), f.net < 0 ? 'late' : '')}${tile('Ingresos del mes', cash(f.income), versus(f.income, b.income))}${tile('Gastos del mes', cash(f.expense), versus(f.expense, b.expense))}</div>
    ${warn.length ? head('Requiere atención') + `<ul class="alerts">${warn.slice(0, 4).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}${next.length ? head('Próximos 14 días') + rows(next, '') : ''}</div>
    <div>${head('Hábitos de hoy')}<div class="grid-2">${habitTile('Personales', H.today(ctx.personal, H.active(ctx.personal), ctx.me), 'personal')}${habitTile('En pareja', H.today(ctx.shared, H.active(ctx.shared), ctx.me), 'shared', 'Los tuyos')}</div>
    ${ctx.personal.board.standard.length ? (() => { const t = V.dayTally(V.standardDay(M.today())), c = V.challenge(); return `<button type="button" class="card today gap" data-go="vision:today" data-track-go="personal"><span><span class="num">${t.done}<span class="faint"> / ${t.eligible}</span></span><span class="s">Estándar diario</span></span><span><span class="num">${c.streak}</span><span class="s">días de racha</span></span></button>`; })() : ''}${biz ? '' : goalsNow()}</div></div></div>`;
}

/* ---------------------------------------------------------------- dinero */

function ledger(): string {
  const q = view.find.toLowerCase(), list = s().txs.filter((t) => mine(t.entity) && (q ? `${es(t.memo)} ${es(t.kind)} ${M.contactName(s(), t.contact)} ${t.lines.map((l) => es(M.account(s(), l.a).name)).join(' ')}`.toLowerCase().includes(q) : t.date.slice(0, 7) === view.month)).reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 200);
  return `<input class="find" id="find" type="search" data-find placeholder="Buscar movimientos" aria-label="Buscar movimientos" value="${esc(view.find)}">${q ? '' : monthBar()}<div id="found">${rows(list.map((t) => { const x = M.shown(s(), t); return { title: es(t.memo) || es(t.kind), sub: `${day(t.date)} · ${es(t.kind)}${t.void ? ' · anulado' : ''}${where(t.entity)}`, value: (x.amt > 0 && t.kind !== 'opening' ? '+' : '') + cash(x.amt, x.cur), tone: t.void ? 'off' : t.kind === 'income' ? 'up' : '', act: 'tx', id: t.id }; }), q ? 'Ningún movimiento coincide.' : 'Sin movimientos este mes. Usa + para agregar el primero.')}</div>`;
}
function categories(cls: 'income' | 'expense'): string {
  const per = ids().map((e) => ({ e, f: M.flow(s(), e, view.month) })), total = per.reduce((n, x) => n + x.f[cls], 0), cats = per.flatMap((x) => [...x.f.byCategory].map(([id, v]) => ({ a: M.account(s(), id), v }))).filter((x) => x.a.cls === cls);
  for (const a of s().accounts) if (cls === 'expense' && a.budget && mine(a.entity) && !cats.some((x) => x.a === a)) cats.push({ a, v: 0 });
  cats.sort((a, b) => b.v - a.v);
  const max = cats[0]?.v || 1, src = new Map<string, number>(), rec = s().recurring.filter((r) => mine(r.entity) && r.dir === (cls === 'income' ? 'in' : 'out'));
  if (cls === 'income') for (const t of s().txs) if (!t.void && t.kind === 'income' && mine(t.entity) && t.date.slice(0, 7) === view.month) { const n = M.contactName(s(), t.contact) || 'Sin contacto'; src.set(n, (src.get(n) ?? 0) + t.lines[0].usd); }
  return `${monthBar()}<div class="big-n"><span class="label">${cls === 'income' ? 'Cobrado' : 'Gastado'}</span><span class="num-lg">${cash(total)}</span></div>
    ${cats.length ? `<div class="card card-lg bars">${cats.map(({ a, v }) => `<div><div class="row-between"><span>${esc(es(a.name))}<span class="faint">${esc(where(a.entity))}</span></span><span class="num-sm">${cash(v)}${a.budget ? `<span class="faint"> / ${cash(a.budget)}</span>` : ''}</span></div>${meter(a.budget ? v / a.budget : v / max, Boolean(a.budget && v > a.budget))}</div>`).join('')}</div>` : `<p class="empty">${cls === 'income' ? 'Nada cobrado' : 'Nada gastado'} este mes.</p>`}
    ${cls === 'expense' && !isAll() ? `<div class="row-end after">${btn('budget', 'Límites por categoría')}</div>` : ''}${src.size ? head('Por fuente') + rows([...src].sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ title: n, value: cash(v) })), '') : ''}
    ${head('Recurrentes', btn('recurring', 'Agregar'))}${rows(rec.map((r) => ({ title: r.name, sub: `Día ${r.day}${r.off ? ' · En pausa' : ''}${where(r.entity)}`, value: cash(r.amount, M.account(s(), r.account).cur), tone: r.off ? 'off' : '', act: 'recurring', id: r.id })), 'Nada se repite todavía.')}`;
}
function bills(dir: 'in' | 'out'): string {
  const all = s().bills.filter((b) => b.dir === dir && mine(b.entity)), live = all.filter((b) => M.open(s(), b)).sort((a, b) => (a.due < b.due ? -1 : 1)), usd = (l: M.Bill[]) => l.reduce((n, b) => n + M.toUsd(s(), M.open(s(), b), b.cur), 0), late = live.filter((b) => b.due < M.today());
  const row = (b: M.Bill): Row => ({ title: M.contactName(s(), b.contact), sub: `${b.memo} · ${es(M.billStatus(s(), b))} · ${day(b.due)}${where(b.entity)}`, value: cash(M.open(s(), b) || b.amount, b.cur), tone: b.due < M.today() && M.open(s(), b) ? 'late' : '', act: 'bill', id: b.id });
  return `<div class="grid-2">${tile(dir === 'in' ? 'Por cobrar' : 'Por pagar', cash(usd(live)), `${live.length} pendientes`)}${tile('Vencido', cash(usd(late)), `${late.length} atrasados`, late.length ? 'late' : '')}</div><p class="hint">${dir === 'in' ? 'No es ingreso, liquidez ni patrimonio hasta que lo cobres.' : 'No es un gasto hasta que lo pagues.'}</p>
    ${head('Pendientes', btn(dir === 'in' ? 'new-in' : 'new-out', 'Agregar'))}${rows(live.map(row), dir === 'in' ? 'Nadie te debe dinero.' : 'No hay cuentas por pagar.')}${all.length > live.length ? head('Cerrados') + rows(all.filter((b) => !M.open(s(), b)).slice(-10).reverse().map(row), '') : ''}`;
}
function accounts(): string {
  const p = pos(), b = M.balances(s()), list = s().accounts.filter((a) => M.isCash(a) && mine(a.entity)), c = ids().reduce((n, e) => n + M.committed(s(), e), 0);
  return `<div class="grid-2">${tile('Liquidez total', cash(p.cash), 'Banco y efectivo')}${tile('Disponible', cash(p.available), 'Sin lo apartado', p.available < 0 ? 'late' : '')}${tile('Apartado', cash(p.reserved), 'Para tus metas')}${tile('Comprometido', cash(c), 'Próximos 30 días')}</div>${leftNote()}
    ${head('Banco y efectivo', btn('new-account', 'Agregar'))}${rows(list.map((a) => ({ title: es(a.name), sub: `${a.checked ? 'Conciliada el ' + day(a.checked.date) : 'Sin conciliar'}${where(a.entity)}`, value: cash(b.get(a.id)?.amt ?? 0, a.cur, true), act: 'account', id: a.id })), ours() ? 'Solo hace falta si tienen una cuenta en común. Los gastos se pueden registrar sin ella.' : 'Agrega tu primera cuenta de banco o efectivo.')}
    ${head('Efectivo esperado')}<div class="card card-lg tablewrap"><table><thead><tr><th>${isAll() ? 'Entidad' : ''}</th><th>Hoy</th><th>30 días</th><th>60 días</th><th>90 días</th></tr></thead><tbody>${s().entities.filter((e) => mine(e.id) && (!isAll() || M.position(s(), e.id).cash || M.ahead(s(), e.id, M.addDays(M.today(), 90)).length)).map((e) => `<tr><th>${esc(es(e.name))}</th><td>${cash(M.position(s(), e.id).cash)}</td>${[30, 60, 90].map((d) => { const v = M.forecast(s(), e.id, d); return `<td class="${v < 0 ? 'late' : ''}">${cash(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="hint">Es una proyección con pagos pendientes, recurrentes y mínimos de deuda. No incluye cobros vencidos.</p>`;
}
export function moneyScreen(): string {
  const own = ours() || !rich(), t0 = sub('money', 'ledger'), t = t0 === 'debt' && !own ? 'ledger' : t0, body = t === 'income' ? categories('income') : t === 'expenses' ? categories('expense') : t === 'collect' ? bills('in') : t === 'pay' ? bills('out') : t === 'accounts' ? accounts() : t === 'debt' && own ? debts() : ledger();
  return `<div class="scroll">${top('Dinero')}${tabs('money', t, [['ledger', 'Movimientos'], ['income', 'Ingresos'], ['expenses', 'Gastos'], ['collect', 'Por cobrar'], ['pay', 'Por pagar'], ['accounts', 'Cuentas'], ...(own ? [['debt', 'Deudas'] as [string, string]] : [])])}${body}</div>`;
}

/* ---------------------------------------------------------------- patrimonio */

const share = (a: M.Account) => (ours() && a.randy !== undefined ? ` · Randy ${a.randy}%, Sol ${100 - a.randy}%` : '');
/** My part of what we share: shown beside my net worth, never added to it. */
function myPart(): number {
  const b = M.balances(ctx.shared);
  return ctx.shared.accounts.filter((a) => a.randy !== undefined && !a.estimated && (a.cls === 'asset' || a.cls === 'liability')).reduce((n, a) => n + Math.round((M.toUsd(ctx.shared, b.get(a.id)?.amt ?? 0, a.cur) * (ctx.me === 'randy' ? a.randy! : 100 - a.randy!)) / 100), 0);
}
/** Everyone manages their own debts. Randy finds his in Patrimonio, the rest in Dinero. */
function debts(tiles = true): string {
  const p = pos();
  const l = s().accounts.filter((a) => a.cls === 'liability' && mine(a.entity));
    return `${tiles ? `<div class="grid-2">${tile('Se debe', cash(p.debt), 'Todas las deudas')}${tile('Deuda de consumo', cash(p.consumerDebt), 'Tarjetas y préstamos personales')}</div>` : ''}${head('Deudas', btn('new-debt', 'Agregar'))}${l.length ? `<div class="stack">${l.map((a) => { const o = M.owed(s(), a.id), base = Math.max(a.baseline ?? 0, o), done = base ? (base - o) / base : 0; return `<div class="card card-lg debt"><button type="button" class="hit" data-do="account" data-id="${a.id}"><span class="l"><span class="t">${esc(es(a.name))}</span><span class="s">${esc([M.contactName(s(), a.contact), a.dueDay ? 'día ' + a.dueDay : '', a.min ? 'mínimo ' + cash(a.min, a.cur) : '', a.rate ? a.rate + '% anual' : ''].filter(Boolean).join(' · ') || 'Agrega acreedor y día de pago')}${esc(share(a))}${esc(where(a.entity))}</span></span><span class="v">${cash(o, a.cur)}</span></button>${meter(done)}<div class="row-between"><span class="s">${Math.round(done * 100)}% pagado</span>${o > 0 ? btn('pay-debt', 'Registrar pago', a.id) : ''}</div></div>`; }).join('')}</div>` : '<p class="empty">No hay deudas aquí.</p>'}`;
}
/** Always Randy's own space, whatever was on screen before. */
export function wealth(): string {
  if (!rich() || ours()) return '';
  const t0 = sub('wealth', 'worth'), t = t0 === 'goals' ? 'next' : t0 === 'debt' ? 'worth' : t0, p = pos(), b = M.balances(s());
  let body = '';
  if (t === 'next') { const W = V.wealthParts(ctx.personal.wishes!.map((w) => w.goal).filter(Boolean)); body = WS.nextUp() + (W.cards ? head('Otras metas de compra') + `<div class="stack goals">${W.cards}</div>` : ''); }
  else if (t === 'dream') body = WS.dream();
  else {
    const val = (a: M.Account) => ({ title: es(a.name), sub: `${es(a.sub)}${where(a.entity)}`, value: cash(Math.abs(b.get(a.id)?.amt ?? 0), a.cur), act: 'account', id: a.id }), own = s().accounts.filter((a) => a.cls === 'asset' && mine(a.entity) && b.get(a.id)?.amt), real = own.filter((a) => !a.estimated), part = myPart(), biz = s().entities.filter((e) => e.kind === 'business');
    const group = (title: string, l: M.Account[], none: string) => head(title) + rows(l.map(val), none);
    body = `<section class="hero"><span class="label">Patrimonio</span><div class="num-lg">${cash(p.netWorth)}</div>${line(history())}</section>${leftNote()}<div class="grid-2">${tile('Activos', cash(p.assets), 'Confirmados')}${tile('Deudas', cash(p.debt), 'Todas')}${tile('Liquidez disponible', cash(p.available), p.reserved ? `${cash(p.reserved)} apartados` : 'Banco y efectivo')}${tile('Patrimonio líquido', cash(p.liquidNetWorth), 'Efectivo menos deuda a corto plazo')}</div>
      ${part ? `<p class="hint">Además, tu parte de lo que tienen en pareja es ${cash(part)}. No se suma aquí para no contarla dos veces.</p>` : ''}${p.toCollect ? `<p class="hint">Te deben ${cash(p.toCollect)}. No cuenta como patrimonio ni liquidez hasta cobrarlo.</p>` : ''}
      ${ctx.personal.board.roadmap.length ? head('Ruta de patrimonio') + V.wealthParts().roadmap : ''}
      ${head('Activos', btn('new-asset', 'Agregar'))}${rows(real.filter((a) => a.sub !== 'investment' && a.sub !== 'business').map(val), 'Sin activos todavía.')}${group('Inversiones', real.filter((a) => a.sub === 'investment'), 'Sin inversiones registradas.')}
      ${biz.length || real.some((a) => a.sub === 'business') ? head('Participación en negocios') + rows([...real.filter((a) => a.sub === 'business').map(val), ...biz.map((e) => ({ title: es(e.name), sub: e.share === null ? 'Participación sin confirmar' : e.share + '% tuyo', value: cash(M.position(s(), e.id).netWorth), act: 'entity', id: e.id }))], '') + `<p class="hint">Es el valor en libros de cada negocio.${isAll() ? '' : ' Elige Consolidado arriba para sumarlos al total.'}</p>` : ''}
      ${own.some((a) => a.estimated) ? head('Estimados') + rows(own.filter((a) => a.estimated).map(val), '') + `<p class="hint">Valen ~${cash(p.estimated)}. No suman a tu patrimonio.</p>` : ''}${debts(false)}`;
  }
  return `<div class="scroll">${top('Patrimonio', t === 'worth')}${tabs('wealth', t, [['worth', 'Patrimonio actual'], ['next', 'Próximas adquisiciones'], ['dream', 'Patrimonio objetivo']])}${body}</div>`;
}

/* ---------------------------------------------------------------- visión */

export const onHabits = () => prefs.tab === 'vision' && sub('vision', 'today') === 'today';
export function vision(): string {
  const b = ctx.personal.board, list: [string, string][] = [['today', 'Hábitos'], ['board', 'Tablero'], ...(ours() ? [] : [...(b.vision.length ? [['life', 'Vida'] as [string, string]] : []), ...(b.businesses.length ? [['business', 'Negocios'] as [string, string]] : [])])], t0 = sub('vision', 'today'), t = list.some(([k]) => k === t0) ? t0 : 'board';
  const bar = `${top('Visión', false)}${tabs('vision', t, list)}`;
  if (t === 'life' || t === 'business') return (t === 'life' ? V.screenLife() : V.screenBusiness()).replace('<div class="scroll">', `<div class="scroll">${bar}<div class="row-end">${btn(t === 'life' ? 'edit-life' : 'edit-business', 'Actualizar avance')}</div>`);
  return `<div class="scroll">${bar}${t === 'today' ? HS.tracker() : AS.board()}</div>`;
}

/* ---------------------------------------------------------------- informes y ajustes */

export function settings(pin: boolean, me: { name: string; role: string } | null): string {
  const t = sub('settings', 'week'), opt = (a: string, title: string, about: string): Row => ({ title, sub: about, act: a });
  const body = t === 'week' ? RS.week(alerts(true)) : t === 'month' ? RS.month()
    : t === 'more' ? head('Decisiones', btn('new-decision', 'Agregar')) + rows([...s().decisions].reverse().map((d) => ({ title: d.title, sub: `${day(d.date)} · ${d.reason}`, value: d.verdict })), 'Guarda las decisiones importantes de dinero y su motivo.') + head('Tasas de cambio', btn('rate', 'Agregar')) + rows([...s().rates].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((r) => ({ title: `1 USD = ${r.perUsd} ${r.cur}`, sub: `${day(r.date)} · ${r.source}` })), 'Agrega una tasa para usar pesos o euros.')
      + (ours() ? '' : head('Entidades', btn('entity', 'Agregar')) + rows(s().entities.map((e) => ({ title: es(e.name), sub: [es(e.kind), e.legal].filter(Boolean).join(' · '), value: e.share === null ? 'Definir' : e.share + '%', act: 'entity', id: e.id })), ''))
      : (me ? head('Cuenta') + rows([{ title: me.name, sub: me.role === 'admin' ? 'Administrador. No ve lo privado de Sol.' : 'Usuaria. Tu espacio personal es solo tuyo.' }, opt('password', 'Cambiar contraseña', 'Solo tú debes conocerla'), opt('factor', 'Activar segundo factor', 'Pide un código al entrar'), opt('assistant', 'ChatGPT', 'Ver o quitar su permiso de lectura'), opt('leave', 'Cerrar sesión', 'Aquí. Volverá a pedir tu contraseña')], '') : '')
      + head('Este dispositivo') + rows([opt('pin', pin ? 'Cambiar código' : 'Crear un código', 'Se pide al abrir la app'), ...(pin ? [opt('lock', 'Bloquear ahora', 'Pide tu código')] : [])], '') + head(ours() ? 'Datos en pareja' : 'Tus datos') + rows([opt('csv', 'Exportar movimientos', 'CSV para Excel o Google Sheets'), opt('backup', 'Descargar copia', 'Todo este espacio en un archivo'), ...(me ? [] : [opt('restore', 'Restaurar una copia', 'Reemplaza lo que hay aquí'), opt('restart', s().example ? 'Salir del ejemplo' : 'Empezar de nuevo', s().example ? 'Para usar tus propios datos' : 'Borra este dispositivo. Descarga antes una copia')])], '')
      + head('Historial de cambios') + rows([...s().log].reverse().slice(0, 25).map((l) => ({ title: l.what, sub: `${new Date(l.at).toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short', timeZone: M.zone() })}${l.by ? ' · ' + (H.WHO[l.by as H.Slot] ?? '') : ''}` })), 'Sin cambios todavía.');
  return `<div class="scroll">${top('Informes', false)}${tabs('settings', t, [['week', 'Semana'], ['month', 'Mes'], ['more', 'Más'], ['data', 'Ajustes']])}${body}</div>`;
}
