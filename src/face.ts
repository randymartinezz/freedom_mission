/* Opening with the face or the finger, on this device. The phone does the
   recognising and only answers yes or no; nothing about the face reaches the app.
   Like the code, it hides the screen: the account is what protects the data. */
const KEY = 'fm.face', ASKED = 'fm.face.asked', USER = 'fm.face.user';
export const KEYS = [KEY, ASKED];
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const fresh = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Misses allowed before the code is asked for. */
export const MAX = 2;
export let able = false;
export async function check(): Promise<void> { try { able = Boolean(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { able = false; } }
export const on = () => able && read(KEY) !== null;
export const asked = () => read(ASKED) !== null;
export const answered = () => { try { localStorage.setItem(ASKED, '1'); } catch { /* asks again */ } };
export const off = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } };
export const name = () => (/iPhone|iPad/.test(navigator.userAgent) ? 'Face ID' : /Mac/.test(navigator.userAgent) ? (navigator.maxTouchPoints > 1 ? 'Face ID' : 'Touch ID') : 'Huella o rostro');

let going: AbortController | null = null;
export const stop = () => { going?.abort(); going = null; };

/** The answer must be to this very question, and say that a person was recognised. */
function verified(c: PublicKeyCredential | null, type: string, ask: Uint8Array): boolean {
  if (!c) return false;
  const said = JSON.parse(new TextDecoder().decode(c.response.clientDataJSON));
  if (said.type !== type || said.challenge !== b64(ask) || said.origin !== location.origin) return false;
  const r = c.response as AuthenticatorAssertionResponse;
  return type === 'webauthn.create' || Boolean(new Uint8Array(r.authenticatorData)[32] & 4);
}
export async function enable(who: string): Promise<boolean> {
  const ask = fresh(32), user = read(USER) ?? b64(fresh(16)); // the same one again replaces it instead of piling up
  const c = await navigator.credentials.create({ publicKey: {
    challenge: ask, rp: { name: 'Freedom Mission' }, user: { id: bytes(user), name: who, displayName: who }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, attestation: 'none', timeout: 60000
  } }) as PublicKeyCredential | null;
  if (!verified(c, 'webauthn.create', ask)) return false;
  localStorage.setItem(USER, user); localStorage.setItem(KEY, b64(c!.rawId));
  return true;
}
export async function recognise(): Promise<boolean> {
  const id = read(KEY);
  if (!id) return false;
  stop();
  const ask = fresh(32), mine = (going = new AbortController());
  try {
    const c = await navigator.credentials.get({ signal: mine.signal, publicKey: { challenge: ask, allowCredentials: [{ type: 'public-key', id: bytes(id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } }) as PublicKeyCredential | null;
    return !mine.signal.aborted && c !== null && b64(c.rawId) === id && verified(c, 'webauthn.get', ask);
  } finally { if (going === mine) going = null; }
}
