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
const move = (kind: string, text: string, next: boolean) => `<div class="months"><button type="button" class="icon" data-track="${kind}:-1" aria-label="Anterior">‹</button><span>${esc(text)}</span><button type="button" class="icon" data-track="${kind}:1" aria-label="Siguiente"${next ? '' : ' disabled'}>›</button></div>`;

function dayView(list: H.Habit[]): string {
  const d = hv.day, t = M.today(), on = list.filter((h) => H.due(h, d)), rest = list.filter((h) => !H.due(h, d) && d >= h.start && !h.archived), can = d === t || d === M.addDays(t, -1);
  return `${move('day', d === t ? 'Hoy, ' + day(d) : longDay(d), d < t)}${on.length ? `<div class="card list habits">${on.map((h) => `<div class="hb"><button type="button" class="hit" data-do="habit" data-id="${h.id}"><span class="l"><span class="t">${esc(h.name)}</span><span class="s">${esc(h.criteria || h.category)}</span></span></button><div class="two">${who().map((w) => {
    const ok = H.did(st(), h.id, d, w), me = w === ctx.me, text = ok ? 'Cumplido' : d < t ? 'Sin cumplir' : 'Pendiente';
    return me && can ? `<button type="button" class="ck ${ok ? 'on' : ''}" aria-pressed="${ok}" data-do="mark" data-id="${h.id}|${d}"><i aria-hidden="true">${ok ? '✓' : ''}</i><span>${side() === 'shared' ? H.WHO[w] : 'Yo'}<small>${text}</small></span></button>` : `<div class="ck see ${ok ? 'on' : ''}"><i aria-hidden="true">${ok ? '✓' : d < t ? '✕' : ''}</i><span>${H.WHO[w]}<small>${text}</small></span></div>`;
  }).join('')}</div></div>`).join('')}</div>` : `<p class="empty">${list.length ? 'Día de descanso. No afecta tus rachas.' : 'Todavía no hay hábitos.'}</p>`}
    ${rest.length && on.length ? `<p class="hint">Descansan este día: ${esc(rest.map((h) => h.name).join(', '))}.</p>` : ''}`;
}
function weekView(list: H.Habit[]): string {
  const m = H.monday(hv.day), days = L.map((_, i) => M.addDays(m, i)), rows = list.filter((h) => days.some((d) => H.due(h, d)));
  return `${move('week', `${day(days[0])} a ${day(days[6])}`, days[6] < M.today())}<div class="card card-lg tablewrap"><table class="wk"><thead><tr><th>Hábito</th>${days.map((d, i) => `<th${d === M.today() ? ' class="now"' : ''}>${L[i]}<br>${+d.slice(8)}</th>`).join('')}</tr></thead><tbody>${rows.map((h) => `<tr><th>${esc(h.name)}</th>${days.map((d) => { const [c, a, b] = mark([h], d); return `<td><i class="hc ${c}" role="img" aria-label="${b}">${a}</i></td>`; }).join('')}</tr>`).join('') || '<tr><td colspan="8">Sin hábitos esta semana.</td></tr>'}</tbody></table></div>${legend()}`;
}
function monthView(list: H.Habit[]): string {
  const m = hv.month, first = m + '-01', pad = Math.round((+new Date(first) - +new Date(H.monday(first))) / 864e5), n = +M.monthEnd(m).slice(8), pickd = list.filter((h) => h.id === hv.habit), use = pickd.length ? pickd : list;
  return `${move('month', monthName(m), m < M.today().slice(0, 7))}<div class="row-end"><label class="sr" for="hpick">Hábito</label><select id="hpick" data-habit-pick><option value="">Todos los hábitos</option>${list.map((h) => `<option value="${h.id}"${h.id === hv.habit ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select></div>
    <div class="card cal">${L.map((x) => `<b>${x}</b>`).join('')}${'<span></span>'.repeat(pad)}${Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`, [c, a, b] = mark(use, d); return `<button type="button" class="${d === M.today() ? 'now' : ''}" data-day-open="${d}" aria-label="${day(d)}: ${b}"${d > M.today() ? ' disabled' : ''}><small>${i + 1}</small><i class="hc ${c}">${d > M.today() && c === 'pending' ? '' : a}</i></button>`; }).join('')}</div>${legend()}`;
}
function stats(list: H.Habit[]): string {
  const t = M.today(), w0 = H.monday(t), m0 = t.slice(0, 7) + '-01', s = st(), run = (r: H.Run) => `${r.now} <span class="faint">/ ${r.best}</span>`, ps = who();
  if (!list.length) return '';
  return `${head('Constancia')}<div class="card card-lg gridtable${ps.length > 1 ? '' : ' solo'}"><table><thead><tr><th></th>${ps.map((w) => `<th>${ps.length > 1 ? H.WHO[w] : 'Yo'}</th>`).join('')}</tr></thead><tbody>
      ${[['Hoy', t], ['Esta semana', w0], ['Este mes', m0]].map(([n, from]) => `<tr><th>${n}</th>${ps.map((w) => `<td>${H.pct(from === t ? H.today(s, list, w) : H.rate(s, list, w, from, t))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${head('Rachas', '<span class="kicker">actual / mejor</span>')}<div class="card card-lg gridtable${ps.length > 1 ? ' four' : ' solo'}"><table><thead><tr><th>Hábito</th>${ps.map((w) => `<th>${ps.length > 1 ? H.WHO[w] : 'Yo'}</th>`).join('')}${ps.length > 1 ? '<th>Juntos</th>' : ''}</tr></thead><tbody>${list.map((h) => `<tr><th>${esc(h.name)}</th>${ps.map((w) => `<td>${run(H.mine(s, [h], w))}</td>`).join('')}${ps.length > 1 ? `<td>${run(H.couple(s, [h]))}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
export function tracker(): string {
  const all = st().habits!, list = H.active(st()), shared = side() === 'shared', v = prefs.sub.span ?? 'day', off = all.filter((h) => h.archived), c = H.couple(st(), all), m = H.mine(st(), all, ctx.me);
  const seg = (group: string, on: string, l: [string, string][]) => `<div class="switch n${l.length}" role="group">${l.map(([k, n]) => `<button type="button" class="${k === on ? 'on' : ''}" aria-pressed="${k === on}" data-sub="${group}:${k}">${n}</button>`).join('')}</div>`;
  return `<div class="stackv">${seg('track', side(), [['shared', 'En pareja'], ['personal', 'Personal']])}
    ${shared ? `<div class="grid-2">${H.SLOTS.map((w) => { const r = H.today(st(), list, w); return `<div class="card tile"><span class="label">${H.WHO[w]} hoy</span><span class="num">${r.done}<span class="faint"> / ${r.due}</span></span><span class="s">${H.pct(r)}</span></div>`; }).join('')}</div>` : '<p class="hint">Solo tú puedes ver este espacio.</p>'}
    ${list.length ? `<div class="card streak"><span class="num-lg">${shared ? c.now : m.now}</span><span><b>${shared ? 'días seguidos los dos' : 'días seguidos'}</b><span class="s">Mejor racha: ${shared ? c.best : m.best}</span></span></div>` : ''}
    ${seg('span', v, [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes']])}${v === 'week' ? weekView(all) : v === 'month' ? monthView(all) : dayView(all)}
    <div class="row-end">${btn('new-habit', 'Nuevo hábito')}</div>${stats(list)}
    ${!shared && ctx.personal.board.standard.length ? `${head('Estándar diario', `<span class="kicker">${esc(V.todayLabel())}</span>`)}${V.standardCard()}${head('Mapa de la misión', `<span class="kicker">${day(V.windowOf().start)} al ${day(V.windowOf().end)}</span>`)}${V.missionMapCard()}<p class="hint">${btn('new-period', 'Definir un nuevo período', '', 'text')}</p>` : ''}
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
