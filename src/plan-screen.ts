/* The Planificador: one month, read like a small spreadsheet. */
import * as M from './model.ts';
import * as P from './planner.ts';
import { btn, cash, esc, head, meter, monthName } from './ui.ts';
import { now, ours } from './ctx.ts';
import * as H from './habits.ts';

export const pv = { month: M.today().slice(0, 7) };
const cur = () => M.today().slice(0, 7), { es } = M;
const tone = (n: number) => (n < 0 ? 'late' : n > 0 ? 'up' : ''), signed = (n: number) => (n > 0 ? '+' : '') + cash(n);
export const NAMES = { min: 'Mínimo indispensable', life: 'Estilo de vida', growth: 'Crecimiento patrimonial' };

function picker(): string {
  const y = Number(pv.month.slice(0, 4)), t = Number(cur().slice(0, 4)), first = Math.min(y, t - 1, ...P.plan(now()).lines.map((l) => Number(l.from.slice(0, 4)))), last = Math.max(y, t + 3);
  const names = Array.from({ length: 12 }, (_, i) => monthName(`2024-${String(i + 1).padStart(2, '0')}`).split(' ')[0]);
  return `<div class="months"><button type="button" class="icon" data-plan="-1" aria-label="Mes anterior">‹</button><div class="pick"><label class="sr" for="pm">Mes</label><select id="pm" data-plan-month>${names.map((n, i) => { const v = String(i + 1).padStart(2, '0'); return `<option value="${v}"${pv.month.slice(5) === v ? ' selected' : ''}>${n}</option>`; }).join('')}</select>
    <label class="sr" for="py">Año</label><select id="py" data-plan-year>${Array.from({ length: last - first + 1 }, (_, i) => first + i).map((v) => `<option${v === y ? ' selected' : ''}>${v}</option>`).join('')}</select></div><button type="button" class="icon" data-plan="1" aria-label="Mes siguiente">›</button></div>
    ${pv.month === cur() ? '' : `<p class="hint center">${pv.month < cur() ? 'Mes cerrado. Lo que cambies aquí se queda en este mes.' : 'Mes futuro, según tu plan actual.'} ${btn('plan-today', 'Ir a este mes', '', 'text')}</p>`}`;
}
export function levels(x: P.Month): string {
  return `<div class="card card-lg bars">${x.steps.map((s, i) => `<div><div class="row-between"><span>${i + 1}. ${NAMES[s.key]}</span><span class="num-sm">${cash(s.amount)}</span></div>${meter(s.progress)}<div class="row-between"><span class="s">${s.key === 'min' ? 'Lo que no puede faltar' : s.key === 'life' ? `+ ${cash(x.life)} de estilo de vida` : `+ ${cash(x.savings)} de ahorro y ${cash(x.investment)} de inversión`}</span><span class="s">${!s.amount ? 'Sin definir' : s.left ? `Faltan ${cash(s.left)}` : 'Cubierto'}</span></div></div>`).join('')}</div>`;
}
function table(x: P.Month, kind: 'income' | 'expense', level?: P.Level): string {
  const list = x.rows.filter((r) => r.line.kind === kind && (!level || (r.t.level ?? 'min') === level)).sort((a, b) => (a.t.day ?? 99) - (b.t.day ?? 99)), show = !level || level === 'min', loose = show ? x.loose[kind] : [], extra = show ? x.looseUsd[kind] : 0;
  const p = list.reduce((n, r) => n + r.planned, 0), a = list.reduce((n, r) => n + r.actual, 0) + extra;
  return `<div class="card gridtable sheetlike"><table><thead><tr><th>${kind === 'income' ? 'Fuente' : 'Gasto'}</th><th>${kind === 'income' ? 'Proyectado' : 'Plan'}</th><th>Real</th></tr></thead><tbody>
    ${list.map(({ line: l, t, planned, actual }) => { const cat = es(t.category), about = [cat === t.name ? '' : cat, t.day ? 'día ' + t.day : '', t.cur === 'USD' ? '' : cash(t.amount, t.cur), l.by ? `compartido por ${H.WHO[l.by as H.Slot]}` : l.sharedAs ? 'compartido en pareja' : '', !l.by && !P.repeats(l) ? (kind === 'expense' ? 'extraordinario' : 'solo este mes') : ''].filter(Boolean).join(' · ');
      return `<tr><th><button type="button" class="cell" data-do="plan-line" data-id="${l.id}"><span class="t">${esc(t.name)}</span>${about ? `<span class="s">${esc(about)}</span>` : ''}</button></th><td>${cash(planned)}</td><td class="${kind === 'expense' && actual > planned ? 'late' : actual ? '' : 'none'}">${actual ? cash(actual) : '–'}</td></tr>`; }).join('')}
    ${loose.length ? `<tr><th><button type="button" class="cell" data-do="plan-loose" data-id="${kind}"><span class="t">Fuera del plan</span><span class="s">${loose.length} de Dinero</span></button></th><td class="none">–</td><td>${cash(extra)}</td></tr>` : ''}
    ${list.length || loose.length ? `<tr class="sum"><th>Total</th><td>${cash(p)}</td><td>${cash(a)}</td></tr>` : `<tr><th colspan="3" class="void">${kind === 'income' ? 'Sin ingresos todavía.' : 'Sin gastos todavía.'}</th></tr>`}</tbody></table></div>`;
}
export function planner(top: string): string {
  const s = now(), x = P.month(s, pv.month), wait = P.fromMoney(s).length, r = (n: string, a: number, b: number, sum = false) => `<tr${sum ? ' class="sum"' : ''}><th>${n}</th><td class="${sum ? tone(a) : ''}">${sum ? signed(a) : cash(a)}</td><td class="${sum ? tone(b) : ''}">${sum ? signed(b) : cash(b)}</td></tr>`;
  return `<div class="scroll">${top}${picker()}<div class="cols"><div>
    <section class="hero"><span class="label">${x.projected < 0 ? 'Déficit proyectado' : 'Superávit proyectado'}</span><div class="num-lg ${x.projected < 0 ? 'late' : ''}">${cash(x.projected)}</div></section>
    <div class="card card-lg gridtable"><table><thead><tr><th>${monthName(pv.month).split(' ')[0]}</th><th>Plan</th><th>Real</th></tr></thead><tbody>${r('Ingresos', x.expected, x.received)}${r('Gastos', x.budget, x.spent)}${r('Resultado', x.projected, x.actual, true)}</tbody></table></div>
    <p class="hint">Punto de equilibrio: ${cash(x.budget)} al mes. Lo proyectado todavía no es dinero recibido.</p>
    ${head(ours() ? 'Niveles del hogar' : 'Tus niveles', btn('plan-targets', 'Ahorro e inversión'))}${levels(x)}
    ${wait ? head('Ya están en Dinero') + `<div class="card card-lg bring"><span>${wait} ${wait === 1 ? 'recurrente no está' : 'recurrentes no están'} en el plan.</span>${btn('plan-bring', 'Traer')}</div>` : ''}</div>
    <div>${head('Ingresos', btn('plan-income', 'Agregar'))}${ours() ? '<p class="hint">Solo lo que cada uno decida compartir desde su Planificador, y lo que entre a cuentas en pareja.</p>' : ''}${table(x, 'income')}
    ${head('Indispensable', btn('plan-expense', 'Agregar'))}${table(x, 'expense', 'min')}${head('Estilo de vida', btn('plan-expense', 'Agregar', 'life'))}${table(x, 'expense', 'life')}</div></div></div>`;
}

