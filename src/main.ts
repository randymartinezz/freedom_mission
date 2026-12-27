import './styles.css';
import './app.css';
import './glass.css';
import * as V from './vision.js';
import * as M from './model.ts';
import * as F from './forms.ts';
import * as S from './screens.ts';
import * as P from './planner.ts';
import * as PF from './plan-forms.ts';
import * as PS from './plan-screen.ts';
import * as pin from './pin.ts';
import * as store from './store.ts';
import { btn, esc, sheet, ui, type Form } from './ui.ts';
import { example } from './example.ts';
import * as C from './cloud.ts';
import * as A from './access.ts';

const app = document.getElementById('app')!;
const { prefs } = store;
const TABS = ['home', 'money', 'planner', 'wealth', 'vision'] as const;
const PIN_LENGTH = 4;

let s: M.State | null = null;
let gate: 'start' | 'newpin' | 'pin' | 'open' | 'broken' | 'account' = 'start';
let space: C.Space = 'personal';
let first = '', digits = '', note = '', busy = false;
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ---------------------------------------------------------------- changes */

function adopt(next: M.State) {
  s = next;
  if (prefs.scope !== 'all' && !s.entities.some((e) => e.id === prefs.scope)) prefs.scope = s.entities[0].id;
  refresh();
}
function refresh() {
  P.plan(s!);
  F.use(s!); PF.use(s!); PS.use(s!);
  S.use(s!, keep);
}
function keep() {
  if (C.on) return void send();
  if (!store.save(s!) && !s!.example) toast('This browser did not save it. Download a backup now.');
}
const waiting = new Map<C.Space, M.State>();
let sending = false;
/** One save at a time, newest state wins, and a failed one stays queued. */
async function send() {
  if (gate !== 'open') return;
  waiting.set(space, structuredClone(s!));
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
      waiting.delete(w);
      const other = e?.code === 'P0409' || /conflict/.test(String(e?.message));
      try { await C.refresh(); if (w === space) { const now = C.stateOf(space); if (now) { ui.form = null; document.body.style.overflow = ''; adopt(structuredClone(now)); redraw(); } } } catch { unsaved(); }
      toast(other ? 'Hubo un cambio desde otro dispositivo. Ya ves lo más reciente; repite el tuyo.' : C.say(e));
    }
  }
  sending = false;
}
function unsaved() {
  if (!document.querySelector('.unsaved')) document.body.insertAdjacentHTML('beforeend', `<div class="toast unsaved" role="alert">Sin guardar: no hay conexión. ${btn('resend', 'Reintentar', '', 'text')}</div>`);
}
function openSpace(w: C.Space) {
  space = w;
  adopt(structuredClone(C.stateOf(w)!));
  prefs.scope = M.main(s!).id;
}
async function leave() {
  if (waiting.size) { await flush(); if (waiting.size) return; }
  await C.signOut();
  pin.forgetPin(); s = null; prefs.scope = ''; prefs.last = {}; prefs.tab = 'home'; space = 'personal'; store.savePrefs();
  gate = 'account'; A.actions['a-signin']();
}

/** All or nothing: a change that fails halfway leaves no trace. */
function commit(what: string, change: () => void) {
  const before = structuredClone(s!);
  try {
    change();
    s!.log.push({ at: new Date().toISOString(), what });
  } catch (e) {
    adopt(before);
    throw e;
  }
  refresh();
  keep();
}

let timer = 0;
function toast(message: string) {
  document.querySelector('.toast')?.remove();
  clearTimeout(timer);
  document.body.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(message)}</div>`);
  timer = window.setTimeout(() => document.querySelector('.toast')?.remove(), 3600);
}

/* ---------------------------------------------------------------- views */

const brand = (small: string) => `<div class="lock-brand"><h1 class="has-logo">${V.brandMark()}</h1><p>${esc(small)}</p><div class="hair"></div></div>`;
const message = () => (note ? `<p class="err-msg" role="alert">${esc(note)}</p>` : '');

function pinPad(title: string, foot: string) {
  return `<div class="lock">${brand(title)}<div style="width:100%"><div class="dots ${note ? 'err shake' : ''}">${Array.from({ length: PIN_LENGTH }, (_, i) => `<i class="${i < digits.length ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<button class="key" data-key="${k}">${k}</button>`).join('')}<span></span><button class="key" data-key="0">0</button><button class="key ghost" data-key="del" aria-label="Delete">⌫</button></div>
    <div class="lock-foot">${message() || foot}</div></div></div>`;
}
function gateView(): string {
  if (gate === 'account') return A.view();
  if (gate === 'newpin') return pinPad(first ? 'Repeat the PIN' : 'Choose a PIN', s ? btn('open', 'Not now', '', 'link') : '');
  if (gate === 'pin') return pinPad('Build the life.', '');
  if (gate === 'broken') return `<div class="lock">${brand('Build the life.')}<div class="gate"><p class="muted">Your saved data could not be read. It has not been erased.</p>${btn('raw', 'Download it as it is', '', 'go')}${btn('restore', 'Restore a backup', '', 'go alt')}${message()}</div></div>`;
  const old = Object.keys(store.oldDays()).length;
  return `<div class="lock">${brand('Build the life.')}<div class="gate">${old ? `<p class="muted">Your daily record is safe on this device: ${old} ${old === 1 ? 'day' : 'days'}. It joins your data when you choose your file.</p>` : '<p class="muted">Start with your own data file, or look around with invented records.</p>'}
    ${btn('own', 'Use my data file', '', 'go')}${btn('example', 'Explore the example', '', 'go alt')}${btn('restore', 'Restore a backup', '', 'link')}${message()}</div></div>`;
}

const ICONS: Record<string, string> = {
  home: '<path d="M3 11.2 12 4l9 7.2M5.5 10v9.5h13V10" stroke-linecap="round" stroke-linejoin="round"/>',
  money: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" stroke-linecap="round" stroke-linejoin="round"/>',
  planner: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.500 3v4M15.500 3v4M9.500 10v10M4 15h16" stroke-linecap="round"/>',
  wealth: '<path d="M6.2 4h11.6l3.2 5-9 11-9-11zM3 9h18M9 9l3 11M15 9l-3 11" stroke-linejoin="round"/>',
  vision: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8"/>'
};
const nav = () => `<nav class="nav" aria-label="Main">${TABS.map((t) => `<button type="button" class="${prefs.tab === t ? 'on' : ''}" data-tab="${t}"${prefs.tab === t ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${ICONS[t]}</svg><span>${t[0].toUpperCase() + t.slice(1)}</span></button>`).join('')}</nav>
  <button type="button" class="plus" data-do="quick" aria-label="Add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg></button>`;

function screen(): string {
  const t = prefs.tab;
  return t === 'money' ? S.moneyScreen() : t === 'planner' ? PS.planner(S.gear) : t === 'wealth' ? S.wealth() : t === 'vision' ? S.vision() : t === 'settings' ? S.settings(pin.hasPin(), C.on ? { name: C.me!.name, role: C.me!.role } : null) : S.home();
}
const spaces = () => `<div class="space"><div class="switch n2" role="group" aria-label="Espacio">${([['personal', 'Personal'], ['shared', 'En pareja']] as const).map(([k, n]) => `<button type="button" class="${space === k ? 'on' : ''}" aria-pressed="${space === k}" data-do="space" data-id="${k}">${n}</button>`).join('')}</div></div>`;
function render() {
  if (gate !== 'open') { app.className = 'app'; app.innerHTML = gateView(); return; }
  app.className = 'app wide';
  app.innerHTML = `${s!.example ? `<div class="sample">Example data. ${btn('restart', 'Use mine', '', 'text')}</div>` : ''}<main${ui.form ? ' inert' : ''}>${C.on ? spaces() : ''}${screen()}</main>${nav()}<div id="sheet">${sheet()}</div>`;
}
/** Redraws only the sheet, so typing and scrolling are not lost. */
function drawSheet(focus = '') {
  const was = document.querySelector('.sheet'), top = was?.scrollTop ?? 0;
  document.getElementById('sheet')!.innerHTML = sheet();
  document.querySelector('main')?.toggleAttribute('inert', Boolean(ui.form));
  document.body.style.overflow = ui.form ? 'hidden' : '';
  const el = document.querySelector<HTMLElement>('.sheet');
  if (el && was) el.dataset.seen = '1';
  if (el) el.scrollTop = top;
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
function close() {
  ui.form = null;
  drawSheet();
  (ui.back as HTMLElement | null)?.focus?.({ preventScroll: true });
}
function redraw() {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

/* ---------------------------------------------------------------- files */

function pick(done: (data: any) => void | Promise<void>) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    try {
      const file = input.files?.[0];
      if (!file) return;
      let data: unknown;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('That file is not valid JSON'); }
      await done(data);
    } catch (e) { fail(e); }
  };
  input.click();
}
function fail(e: unknown) {
  if (gate === 'open') toast(text(e));
  else { note = text(e); render(); }
}
async function download(name: string, data: string, type: string) {
  const host = (window as any).claude;
  if (host?.use) {
    const d = await host.use('downloads');
    if (!d) throw new Error('Downloads are not available in this preview');
    await d.save({ filename: name, data: new Blob([data], { type }) });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function begin(next: M.State, askPin: boolean) {
  adopt(next);
  prefs.tab = 'home';
  store.savePrefs();
  keep();
  go(askPin && !pin.hasPin() ? 'newpin' : 'open');
}
function go(to: typeof gate, why = '') {
  gate = to; note = why; digits = '';
  if (to !== 'newpin') first = '';
  render();
}
const sure = (title: string, about: string, button: string, act: () => void): Form => ({
  title, button, fields: () => [{ n: 'x', label: about, t: 'note' }], submit: () => { act(); }, what: ''
});

/* ---------------------------------------------------------------- actions */

const me = () => (prefs.scope === 'all' ? s!.entities[0].id : prefs.scope);
const stamp = () => M.today();
const actions: Record<string, (id: string) => unknown> = {
  ...A.actions,
  space: async (w) => { if (w === space) return; await flush(); if (waiting.size) return toast('Primero hay que guardar lo pendiente.'); openSpace(w as C.Space); S.view.find = ''; render(); window.scrollTo(0, 0); },
  resend: () => flush(), leave: () => leave(),
  password: () => open(() => ({ title: 'Cambiar contraseña', button: 'Guardar', fields: () => [{ n: 'new', label: 'Contraseña nueva', t: 'password' }, { n: 'again', label: 'Repítela', t: 'password' }], later: async (v) => { if (v.new !== v.again) throw new Error('Las contraseñas no coinciden.'); await C.setPassword(v.new ?? ''); return 'Contraseña cambiada'; } })),
  factor: async () => { const f = await C.newFactor(); open(() => ({ title: 'Segundo factor', button: 'Activar', fields: () => [{ n: 'x', label: `Agrega esta clave a tu app de autenticación y escribe el código que te dé: ${f.secret}`, t: 'note' }, { n: 'code', label: 'Código', t: 'number' }], extra: () => `<div class="more"><div><a class="mini" href="${esc(f.uri)}">Abrir autenticador</a></div></div>`, later: async (v) => { await C.code(f.id, (v.code ?? '').trim()); return 'Segundo factor activado'; } })); },
  close, open: () => go('open'),
  quick: () => open(() => F.quick(me())),
  'new-account': () => open(() => F.accountForm(me(), 'cash')), 'new-asset': () => open(() => F.accountForm(me(), 'asset')), 'new-debt': () => open(() => F.accountForm(me(), 'debt')),
  account: (id) => open(() => F.accountView(id)), reconcile: (id) => open(() => F.reconcile(id)), revalue: (id) => open(() => F.revalue(id)), 'pay-debt': (id) => open(() => F.payDebt(id)), buy: () => open(() => F.buy(me())),
  'new-in': () => open(() => F.billForm('in', me())), 'new-out': () => open(() => F.billForm('out', me())), bill: (id) => open(() => F.settle(id)), 'move-bill': (id) => open(() => F.moveBill(id)),
  'cancel-bill': (id) => open(() => sure('Cancel it?', 'What was already paid stays in the ledger. The rest stops counting as pending.', 'Cancel it', () => { s!.bills.find((b) => b.id === id)!.cancelled = true; })),
  recurring: (id) => open(() => F.recurring(me(), id)), confirm: (key) => open(() => F.confirmRecurring(key)),
  skip: (key) => { const [id, m] = key.split('|'); commit('Recurring item skipped', () => s!.recurring.find((r) => r.id === id)!.skipped.push(m)); close(); redraw(); },
  budget: () => open(() => F.budget(me())), tx: (id) => open(() => F.txView(id)),
  'plan-income': (o) => open(() => PF.add('income', o as P.Owner)), 'plan-expense': (o) => open(() => PF.add('expense', o as P.Owner)),
  'plan-line': (id) => open(() => PF.line(id)), 'plan-remove': (id) => open(() => PF.remove(id)), 'plan-link': (id) => open(() => PF.link(id)), 'plan-record': (id) => open(() => PF.record(id)), 'plan-confirm': (id) => open(() => PF.confirm(id)),
  'plan-loose': (key) => open(() => PF.loose(key)), 'plan-assign': (key) => open(() => PF.assign(key)), 'plan-targets': () => open(() => PF.targets()), 'plan-bring': () => open(() => PF.bring()),
  'plan-pick': (key) => { const [l, t] = key.split('|'); commit('Movement linked to the plan', () => P.link(s!, P.plan(s!).lines.find((x) => x.id === l)!, PS.pv.month, t)); redraw(); open(() => PF.line(l)); toast('Linked'); },
  'plan-unlink': (id) => { const l = P.plan(s!).proofs.find((x) => x.id === id)!.line; commit('Plan entry unlinked', () => { const p = P.plan(s!); p.proofs = p.proofs.filter((x) => x.id !== id); }); redraw(); open(() => PF.line(l)); },
  'plan-today': () => { PS.pv.month = M.today().slice(0, 7); redraw(); },
  reserve: (id) => open(() => F.reserveForm(id)), 'edit-life': () => open(() => F.lifeForm()), 'edit-business': () => open(() => F.businessForm()), 'new-period': () => open(() => F.periodForm()),
  entity: (id) => open(() => F.entityForm(id)), rate: () => open(() => F.rateForm()), 'new-decision': () => open(() => F.decisionForm(me())),
  'go-settings': () => { prefs.sub.settings = 'entities'; show('settings'); },
  csv: () => download(`freedom-mission-ledger-${stamp()}.csv`, M.csv(s!), 'text/csv'),
  backup: () => download(`freedom-mission-backup-${stamp()}.json`, JSON.stringify(s), 'application/json'),
  raw: () => download('freedom-mission-raw.json', localStorage.getItem(store.KEY) ?? '', 'application/json'),
  restore: () => pick((data) => {
    const next = M.check(data);
    if (next.planner && !P.sound(next.planner)) throw new Error('The plan in this backup is damaged');
    if (gate !== 'open') return begin(next, true);
    open(() => sure('Restore this backup?', `It has ${next.txs.length} movements and replaces everything on this device.`, 'Replace', () => { throw { next }; }));
  }),
  days: () => pick((data) => {
    if (!data?.days || typeof data.days !== 'object') throw new Error('No daily record in that file');
    let n = 0;
    commit('Daily record imported', () => { for (const k in data.days) if (/^\d{4}-\d\d-\d\d$/.test(k) && !s!.days[k]?.saved) { s!.days[k] = data.days[k]; n++; } });
    redraw(); toast(`${n} ${n === 1 ? 'day' : 'days'} imported`);
  }),
  example: () => begin(example(), false),
  own: () => pick((data) => {
    const from = data?.challenge?.start, next = M.fromBoard(data, from && from <= M.today() ? from : M.today());
    next.days = { ...store.oldDays(), ...next.days };
    begin(next, true);
  }),
  pin: () => go('newpin'), lock: () => { pin.lock(); go('pin'); },
  restart: () => open(() => sure(s!.example ? 'Leave the example?' : 'Erase this device?', s!.example ? 'The invented records are removed. Then choose your own data file.' : 'Everything saved here is erased and cannot be recovered without a backup.', s!.example ? 'Continue' : 'Erase', () => { throw { wipe: true }; }))
};

function show(tab: string) {
  prefs.tab = tab;
  S.view.find = '';
  store.savePrefs();
  render();
  window.scrollTo(0, 0);
}

async function press(key: string) {
  if (busy) return;
  if (key === 'del') { digits = digits.slice(0, -1); return render(); }
  if (digits.length >= PIN_LENGTH) return;
  digits += key; note = ''; render();
  if (digits.length < PIN_LENGTH) return;
  const typed = digits;
  busy = true;
  try {
    if (gate === 'newpin') {
      if (!first) { first = typed; return go('newpin'); }
      if (first !== typed) { first = ''; return go('newpin', 'They did not match'); }
      await pin.setPin(typed);
      go('open');
    } else {
      const wait = pin.waitLeft();
      if (wait) return go('pin', `Too many attempts. Wait ${wait} seconds.`);
      if (await pin.tryPin(typed)) go('open'); else go('pin', 'Incorrect');
    }
  } catch { go('open'); toast('This browser cannot save a PIN'); } finally { busy = false; }
}

/* ---------------------------------------------------------------- events */

document.addEventListener('click', (e) => {
  const hit = (e.target as Element).closest<HTMLElement>('[data-key],[data-tab],[data-sub],[data-go],[data-month],[data-plan],[data-seg],[data-std],[data-save],[data-do]');
  if (!hit) return;
  const d = hit.dataset;
  if (d.key) return void press(d.key);
  if (d.std) { V.cycleStandard(d.std); return V.refreshStandard(); }
  if (d.save) { V.toggleSaved(); return V.refreshStandard(); }
  if (d.tab) return show(d.tab);
  if (d.go) { const [t, x] = d.go.split(':'); prefs.sub[t] = x; return show(t); }
  if (d.sub) {
    const [t, x] = d.sub.split(':'), at = document.querySelector('.subs')?.scrollLeft ?? 0;
    prefs.sub[t] = x; S.view.find = ''; store.savePrefs(); render();
    const bar = document.querySelector('.subs');
    if (bar) { bar.scrollLeft = at; bar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    return;
  }
  if (d.plan) { PS.pv.month = M.addMonths(PS.pv.month, Number(d.plan)); return redraw(); }
  if (d.month) { S.view.month = M.addMonths(S.view.month, Number(d.month)); return redraw(); }
  if (d.seg) { ui.v[d.seg] = d.v!; ui.error = ''; return drawSheet(`[data-seg="${d.seg}"][data-v="${d.v}"]`); }
  void Promise.resolve().then(() => actions[d.do!]?.(d.id ?? '')).catch(fail);
});

document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.closest('.sheet') && el.name) { ui.v[el.name] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value; return; }
  if ('find' in el.dataset) {
    S.view.find = el.value;
    const at = el.selectionStart; redraw();
    const f = document.getElementById('find') as HTMLInputElement; f.focus(); f.setSelectionRange(at, at);
  }
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement | HTMLInputElement;
  if ('scope' in el.dataset) { prefs.scope = el.value; store.savePrefs(); redraw(); document.getElementById('scope')?.focus(); return; }
  if ('planMonth' in el.dataset || 'planYear' in el.dataset) {
    PS.pv.month = 'planMonth' in el.dataset ? `${PS.pv.month.slice(0, 4)}-${el.value}` : `${el.value}-${PS.pv.month.slice(5)}`;
    redraw(); document.getElementById(el.id)?.focus(); return;
  }
  // a choice can change which fields apply
  if (el.closest('.sheet') && (el.tagName === 'SELECT' || el.type === 'date')) drawSheet(el.id);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if ((e.target as HTMLFormElement).dataset.form === 'access') return A.submit(e.target as HTMLFormElement);
  const f = ui.form;
  if (f?.later) return void f.later(ui.v).then((said) => { close(); toast(said); }, (x) => { ui.error = C.say(x); drawSheet(); });
  if (!f?.submit) return;
  try {
    commit(f.what ? `${f.what}${ui.v.memo || ui.v.name || ui.v.title ? ': ' + (ui.v.memo || ui.v.name || ui.v.title) : ''}` : f.title, () => f.submit!(ui.v));
    store.savePrefs(); ui.form = null; document.body.style.overflow = ''; redraw();
    if (f.what) toast(f.what);
  } catch (err: any) {
    if (err?.wipe) { ui.form = null; document.body.style.overflow = ''; store.clear(); pin.forgetPin(); s = null; prefs.scope = ''; return go('start'); }
    if (err?.next) { ui.form = null; document.body.style.overflow = ''; adopt(err.next); keep(); render(); return toast('Backup restored'); }
    ui.error = text(err);
    ui.form = make();
    drawSheet();
    document.querySelector('.sheet .err-msg')?.scrollIntoView({ block: 'center' });
  }
});
document.addEventListener('keydown', (e) => {
  if (ui.form && e.key === 'Escape') return close();
  if (ui.form && e.key === 'Tab') {
    const f = [...document.querySelectorAll<HTMLElement>('.sheet button, .sheet input, .sheet select, .sheet textarea, .sheet a')], a = f[0], z = f[f.length - 1];
    if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }
  if (gate !== 'pin' && gate !== 'newpin') return;
  if (/^[0-9]$/.test(e.key)) void press(e.key);
  else if (e.key === 'Backspace') void press('del');
});

// Photos fade in once loaded; a logo that fails shows its name instead.
document.addEventListener('load', (e) => {
  const el = e.target as HTMLElement;
  if (!(el instanceof HTMLImageElement) || !('photo' in el.dataset)) return;
  el.classList.add('in');
  el.parentElement?.querySelector('.ph')?.remove();
}, true);
document.addEventListener('error', (e) => {
  const el = e.target as HTMLElement;
  if (!(el instanceof HTMLImageElement) || !('logo' in el.dataset)) return;
  el.style.display = 'none';
  if (el.nextElementSibling) (el.nextElementSibling as HTMLElement).hidden = false;
}, true);

let away = 0, shown = M.today();
document.addEventListener('visibilitychange', () => {
  if (gate !== 'open') return;
  if (document.hidden) { away = Date.now(); return; }
  if (C.on && !waiting.size && !ui.form) void C.refresh().then(() => { if (!waiting.size && !ui.form && gate === 'open') { adopt(structuredClone(C.stateOf(space)!)); redraw(); } }).catch(() => {});
  if (pin.hasPin() && Date.now() - away > 5 * 60000) { ui.form = null; return void actions.lock(''); }
  if (shown !== M.today()) { shown = M.today(); if (!ui.form) { refresh(); redraw(); } }
});
// Another tab saved: take its version instead of overwriting it.
window.addEventListener('storage', (e) => {
  if (C.on || e.key !== store.KEY || !s) return;
  try { const next = store.load(); if (next) { adopt(next); if (gate === 'open') redraw(); } } catch { /* keep this one */ }
});

window.addEventListener('online', () => void flush());
window.addEventListener('beforeunload', (e) => { if (waiting.size) e.preventDefault(); });

if (C.on) {
  gate = 'account';
  void A.start({ brand, draw: () => { if (gate === 'account') render(); }, enter: () => { gate = 'open'; prefs.tab = 'home'; openSpace('personal'); if (pin.hasPin() && !pin.isOpen()) gate = 'pin'; render(); } }).catch(() => { document.querySelector('.lock')?.insertAdjacentHTML('beforeend', '<p class="err-msg">No se pudo cargar. Recarga la página.</p>'); });
} else try {
  if (prefs.tab === 'crm') prefs.tab = 'planner';
  const saved = store.load();
  if (saved?.planner && !P.sound(saved.planner)) throw new Error('damaged');
  if (saved) { adopt(saved); gate = pin.hasPin() && !pin.isOpen() ? 'pin' : 'open'; }
} catch { gate = 'broken'; }
if (!C.on) render();
