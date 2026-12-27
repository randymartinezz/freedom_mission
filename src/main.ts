import './styles.css';
import './app.css';
import './glass.css';
import * as V from './vision.js';
import * as M from './model.ts';
import * as P from './planner.ts';
import * as H from './habits.ts';
import * as R from './review.ts';
import * as F from './forms.ts';
import * as PF from './plan-forms.ts';
import * as PS from './plan-screen.ts';
import * as HS from './habit-screen.ts';
import * as AS from './aim-screen.ts';
import * as WS from './wish-screen.ts';
import * as W from './wishes.ts';
import * as RS from './review-screen.ts';
import * as S from './screens.ts';
import * as pin from './pin.ts';
import * as face from './face.ts';
import { morph } from './morph.ts';
import { greeting } from './workspace.ts';
import * as store from './store.ts';
import * as C from './cloud.ts';
import * as A from './access.ts';
import { ctx, now, type Space, ours, rich } from './ctx.ts';
import { btn, esc, sheet, ui, type Form, rows } from './ui.ts';
import { example } from './example.ts';

const app = document.getElementById('app')!, { prefs } = store, SPACES: Space[] = ['personal', 'shared'];
const ALL_TABS: [string, string][] = [['home', 'Inicio'], ['money', 'Dinero'], ['planner', 'Planificador'], ['wealth', 'Patrimonio'], ['vision', 'Visión']];
const TABS = () => ALL_TABS.filter(([t]) => t !== 'wealth' || rich());
const PIN_LENGTH = 4;
let lost = false;
let gate: 'start' | 'firstpin' | 'newpin' | 'pin' | 'face' | 'open' | 'broken' | 'account' = 'start';
/** Whether the lock shows the face or the keypad, and how many times the face failed. */
let pad = true, misses = 0, turn = 0;
let first = '', digits = '', note = '', busy = false;
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ---------------------------------------------------------------- changes */

function refresh() {
  if (prefs.scope !== 'all' && !now().entities.some((e) => e.id === prefs.scope)) prefs.scope = M.main(now()).id;
  if (prefs.scope === 'all' && now().entities.length < 2) prefs.scope = M.main(now()).id;
  S.use(keep);
}
function adopt(x: Partial<Record<Space, M.State>>) { for (const w of SPACES) if (x[w]) ctx[w] = P.ready(x[w]!); if (ctx.personal) H.unify(ctx.personal, ctx.shared, ctx.me); refresh(); }
function keep() {
  if (C.on) return void send();
  if (SPACES.map((w) => store.save(w, ctx[w])).includes(false) && !now().example) toast('Este navegador no pudo guardar. Descarga una copia ahora.');
}

const waiting = new Map<Space, M.State>();
let sending = false;
/** One save at a time, newest state wins, and a failed one stays queued. */
async function send() {
  if (gate !== 'open') return;
  // shared first: if it is refused, the private half of the same change is not saved either
  for (const w of ['shared', 'personal'] as Space[]) { waiting.delete(w); waiting.set(w, structuredClone(ctx[w])); }
  await flush();
}
async function flush() {
  if (sending) return;
  sending = true;
  while (waiting.size) {
    const [w, state] = waiting.entries().next().value!;
    try {
      await C.save(w, state);
      if (waiting.get(w) === state) waiting.delete(w);
      document.querySelector('.unsaved')?.remove();
    } catch (e: any) {
      if (/fetch|network|load failed/i.test(String(e?.message))) { unsaved(); break; }
      // refused by the database: show what is really stored
      waiting.clear();
      try { await C.refresh(); shut(); adopt({ personal: structuredClone(C.stateOf('personal')!), shared: structuredClone(C.stateOf('shared')!) }); redraw(); } catch { unsaved(); }
      toast(e?.code === 'P0409' || /conflict/.test(String(e?.message)) ? 'Hubo un cambio desde otro dispositivo. Ya ves lo más reciente; repite el tuyo.' : C.say(e));
    }
  }
  sending = false;
}
function unsaved() {
  if (!document.querySelector('.unsaved')) document.body.insertAdjacentHTML('beforeend', `<div class="toast unsaved" role="alert">Sin guardar: no hay conexión. ${btn('resend', 'Reintentar', '', 'text')}</div>`);
}
/** Picks up what the other person did, never while something is open or unsaved. */
async function pull() {
  if (!C.on || gate !== 'open' || waiting.size || sending || ui.form) return;
  try {
    await C.refresh();
    if (waiting.size || ui.form || gate !== 'open') return;
    adopt({ personal: structuredClone(C.stateOf('personal')!), shared: structuredClone(C.stateOf('shared')!) });
    if (!(document.activeElement instanceof HTMLInputElement)) redraw();
  } catch { /* keep what is on screen */ }
}
async function leave() {
  if (waiting.size) { await flush(); if (waiting.size) return; }
  await C.signOut();
  pin.forgetPin(); Object.assign(prefs, { scope: '', last: {}, tab: 'home', sub: {} }); store.savePrefs();
  ctx.personal = ctx.shared = null as any; ctx.space = 'personal';
  gate = 'account'; A.actions['a-signin']();
}

/** All or nothing, in both workspaces: a change that fails halfway leaves no trace. */
function commit(what: string, change: () => void) {
  const before = { personal: structuredClone(ctx.personal), shared: structuredClone(ctx.shared) };
  try {
    change();
    now().log.push({ at: new Date().toISOString(), what, by: ctx.me });
    refresh();
  } catch (e) { Object.assign(ctx, before); refresh(); throw e; }
  keep();
}

let timer = 0;
function toast(message: string) {
  document.querySelector('.toast:not(.unsaved)')?.remove(); clearTimeout(timer);
  document.body.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(message)}</div>`);
  timer = window.setTimeout(() => document.querySelector('.toast:not(.unsaved)')?.remove(), 3600);
}

/* ---------------------------------------------------------------- views */

const brand = (small: string) => `<div class="lock-brand"><h1 class="has-logo">${V.brandMark()}</h1><p>${esc(small)}</p><div class="hair"></div></div>`;
const message = () => (note ? `<p class="err-msg" role="alert">${esc(note)}</p>` : '');
/** Each key holds a system switch: touching it is the only way an iPhone lets a web app tick. */
const key = (k: number | string) => `<label class="key${k === 'del' ? ' ghost' : ''}" role="button" data-key="${k}"${k === 'del' ? ' aria-label="Borrar"' : ''}><span>${k === 'del' ? '⌫' : k}</span><input type="checkbox" switch tabindex="-1" aria-hidden="true"></label>`;
function pinPad(title: string, foot: string) {
  return `<div class="lock">${brand(title)}<div style="width:100%"><div class="dots ${note ? 'err shake' : ''}">${Array.from({ length: PIN_LENGTH }, (_, i) => `<i class="${i < digits.length ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}<span></span>${key(0)}${key('del')}</div><div class="lock-foot">${message() || foot}</div></div></div>`;
}
const FACE = '<svg class="faceic" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 15v-4a6 6 0 0 1 6-6h4M33 5h4a6 6 0 0 1 6 6v4M43 33v4a6 6 0 0 1-6 6h-4M15 43h-4a6 6 0 0 1-6-6v-4"/><circle cx="24" cy="19" r="6"/><path d="M13.500 35c1.200-5 5.200-7.500 10.500-7.500S33.300 30 34.500 35"/></svg>';
const facePage = (title: string, body: string) => `<div class="lock facelock">${brand(title)}${FACE}<div class="gate">${body}</div></div>`;
/** The lock appears: the face first when there is one, the code otherwise. */
function knock(ask = true) { misses = 0; pad = !face.on(); go('pin'); if (!pad && ask) void look(false); }
async function look(tapped: boolean) {
  const from = Date.now(), mine = ++turn;
  let ok = false;
  try { ok = await face.recognise(); } catch { ok = false; }
  if (mine !== turn || gate !== 'pin' || pad) return;
  if (ok) { pin.pass(); return go('open'); }
  // without a touch, the phone may refuse to even ask: that is not a miss
  if (!tapped && Date.now() - from < 600) return;
  if (++misses >= face.MAX) { pad = true; return go('pin', 'No te reconocimos. Escribe tu código.'); }
  go('pin', 'No te reconocimos. Prueba otra vez.');
}
/** After the code: offered once, on a device that can. */
const inside = () => go(face.able && !face.on() && !face.asked() ? 'face' : 'open');
function gateView(): string {
  if (gate === 'account') return A.view();
  if (gate === 'newpin') return pinPad(first ? 'Repite tu código' : 'Elige tu código nuevo', C.on && !pin.hasPin() ? '' : btn('open', C.on ? 'Cancelar' : 'Ahora no', '', 'link'));
  if (gate === 'firstpin') return pinPad(`Hola, ${C.me?.name ?? ''}. Escribe tu código inicial`, '');
  if (gate === 'pin' && lost) return `<div class="lock">${brand('Olvidé mi código')}<div class="gate"><p class="muted">Entra otra vez con tu correo y tu contraseña. Después usa el código inicial y elige uno nuevo. Tus datos no se borran.</p>${btn('lost-yes', 'Entrar con mi contraseña', '', 'go')}${btn('lost-no', 'Volver', '', 'link')}</div></div>`;
  if (gate === 'pin' && !pad) return facePage('Hola de nuevo', `${btn('face-go', `Abrir con ${face.name()}`, '', 'go')}${message()}${btn('face-code', 'Usar mi código', '', 'link')}`);
  if (gate === 'face') return facePage(`Abre con ${face.name()}`, `<p class="muted">Así no escribes tu código cada vez. Si no te reconoce, siempre podrás usarlo. Tu teléfono hace el reconocimiento; la app nunca recibe datos de tu cara.</p>${btn('face-on', `Activar ${face.name()}`, '', 'go')}${message()}${btn('face-no', 'Ahora no', '', 'link')}`);
  if (gate === 'pin') return pinPad('Escribe tu código', `${face.on() ? btn('face-back', `Usar ${face.name()}`, '', 'link') : ''}${C.on ? btn('lost', 'Olvidé mi código', '', 'link') : ''}`);
  if (gate === 'broken') return `<div class="lock">${brand('Construye tu vida.')}<div class="gate"><p class="muted">No se pudieron leer tus datos guardados. No se han borrado.</p>${btn('raw', 'Descargarlos como están', '', 'go')}${btn('restore', 'Restaurar una copia', '', 'go alt')}${message()}</div></div>`;
  const old = Object.keys(store.oldDays()).length;
  return `<div class="lock">${brand('Construye tu vida.')}<div class="gate"><p class="muted">${old ? `Tu registro diario sigue en este dispositivo: ${old} ${old === 1 ? 'día' : 'días'}. Se une a tus datos cuando elijas tu archivo.` : 'Empieza con tu archivo de datos o mira la app con registros inventados.'}</p>${btn('example', 'Ver el ejemplo', '', 'go')}${btn('own', 'Usar mi archivo de datos', '', 'go alt')}${btn('restore', 'Restaurar una copia', '', 'link')}${message()}</div></div>`;
}
const ICONS: Record<string, string> = {
  home: '<path d="M3 11.2 12 4l9 7.2M5.5 10v9.5h13V10" stroke-linecap="round" stroke-linejoin="round"/>', money: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" stroke-linecap="round" stroke-linejoin="round"/>',
  planner: '<path d="M12 3v18M16.800 7.200C16 5.800 14.300 5 12.200 5 9.400 5 7.300 6.300 7.300 8.500c0 5 9.700 2.200 9.700 7 0 2.200-2.200 3.500-5 3.500-2.300 0-4.200-.9-5-2.500" stroke-linecap="round" stroke-linejoin="round"/>', wealth: '<path d="M6.2 4h11.6l3.2 5-9 11-9-11zM3 9h18M9 9l3 11M15 9l-3 11" stroke-linejoin="round"/>',
  vision: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8"/>'
};
const nav = () => `<nav class="nav" aria-label="Principal">${TABS().map(([t, n]) => `<button type="button" class="${prefs.tab === t ? 'on' : ''}" data-tab="${t}"${prefs.tab === t ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${ICONS[t]}</svg><span>${n}</span></button>`).join('')}</nav>`;
function screen(): string {
  const t = prefs.tab;
  return t === 'money' ? S.moneyScreen() : t === 'planner' ? PS.planner(S.top('Planificador')) : t === 'wealth' ? S.wealth() : t === 'vision' ? S.vision() : t === 'settings' ? S.settings(pin.hasPin(), C.on ? C.me : null) : S.home();
}
/** Boxes are windows onto one scene that lies still behind the page: each shows its own part. */
function windows() {
  const w = Math.max(innerWidth, Math.round(Math.max(innerHeight, 700) * 0.5628)), tile = w * 2 * (1002 / 564);
  const l = [...app.querySelectorAll<HTMLElement>('.card, .goal, .wish, .pin, .key')].map((e) => [e, e.getBoundingClientRect()] as const), x0 = (innerWidth - w) / 2;
  for (const [e, r] of l) { const set = (k: string, v: number) => { const t = `${Math.round(v)}px`; if (e.style.getPropertyValue(k) !== t) e.style.setProperty(k, t); }; set('--gw', w); set('--gx', x0 - r.left); set('--gy', -((r.top + scrollY) % tile)); }
}
new ResizeObserver(() => windows()).observe(app);
function render() {
  if (gate !== 'open') { app.className = 'app'; morph(app, gateView()); return windows(); }
  app.className = 'app wide';
  morph(app, `${now().example ? `<div class="sample">Datos inventados. ${btn('restart', 'Salir', '', 'text')}</div>` : ''}<main${ui.form ? ' inert' : ''}>${screen()}</main>${nav()}<div id="sheet">${sheet()}</div>`);
  windows();
}
function redraw() { const y = window.scrollY; render(); window.scrollTo(0, y); }
/** Redraws only the sheet, so typing and scrolling are not lost. */
function drawSheet(focus = '') {
  const was = document.querySelector('.sheet'), at = was?.scrollTop ?? 0;
  morph(document.getElementById('sheet')!, sheet());
  document.querySelector('main')?.toggleAttribute('inert', Boolean(ui.form));
  document.body.style.overflow = ui.form ? 'hidden' : '';
  const el = document.querySelector<HTMLElement>('.sheet');
  if (el && was) el.dataset.seen = '1';
  if (el) el.scrollTop = at;
  if (focus) (document.getElementById(focus) ?? document.querySelector<HTMLElement>(focus))?.focus({ preventScroll: true });
}
// Kept as a recipe: after a failed save the workspace is a fresh copy, so the
// form is built again on it with what was typed.
let make: () => Form;
function open(recipe: () => Form) {
  make = recipe;
  const form = make();
  if (!ui.form) ui.back = document.activeElement;
  Object.assign(ui, { form, v: { ...form.values }, error: '' });
  drawSheet();
  document.querySelector('.sheet')!.scrollTop = 0;
  document.querySelector<HTMLElement>('.sheet .big input, .sheet')?.focus({ preventScroll: true });
}
const shut = () => { ui.form = null; document.body.style.overflow = ''; };
function close() { ui.form = null; drawSheet(); (ui.back as HTMLElement | null)?.focus?.({ preventScroll: true }); }

/* ---------------------------------------------------------------- files */

function choose(accept: string, done: (f: File) => void | Promise<void>) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = accept;
  i.onchange = async () => { try { if (i.files?.[0]) await done(i.files[0]); } catch (e) { fail(e); } };
  i.click();
}
const pick = (done: (data: any) => void) => choose('.json,application/json', async (f) => { let d: unknown; try { d = JSON.parse(await f.text()); } catch { throw new Error('Ese archivo no se puede leer'); } done(d); });
function fail(e: unknown) { if (gate === 'open') toast(C.say(e)); else { note = text(e); render(); } }
async function download(name: string, data: string, type: string) {
  const host = (window as any).claude;
  if (host?.use) {
    const d = await host.use('downloads');
    if (!d) throw new Error('Las descargas no están disponibles en esta vista previa');
    await d.save({ filename: name, data: new Blob([data], { type }) });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const file = (x: string, ext: string) => `freedom-mission-${x}-${ctx.space === 'shared' ? 'en-pareja' : 'personal'}-${M.today()}.${ext}`;
function print(m: string) {
  if ((window as any).claude?.use) throw new Error('El PDF funciona en la app publicada, no en esta vista previa');
  document.getElementById('paper')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<article id="paper">${RS.paper(m)}</article>`);
  const title = document.title; document.title = file('informe-' + m, 'pdf').replace('.pdf', '');
  window.print();
  document.title = title;
}
function begin(x: { personal: M.State; shared: M.State }, askPin: boolean) {
  Object.assign(ctx, { space: 'personal', me: 'randy' }); prefs.tab = 'home'; adopt(x); store.savePrefs(); keep();
  go(askPin && !pin.hasPin() ? 'newpin' : 'open');
}
function go(to: typeof gate, why = '') { gate = to; lost = false; note = why; digits = ''; if (to !== 'newpin') first = ''; render(); }
const sure = (title: string, about: string, button: string, act: () => void): Form => ({ title, button, values: {}, fields: () => [{ n: 'x', label: about, t: 'note' }], submit: () => { act(); }, what: '' });

/* ---------------------------------------------------------------- actions */

const main = () => (prefs.scope === 'all' ? M.main(now()).id : prefs.scope);
const later = (title: string, button: string, form: Omit<Form, 'title' | 'button'>) => open(() => ({ title, button, ...form }));
const ASKED: Record<string, string> = { get_financial_overview: 'Resumen financiero', get_income_by_source: 'Ingresos por fuente', get_expense_breakdown: 'Gastos por categoría', get_budget_performance: 'Presupuesto', get_cash_flow_forecast: 'Proyección de efectivo', get_liquidity_status: 'Liquidez', get_net_worth_history: 'Historial de patrimonio', get_outstanding_obligations: 'Obligaciones', get_accounts_receivable: 'Por cobrar', get_financial_goals: 'Metas de dinero', get_vision_goals: 'Tablero de visión', get_habit_performance: 'Hábitos personales', get_shared_habit_performance: 'Hábitos en pareja', get_weekly_review_data: 'Revisión semanal', get_monthly_review_data: 'Revisión mensual' };
const actions: Record<string, (id: string) => unknown> = {
  ...A.actions, close, open: () => go('open'),
  space: (w) => { if (w === ctx.space) return; ctx.space = w as Space; prefs.scope = M.main(now()).id; S.view.find = ''; HS.hv.habit = HS.hv.pick = ''; HS.hv.day = M.today(); refresh(); render(); window.scrollTo(0, 0); },
  assistant: async () => {
    const on = await C.connected(), l = on ? await C.visits() : [];
    open(() => ({ title: 'ChatGPT', button: 'Quitar permiso', fields: () => [{ n: 'x', label: on ? 'Tiene permiso para leer tu espacio personal y lo que tienen en pareja. No puede cambiar nada.' : 'No está conectado. La conexión se inicia desde ChatGPT y aquí decides si la permites.', t: 'note' }],
      ...(on ? { later: async () => { await C.revoke(); return 'Permiso quitado'; }, extra: () => `<div class="more"><span class="label">Últimas consultas</span>${rows(l.filter((v) => v.tool !== 'hello').map((v) => ({ title: ASKED[v.tool] ?? v.tool, sub: new Date(v.at).toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short', timeZone: M.zone() }) })), 'Todavía ninguna.')}</div>` } : {}) }));
  },
  'map-open': (d) => { HS.hv.day = d; redraw(); window.scrollTo(0, 0); }, 'rest-fold': () => { HS.hv.rest = !HS.hv.rest; redraw(); }, 'day-now': () => { HS.hv.day = M.today(); redraw(); },
  resend: () => flush(), leave: () => leave(),
  password: () => later('Cambiar contraseña', 'Guardar', { fields: () => [{ n: 'new', label: 'Contraseña nueva', t: 'password' }, { n: 'again', label: 'Repítela', t: 'password' }], later: async (v) => { if (v.new !== v.again) throw new Error('Las contraseñas no coinciden.'); await C.setPassword(v.new ?? ''); return 'Contraseña cambiada'; } }),
  factor: async () => { const f = await C.newFactor(); later('Segundo factor', 'Activar', { fields: () => [{ n: 'x', label: `Agrega esta clave a tu app de autenticación y escribe el código que te dé: ${f.secret}`, t: 'note' }, { n: 'code', label: 'Código', t: 'number' }], extra: () => `<div class="more"><div><a class="mini" href="${esc(f.uri)}">Abrir autenticador</a></div></div>`, later: async (v) => { await C.code(f.id, (v.code ?? '').trim()); return 'Segundo factor activado'; } }); },
  quick: (dir) => open(() => F.quick(main(), dir || 'out')), 'plan-add': (k) => open(() => PF.add(k as 'income' | 'expense')),
  'new-account': () => open(() => F.accountForm(main(), 'cash')), 'new-asset': () => open(() => F.accountForm(main(), 'asset')), 'new-debt': () => open(() => F.accountForm(main(), 'debt')),
  account: (id) => open(() => F.accountView(id)), reconcile: (id) => open(() => F.reconcile(id)), revalue: (id) => open(() => F.revalue(id)), 'pay-debt': (id) => open(() => F.payDebt(id)), buy: () => open(() => F.buy(main())),
  'new-in': () => open(() => F.billForm('in', main())), 'new-out': () => open(() => F.billForm('out', main())), bill: (id) => open(() => F.settle(id)), 'move-bill': (id) => open(() => F.moveBill(id)),
  'cancel-bill': (id) => open(() => sure('¿Cancelarlo?', 'Lo que ya se pagó sigue en los movimientos. El resto deja de estar pendiente.', 'Cancelar pendiente', () => { now().bills.find((b) => b.id === id)!.cancelled = true; })),
  recurring: (id) => open(() => F.recurring(main(), id)), confirm: (key) => open(() => F.confirmRecurring(key)),
  skip: (key) => { const [id, m] = key.split('|'); commit('Recurrente omitido', () => now().recurring.find((r) => r.id === id)!.skipped.push(m)); close(); redraw(); },
  budget: () => open(() => F.budget(main())), tx: (id) => open(() => F.txView(id)),
  'plan-fold': (k) => { const n = 'fold-' + k; prefs.sub[n] = prefs.sub[n] === '1' ? '' : '1'; store.savePrefs(); redraw(); document.querySelector<HTMLElement>(`[data-do="plan-fold"][data-id="${k}"]`)?.focus({ preventScroll: true }); }, 'plan-line': (id) => open(() => PF.line(id)), 'plan-remove': (id) => open(() => PF.remove(id)), 'plan-link': (id) => open(() => PF.link(id)), 'plan-record': (id) => open(() => PF.record(id)), 'plan-share': (id) => open(() => PF.share(id)),
  'plan-loose': (k) => open(() => PF.loose(k as 'income')), 'plan-assign': (k) => open(() => PF.assign(k)), 'plan-targets': () => open(() => PF.targets()), 'plan-bring': () => open(() => PF.bring()),
  'plan-pick': (key) => { const [l, t] = key.split('|'); commit('Movimiento vinculado al plan', () => P.link(now(), P.plan(now()).lines.find((x) => x.id === l)!, PS.pv.month, t)); redraw(); open(() => PF.line(l)); toast('Vinculado'); },
  'plan-unlink': (id) => { const l = P.plan(now()).proofs.find((x) => x.id === id)!.line; commit('Movimiento desvinculado', () => { const p = P.plan(now()); p.proofs = p.proofs.filter((x) => x.id !== id); }); redraw(); open(() => PF.line(l)); },
  'plan-today': () => { PS.pv.month = M.today().slice(0, 7); redraw(); },
  'new-habit': () => open(() => HS.habitForm()), habit: (id) => open(() => ({ ...HS.habitForm(id), space: HS.owner(id) })),
  mark: (key) => { const [id, d] = key.split('|'), w = ctx[HS.owner(id)], h = w.habits!.find((x) => x.id === id)!, was = structuredClone(w.marks!); try { H.toggle(w, h, d, ctx.me); } catch (e) { w.marks = was; throw e; } keep(); redraw(); },
  archive: (id) => {
    const was = ctx.space; ctx.space = HS.owner(id);
    try { commit('Hábito archivado o reactivado', () => { const h = now().habits!.find((x) => x.id === id)!; if (h.archived) { delete h.archived; h.days[M.today()] = h.days[Object.keys(h.days).sort().pop()!]; } else h.archived = M.today(); }); } finally { ctx.space = was; refresh(); }
    close(); redraw();
  },
  remind: (id) => { const h = HS.st().habits!.find((x) => x.id === id)!, r = ctx.personal.reminders!.find((x) => x.id === id)!; return download(`${h.id}.ics`, H.calendarFile(h, r.time), 'text/calendar'); },
  'new-aim': () => open(() => AS.aimForm()), aim: (id) => open(() => AS.aimView(id)), 'edit-aim': (id) => open(() => AS.aimForm(id)), 'drop-aim': (id) => open(() => sure('¿Eliminar esta meta?', 'Se quita del tablero junto con su historial.', 'Eliminar', () => { now().aims = now().aims!.filter((a) => a.id !== id); })),
  'new-wish': (c) => open(() => WS.form('', { category: c, collection: undefined })), 'new-plan': () => open(() => WS.form('', { year: String(Number(M.today().slice(0, 4)) + 1), status: 'Planificado', priority: Math.max(0, ...now().wishes!.map((w) => w.priority ?? 0)) + 1 })), wish: (id) => open(() => WS.view(id)), 'edit-wish': (id) => open(() => WS.form(id)), 'wish-fund': (id) => open(() => WS.fundForm(id)), 'wish-got': (id) => open(() => WS.gotForm(id)),
  'wish-pic': (id) => choose('image/*', async (f) => { const image = await AS.shrink(f); commit('Imagen guardada', () => { WS.find(id).image = image; }); redraw(); toast('Imagen guardada'); }), 'wish-nopic': (id) => { commit('Imagen quitada', () => { delete WS.find(id).image; }); redraw(); toast('Imagen quitada'); },
  'drop-wish': (id) => open(() => sure('¿Eliminarla?', 'Se quita de tus adquisiciones y se libera el dinero apartado. Tus activos y movimientos no cambian.', 'Eliminar', () => W.remove(now(), WS.find(id)))),
  reserve: (id) => open(() => F.reserveForm(id)), 'goal-view': (id) => open(() => S.goalView(id)), 'life-view': (i) => open(() => S.lifeView(i)), 'edit-life': () => open(() => F.lifeForm()), 'edit-business': () => open(() => F.businessForm()), 'new-period': () => open(() => ({ ...F.periodForm(), space: 'personal' })),
  entity: (id) => open(() => F.entityForm(id)), rate: () => open(() => F.rateForm()), 'new-decision': () => open(() => F.decisionForm(main())), 'go-entities': () => { prefs.sub.settings = 'more'; show('settings'); },
  'close-month': (m) => { commit(`Mes cerrado: ${m}`, () => R.close(now(), m, ctx.me)); redraw(); toast('Mes cerrado'); }, 'fix-close': (m) => open(() => RS.fixForm(m)), print: (m) => print(m),
  'csv-month': (m) => download(file('mes-' + m, 'csv'), RS.csvMonth(m), 'text/csv'), csv: () => download(file('movimientos', 'csv'), M.csv(now()), 'text/csv'), backup: () => download(file('copia', 'json'), JSON.stringify(now()), 'application/json'),
  raw: () => download('freedom-mission-original.json', localStorage.getItem(store.KEYS.personal) ?? '', 'application/json'),
  restore: () => pick((data) => { const next = P.ready(M.check(data)); if (gate !== 'open') { if (M.main(next).kind !== 'personal') throw new Error('Esa copia es del espacio en pareja'); return begin({ personal: next, shared: M.blank('shared') }, true); } if (M.main(next).kind !== M.main(now()).kind) throw new Error('Esa copia es del otro espacio'); open(() => sure('¿Restaurar esta copia?', `Tiene ${next.txs.length} movimientos y reemplaza todo este espacio.`, 'Reemplazar', () => { throw { next }; })); }),
  example: () => begin(example(), false),
  own: () => pick((data) => { const from = data?.challenge?.start, next = M.fromBoard(data, from && from <= M.today() ? from : M.today()); next.days = { ...store.oldDays(), ...next.days }; begin({ personal: next, shared: M.blank('shared') }, true); }),
  lost: () => { lost = true; render(); }, 'lost-no': () => go('pin'), 'lost-yes': () => leave(),
  pin: () => go('newpin'), lock: () => { pin.lock(); knock(false); },
  'face-go': () => look(true), 'face-code': () => { face.stop(); pad = true; go('pin'); }, 'face-back': () => { misses = 0; pad = false; go('pin'); return look(true); }, 'face-no': () => { face.answered(); go('open'); },
  'face-on': async () => { let ok = false; try { ok = await face.enable(C.me?.name ?? 'Freedom Mission'); } catch { ok = false; } if (gate !== 'face') return; if (!ok) return go('face', 'No se activó. Prueba otra vez.'); face.answered(); go('open'); toast(`${face.name()} activado`); },
  face: () => { if (face.on()) { face.off(); redraw(); toast(`${face.name()} desactivado`); } else go('face'); },
  restart: () => open(() => sure(now().example ? '¿Salir del ejemplo?' : '¿Borrar este dispositivo?', now().example ? 'Se quitan los registros inventados.' : 'Se borra todo lo guardado aquí. Sin una copia no se puede recuperar.', now().example ? 'Salir' : 'Borrar', () => { throw { wipe: true }; }))
};
function show(tab: string) {
  if (tab === 'wealth') { if (!rich()) tab = 'home'; else if (ours()) { ctx.space = 'personal'; prefs.scope = M.main(ctx.personal).id; refresh(); } }
  prefs.tab = tab; S.view.find = ''; store.savePrefs(); render(); window.scrollTo(0, 0); }

async function press(key: string) {
  if (busy) return;
  if (key === 'del') { digits = digits.slice(0, -1); return render(); }
  if (digits.length >= PIN_LENGTH) return;
  digits += key; note = ''; render();
  if (digits.length < PIN_LENGTH) return;
  const typed = digits;
  busy = true;
  try {
    if (gate === 'firstpin') return typed === pin.FIRST ? go('newpin') : go('firstpin', 'Ese no es el código inicial');
    if (gate === 'newpin') {
      if (C.on && typed === pin.FIRST) { first = ''; return go('newpin', 'Elige uno distinto al inicial'); }
      if (!first) { first = typed; return go('newpin'); }
      if (first !== typed) { first = ''; return go('newpin', 'No coinciden'); }
      await pin.setPin(typed); if (C.on) pin.claim(C.me!.slot); inside();
    } else {
      const wait = pin.waitLeft();
      if (wait) return go('pin', `Demasiados intentos. Espera ${wait} segundos.`);
      if (await pin.tryPin(typed)) inside(); else go('pin', 'Código incorrecto');
    }
  } catch { if (gate === 'pin') go('pin', 'No se pudo comprobar. Recarga la página.'); else { go('open'); toast('Este navegador no puede guardar un código'); } } finally { busy = false; }
}

/* ---------------------------------------------------------------- events */

document.addEventListener('click', (e) => {
  const hit = (e.target as Element).closest<HTMLElement>('[data-key],[data-tab],[data-sub],[data-go],[data-month],[data-plan],[data-track],[data-review],[data-day-open],[data-day-go],[data-seg],[data-day],[data-pic],[data-nopic],[data-do]');
  if (!hit) return;
  const d = hit.dataset;
  if (d.key) { if (e.target instanceof HTMLInputElement) return; navigator.vibrate?.(10); return void press(d.key); }
  if (d.tab) return show(d.tab);
  if (d.go) { const [t, x] = d.go.split(':'); prefs.sub[t] = x; return show(t); }
  if (d.sub) {
    const [t, x] = d.sub.split(':'), at = document.querySelector('.subs')?.scrollLeft ?? 0;
    prefs.sub[t] = x; S.view.find = ''; store.savePrefs(); redraw();
    const bar = document.querySelector('.subs');
    if (bar) { bar.scrollLeft = at; bar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    return;
  }
  if (d.plan) { PS.pv.month = M.addMonths(PS.pv.month, Number(d.plan)); return redraw(); }
  if (d.review) { RS.rv.month = M.addMonths(RS.rv.month, Number(d.review)); return redraw(); }
  if (d.track) { const [k, n] = d.track.split(':'); if (k === 'month') HS.hv.month = M.addMonths(HS.hv.month, Number(n)); else { const x = M.addDays(HS.hv.day, Number(n) * (k === 'week' ? 7 : 1)); HS.hv.day = x > M.today() ? M.today() : x; } return redraw(); }
  if (d.dayOpen) { HS.hv.pick = HS.hv.pick === d.dayOpen ? '' : d.dayOpen; return redraw(); }
  if (d.dayGo) { HS.hv.day = d.dayGo; redraw(); window.scrollTo(0, 0); return; }
  if (d.month) { S.view.month = M.addMonths(S.view.month, Number(d.month)); return redraw(); }
  if (d.seg) { ui.v[d.seg] = d.v!; ui.error = ''; return drawSheet(`[data-seg="${d.seg}"][data-v="${d.v}"]`); }
  if (d.day) { const v = ui.v[d.day] ?? ''; ui.v[d.day] = v.includes(d.v!) ? v.replace(d.v!, '') : v + d.v; return drawSheet(`[data-day="${d.day}"][data-v="${d.v}"]`); }
  if (d.pic) return choose('image/*', async (f) => { try { ui.v[d.pic!] = await AS.shrink(f); ui.error = ''; } catch (x) { ui.error = text(x); } drawSheet(); });
  if (d.nopic) { ui.v[d.nopic] = ''; return drawSheet(); }
  void Promise.resolve().then(() => actions[d.do!]?.(d.id ?? '')).catch(fail);
});
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.closest('.sheet') && el.name) { ui.v[el.name] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value; return; }
  if ('find' in el.dataset) { S.view.find = el.value; const at = el.selectionStart; redraw(); const f = document.getElementById('find') as HTMLInputElement; f.focus(); f.setSelectionRange(at, at); }
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement | HTMLInputElement, back = () => { redraw(); document.getElementById(el.id)?.focus(); };
  if ('space' in el.dataset) { void actions.space(el.value); return document.getElementById('ws')?.focus({ preventScroll: true }); }
  if ('scope' in el.dataset) { prefs.scope = el.value; store.savePrefs(); return back(); }
  if ('habitPick' in el.dataset) { HS.hv.habit = el.value; return back(); }
  if ('planPick' in el.dataset) { PS.pv.month = el.value; return back(); }
  // a choice can change which fields apply
  if (el.closest('.sheet') && (el.tagName === 'SELECT' || el.type === 'date' || el.type === 'checkbox')) drawSheet(el.id);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if ((e.target as HTMLFormElement).dataset.form === 'access') return A.submit(e.target as HTMLFormElement);
  const f = ui.form;
  if (f?.later) return void f.later(ui.v).then((said) => { close(); toast(said); }, (x) => { ui.error = C.say(x); drawSheet(); });
  if (!f?.submit) return;
  const run = () => commit(f.what ? `${f.what}${ui.v.memo || ui.v.name || ui.v.title ? ': ' + (ui.v.memo || ui.v.name || ui.v.title) : ''}` : f.title, () => f.submit!(ui.v));
  try {
    if (f.space && f.space !== ctx.space) { const was = ctx.space; ctx.space = f.space; try { run(); } finally { ctx.space = was; refresh(); } } else run();
    store.savePrefs(); shut(); redraw();
    if (f.what) toast(f.what);
  } catch (err: any) {
    if (err?.wipe) { shut(); store.clear(); pin.forgetPin(); prefs.scope = ''; return go('start'); }
    if (err?.next) { shut(); adopt({ [ctx.space]: err.next }); keep(); render(); return toast('Copia restaurada'); }
    ui.error = text(err); ui.form = make(); drawSheet();
    document.querySelector('.sheet .err-msg')?.scrollIntoView({ block: 'center' });
  }
});
document.addEventListener('keydown', (e) => {
  if (ui.form && e.key === 'Escape') return close();
  if (ui.form && e.key === 'Tab') {
    const f = [...document.querySelectorAll<HTMLElement>('.sheet button, .sheet input, .sheet select, .sheet textarea, .sheet a')], a = f[0], z = f[f.length - 1];
    if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }
  if ((gate !== 'pin' || !pad) && gate !== 'newpin' && gate !== 'firstpin') return;
  if (/^[0-9]$/.test(e.key)) void press(e.key); else if (e.key === 'Backspace') void press('del');
});

// Photos fade in once loaded; a logo that fails shows its name instead.
document.addEventListener('load', (e) => { const el = e.target as HTMLElement; if (!(el instanceof HTMLImageElement) || !('photo' in el.dataset)) return; el.classList.add('in'); el.parentElement?.querySelector('.ph')?.remove(); }, true);
document.addEventListener('error', (e) => { const el = e.target as HTMLElement; if (!(el instanceof HTMLImageElement) || !('logo' in el.dataset)) return; el.style.display = 'none'; if (el.nextElementSibling) (el.nextElementSibling as HTMLElement).hidden = false; }, true);

let away = 0, shown = M.today(), hello = '';
/** The greeting follows the clock while Home stays open. */
function greet() { const g = greeting(); if (g !== hello) { hello = g; if (gate === 'open' && prefs.tab === 'home' && !ui.form) redraw(); } }
function newDay() { if (shown === M.today() || ui.form || gate !== 'open') return; shown = HS.hv.day = M.today(); HS.hv.month = shown.slice(0, 7); refresh(); redraw(); }
document.addEventListener('visibilitychange', () => {
  if (gate !== 'open') return;
  if (document.hidden) { away = Date.now(); return; }
  if (pin.hasPin() && Date.now() - away > 60000) { shut(); pin.lock(); return knock(); }
  newDay(); greet(); void pull();
});
setInterval(() => { if (!document.hidden) { newDay(); greet(); void pull(); } }, 60000);
// Another tab saved: take its version instead of overwriting it.
window.addEventListener('storage', (e) => {
  const w = SPACES.find((x) => store.KEYS[x] === e.key);
  if (C.on || !w || !ctx.personal) return;
  try { const next = store.load(w); if (next) { adopt({ [w]: next }); if (gate === 'open' && !ui.form) redraw(); } } catch { /* keep this one */ }
});
// an app has no text to copy; fields keep their own handles
document.addEventListener('selectstart', (e) => { if (!(e.target as Element).closest?.('input, textarea')) e.preventDefault(); });
document.addEventListener('contextmenu', (e) => { if (!(e.target as Element).closest?.('input, textarea, a')) e.preventDefault(); });
// Safari ignores the page's own setting for a pinch
for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, (e) => e.preventDefault(), { passive: false });
window.addEventListener('online', () => void flush());
window.addEventListener('beforeunload', (e) => { if (waiting.size) e.preventDefault(); });

const checked = face.check();
if (C.on) {
  gate = 'account';
  void A.start({ brand, draw: () => { if (gate === 'account') render(); }, enter: () => {
    ctx.me = C.me!.slot; ctx.space = 'personal'; if (C.me!.timezone) M.setZone(C.me!.timezone); prefs.tab = 'home'; gate = 'open';
    adopt({ personal: structuredClone(C.stateOf('personal')!), shared: structuredClone(C.stateOf('shared')!) }); prefs.scope = M.main(ctx.personal).id; refresh();
    // the session stays open; what is asked every time is this person's code
    if (pin.owner() !== C.me!.slot) pin.forgetPin();
    gate = !pin.hasPin() ? 'firstpin' : pin.isOpen() ? 'open' : 'pin'; digits = ''; first = ''; lost = false; note = '';
    void navigator.storage?.persist?.();
    if (gate === 'pin') knock(); else render();
  } }).catch(() => { document.querySelector('.lock')?.insertAdjacentHTML('beforeend', '<p class="err-msg">No se pudo cargar. Recarga la página.</p>'); });
} else {
  if (!TABS().some(([t]) => t === prefs.tab) && prefs.tab !== 'settings') prefs.tab = 'home';
  try {
    const saved = store.load();
    if (saved) { adopt({ personal: saved, shared: store.load('shared') ?? M.blank('shared') }); gate = pin.hasPin() && !pin.isOpen() ? 'pin' : 'open'; }
  } catch { gate = 'broken'; }
  render();
  if (gate === 'pin') void checked.then(() => { if (gate === 'pin' && !digits) knock(); });
}
