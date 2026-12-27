/* The Daily Tracker: En pareja first, Personal apart. */
import * as M from './model.ts';
import * as H from './habits.ts';
import * as V from './vision.js';
import { btn, day, esc, head, longDay, monthName, type Form } from './ui.ts';
import { ctx } from './ctx.ts';
import { prefs } from './store.ts';

export const hv = { day: M.today(), month: M.today().slice(0, 7), habit: '' };
export const side = () => (prefs.sub.track === 'personal' ? 'personal' : 'shared');
export const st = () => ctx[side()];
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
      ${shared && due ? `<span class="with ${theirs ? 'on' : ''}">${H.WHO[other]}<small>${theirs ? '✓ Cumplido' : d < t ? 'Sin cumplir' : 'Pendiente'}</small></span>` : ''}<button type="button" class="ed" data-do="habit" data-id="${h.id}" aria-label="Editar ${esc(h.name)}">›</button></div>`;
  };
  const people = shared ? H.SLOTS : [ctx.me], count = (w: H.Slot, l: string[]) => { const x = tally(l, w); return `${x.done} / ${x.due}`; }, name = (w: H.Slot) => (shared ? H.WHO[w] : 'Hábitos');
  return `${daybar('day', d === t ? 'Hoy, ' + day(d) : longDay(d), d < t)}<div class="card card-lg habits">${here.map(row).join('')}
    <div class="std-foot">${people.map((w) => `<div class="row-between"><span class="label">${name(w)}</span><span class="kicker"><b>${count(w, [d])}</b> ${d === t ? 'hoy' : 'ese día'} · ${count(w, week)} en la semana</span></div>`).join('')}</div></div>`;
}
function weekView(list: H.Habit[]): string {
  const m = H.monday(hv.day), days = L.map((_, i) => M.addDays(m, i)), rows = list.filter((h) => days.some((d) => H.due(h, d)));
  return `${daybar('week', `${day(days[0])} a ${day(days[6])}`, days[6] < M.today())}<div class="card card-lg tablewrap"><table class="wk"><thead><tr><th>Hábito</th>${days.map((d, i) => `<th${d === M.today() ? ' class="now"' : ''}>${L[i]}<br>${+d.slice(8)}</th>`).join('')}</tr></thead><tbody>${rows.map((h) => `<tr><th>${esc(h.name)}</th>${days.map((d) => { const [c, a, b] = mark([h], d); return `<td><i class="hc ${c}" role="img" aria-label="${b}">${a}</i></td>`; }).join('')}</tr>`).join('') || '<tr><td colspan="8">Sin hábitos esta semana.</td></tr>'}</tbody></table></div>`;
}
function monthView(list: H.Habit[]): string {
  const m = hv.month, first = m + '-01', pad = Math.round((+new Date(first) - +new Date(H.monday(first))) / 864e5), n = +M.monthEnd(m).slice(8), pickd = list.filter((h) => h.id === hv.habit), use = pickd.length ? pickd : list;
  return `${daybar('month', monthName(m), m < M.today().slice(0, 7))}<div class="row-end"><label class="sr" for="hpick">Hábito</label><select id="hpick" data-habit-pick><option value="">Todos los hábitos</option>${list.map((h) => `<option value="${h.id}"${h.id === hv.habit ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select></div>
    <div class="card cal">${L.map((x) => `<b>${x}</b>`).join('')}${'<span></span>'.repeat(pad)}${Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`, [c, a, b] = mark(use, d); return `<button type="button" class="${d === M.today() ? 'now' : ''}" data-day-open="${d}" aria-label="${day(d)}: ${b}"${d > M.today() ? ' disabled' : ''}><small>${i + 1}</small><i class="hc ${c}">${d > M.today() && c === 'pending' ? '' : a}</i></button>`; }).join('')}</div>${legend()}`;
}
function stats(list: H.Habit[]): string {
  const t = M.today(), w0 = H.monday(t), m0 = t.slice(0, 7) + '-01', s = st(), run = (r: H.Run) => `${r.now} <span class="faint">/ ${r.best}</span>`, ps = who();
  if (!list.length) return '';
  return `${head('Constancia')}<div class="card card-lg gridtable${ps.length > 1 ? '' : ' solo'}"><table><thead><tr><th></th>${ps.map((w) => `<th>${ps.length > 1 ? H.WHO[w] : 'Yo'}</th>`).join('')}</tr></thead><tbody>
      ${[['Hoy', t], ['Esta semana', w0], ['Este mes', m0]].map(([n, from]) => `<tr><th>${n}</th>${ps.map((w) => `<td>${H.pct(from === t ? H.today(s, list, w) : H.rate(s, list, w, from, t))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${head('Rachas', '<span class="kicker">actual / mejor</span>')}<div class="card card-lg gridtable${ps.length > 1 ? ' four' : ' solo'}"><table><thead><tr><th>Hábito</th>${ps.map((w) => `<th>${ps.length > 1 ? H.WHO[w] : 'Yo'}</th>`).join('')}${ps.length > 1 ? '<th>Juntos</th>' : ''}</tr></thead><tbody>${list.map((h) => `<tr><th>${esc(h.name)}</th>${ps.map((w) => `<td>${run(H.mine(s, [h], w))}</td>`).join('')}${ps.length > 1 ? `<td>${run(H.couple(s, [h]))}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
/** Top to bottom: today, the calendar, then the detail. */
export function tracker(): string {
  const all = st().habits!, list = H.active(st()), shared = side() === 'shared', off = all.filter((h) => h.archived), run = shared ? H.couple(st(), all) : H.mine(st(), all, ctx.me), standard = !shared && ctx.personal.board.standard.length > 0;
  const mine = all.length ? `${dayView(all)}<div class="row-end">${btn('new-habit', 'Nuevo hábito')}</div>
    ${head('Calendario')}<div class="streakline"><span>Racha${shared ? ' de los dos' : ''}: <b>${run.now} ${run.now === 1 ? 'día' : 'días'}</b></span><span>Mejor: <b>${run.best}</b></span></div>${monthView(all)}
    ${head('Semana')}${weekView(all)}${stats(list)}` : `${standard ? head('Otros hábitos') : ''}<p class="empty">${shared ? 'Agreguen el primero.' : 'Agrega los hábitos que solo tú verás.'}</p><div class="row-end">${btn('new-habit', 'Nuevo hábito')}</div>`;
  return `<div class="stackv">${standard ? `<div class="daybar"><b>${esc(V.todayLabel()[0].toUpperCase() + V.todayLabel().slice(1))}</b></div>${V.standardCard()}${head('Mapa de la misión', `<span class="kicker">${day(V.windowOf().start)} al ${day(V.windowOf().end)}</span>`)}${V.missionMapCard()}<p class="hint">${btn('new-period', 'Definir un nuevo período', '', 'text')}</p>` : ''}${mine}
    ${off.length ? head('Archivados') + `<div class="card list">${off.map((h) => `<div class="li"><button type="button" class="hit" data-do="habit" data-id="${h.id}"><span class="l"><span class="t">${esc(h.name)}</span><span class="s">Desde el ${day(h.archived!)}. Su historial se conserva.</span></span></button></div>`).join('')}</div>` : ''}</div>`;
}

export function habitForm(id = ''): Form {
  const s = st(), h = s.habits!.find((x) => x.id === id), shared = side() === 'shared', r = ctx.personal.reminders!.find((x) => x.id === id), last = h && h.days[Object.keys(h.days).sort().pop()!];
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
