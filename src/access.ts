/* Sign-in, passwords and bringing existing data into an account. In Spanish,
   like the rest of the app will be. */
import * as C from './cloud.ts';
import * as M from './model.ts';
import * as P from './planner.ts';
import * as H from './habits.ts';
import { btn, cash, esc } from './ui.ts';
import * as store from './store.ts';

type Step = { at: 'wait' | 'signin' | 'forgot' | 'password' | 'bring' } | { at: 'code'; factor: string } | { at: 'done'; count: number; s: M.State } | { at: 'stuck' } | { at: 'consent'; id: string; app: string };
let step: Step = { at: 'wait' }, note = '', busy = false, email = '';
export type Host = { brand: (t: string) => string; draw: () => void; enter: () => void };
let host: Host;

const err = () => (note ? `<p class="err-msg" role="alert">${esc(note)}</p>` : '');
const input = (n: string, label: string, type: string, auto: string) => `<label class="label" for="a-${n}">${label}</label><input id="a-${n}" name="${n}" type="${type}" autocomplete="${auto}" required${type === 'email' ? ` value="${esc(email)}"` : ''}${type === 'text' ? ' inputmode="numeric" maxlength="6"' : ''}>`;
const go = (label: string) => `<button class="go"${busy ? ' disabled' : ''}>${busy ? 'Un momento' : label}</button>`;

export function view(): string {
  const wrap = (title: string, body: string) => `<div class="lock">${host.brand(title)}${body}</div>`;
  const form = (body: string) => `<form class="gate access" data-form="access" novalidate>${body}</form>`;
  switch (step.at) {
    case 'wait': return `<div class="lock welcome">${host.brand('Construye tu vida.')}</div>`;
    case 'signin': return wrap('Acceso privado', form(`${input('email', 'Correo', 'email', 'username')}${input('password', 'Contraseña', 'password', 'current-password')}${err()}${go('Entrar')}${btn('a-forgot', 'Olvidé mi contraseña', '', 'link')}`));
    case 'forgot': return wrap('Recuperar acceso', form(`${input('email', 'Correo', 'email', 'username')}${err()}${go('Enviar enlace')}${btn('a-signin', 'Volver', '', 'link')}`));
    case 'code': return wrap('Segundo factor', form(`${input('code', 'Código de tu autenticador', 'text', 'one-time-code')}${err()}${go('Continuar')}${btn('a-out', 'Usar otra cuenta', '', 'link')}`));
    case 'password': return wrap(`Hola, ${esc(C.me?.name ?? '')}`, form(`<p class="muted">Elige tu contraseña. Solo tú debes conocerla.</p>${input('new', 'Contraseña nueva', 'password', 'new-password')}${input('again', 'Repítela', 'password', 'new-password')}${err()}${go('Guardar contraseña')}`));
    case 'bring': {
      const here = local();
      return wrap('Tus datos', `<div class="gate"><p class="muted">${here ? `En este dispositivo hay ${here.txs.length} movimientos. Se copian a tu espacio personal, que solo tú puedes ver.` : 'Elige tu copia de seguridad para llevarla a tu espacio personal, que solo tú puedes ver.'}</p>
        ${here ? btn('a-here', 'Usar los datos de este dispositivo', '', 'go') : ''}${btn('a-file', 'Elegir una copia de seguridad', '', here ? 'go alt' : 'go')}${err()}${btn('a-out', 'Salir', '', 'link')}</div>`);
    }
    case 'done': { const p = M.position(step.s, M.main(step.s).id); return wrap('Copia verificada', `<div class="gate"><p class="muted">${step.count} registros comprobados uno por uno. Patrimonio: ${cash(p.netWorth)}. Deuda: ${cash(p.debt)}. Movimientos: ${step.s.txs.length}. La copia de este dispositivo sigue aquí.</p>${btn('a-enter', 'Entrar', '', 'go')}</div>`); }
    case 'consent': return wrap('Conectar ChatGPT', `<div class="gate"><p class="muted">Hola, ${esc(C.me?.name ?? '')}. ${esc(step.app)} pide consultar tu espacio personal y lo que tienen en pareja.</p><p class="muted">Solo puede leer. No puede cambiar nada, mover dinero ni ver lo privado de la otra persona. Lo que consulte llega a ChatGPT. Puedes quitar el permiso en Ajustes.</p>${err()}${btn('a-allow', busy ? 'Un momento' : 'Permitir solo lectura', '', 'go')}${btn('a-deny', 'No permitir', '', 'link')}</div>`);
    case 'stuck': return wrap('Construye tu vida.', `<div class="gate">${err()}${btn('a-again', 'Reintentar', '', 'go')}${btn('a-out', 'Salir', '', 'link')}</div>`);
  }
}
function to(s: Step, why = '') { step = s; note = why; busy = false; host.draw(); }
function local(): M.State | null { try { const s = store.load(); return s && !s.example ? P.ready(s) : null; } catch { return null; } }

/** The welcome stays long enough to be read, once per opening. */
let until = 0;
const welcomed = async () => { const left = until - Date.now(); until = 0; if (left > 0) await new Promise((r) => setTimeout(r, left)); };
export async function start(h: Host) { host = h; until = Date.now() + 1600; await C.connect(); await proceed(); }
let link = C.fromLink;
export async function proceed() {
  to({ at: 'wait' });
  try {
    const w = await C.where();
    if (w !== 'in') await welcomed();
    if (w === 'out') return to({ at: 'signin' }, link ? 'Ese enlace ya no sirve. Pide otro.' : '');
    if (typeof w === 'object') return to({ at: 'code', factor: w.factor });
    const me = await C.identify();
    if (link || !me.password_set) await welcomed();
    if (link || !me.password_set) return to({ at: 'password' });
    await C.open();
    // only Randy has earlier data; Sol always begins with an empty space
    if (!C.stateOf('personal')) { if (me.slot === 'randy') return to({ at: 'bring' }); await C.save('personal', M.blank('personal')); }
    await ready();
  } catch (e) { to({ at: 'stuck' }, C.say(e)); }
}
async function ready() {
  if (!C.stateOf('shared')) {
    try { await C.save('shared', M.blank('shared')); } catch { /* the other person started it at the same moment */ }
    await C.open();
  }
  // days marked in the first version of the app, on this phone, join the ones already saved
  const mine = C.stateOf('personal')!, old = C.me!.slot === 'randy' ? store.oldDays() : {};
  const next = P.ready({ ...structuredClone(mine), days: { ...old, ...mine.days } }), moved = H.unify(next, C.stateOf('shared'), C.me!.slot);
  if (moved || Object.keys(old).some((d) => !mine.days[d])) await C.save('personal', next);
  await welcomed();
  if (C.asked && !answered) {
    const r = await C.request(C.asked);
    if ('go' in r) return void location.assign(r.go);
    return to({ at: 'consent', id: C.asked, app: 'ChatGPT' });
  }
  host.enter();
}
let answered = false;
const decide = (yes: boolean) => run(async () => { if (step.at !== 'consent') return; const url = await C.decide(step.id, yes); answered = true; location.assign(url); });
async function bring(s: M.State) {
  if (s.example) throw new Error('Esa copia es del ejemplo, no de tus datos.');
  s.days = { ...store.oldDays(), ...s.days };
  const count = await C.migrate('personal', s);
  to({ at: 'done', count, s: C.stateOf('personal')! });
}
async function run(f: () => Promise<unknown>) {
  if (busy) return;
  busy = true; note = ''; host.draw();
  try { await f(); } catch (e) { note = C.say(e); } finally { if (busy) { busy = false; host.draw(); } }
}
export const actions: Record<string, () => unknown> = {
  'a-forgot': () => to({ at: 'forgot' }), 'a-signin': () => to({ at: 'signin' }), 'a-again': () => proceed(), 'a-allow': () => decide(true), 'a-deny': () => decide(false),
  'a-out': async () => { await C.signOut(); to({ at: 'signin' }); },
  'a-here': () => run(() => bring(local()!)), 'a-enter': () => ready().catch((e) => to({ at: 'stuck' }, C.say(e))),
  'a-file': () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = () => { const f = i.files?.[0]; if (f) void run(async () => {
      let d: any; try { d = JSON.parse(await f.text()); } catch { throw new Error('Ese archivo no se puede leer.'); }
      let s: M.State;
      try { s = d.format === 'freedom-mission' ? M.fromBoard(d, d.challenge?.start <= M.today() ? d.challenge.start : M.today()) : M.check(d); P.ready(s); if (M.main(s).kind !== 'personal') throw 0; } catch { throw new Error('Ese archivo no es una copia válida de Freedom Mission.'); }
      await bring(s);
    }); };
    i.click();
  }
};
export function submit(f: HTMLFormElement) {
  const d = new FormData(f), v = (k: string) => String(d.get(k) ?? ''), at = step;
  email = v('email') || email;
  void run(async () => {
    if (at.at === 'signin') { await C.signIn(v('email').trim(), v('password')); await proceed(); }
    else if (at.at === 'forgot') { await C.forgot(v('email').trim()); to({ at: 'signin' }, 'Si ese correo tiene cuenta, te llegará un enlace.'); }
    else if (at.at === 'code') { await C.code(at.factor, v('code').trim()); await proceed(); }
    else if (at.at === 'password') { if (v('new') !== v('again')) throw new Error('Las contraseñas no coinciden.'); await C.setPassword(v('new')); link = false; history.replaceState(null, '', location.pathname); await proceed(); }
  });
}
export const reset = () => { step = { at: 'wait' }; };
