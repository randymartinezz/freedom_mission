/* Accounts and the shared database. Used only when the site is built with a
   Supabase address; without it the app keeps working on this device alone. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { State } from './model.ts';
import * as R from './records.ts';

const url: string = import.meta.env.VITE_SUPABASE_URL ?? '', key: string = import.meta.env.VITE_SUPABASE_KEY ?? '';
export const on = Boolean(url && key);
export type Space = 'personal' | 'shared';
export type Person = { user_id: string; slot: 'randy' | 'sol'; name: string; role: 'admin' | 'standard'; password_set: boolean; timezone?: string };

/** An emailed link signs in through the address; it must end in choosing a password. */
export const fromLink = /type=(invite|recovery)/.test(location.hash);
let sb: SupabaseClient;
export async function connect() {
  const { createClient } = await import('@supabase/supabase-js');
  sb = createClient(url, key);
  return sb;
}
const SAY: [RegExp, string][] = [
  [/invalid login/i, 'El correo o la contraseña no coinciden.'], [/registration is closed/i, 'Esta app es privada. No admite cuentas nuevas.'],
  [/password should|weak/i, 'Usa una contraseña más larga y difícil de adivinar.'], [/different from the old/i, 'Usa una contraseña distinta a la anterior.'],
  [/invalid totp|invalid.*code/i, 'Ese código no es válido. Prueba con el siguiente.'], [/rate limit|too many|security purposes/i, 'Demasiados intentos. Espera un momento.'],
  [/failed to fetch|network|load failed/i, 'No hay conexión.'], [/expired|jwt/i, 'Tu sesión terminó. Entra otra vez.'], [/not allowed|42501/i, 'No tienes acceso a este espacio.']
];
export const say = (e: any): string => { const m = String(e?.message ?? e); return SAY.find(([r]) => r.test(m))?.[1] ?? m; };
const must = <T extends { data: any; error: any }>(r: T): NonNullable<T["data"]> => { if (r.error) throw r.error; return r.data; };

/* ---------------------------------------------------------------- account */

export const signIn = async (email: string, password: string) => { must(await sb.auth.signInWithPassword({ email, password })); };
export async function where(): Promise<'out' | { factor: string } | 'in'> {
  const { data, error } = await sb.auth.getSession();
  // without a connection the session is still good: say so instead of asking for the password
  if (error && (error.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(error.message))) throw new Error('No hay conexión. Tu sesión sigue abierta.');
  if (!data.session) return 'out';
  const level = must(await sb.auth.mfa.getAuthenticatorAssuranceLevel());
  if (level.nextLevel === 'aal2' && level.currentLevel !== 'aal2') return { factor: must(await sb.auth.mfa.listFactors()).totp[0].id };
  return 'in';
}
export const code = async (factorId: string, c: string) => { must(await sb.auth.mfa.challengeAndVerify({ factorId, code: c })); };
export async function newFactor() {
  for (const f of must(await sb.auth.mfa.listFactors()).all) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
  const f = must(await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Freedom Mission' }));
  return { id: f.id, secret: f.totp.secret, uri: f.totp.uri };
}
export async function setPassword(password: string) {
  if (password.length < 10) throw new Error('Usa al menos 10 caracteres.');
  must(await sb.auth.updateUser({ password }));
  const { error } = await sb.rpc('password_ready');
  if (error) throw error;
}
export const forgot = async (email: string) => { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error; };
export async function signOut() {
  await sb.auth.signOut({ scope: 'local' });
  me = null; for (const k of Object.keys(spaces)) delete spaces[k as Space];
}

/* ---------------------------------------------------------------- workspaces */

export let me: Person | null = null;
type Held = { id: string; seen: R.Seen; versions: Map<string, number>; state: State | null };
const spaces: Partial<Record<Space, Held>> = {};
export const stateOf = (w: Space) => spaces[w]?.state ?? null;

async function all(table: string, w: string, cols: string, order: string[]): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    let q = sb.from(table).select(cols).eq('workspace_id', w);
    for (const o of order) q = q.order(o);
    const page = must(await q.range(rows.length, rows.length + 999)) as any[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
export async function identify(): Promise<Person> {
  const { data } = await sb.auth.getSession(), id = data.session!.user.id;
  me = (must(await sb.from('people').select('*')) as Person[]).find((p) => p.user_id === id) ?? null;
  if (!me) throw new Error('Esta cuenta no tiene acceso.');
  return me;
}
export async function open(): Promise<void> {
  const list = must(await sb.from('workspaces').select('*')) as { id: string; kind: Space }[];
  await Promise.all(list.map(async (w) => { spaces[w.kind] = await read(w.id); }));
}
async function read(id: string): Promise<Held> {
  const rows = await all('records', id, 'collection,id,data,version,deleted_at', ['collection', 'id']);
  const live = rows.filter((r) => !r.deleted_at).map((r) => ({ c: r.collection, id: r.id, data: r.data }));
  return { id, state: R.join(live), versions: new Map(rows.map((r) => [`${r.collection}/${r.id}`, r.version])),
    seen: new Map(rows.filter((r) => !r.deleted_at).map((r) => [`${r.collection}/${r.id}`, { text: R.print(r.data), v: r.version }])) };
}
export async function refresh() { for (const w of Object.keys(spaces) as Space[]) spaces[w] = await read(spaces[w]!.id); }

/** Sends only what changed. Throws with code P0409 when someone else saved first. */
export async function save(w: Space, s: State) {
  const h = spaces[w]!, now = R.split(s), list = R.changes(now, h.seen, h.versions);
  if (list.length) {
    const v = must(await sb.rpc('save', { w: h.id, changes: list })) as Record<string, number>;
    for (const x of list) {
      const k = R.name(x);
      h.versions.set(k, v[k]);
      if (x.data === null) h.seen.delete(k); else h.seen.set(k, { text: R.print(x.data), v: v[k] });
    }
  }
  h.state = s;
}
/** Uploads a whole workspace, reads it back and compares every record. */
export async function migrate(w: Space, s: State): Promise<number> {
  if (spaces[w]!.state) throw new Error('Este espacio ya tiene datos.');
  await save(w, s);
  const back = await read(spaces[w]!.id), sent = R.split(s);
  if (back.seen.size !== sent.size || [...sent].some(([k, r]) => back.seen.get(k)?.text !== R.print(r.data))) throw new Error('La copia no coincide. Tus datos siguen intactos en este dispositivo.');
  spaces[w] = back;
  return sent.size;
}
export const history = async (w: Space) => all('audit', spaces[w]!.id, '*', ['id']);

/* ---------------------------------------------------------------- the assistant */

/** Set when ChatGPT sent the person here to ask permission. */
export const asked = location.pathname.replace(/\/$/, '') === '/oauth/consent' ? new URLSearchParams(location.search).get('authorization_id') : null;
const CHATGPT = ['chatgpt.com', 'platform.openai.com'];
export async function request(id: string): Promise<{ host: string; name: string } | { go: string }> {
  const d = must(await sb.auth.oauth.getAuthorizationDetails(id));
  const host = new URL('authorization_id' in d ? d.redirect_uri : d.redirect_url).hostname;
  if (!CHATGPT.includes(host)) throw new Error('Esa app no está permitida. Solo se puede conectar ChatGPT.');
  if ('authorization_id' in d) return { host, name: d.client.name };
  // approved earlier: honoured only while it has not been switched off here
  if (!(await connected())) { await revoke(); throw new Error('Quitaste ese permiso. Vuelve a conectar desde ChatGPT para darlo otra vez.'); }
  return { go: d.redirect_url };
}
export async function decide(id: string, yes: boolean): Promise<string> {
  if (yes) { const { error } = await sb.rpc('connector_allow', { allow: true }); if (error) throw error; }
  return must(yes ? await sb.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }) : await sb.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true })).redirect_url;
}
export const connected = async (): Promise<boolean> => { const { data, error } = await sb.rpc('connector_allowed'); if (error) throw error; return Boolean(data); };
export const visits = async (): Promise<{ tool: string; at: string }[]> => must(await sb.from('connector_access').select('tool,at').order('at', { ascending: false }).range(0, 29));
/** The switch closes the door at once; removing the grants also ends their sessions. */
export async function revoke() {
  const { error } = await sb.rpc('connector_allow', { allow: false }); if (error) throw error;
  const { data } = await sb.auth.oauth.listGrants();
  for (const g of data ?? []) await sb.auth.oauth.revokeGrant({ clientId: g.client.id });
}
