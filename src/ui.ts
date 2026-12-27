/* Shared pieces: money text, list rows and the one form sheet. */
/** Text into markup, exactly as written. */
const esc = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
import type { Cur } from './model.ts';

export { esc };

export function cash(cents: number, cur: Cur = 'USD', exact = false): string {
  const a = Math.abs(cents) / 100, whole = !exact && (a >= 1000 || a % 1 === 0);
  const n = a.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  return `${cents < 0 && n !== '0' ? '-' : ''}${cur === 'USD' ? '$' : cur === 'DOP' ? 'RD$' : '€'}${n}`;
}
const D = (d: string) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +(d.slice(8) || 1));
export const day = (d: string) => D(d).toLocaleDateString('es-DO', { month: 'short', day: 'numeric', ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) });
export const monthName = (m: string) => { const x = D(m).toLocaleDateString('es-DO', { month: 'long' }); return `${x[0].toUpperCase() + x.slice(1)} ${m.slice(0, 4)}`; };
export const longDay = (d: string) => { const x = D(d).toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' }); return x[0].toUpperCase() + x.slice(1); };

/** "1,250.50" to 125050. */
export function cents(text: string, name = 'monto'): number {
  const t = String(text ?? '').replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error(`Escribe un ${name} válido`);
  return Math.round(Number(t) * 100);
}
export const plain = (c?: number) => (c ? String(c / 100) : '');

export const btn = (act: string, text: string, id = '', cls = 'mini') =>
  `<button type="button" class="${cls}" data-do="${act}"${id ? ` data-id="${esc(id)}"` : ''}>${esc(text)}</button>`;

/** The only way to create something: a small + beside the heading it belongs to. */
export const plus = (act: string, label: string, id = '') => `<button type="button" class="addi" data-do="${act}"${id ? ` data-id="${esc(id)}"` : ''} aria-label="${esc(label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>`;

export type Row = { title: string; sub?: string; value?: string; tone?: 'up' | 'late' | 'off' | ''; act?: string; id?: string; side?: string };
export function rows(list: Row[], empty: string): string {
  if (!list.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<div class="card list">${list.map((r) => {
    const body = `<span class="l"><span class="t">${esc(r.title)}</span>${r.sub ? `<span class="s">${esc(r.sub)}</span>` : ''}</span>${r.value ? `<span class="v ${r.tone ?? ''}">${esc(r.value)}</span>` : ''}`;
    return `<div class="li">${r.act ? `<button type="button" class="hit" data-do="${r.act}" data-id="${esc(r.id ?? '')}">${body}</button>` : `<div class="hit">${body}</div>`}${r.side ?? ''}</div>`;
  }).join('')}</div>`;
}
export const head = (title: string, aside = '') => `<div class="section"><span class="label">${esc(title)}</span><span class="rule"></span>${aside}</div>`;
export const tile = (label: string, value: string, foot = '', tone = '') =>
  `<div class="card tile"><span class="label">${esc(label)}</span><span class="num ${tone}">${esc(value)}</span><span class="s">${esc(foot)}</span></div>`;
export const meter = (part: number, over = false) =>
  `<div class="bar accent${over ? ' over' : ''}"><i style="width:${Math.max(0, Math.min(1, part || 0)) * 100}%"></i></div>`;
export const tabs = (group: string, now: string, list: [string, string][]) =>
  `<div class="subs" role="group">${list.map(([id, name]) => `<button type="button" class="${id === now ? 'on' : ''}" aria-pressed="${id === now}" data-sub="${group}:${id}">${name}</button>`).join('')}</div>`;

/** A single line, labelled at both ends. */
export function line(points: { x: string; y: number }[]): string {
  if (points.length < 2) return '';
  const lo = Math.min(...points.map((p) => p.y)), hi = Math.max(...points.map((p) => p.y)), W = 340, H = 84;
  const at = points.map((p, i) => [4 + (i * (W - 8)) / (points.length - 1), 8 + (H - 16) * (1 - (p.y - lo) / (hi - lo || 1))]);
  const end = at[at.length - 1], a = points[0], z = points[points.length - 1];
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="De ${cash(a.y)} en ${monthName(a.x)} a ${cash(z.y)} en ${monthName(z.x)}">
    <polyline points="${at.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="${end[0]}" cy="${end[1].toFixed(1)}" r="3.5" fill="var(--accent)"/></svg>
    <figcaption><span>${monthName(a.x).slice(0, 3)} · ${cash(a.y)}</span><span>${monthName(z.x).slice(0, 3)} · ${cash(z.y)}</span></figcaption></figure>`;
}

/* ---------------------------------------------------------------- form sheet */

export type Values = Record<string, string>;
export type Field = {
  n: string; label: string; t?: 'money' | 'text' | 'date' | 'select' | 'number' | 'area' | 'check' | 'seg' | 'note' | 'email' | 'tel' | 'password' | 'time' | 'days' | 'file';
  o?: [string, string][]; v?: string; opt?: boolean; hint?: string; max?: string;
};
export type Form = {
  title: string; button?: string; values?: Values; fields: (v: Values) => Field[];
  submit?: (v: Values) => void;
  /** For work that needs the server: resolves to what to say. */
  later?: (v: Values) => Promise<string>; extra?: (v: Values) => string; what?: string;
  /** The workspace it writes to, when it is not the one on screen. */
  space?: 'personal' | 'shared';
};
export const ui: { form: Form | null; v: Values; error: string; back: Element | null } = { form: null, v: {}, error: '', back: null };

function field(f: Field): string {
  const id = `f-${f.n}`, v = ui.v[f.n] ?? '';
  const a = `id="${id}" name="${f.n}"${f.opt ? '' : ' required'}`;
  if (f.t === 'note') return `<p class="hint">${esc(f.label)}</p>`;
  if (f.t === 'seg') return `<fieldset class="switch n${f.o!.length}"><legend class="sr">${esc(f.label)}</legend>${f.o!.map(([k, n]) => `<button type="button" class="${k === v ? 'on' : ''}" aria-pressed="${k === v}" data-seg="${f.n}" data-v="${esc(k)}">${esc(n)}</button>`).join('')}</fieldset>`;
  if (f.t === 'check') return `<label class="check"><input type="checkbox" id="${id}" name="${f.n}"${v ? ' checked' : ''}><span>${esc(f.label)}</span></label>`;
  if (f.t === 'days') return `<fieldset class="days"><legend class="label">${esc(f.label)}</legend>${[['1', 'L', 'Lunes'], ['2', 'M', 'Martes'], ['3', 'X', 'Miércoles'], ['4', 'J', 'Jueves'], ['5', 'V', 'Viernes'], ['6', 'S', 'Sábado'], ['0', 'D', 'Domingo']].map(([k, n, full]) => { const on = v.includes(k); return `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${full}" data-day="${f.n}" data-v="${k}">${n}</button>`; }).join('')}</fieldset>`;
  if (f.t === 'file') return `<div class="f"><span class="label">${esc(f.label)}</span><div class="pic">${v ? `<img src="${esc(v)}" alt="Imagen elegida">` : ''}<button type="button" class="mini" data-pic="${f.n}">${v ? 'Cambiar' : 'Elegir'}</button>${v ? `<button type="button" class="mini" data-nopic="${f.n}">Quitar</button>` : ''}</div></div>`;
  const box = f.t === 'select'
    ? `<select ${a}>${f.o!.some(([k]) => k === v) ? '' : `<option value="" selected${f.opt ? '' : ' disabled'}>${f.opt ? 'Ninguno' : 'Elige'}</option>`}${f.opt && f.o!.some(([k]) => k === v) ? '<option value="">Ninguno</option>' : ''}${f.o!.map(([k, n]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`
    : f.t === 'area' ? `<textarea ${a} rows="3" maxlength="1000">${esc(v)}</textarea>`
      : `<input ${a} value="${esc(v)}" ${f.t === 'money' ? 'inputmode="decimal" autocomplete="off" placeholder="0.00"' : f.t === 'number' ? 'inputmode="decimal" autocomplete="off"' : `type="${f.t ?? 'text'}" maxlength="120"${f.max ? ` max="${f.max}"` : ''}`}>`;
  return `<div class="f ${f.n === 'amount' || f.n === 'real' ? 'big' : ''}"><label class="label" for="${id}">${esc(f.label)}${f.opt ? ' <span class="faint">opcional</span>' : ''}</label>${box}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
}

export function sheet(): string {
  const f = ui.form;
  if (!f) return '';
  const list = f.fields(ui.v);
  // a default fills only what has never been set
  for (const x of list) if (ui.v[x.n] === undefined && x.v !== undefined) ui.v[x.n] = x.v;
  return `<div class="veil" data-do="close"></div><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t" tabindex="-1">
    <header><h2 id="sheet-t">${esc(f.title)}</h2>${btn('close', 'Cerrar', '', 'link')}</header>
    <form data-form="sheet" novalidate>${f.fields(ui.v).map(field).join('')}
    ${ui.error ? `<p class="err-msg" role="alert">${esc(ui.error)}</p>` : ''}
    ${f.submit || f.later ? `<button class="go">${esc(f.button ?? 'Guardar')}</button>` : ''}</form>${f.extra?.(ui.v) ?? ''}</section>`;
}
