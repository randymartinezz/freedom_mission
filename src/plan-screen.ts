/* The Planificador: one month, read like a small spreadsheet. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { btn, cash, esc, meter, monthName } from './ui.ts';
import { now } from './ctx.ts';
import { prefs } from './store.ts';
import * as H from './habits.ts';

export const pv = { month: M.today().slice(0, 7) };
const cur = () => M.today().slice(0, 7);
const tone = (n: number) => (n < 0 ? 'late' : n > 0 ? 'up' : ''), signed = (n: number) => (n > 0 ? '+' : '') + cash(n);
export const NAMES = { min: 'Mínimo indispensable', life: 'Estilo de vida', growth: 'Crecimiento patrimonial' };

/** One control for month and year. */
function picker(): string {
  const y = Number(pv.month.slice(0, 4)), t = Number(cur().slice(0, 4)), first = Math.min(y, t - 1, ...P.plan(now()).lines.map((l) => Number(l.from.slice(0, 4)))), last = Math.max(y, t + 3);
  return `<div class="daybar"><label class="sr" for="pm">Mes y año</label><select id="pm" data-plan-pick>${Array.from({ length: last - first + 1 }, (_, i) => first + i).map((v) => `<optgroup label="${v}">${Array.from({ length: 12 }, (_, i) => `${v}-${String(i + 1).padStart(2, '0')}`).map((m) => `<option value="${m}"${m === pv.month ? ' selected' : ''}>${monthName(m)}</option>`).join('')}</optgroup>`).join('')}</select>
    ${pv.month === cur() ? '' : btn('plan-today', 'Hoy')}<button type="button" class="icon" data-plan="-1" aria-label="Mes anterior">‹</button><button type="button" class="icon" data-plan="1" aria-label="Mes siguiente">›</button></div>${pv.month < cur() ? '<p class="hint">Mes cerrado. Lo que cambies se queda aquí.</p>' : ''}`;
}
export function levels(x: P.Month): string {
  return `<div class="card card-lg bars">${x.steps.map((s, i) => `<div><div class="row-between"><span>${i + 1}. ${NAMES[s.key]}</span><span class="num-sm">${cash(s.amount)}</span></div>${meter(s.progress)}<div class="row-between"><span class="s">${s.key === 'min' ? 'Lo que no puede faltar' : s.key === 'life' ? `+ ${cash(x.life)} de estilo de vida` : `+ ${cash(x.savings)} de ahorro y ${cash(x.investment)} de inversión`}</span><span class="s">${!s.amount ? 'Sin definir' : s.left ? `Faltan ${cash(s.left)}` : 'Cubierto'}</span></div></div>`).join('')}</div>`;
}
const folded = (k: string) => prefs.sub['fold-' + k] === '1';
/** A section of the sheet: its subtotal is the row that opens and closes it. */
function section(k: string, name: string, plan: string, real: string, body: string): string {
  const shut = folded(k);
  return `<tbody class="sec"><tr class="cap"><th scope="rowgroup"><button type="button" class="pcell" data-do="plan-fold" data-id="${k}" aria-expanded="${!shut}"><i aria-hidden="true">${shut ? '›' : '⌄'}</i>${name}</button></th><td>${plan}</td><td>${real}</td></tr>${shut ? '' : body}</tbody>`;
}
function rows(x: P.Month, kind: 'income' | 'expense', level?: P.Level): { plan: number; real: number; body: string } {
  const list = x.rows.filter((r) => r.line.kind === kind && (!level || (r.t.level ?? 'min') === level)).sort((a, b) => (a.t.day ?? 99) - (b.t.day ?? 99)), show = !level || level === 'min', loose = show ? x.loose[kind] : [], extra = show ? x.looseUsd[kind] : 0;
  const body = list.map(({ line: l, t, planned, actual }) => { const about = [t.day ? 'día ' + t.day : '', t.cur === 'USD' ? '' : cash(t.amount, t.cur), l.by ? `de ${H.WHO[l.by as H.Slot]}` : l.sharedAs ? 'en pareja' : '', !l.by && !P.repeats(l) ? (kind === 'expense' ? 'extraordinario' : 'solo este mes') : ''].filter(Boolean).join(' · ');
    return `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-line" data-id="${l.id}"><span>${esc(t.name)}</span>${about ? `<small>${esc(about)}</small>` : ''}</button></th><td>${cash(planned)}</td><td class="${kind === 'expense' && actual > planned ? 'late' : actual ? '' : 'none'}">${actual ? cash(actual) : '–'}</td></tr>`; }).join('')
    + (loose.length ? `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-loose" data-id="${kind}"><span>Fuera del plan</span><small>${loose.length} de Dinero</small></button></th><td class="none">–</td><td>${cash(extra)}</td></tr>` : '');
  return { plan: list.reduce((n, r) => n + r.planned, 0), real: list.reduce((n, r) => n + r.actual, 0) + extra, body };
}
export function planner(top: string): string {
  const s = now(), x = P.month(s, pv.month), wait = P.fromMoney(s).length, inc = rows(x, 'income'), min = rows(x, 'expense', 'min'), life = rows(x, 'expense', 'life'), blank = !inc.body && !min.body && !life.body;
  const sec = (k: string, name: string, r: typeof inc) => section(k, name, cash(r.plan), cash(r.real), r.body), goal = (n: string, v: number) => `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-targets"><span>${n}</span></button></th><td class="${v ? '' : 'none'}">${v ? cash(v) : '–'}</td><td class="none">–</td></tr>`;
  return `<div class="scroll">${top}${picker()}<div class="card plan">
    <div class="sums"><div><span class="s">${x.projected < 0 ? 'Déficit proyectado' : 'Superávit proyectado'}</span><b class="${x.projected < 0 ? 'late' : ''}">${cash(x.projected)}</b></div><div><span class="s">Punto de equilibrio</span><b>${cash(x.budget)}</b></div></div>
    <table><thead><tr><th scope="col">Concepto</th><th scope="col">Plan</th><th scope="col">Real</th></tr></thead>
    ${sec('income', 'Ingresos', inc)}${sec('min', 'Gastos indispensables', min)}${sec('life', 'Estilo de vida', life)}
    <tbody><tr class="sum"><th scope="row">Resultado del mes</th><td class="${tone(x.projected)}">${signed(x.projected)}</td><td class="${tone(x.actual)}">${signed(x.actual)}</td></tr></tbody>
    ${section('goals', 'Planificación financiera', '<small>Meta</small>', '<small>Falta</small>', goal('Ahorro mensual', x.savings) + goal('Inversión mensual', x.investment) + x.steps.map((y, i) => `<tr class="lv"><th scope="row"><span class="pcell"><span>${i + 1}. ${NAMES[y.key]}</span></span></th><td class="${y.amount ? '' : 'none'}">${y.amount ? cash(y.amount) : '–'}</td><td class="${!y.amount ? 'none' : y.left ? '' : 'up'}">${!y.amount ? '–' : y.left ? cash(y.left) : 'Cubierto'}</td></tr>`).join(''))}</table></div>
    ${blank ? '<p class="hint">Toca + para agregar tu primer ingreso o gasto.</p>' : ''}${wait ? `<p class="hint">${btn('plan-bring', `Traer ${wait} ${wait === 1 ? 'recurrente' : 'recurrentes'} de Dinero`, '', 'text')}</p>` : ''}</div>`;
}
