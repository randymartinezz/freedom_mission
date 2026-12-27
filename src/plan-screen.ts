/* The Planificador: one month, read like a small spreadsheet. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { plus, btn, cash, esc, monthName } from './ui.ts';
import { now } from './ctx.ts';
import { prefs } from './store.ts';
import * as H from './habits.ts';

export const pv = { month: M.today().slice(0, 7) };
const cur = () => M.today().slice(0, 7);
const tone = (n: number) => (n < 0 ? 'late' : n > 0 ? 'up' : ''), signed = (n: number) => (n > 0 ? '+' : '') + cash(n);

/** One control for month and year. */
function picker(): string {
  const y = Number(pv.month.slice(0, 4)), t = Number(cur().slice(0, 4)), first = Math.min(y, t - 1, ...P.plan(now()).lines.map((l) => Number(l.from.slice(0, 4)))), last = Math.max(y, t + 3);
  return `<div class="daybar"><label class="sr" for="pm">Mes y año</label><select id="pm" data-plan-pick>${Array.from({ length: last - first + 1 }, (_, i) => first + i).map((v) => `<optgroup label="${v}">${Array.from({ length: 12 }, (_, i) => `${v}-${String(i + 1).padStart(2, '0')}`).map((m) => `<option value="${m}"${m === pv.month ? ' selected' : ''}>${monthName(m)}</option>`).join('')}</optgroup>`).join('')}</select>
    ${pv.month === cur() ? '' : btn('plan-today', 'Hoy')}<button type="button" class="icon" data-plan="-1" aria-label="Mes anterior">‹</button><button type="button" class="icon" data-plan="1" aria-label="Mes siguiente">›</button></div>${pv.month < cur() ? '<p class="hint">Mes cerrado. Lo que cambies se queda aquí.</p>' : ''}`;
}
const folded = (k: string) => prefs.sub['fold-' + k] === '1';
/** A section of the sheet: its subtotal is the row that opens and closes it. */
function section(k: string, name: string, add: string, plan: string, real: string, body: string): string {
  const shut = folded(k);
  return `<tbody class="sec"><tr class="cap"><th scope="rowgroup"><button type="button" class="pcell" data-do="plan-fold" data-id="${k}" aria-expanded="${!shut}"><i aria-hidden="true">${shut ? '›' : '⌄'}</i>${name}</button>${add}</th><td>${plan}</td><td>${real}</td></tr>${shut ? '' : body}</tbody>`;
}
function rows(x: P.Month, kind: 'income' | 'expense'): { plan: number; real: number; body: string } {
  const list = x.rows.filter((r) => r.line.kind === kind).sort((a, b) => (a.t.day ?? 99) - (b.t.day ?? 99)), loose = x.loose[kind], extra = x.looseUsd[kind];
  const body = list.map(({ line: l, t, planned, actual }) => { const about = [t.day ? 'día ' + t.day : '', t.cur === 'USD' ? '' : cash(t.amount, t.cur), l.by ? `de ${H.WHO[l.by as H.Slot]}` : l.sharedAs ? 'en pareja' : '', !l.by && !P.repeats(l) ? (kind === 'expense' ? 'extraordinario' : 'solo este mes') : ''].filter(Boolean).join(' · ');
    return `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-line" data-id="${l.id}"><span>${esc(t.name)}</span>${about ? `<small>${esc(about)}</small>` : ''}</button></th><td>${cash(planned)}</td><td class="${kind === 'expense' && actual > planned ? 'late' : actual ? '' : 'none'}">${actual ? cash(actual) : '–'}</td></tr>`; }).join('')
    + (loose.length ? `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-loose" data-id="${kind}"><span>Fuera del plan</span><small>${loose.length} de Dinero</small></button></th><td class="none">–</td><td>${cash(extra)}</td></tr>` : '');
  return { plan: list.reduce((n, r) => n + r.planned, 0), real: list.reduce((n, r) => n + r.actual, 0) + extra, body };
}
export function planner(top: string): string {
  const s = now(), x = P.month(s, pv.month), wait = P.fromMoney(s).length, inc = rows(x, 'income'), life = rows(x, 'expense'), blank = !inc.body && !life.body;
  const sec = (k: string, name: string, r: typeof inc) => section(k, name, plus('plan-add', k === 'income' ? 'Agregar ingreso' : 'Agregar gasto', k === 'income' ? 'income' : 'expense'), cash(r.plan), cash(r.real), r.body), goal = (n: string, v: number) => `<tr><th scope="row"><button type="button" class="pcell" data-do="plan-targets"><span>${n}</span></button></th><td class="${v ? '' : 'none'}">${v ? cash(v) : '–'}</td><td class="none">–</td></tr>`;
  return `<div class="scroll">${top}${picker()}<div class="card plan">
    <div class="sums"><div><span class="s">${x.projected < 0 ? 'Déficit proyectado' : 'Superávit proyectado'}</span><b class="${x.projected < 0 ? 'late' : ''}">${cash(x.projected)}</b></div><div><span class="s">Punto de equilibrio</span><b>${cash(x.base)}</b></div></div>
    <table><thead><tr><th scope="col">Concepto</th><th scope="col">Plan</th><th scope="col">Real</th></tr></thead>
    ${sec('income', 'Ingresos', inc)}${sec('life', 'Estilo de vida', life)}
    <tbody><tr class="sum"><th scope="row">Resultado del mes</th><td class="${tone(x.projected)}">${signed(x.projected)}</td><td class="${tone(x.actual)}">${signed(x.actual)}</td></tr>
    ${goal('Ahorro mensual', x.savings)}${goal('Inversión mensual', x.investment)}
    <tr class="sum"><th scope="row">Meta mensual de ingresos</th><td class="${x.goal ? '' : 'none'}">${x.goal ? cash(x.goal) : '–'}</td><td class="${x.goal && x.received >= x.goal ? 'up' : ''}">${cash(x.received)}</td></tr></tbody></table></div>
    ${blank ? '<p class="hint">Toca + para agregar tu primer ingreso o gasto.</p>' : ''}${wait ? `<p class="hint">${btn('plan-bring', `Traer ${wait} ${wait === 1 ? 'recurrente' : 'recurrentes'} de Dinero`, '', 'text')}</p>` : ''}</div>`;
}
