/* Weekly review, monthly closing, and what can be printed or exported. Always
   one workspace: a household report cannot contain anything private. */
import * as M from './model.ts';
import * as P from './planner.ts';
import * as R from './review.ts';
import * as A from './aims.ts';
import * as H from './habits.ts';
import { btn, cash, day, esc, head, monthName, rows, tile, type Form } from './ui.ts';
import { ctx, now, ours, rich } from './ctx.ts';

export const rv = { month: M.addMonths(M.today().slice(0, 7), -1) };
const s = () => now(), title = () => (ours() ? 'En pareja' : `Personal de ${H.WHO[ctx.me]}`);

const plan = (x: P.Month): [string, string][] => [['Punto de equilibrio', cash(x.base)], ['Gastos planificados', cash(x.budget)], ['Ahorro e inversión', cash(x.savings + x.investment)], ['Meta mensual de ingresos', cash(x.goal)], ['Ingreso recibido', cash(x.received)]];
export function week(alerts: string[]): string {
  const t = M.today(), a = H.monday(t), f = R.between(s(), a, t), b = R.between(s(), M.addDays(a, -7), M.addDays(a, -1)), x = P.month(s(), t.slice(0, 7)), e = M.main(s()).id, p = M.position(s(), e), next = M.ahead(s(), e, M.addDays(t, 7)).filter((d) => d.usd < 0);
  return `<p class="hint">Del ${day(a)} a hoy, ${day(t)}.</p><div class="grid-2">${tile('Ingresos', cash(f.income), `Semana anterior: ${cash(b.income)}`)}${tile('Gastos', cash(f.expense), `Semana anterior: ${cash(b.expense)}`)}${tile('Liquidez disponible', cash(p.available), `${cash(M.committed(s(), e))} comprometidos en 30 días`)}${tile('Presupuesto del mes', x.budget ? Math.round((x.spent / x.budget) * 100) + '%' : '–', x.budget ? `${cash(x.spent)} de ${cash(x.budget)}` : 'Sin presupuesto', x.budget && x.spent > x.budget ? 'late' : '')}</div>
    ${head('Requiere atención')}${alerts.length ? `<ul class="alerts">${alerts.map((y) => `<li>${esc(y)}</li>`).join('')}</ul>` : '<p class="empty">Nada pendiente.</p>'}${head('Obligaciones de los próximos 7 días')}${rows(next.map((d) => ({ title: d.text, sub: day(d.date), value: cash(d.usd), tone: d.late ? 'late' : '' })), 'Ninguna.')}${head('Plan del mes')}${rows(plan(x).map(([title, v]) => ({ title, value: v })), '')}`;
}
const ALL: [string, keyof R.Picture][] = [['Ingresos reales', 'income'], ['Gastos reales', 'expense'], ['Resultado', 'net'], ['Patrimonio', 'netWorth'], ['Liquidez disponible', 'available'], ['Apartado', 'reserved'], ['Deudas', 'debt'], ['Por cobrar', 'toCollect'], ['Por pagar', 'toPay'], ['Presupuesto', 'budget'], ['Ejecutado', 'budgetSpent'], ['Meta de ahorro e inversión', 'savings']];
/** Net worth belongs to Randy's private report only. */
const lines = () => ALL.filter(([, k]) => k !== 'netWorth' || (rich() && !ours()));
function before(m: string): R.Picture | null {
  const p = M.addMonths(m, -1), c = R.closing(s(), p);
  return c ? R.last(c).data : s().txs.some((t) => !t.void && t.date <= M.monthEnd(p)) ? R.picture(s(), p) : null;
}
function sheet(m: string): string {
  const c = R.closing(s(), m), d = c ? R.last(c).data : R.picture(s(), m), b = before(m);
  return `<div class="card card-lg tablewrap"><table><thead><tr><th>${monthName(m)}</th><th>Mes</th><th>Anterior</th><th>Cambio</th></tr></thead><tbody>${lines().map(([n, k]) => { const v = d[k] as number, w = b?.[k] as number | undefined; return `<tr><th>${n}</th><td>${cash(v)}</td><td>${w === undefined ? 'Sin datos' : cash(w)}</td><td>${w === undefined ? '–' : (v > w ? '+' : '') + cash(v - w)}</td></tr>`; }).join('')}</tbody></table></div>
    ${d.aims.length ? head('Metas') + rows(d.aims.map((a) => ({ title: a.title, value: Math.round(a.progress * 100) + '%' })), '') : ''}`;
}
export function month(): string {
  const m = rv.month, c = R.closing(s(), m), t = M.today().slice(0, 7), moved = R.drifted(s(), m);
  return `<div class="months"><button type="button" class="icon" data-review="-1" aria-label="Mes anterior">‹</button><span>${monthName(m)}</span><button type="button" class="icon" data-review="1" aria-label="Mes siguiente"${m >= t ? ' disabled' : ''}>›</button></div>
    <p class="hint">${c ? `Cerrado el ${day(M.iso(new Date(R.last(c).at)))} por ${H.WHO[R.last(c).by as H.Slot] ?? R.last(c).by}.${c.versions.length > 1 ? ` ${c.versions.length - 1} ${c.versions.length === 2 ? 'corrección' : 'correcciones'}.` : ''}` : m === t ? 'Mes en curso. Podrás cerrarlo cuando termine.' : 'Este mes todavía no está cerrado.'}</p>
    ${moved ? `<ul class="alerts"><li>Hay cambios en este mes después del cierre. ${btn('fix-close', 'Registrar corrección', m, 'text')}</li></ul>` : ''}${!c && m < t ? btn('close-month', 'Cerrar el mes', m, 'go') : ''}${sheet(m)}
    <div class="more"><div>${btn('print', 'PDF para leer o imprimir', m)}${btn('csv-month', 'CSV del mes', m)}${btn('csv', 'CSV de movimientos')}</div></div>
    ${c && c.versions.length > 1 ? head('Historial del cierre') + rows([...c.versions].reverse().map((v) => ({ title: v.reason ?? 'Cierre original', sub: `${day(M.iso(new Date(v.at)))} · ${H.WHO[v.by as H.Slot] ?? v.by}`, value: cash(v.data.net) })), '') : ''}`;
}
export const fixForm = (m: string): Form => ({ title: 'Registrar corrección', button: 'Guardar corrección', what: 'Corrección guardada', values: {}, fields: () => [{ n: 'x', label: `Se guarda una nueva versión del cierre de ${monthName(m)}. La anterior se conserva.`, t: 'note' }, { n: 'reason', label: 'Motivo', t: 'area' }], submit: (v) => R.close(s(), m, ctx.me, v.reason ?? '') });

/** A plain page for paper: black on white, with the records behind the figures. */
export function paper(m: string): string {
  const x = P.month(s(), m), scope = new Set(s().entities.filter((e) => e.kind !== 'business').map((e) => e.id)), tx = s().txs.filter((t) => !t.void && scope.has(t.entity) && t.date.slice(0, 7) === m).sort((a, b) => (a.date < b.date ? -1 : 1)), e = M.main(s()).id;
  const cats = [...M.flow(s(), e, m).byCategory].map(([id, v]) => ({ a: M.account(s(), id), v })).filter((y) => y.a.cls === 'expense').sort((a, b) => b.v - a.v);
  return `<h1>Freedom Mission</h1><p>Informe mensual · ${monthName(m)} · ${title()}<br>Montos en USD. Generado el ${day(M.today())}. ${R.closing(s(), m) ? 'Mes cerrado.' : 'Mes sin cerrar: las cifras pueden cambiar.'}</p>${sheet(m)}
    <h2>Plan del mes</h2><table><tbody>${plan(x).map(([n, v]) => `<tr><th>${n}</th><td>${v}</td></tr>`).join('')}</tbody></table>
    ${cats.length ? `<h2>Gastos por categoría</h2><table><tbody>${cats.map((c) => `<tr><th>${esc(M.es(c.a.name))}</th><td>${cash(c.v, 'USD', true)}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2>Movimientos</h2>${tx.length ? `<table><thead><tr><th>Fecha</th><th>Descripción</th><th>Tipo</th><th>Monto</th></tr></thead><tbody>${tx.map((t) => { const y = M.shown(s(), t); return `<tr><td>${day(t.date)}</td><td>${esc(M.es(t.memo))}</td><td>${esc(M.es(t.kind))}</td><td>${cash(y.amt, y.cur, true)}</td></tr>`; }).join('')}</tbody></table>` : '<p>Sin movimientos.</p>'}`;
}
export function csvMonth(m: string): string {
  const c = R.closing(s(), m), d = c ? R.last(c).data : R.picture(s(), m), b = before(m), q = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, (y) => (typeof v === 'number' ? y : "'" + y)).replace(/"/g, '""')}"`;
  const out: (string | number)[][] = [['espacio', 'mes', 'estado', 'indicador', 'valor_usd', 'mes_anterior_usd'], ...lines().map(([n, k]) => [title(), m, c ? 'cerrado' : 'abierto', n, (d[k] as number) / 100, b ? (b[k] as number) / 100 : 'sin datos']), ...s().aims!.map((a) => [title(), m, c ? 'cerrado' : 'abierto', 'Meta: ' + a.title, Math.round(A.progress(a, A.valueOn(s(), a, M.monthEnd(m) < M.today() ? M.monthEnd(m) : M.today())) * 100) + '%', ''])];
  return '\ufeff' + out.map((r) => r.map(q).join(',')).join('\r\n');
}
