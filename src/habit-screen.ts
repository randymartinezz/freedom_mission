/* The Daily Tracker: En pareja first, Personal apart. */
import * as M from './model.ts';
import * as H from './habits.ts';
import { btn, day, esc, head, longDay, monthName, tabs, type Form } from './ui.ts';
import { ctx } from './ctx.ts';
import { prefs } from './store.ts';

export const hv = { day: M.today(), month: M.today().slice(0, 7), habit: '', /** The day opened on the map. */ pick: '' };
export const side = () => ctx.space;
/** Whose record a habit is. The couple's also show in private, as the same record. */
export const owner = (id: string): 'personal' | 'shared' => (id ? (ctx.shared.habits!.some((h) => h.id === id) ? 'shared' : 'personal') : side());
/** To read only. In private: my habits, plus the couple's with nothing but my own marks. */
export function st(): M.State {
  if (side() === 'shared') return ctx.shared;
  const a = ctx.personal, b = ctx.shared, mine = '|' + ctx.me;
  return { ...a, habits: [...a.habits!, ...b.habits!], marks: [...a.marks!, ...b.marks!.filter((m) => m.id.endsWith(mine))] };
}
const who = (): H.Slot[] => (side() === 'shared' ? H.SLOTS : [ctx.me]);
const SAY: Record<H.Status, [string, string]> = { both: ['✓✓', 'Los dos'], randy: ['R', 'Solo Randy'], sol: ['S', 'Solo Sol'], none: ['✕', 'Ninguno'], pending: ['…', 'Pendiente'], rest: ['–', 'Descanso'] };
const SOLO: Record<string, [string, string]> = { yes: ['✓', 'Cumplido'], none: ['✕', 'Sin cumplir'], pending: ['…', 'Pendiente'], rest: ['–', 'Descanso'] };
const L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** In private there is one person, so the two-person states collapse. */
function mark(list: H.Habit[], d: string): [string, string, string] {
  if (side() === 'shared') { const x = list.length === 1 ? H.status(st(), list[0], d) : H.dayStatus(st(), d, list); return [x, ...SAY[x]]; }
  const on = list.filter((h) => H.due(h, d)), ok = on.length && on.every((h) => H.did(st(), h.id, d, ctx.me)), k = !on.length ? 'rest' : ok ? 'yes' : d >= M.today() ? 'pending' : 'none';
  return [k === 'yes' ? 'both' : k, ...SOLO[k]];
}
const legend = () => `<div class="legend">${Object.entries(side() === 'shared' ? SAY : SOLO).map(([k, [a, b]]) => `<span><i class="hc ${k === 'yes' ? 'both' : k}">${a}</i>${b}</span>`).join('')}</div>`;
const daybar = (kind: string, text: string, next: boolean) => `<div class="daybar"><b>${esc(text)}</b><button type="button" class="icon" data-track="${kind}:-1" aria-label="Anterior">‹</button><button type="button" class="icon" data-track="${kind}:1" aria-label="Siguiente"${next ? '' : ' disabled'}>›</button></div>`;

/** The date under the greeting is also how one looks back. */
export function dayNav(): string {
  const d = hv.day, t = M.today();
  return `<div class="datenav"><span>${esc(longDay(d))}</span>${d === t ? '' : btn('day-now', 'Hoy', '', 'text')}<button type="button" class="icon" data-track="day:-1" aria-label="Día anterior">‹</button><button type="button" class="icon" data-track="day:1" aria-label="Día siguiente"${d < t ? '' : ' disabled'}>›</button></div>`;
}
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.500" y="10.500" width="13" height="9" rx="2.500"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/></svg>';
/** Every habit of the day in one list, like the daily standard. A rest day shows a lock. */
function dayView(list: H.Habit[]): string {
  const d = hv.day, t = M.today(), can = d === t || d === M.addDays(t, -1), shared = side() === 'shared', other = H.SLOTS.find((w) => w !== ctx.me)!;
  const here = list.filter((h) => H.due(h, d) || (d >= h.start && !h.archived)), week = Array.from({ length: 7 }, (_, i) => M.addDays(H.monday(d), i));
  const tally = (days: string[], w: H.Slot) => { let done = 0, due = 0; for (const x of days) for (const h of list) if (H.due(h, x)) { due++; if (H.did(st(), h.id, x, w)) done++; } return { done, due }; };
  const row = (h: H.Habit) => {
    const due = H.due(h, d), ok = due && H.did(st(), h.id, d, ctx.me), theirs = due && H.did(st(), h.id, d, other), open = due && can;
    const body = `<span class="std-dot ${ok ? 'done' : ''}${due ? '' : 'shut'}">${due ? '<i></i>' : LOCK}</span><span class="grow"><span class="std-name">${esc(h.name)}</span><span class="std-desc">${due ? esc(h.criteria || h.category) : d === t ? 'Hoy no toca' : 'No tocaba'}</span></span>`;
    return `<div class="std-row habit ${ok ? 'on' : ''}${due ? '' : ' rest'}">${open ? `<button type="button" class="mk" aria-pressed="${ok}" data-do="mark" data-id="${h.id}|${d}">${body}</button>` : `<div class="mk">${body}${due ? `<span class="sr">${ok ? 'Cumplido' : 'Sin cumplir'}</span>` : ''}</div>`}
      ${shared && due ? `<span class="with ${theirs ? 'on' : ''}">${H.WHO[other]}<small>${theirs ? '✓ Cumplido' : d < t ? 'Sin cumplir' : 'Pendiente'}</small></span>` : !shared && owner(h.id) === 'shared' ? '<span class="with"><small>En pareja</small></span>' : ''}<button type="button" class="ed" data-do="habit" data-id="${h.id}" aria-label="Editar ${esc(h.name)}">›</button></div>`;
  };
  const people = shared ? H.SLOTS : [ctx.me], count = (w: H.Slot, l: string[]) => { const x = tally(l, w); return `${x.done} / ${x.due}`; }, name = (w: H.Slot) => (shared ? H.WHO[w] : 'Hábitos');
  return `<div class="card card-lg habits">${here.map(row).join('')}
    <div class="std-foot">${people.map((w) => `<div class="row-between"><span class="label">${name(w)}</span><span class="kicker"><b>${count(w, [d])}</b> ${d === t ? 'hoy' : 'ese día'} · ${count(w, week)} en la semana</span></div>`).join('')}</div></div>`;
}
function weekView(list: H.Habit[]): string {
  const m = H.monday(hv.day), days = L.map((_, i) => M.addDays(m, i)), rows = list.filter((h) => days.some((d) => H.due(h, d)));
  return `${daybar('week', `${day(days[0])} a ${day(days[6])}`, days[6] < M.today())}<div class="card card-lg tablewrap"><table class="wk"><thead><tr><th>Hábito</th>${days.map((d, i) => `<th${d === M.today() ? ' class="now"' : ''}>${L[i]}<br>${+d.slice(8)}</th>`).join('')}</tr></thead><tbody>${rows.map((h) => `<tr><th>${esc(h.name)}</th>${days.map((d) => { const [c, a, b] = mark([h], d); return `<td><i class="hc ${c}" role="img" aria-label="${b}">${a}</i></td>`; }).join('')}</tr>`).join('') || '<tr><td colspan="8">Sin hábitos esta semana.</td></tr>'}</tbody></table></div>`;
}
function monthView(list: H.Habit[]): string {
  const m = hv.month, first = m + '-01', pad = Math.round((+new Date(first) - +new Date(H.monday(first))) / 864e5), n = +M.monthEnd(m).slice(8), pickd = list.filter((h) => h.id === hv.habit), use = pickd.length ? pickd : list;
  return `${daybar('month', monthName(m), m < M.today().slice(0, 7))}<div class="row-end"><label class="sr" for="hpick">Hábito</label><select id="hpick" data-habit-pick><option value="">Todos los hábitos</option>${list.map((h) => `<option value="${h.id}"${h.id === hv.habit ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select></div>
    <div class="card cal">${L.map((x) => `<b>${x}</b>`).join('')}${'<span></span>'.repeat(pad)}${Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`, [c, a, b] = mark(use, d); return `<button type="button" class="${d === M.today() ? 'now' : ''}" data-day-go="${d}" aria-label="${day(d)}: ${b}"${d > M.today() ? ' disabled' : ''}><small>${i + 1}</small><i class="hc ${c}">${d > M.today() && c === 'pending' ? '' : a}</i></button>`; }).join('')}</div>${legend()}`;
}
/** The running period, or the quarter when none covers today. */
function span(): { start: string; end: string } {
  const t = M.today(), c = ctx.personal.challenges.find((x) => x.start <= t && x.end >= t && (+new Date(x.end) - +new Date(x.start)) / 864e5 < 200);
  if (c) return c;
  const q = Math.floor((+t.slice(5, 7) - 1) / 3) * 3 + 1, m = (n: number) => `${t.slice(0, 4)}-${String(n).padStart(2, '0')}`;
  return { start: m(q) + '-01', end: M.monthEnd(m(q + 2)) };
}
const DOT: Record<H.Dot, string> = { done: 'Completado', part: 'Parcial', miss: 'Sin cumplir', pending: 'Pendiente', future: 'Por venir', rest: 'Descanso', before: 'Antes de empezar' };
/** What really happened that day, habit by habit. */
function dayPanel(list: H.Habit[], d: string): string {
  const k = H.dot(st(), list, who(), d), on = list.filter((h) => H.due(h, d)), t = M.today(), two = side() === 'shared', say = (ok: boolean) => (ok ? 'Completado' : d < t ? 'Sin cumplir' : d === t ? 'Pendiente' : 'Programado');
  return `<div class="mg-panel" aria-live="polite"><div class="mg-head"><span><b>${esc(longDay(d))}</b>${d <= t && k !== 'before' ? btn('map-open', 'Ver en misiones', d, 'text') : ''}</span><span class="mg-pill ${k}">${DOT[k]}</span></div>
    ${on.length ? `<ul>${on.map((h) => `<li><span>${esc(h.name)}</span><span class="mg-who">${who().map((w) => { const ok = H.did(st(), h.id, d, w); return `<span class="${ok ? 'ok' : ''}">${two ? H.WHO[w] + ': ' : ''}${ok ? '✓ ' : ''}${say(ok)}</span>`; }).join('')}</span></li>`).join('')}</ul>` : `<p>${k === 'before' ? 'Todavía no había hábitos.' : 'Ningún hábito tocaba este día.'}</p>`}</div>`;
}
function mapView(list: H.Habit[]): string {
  const { start, end } = span(), t = M.today(), all: { d: string; k: H.Dot }[] = [];
  for (let d = start; d <= end; d = M.addDays(d, 1)) all.push({ d, k: H.dot(st(), list, who(), d) });
  const n = (...k: H.Dot[]) => all.filter((x) => k.includes(x.k)).length, cell = (label: string, v: string | number) => `<div><span class="kicker">${label}</span><span class="v">${v}</span></div>`, open = hv.pick >= start && hv.pick <= end ? hv.pick : '';
  return `<div class="card card-lg" id="missionmap"><div class="row-between"><span class="kicker">${all.length} días</span>${btn('new-period', `${day(start)} al ${day(end)}`, '', 'text')}</div>
    <div class="mg-grid" role="group" aria-label="Días de la misión">${all.map(({ d, k }) => `<button type="button" class="mg-day ${k}${d === t ? ' today' : ''}${d === open ? ' picked' : ''}" data-day-open="${d}" aria-pressed="${d === open}" aria-label="${esc(longDay(d))}: ${DOT[k]}${d === t ? ', hoy' : ''}"></button>`).join('')}</div>
    <div class="mg-legend">${(['done', 'part', 'miss', 'rest', 'future'] as H.Dot[]).map((k) => `<span><i class="mg-day ${k}"></i>${k === 'future' ? 'Pendiente o por venir' : DOT[k]}</span>`).join('')}</div>${open ? dayPanel(list, open) : ''}
    <div class="mm-sum">${cell('Cumplidos', `${n('done')}<span class="faint"> / ${n('done', 'part', 'miss', 'pending', 'future')}</span>`)}${cell('Parciales', n('part'))}${cell('Sin cumplir', n('miss'))}</div></div>`;
}
function stats(list: H.Habit[], all: H.Habit[]): string {
  const t = M.today(), w0 = H.monday(t), m0 = t.slice(0, 7) + '-01', s = st(), two = side() === 'shared', ps = who(), run = (r: H.Run) => `${r.now}<span class="faint"> / ${r.best}</span>`, row = (n: string, f: (w: H.Slot) => string, j = '') => `<tr><th>${n}</th>${ps.map((w) => `<td>${f(w)}</td>`).join('')}${two ? `<td>${j}</td>` : ''}</tr>`;
  return `${head('Constancia')}<div class="card card-lg gridtable${two ? ' four' : ' solo'}"><table><thead><tr><th></th>${ps.map((w) => `<th>${two ? H.WHO[w] : 'Yo'}</th>`).join('')}${two ? '<th>Juntos</th>' : ''}</tr></thead><tbody>
    ${row('Hoy', (w) => H.pct(H.today(s, list, w)))}${row('Semana', (w) => H.pct(H.rate(s, all, w, w0, t)))}${row('Mes', (w) => H.pct(H.rate(s, all, w, m0, t)))}
    ${row('<b>Racha</b> <span class="faint">/ mejor</span>', (w) => run(H.mine(s, all, w)), run(H.couple(s, all)))}${list.map((h) => row(esc(h.name), (w) => run(H.mine(s, [h], w)), two ? run(H.couple(s, [h])) : '')).join('')}</tbody></table></div>`;
}
/** Today first, then the map, then how consistent it has been. */
export function tracker(): string {
  const all = st().habits!, list = H.active(st()), off = all.filter((h) => h.archived && owner(h.id) === side()), v = prefs.sub.cal ?? 'map';
  return `<div class="stackv">${all.length ? `${dayView(all)}
    <div class="maphead"><h2>Mapa de la misión</h2>${tabs('cal', v, [['map', 'Mapa'], ['month', 'Mes'], ['week', 'Semana']])}</div>${v === 'month' ? monthView(all) : v === 'week' ? weekView(all) : mapView(all)}${stats(list, all)}` : `<p class="empty">${side() === 'shared' ? 'Agreguen el primer hábito.' : 'Agrega los hábitos que solo tú verás.'}</p>`}
    ${off.length ? head('Archivados') + `<div class="card list">${off.map((h) => `<div class="li"><button type="button" class="hit" data-do="habit" data-id="${h.id}"><span class="l"><span class="t">${esc(h.name)}</span><span class="s">Hasta el ${day(M.addDays(h.archived!, -1))}. Su historial se conserva.</span></span></button></div>`).join('')}</div>` : ''}</div>`;
}

export function habitForm(id = ''): Form {
  const s = ctx[owner(id)], h = s.habits!.find((x) => x.id === id), shared = owner(id) === 'shared', r = ctx.personal.reminders!.find((x) => x.id === id), last = h && h.days[Object.keys(h.days).sort().pop()!];
  return {
    title: h ? h.name : 'Nuevo hábito', what: 'Hábito guardado', values: { name: h?.name ?? '', category: h?.category ?? 'General', criteria: h?.criteria ?? '', days: (last ?? [1, 2, 3, 4, 5]).join(''), start: h?.start ?? M.today(), time: r?.time ?? '' },
    fields: () => [{ n: 'name', label: 'Nombre' }, { n: 'category', label: 'Categoría' }, { n: 'criteria', label: 'Cuándo cuenta', opt: true }, { n: 'days', label: 'Días', t: 'days' }, ...(h && h.start <= M.today() ? [] : [{ n: 'start', label: 'Empieza el', t: 'date' } as const]),
      { n: 'time', label: 'Mi recordatorio', t: 'time', opt: true, hint: 'Solo para ti. Después agrégalo a tu calendario.' }, { n: 'x', label: `${shared ? 'Los dos pueden editarlo; cada uno marca lo suyo. ' : ''}${h ? 'Los cambios de días valen desde hoy. Lo anterior se conserva.' : ''}`, t: 'note' }],
    submit: (v) => {
      const x = { name: v.name, category: v.category, criteria: v.criteria, days: [...v.days].map(Number), start: v.start || M.today() };
      let key = id;
      if (h) H.edit(h, x); else { if (x.start < M.today()) throw new Error('Empieza hoy o en una fecha futura'); const n: H.Habit = { id: M.uid(), name: '', category: '', days: { [x.start]: x.days }, start: x.start }; H.edit(n, x); s.habits!.push(n); key = n.id; }
      ctx.personal.reminders = ctx.personal.reminders!.filter((y) => y.id !== key);
      if (v.time) ctx.personal.reminders.push({ id: key, time: v.time });
    },
    extra: () => h ? `<div class="more"><div>${r ? btn('remind', `Agregar a mi calendario (${r.time})`, id) : ''}${btn('archive', h.archived ? 'Reactivar' : 'Archivar', id)}</div></div>` : ''
  };
}
