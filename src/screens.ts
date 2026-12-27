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
import { plus, btn, cash, day, esc, head, line, meter, monthName, rows, tabs, tile, type Form, type Row } from './ui.ts';
import { ctx, now, ours, rich } from './ctx.ts';
import { greeting, workspace } from './workspace.ts';
import { prefs } from './store.ts';
import * as face from './face.ts';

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
/** Which of one's own entities: private accounts, or a business. */
const entities = (own = '') => (s().entities.length > 1 ? `<label class="sr" for="scope">Entidad</label><select id="scope" data-scope><option value="all"${isAll() ? ' selected' : ''}>Consolidado</option>${s().entities.map((e) => `<option value="${e.id}"${e.id === prefs.scope ? ' selected' : ''}>${esc(own && e.kind === 'personal' ? own : es(e.name))}</option>`).join('')}</select>` : '');
/** Heading, workspace beside it, settings at the end. Patrimonio has no workspace to choose. */
export const top = (title: string, beside = workspace()) => `<header class="top"><h1 class="screen-title">${title}</h1>${beside}${gear}</header>`;
const monthBar = () => `<div class="months"><button type="button" class="icon" data-month="-1" aria-label="Mes anterior">‹</button><span>${monthName(view.month)}</span><button type="button" class="icon" data-month="1" aria-label="Mes siguiente"${view.month >= M.today().slice(0, 7) ? ' disabled' : ''}>›</button></div>`;

/* ---------------------------------------------------------------- inicio */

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
function history() {
  const live = s().txs.filter((t) => !t.void && mine(t.entity)).map((t) => t.date).sort()[0], t = M.today().slice(0, 7), out: { x: string; y: number }[] = [];
  if (live) for (let i = 11; i >= 0; i--) { const m = M.addMonths(t, -i); if (m >= live.slice(0, 7)) out.push({ x: m, y: pos(i ? M.monthEnd(m) : M.today()).netWorth }); }
  return out;
}
/** Discipline and execution. Money appears only when something needs attention. */
export function home(): string {
  const warn = alerts();
  return `<div class="scroll homepage"><header class="top homehead"><div class="brand-title has-logo">${V.brandMark()}</div></header><div class="hello"><h1>${esc(greeting())}</h1></div><div class="discipline"><h2>Misiones del día</h2>${workspace()}${plus('new-habit', 'Agregar hábito')}</div>${HS.tracker()}${warn.length ? head('Requiere atención') + `<ul class="alerts">${warn.slice(0, 3).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}</div>`;
}

/* ---------------------------------------------------------------- dinero */

function ledger(): string {
  const q = view.find.toLowerCase(), list = s().txs.filter((t) => mine(t.entity) && (q ? `${es(t.memo)} ${es(t.kind)} ${M.contactName(s(), t.contact)} ${t.lines.map((l) => es(M.account(s(), l.a).name)).join(' ')}`.toLowerCase().includes(q) : t.date.slice(0, 7) === view.month)).reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 200);
  return `<div class="findline"><input class="find" id="find" type="search" data-find placeholder="Buscar movimientos" aria-label="Buscar movimientos" value="${esc(view.find)}">${plus('quick', 'Agregar movimiento')}</div>${q ? '' : monthBar()}<div id="found">${rows(list.map((t) => { const x = M.shown(s(), t); return { title: es(t.memo) || es(t.kind), sub: `${day(t.date)} · ${es(t.kind)}${t.void ? ' · anulado' : ''}${where(t.entity)}`, value: (x.amt > 0 && t.kind !== 'opening' ? '+' : '') + cash(x.amt, x.cur), tone: t.void ? 'off' : t.kind === 'income' ? 'up' : '', act: 'tx', id: t.id }; }), q ? 'Ningún movimiento coincide.' : 'Sin movimientos este mes. Usa + para agregar el primero.')}</div>`;
}
function categories(cls: 'income' | 'expense'): string {
  const per = ids().map((e) => ({ e, f: M.flow(s(), e, view.month) })), total = per.reduce((n, x) => n + x.f[cls], 0), cats = per.flatMap((x) => [...x.f.byCategory].map(([id, v]) => ({ a: M.account(s(), id), v }))).filter((x) => x.a.cls === cls);
  for (const a of s().accounts) if (cls === 'expense' && a.budget && mine(a.entity) && !cats.some((x) => x.a === a)) cats.push({ a, v: 0 });
  cats.sort((a, b) => b.v - a.v);
  const max = cats[0]?.v || 1, src = new Map<string, number>(), rec = s().recurring.filter((r) => mine(r.entity) && r.dir === (cls === 'income' ? 'in' : 'out'));
  if (cls === 'income') for (const t of s().txs) if (!t.void && t.kind === 'income' && mine(t.entity) && t.date.slice(0, 7) === view.month) { const n = M.contactName(s(), t.contact) || 'Sin contacto'; src.set(n, (src.get(n) ?? 0) + t.lines[0].usd); }
  return `${monthBar()}<div class="big-n"><span class="label">${cls === 'income' ? 'Cobrado' : 'Gastado'}</span><span class="num-lg">${cash(total)}</span>${plus('quick', cls === 'income' ? 'Agregar ingreso' : 'Agregar gasto', cls === 'income' ? 'in' : 'out')}</div>
    ${cats.length ? `<div class="card card-lg bars">${cats.map(({ a, v }) => `<div><div class="row-between"><span>${esc(es(a.name))}<span class="faint">${esc(where(a.entity))}</span></span><span class="num-sm">${cash(v)}${a.budget ? `<span class="faint"> / ${cash(a.budget)}</span>` : ''}</span></div>${meter(a.budget ? v / a.budget : v / max, Boolean(a.budget && v > a.budget))}</div>`).join('')}</div>` : `<p class="empty">${cls === 'income' ? 'Nada cobrado' : 'Nada gastado'} este mes.</p>`}
    ${cls === 'expense' && !isAll() ? `<div class="row-end after">${btn('budget', 'Límites por categoría')}</div>` : ''}${src.size ? head('Por fuente') + rows([...src].sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ title: n, value: cash(v) })), '') : ''}
    ${head('Recurrentes', plus('recurring', 'Agregar recurrente'))}${rows(rec.map((r) => ({ title: r.name, sub: `Día ${r.day}${r.off ? ' · En pausa' : ''}${where(r.entity)}`, value: cash(r.amount, M.account(s(), r.account).cur), tone: r.off ? 'off' : '', act: 'recurring', id: r.id })), 'Nada se repite todavía.')}`;
}
function bills(dir: 'in' | 'out'): string {
  const all = s().bills.filter((b) => b.dir === dir && mine(b.entity)), live = all.filter((b) => M.open(s(), b)).sort((a, b) => (a.due < b.due ? -1 : 1)), usd = (l: M.Bill[]) => l.reduce((n, b) => n + M.toUsd(s(), M.open(s(), b), b.cur), 0), late = live.filter((b) => b.due < M.today());
  const row = (b: M.Bill): Row => ({ title: M.contactName(s(), b.contact), sub: `${b.memo} · ${es(M.billStatus(s(), b))} · ${day(b.due)}${where(b.entity)}`, value: cash(M.open(s(), b) || b.amount, b.cur), tone: b.due < M.today() && M.open(s(), b) ? 'late' : '', act: 'bill', id: b.id });
  return `<div class="grid-2">${tile(dir === 'in' ? 'Por cobrar' : 'Por pagar', cash(usd(live)), `${live.length} pendientes`)}${tile('Vencido', cash(usd(late)), `${late.length} atrasados`, late.length ? 'late' : '')}</div><p class="hint">${dir === 'in' ? 'No es ingreso, liquidez ni patrimonio hasta que lo cobres.' : 'No es un gasto hasta que lo pagues.'}</p>
    ${head('Pendientes', plus(dir === 'in' ? 'new-in' : 'new-out', dir === 'in' ? 'Agregar por cobrar' : 'Agregar por pagar'))}${rows(live.map(row), dir === 'in' ? 'Nadie te debe dinero.' : 'No hay cuentas por pagar.')}${all.length > live.length ? head('Cerrados') + rows(all.filter((b) => !M.open(s(), b)).slice(-10).reverse().map(row), '') : ''}`;
}
function accounts(): string {
  const p = pos(), b = M.balances(s()), list = s().accounts.filter((a) => M.isCash(a) && mine(a.entity)), c = ids().reduce((n, e) => n + M.committed(s(), e), 0);
  return `<div class="grid-2">${tile('Liquidez total', cash(p.cash), 'Banco y efectivo')}${tile('Disponible', cash(p.available), 'Sin lo apartado', p.available < 0 ? 'late' : '')}${tile('Apartado', cash(p.reserved), 'Para tus metas')}${tile('Comprometido', cash(c), 'Próximos 30 días')}</div>${leftNote()}
    ${head('Banco y efectivo', plus('new-account', 'Agregar cuenta'))}${rows(list.map((a) => ({ title: es(a.name), sub: `${a.checked ? 'Conciliada el ' + day(a.checked.date) : 'Sin conciliar'}${where(a.entity)}`, value: cash(b.get(a.id)?.amt ?? 0, a.cur, true), act: 'account', id: a.id })), ours() ? 'Solo hace falta si tienen una cuenta en común. Los gastos se pueden registrar sin ella.' : 'Agrega tu primera cuenta de banco o efectivo.')}
    ${head('Efectivo esperado')}<div class="card card-lg tablewrap"><table><thead><tr><th>${isAll() ? 'Entidad' : ''}</th><th>Hoy</th><th>30 días</th><th>60 días</th><th>90 días</th></tr></thead><tbody>${s().entities.filter((e) => mine(e.id) && (!isAll() || M.position(s(), e.id).cash || M.ahead(s(), e.id, M.addDays(M.today(), 90)).length)).map((e) => `<tr><th>${esc(es(e.name))}</th><td>${cash(M.position(s(), e.id).cash)}</td>${[30, 60, 90].map((d) => { const v = M.forecast(s(), e.id, d); return `<td class="${v < 0 ? 'late' : ''}">${cash(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="hint">Es una proyección con pagos pendientes, recurrentes y mínimos de deuda. No incluye cobros vencidos.</p>`;
}
export function moneyScreen(): string {
  const own = ours() || !rich(), t0 = sub('money', 'ledger'), t = t0 === 'debt' && !own ? 'ledger' : t0, body = t === 'income' ? categories('income') : t === 'expenses' ? categories('expense') : t === 'collect' ? bills('in') : t === 'pay' ? bills('out') : t === 'accounts' ? accounts() : t === 'debt' && own ? debts() : ledger();
  return `<div class="scroll">${top('Dinero')}${s().entities.length > 1 ? `<div class="scopeline">${entities('Cuentas personales')}</div>` : ''}${tabs('money', t, [['ledger', 'Movimientos'], ['income', 'Ingresos'], ['expenses', 'Gastos'], ['collect', 'Por cobrar'], ['pay', 'Por pagar'], ['accounts', 'Cuentas'], ...(own ? [['debt', 'Deudas'] as [string, string]] : [])])}${body}</div>`;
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
    return `${tiles ? `<div class="grid-2">${tile('Se debe', cash(p.debt), 'Todas las deudas')}${tile('Deuda de consumo', cash(p.consumerDebt), 'Tarjetas y préstamos personales')}</div>` : ''}${head('Deudas', plus('new-debt', 'Agregar deuda'))}${l.length ? `<div class="stack">${l.map((a) => { const o = M.owed(s(), a.id), base = Math.max(a.baseline ?? 0, o), done = base ? (base - o) / base : 0; return `<div class="card card-lg debt"><button type="button" class="hit" data-do="account" data-id="${a.id}"><span class="l"><span class="t">${esc(es(a.name))}</span><span class="s">${esc([M.contactName(s(), a.contact), a.dueDay ? 'día ' + a.dueDay : '', a.min ? 'mínimo ' + cash(a.min, a.cur) : '', a.rate ? a.rate + '% anual' : ''].filter(Boolean).join(' · ') || 'Agrega acreedor y día de pago')}${esc(share(a))}${esc(where(a.entity))}</span></span><span class="v">${cash(o, a.cur)}</span></button>${meter(done)}<div class="row-between"><span class="s">${Math.round(done * 100)}% pagado</span>${o > 0 ? btn('pay-debt', 'Registrar pago', a.id) : ''}</div></div>`; }).join('')}</div>` : '<p class="empty">No hay deudas aquí.</p>'}`;
}
/** Always Randy's own space, whatever was on screen before. */
export function wealth(): string {
  if (!rich() || ours()) return '';
  const p = pos(), b = M.balances(s());
    const val = (a: M.Account) => ({ title: es(a.name), sub: `${es(a.sub)}${where(a.entity)}`, value: cash(Math.abs(b.get(a.id)?.amt ?? 0), a.cur), act: 'account', id: a.id }), own = s().accounts.filter((a) => a.cls === 'asset' && mine(a.entity) && b.get(a.id)?.amt), real = own.filter((a) => !a.estimated), part = myPart(), biz = s().entities.filter((e) => e.kind === 'business');
    const group = (title: string, l: M.Account[], none: string) => head(title) + rows(l.map(val), none);
    const g = M.milestone(s(), p.netWorth);
    const body = `<section class="hero">${s().entities.length > 1 ? `<div class="scopeline">${entities('Cuentas personales')}</div>` : ''}<div class="num-lg">${cash(p.netWorth)}</div>${line(history())}</section>${leftNote()}<div class="card card-lg goalbar"><div class="row-between"><span>Meta: <b>${cash(g.target)}</b></span><span class="num-sm">${Math.floor(g.part * 100)}%</span></div>${meter(g.part)}<span class="s">${g.left ? `Faltan ${cash(g.left)}` : 'Meta alcanzada'}</span></div><div class="grid-2">${tile('Activos', cash(p.assets), 'Confirmados')}${tile('Deudas', cash(p.debt), 'Todas')}${tile('Liquidez disponible', cash(p.available), p.reserved ? `${cash(p.reserved)} apartados` : 'Banco y efectivo')}${tile('Patrimonio líquido', cash(p.liquidNetWorth), 'Efectivo menos deuda a corto plazo')}</div>
      ${part ? `<p class="hint">Además, tu parte de lo que tienen en pareja es ${cash(part)}. No se suma aquí para no contarla dos veces.</p>` : ''}${p.toCollect ? `<p class="hint">Te deben ${cash(p.toCollect)}. No cuenta como patrimonio ni liquidez hasta cobrarlo.</p>` : ''}
      ${head('Activos', plus('new-asset', 'Agregar activo'))}${rows(real.filter((a) => a.sub !== 'investment' && a.sub !== 'business').map(val), 'Sin activos todavía.')}${group('Inversiones', real.filter((a) => a.sub === 'investment'), 'Sin inversiones registradas.')}
      ${biz.length || real.some((a) => a.sub === 'business') ? head('Participación en negocios') + rows([...real.filter((a) => a.sub === 'business').map(val), ...biz.map((e) => ({ title: es(e.name), sub: e.share === null ? 'Participación sin confirmar' : e.share + '% tuyo', value: cash(M.position(s(), e.id).netWorth), act: 'entity', id: e.id }))], '') + `<p class="hint">Es el valor en libros de cada negocio.${isAll() ? '' : ' Elige Consolidado arriba para sumarlos al total.'}</p>` : ''}
      ${own.some((a) => a.estimated) ? head('Estimados') + rows(own.filter((a) => a.estimated).map(val), '') + `<p class="hint">Valen ~${cash(p.estimated)}. No suman a tu patrimonio.</p>` : ''}${debts(false)}`;
  return `<div class="scroll">${top('Patrimonio', '')}${body}</div>`;
}

/* ---------------------------------------------------------------- visión */

/** What one wants to live. Randy's acquisitions show only to him, only in private. */
export function vision(): string {
  const b = ctx.personal.board, own = !ours(), list: [string, string][] = own ? [...(rich() ? [['buy', 'Adquisiciones'] as [string, string]] : []), ['board', 'Metas'], ...(b.vision.length ? [['life', 'Vida'] as [string, string]] : []), ...(b.businesses.length ? [['business', 'Negocios'] as [string, string]] : [])] : [['board', 'Metas']], t0 = sub('vision', 'buy'), t = list.some(([k]) => k === t0) ? t0 : list[0][0];
  const bar = `${top('Visión')}${list.length > 1 ? tabs('vision', t, list) : ''}`;
  if (t === 'life' || t === 'business') return (t === 'life' ? V.screenLife() : V.screenBusiness()).replace('<div class="scroll">', `<div class="scroll">${bar}<div class="row-end">${btn(t === 'life' ? 'edit-life' : 'edit-business', 'Actualizar avance')}</div>`);
  if (t !== 'buy') return `<div class="scroll">${bar}${AS.board()}</div>`;
  const cards = V.goalWall(ctx.personal.wishes!.map((w) => w.goal).filter(Boolean));
  return `<div class="scroll">${bar}${WS.nextUp()}${WS.dream()}${cards ? head('Otras metas de compra') + `<div class="wall">${cards}</div>` : ''}</div>`;
}

/* ---------------------------------------------------------------- informes y ajustes */

export function settings(pin: boolean, me: { name: string; role: string } | null): string {
  const t = sub('settings', 'week'), opt = (a: string, title: string, about: string): Row => ({ title, sub: about, act: a });
  const body = t === 'week' ? RS.week(alerts(true)) : t === 'month' ? RS.month()
    : t === 'more' ? head('Decisiones', plus('new-decision', 'Agregar decisión')) + rows([...s().decisions].reverse().map((d) => ({ title: d.title, sub: `${day(d.date)} · ${d.reason}`, value: d.verdict })), 'Guarda las decisiones importantes de dinero y su motivo.') + head('Tasas de cambio', plus('rate', 'Agregar tasa')) + rows([...s().rates].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((r) => ({ title: `1 USD = ${r.perUsd} ${r.cur}`, sub: `${day(r.date)} · ${r.source}` })), 'Agrega una tasa para usar pesos o euros.')
      + (ours() ? '' : head('Entidades', plus('entity', 'Agregar entidad')) + rows(s().entities.map((e) => ({ title: es(e.name), sub: [es(e.kind), e.legal].filter(Boolean).join(' · '), value: e.share === null ? 'Definir' : e.share + '%', act: 'entity', id: e.id })), ''))
      : (me ? head('Cuenta') + rows([{ title: me.name, sub: me.role === 'admin' ? 'Administrador. No ve lo privado de Sol.' : 'Usuaria. Tu espacio personal es solo tuyo.' }, opt('password', 'Cambiar contraseña', 'Solo tú debes conocerla'), opt('factor', 'Activar segundo factor', 'Pide un código al entrar'), opt('assistant', 'ChatGPT', 'Ver o quitar su permiso de lectura'), opt('leave', 'Cerrar sesión', 'Aquí. Volverá a pedir tu contraseña')], '') : '')
      + head('Este dispositivo') + rows([opt('pin', pin ? 'Cambiar código' : 'Crear un código', 'Se pide al abrir la app'), ...(pin && face.able ? [opt('face', face.on() ? `Quitar ${face.name()}` : `Activar ${face.name()}`, face.on() ? 'Activado. Tu código sigue de respaldo' : 'Abre la app sin escribir tu código')] : []), ...(pin ? [opt('lock', 'Bloquear ahora', 'Pide tu código')] : [])], '') + head(ours() ? 'Datos en pareja' : 'Tus datos') + rows([opt('csv', 'Exportar movimientos', 'CSV para Excel o Google Sheets'), opt('backup', 'Descargar copia', 'Todo este espacio en un archivo'), ...(me ? [] : [opt('restore', 'Restaurar una copia', 'Reemplaza lo que hay aquí'), opt('restart', s().example ? 'Salir del ejemplo' : 'Empezar de nuevo', s().example ? 'Para usar tus propios datos' : 'Borra este dispositivo. Descarga antes una copia')])], '')
      + head('Historial de cambios') + rows([...s().log].reverse().slice(0, 25).map((l) => ({ title: l.what, sub: `${new Date(l.at).toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short', timeZone: M.zone() })}${l.by ? ' · ' + (H.WHO[l.by as H.Slot] ?? '') : ''}` })), 'Sin cambios todavía.');
  return `<div class="scroll">${top('Informes')}${tabs('settings', t, [['week', 'Semana'], ['month', 'Mes'], ['more', 'Más'], ['data', 'Ajustes']])}${body}</div>`;
}

/** A pinned picture, opened: the whole card with its numbers. */
export const goalView = (id: string): Form => ({ title: V.own(ctx.personal.goals.find((g) => g.id === id)?.name ?? 'Meta'), values: {}, fields: () => [], extra: () => `<div class="more">${V.goalCard(id)}</div>` });
export const lifeView = (i: string): Form => ({ title: 'Vida', values: {}, fields: () => [], extra: () => `<div class="more">${V.lifeCard(Number(i))}</div>` });
