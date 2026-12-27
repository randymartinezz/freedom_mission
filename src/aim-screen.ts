/* The vision board: goals with a picture, a date and honest progress. */
import * as M from './model.ts';
import * as A from './aims.ts';
import { plus, btn, cash, cents, day, esc, head, meter, plain, rows, type Field, type Form } from './ui.ts';
import { now, ours } from './ctx.ts';

const { es } = M, s = () => now(), pick = (l: readonly string[]): [string, string][] => l.map((x) => [x, x]);
const say = (a: A.Aim, v: number) => (a.kind === 'money' ? cash(v) : `${v.toLocaleString('es-DO')}${a.unit ? ' ' + a.unit : ''}`);
const order = { Alta: 0, Media: 1, Baja: 2 };
export const sorted = () => [...s().aims!].sort((a, b) => order[a.priority] - order[b.priority] || ((a.due ?? '9') < (b.due ?? '9') ? -1 : 1));
function pin(a: A.Aim): string {
  const x = A.state(s(), a), part = `${Math.round(x.progress * 100)}%`;
  return `<button type="button" class="aim pin${a.image ? '' : ' bare'}" data-do="aim" data-id="${a.id}">${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy">` : `<b class="big">${part}</b>`}<span class="cap"><span class="t">${esc(a.title)}</span><span class="s">${x.label === 'En progreso' ? (a.image ? part : a.due ? a.due.slice(0, 4) : '') : esc(x.label)}</span>${meter(x.progress)}</span></button>`;
}
/** The wall: every goal at a glance, by category. */
export function board(): string {
  const l = sorted(), kinds = [...new Set(l.map((a) => a.category))];
  return `${head(ours() ? 'Tablero en pareja' : 'Mi tablero', plus('new-aim', 'Agregar meta'))}${l.length ? kinds.map((k) => `<h3 class="wallkind">${esc(k)}</h3><div class="wall">${l.filter((a) => a.category === k).map(pin).join('')}</div>`).join('') : `<p class="empty">${ours() ? 'Agreguen viajes, su futura casa, ahorros o lo que quieran lograr juntos.' : 'Agrega lo que quieres lograr. Solo tú lo verás.'}</p>`}`;
}
export function aimForm(id = ''): Form {
  const a = s().aims!.find((x) => x.id === id), money = (n?: number) => (n === undefined ? '' : plain(n) || '0');
  return {
    title: a ? 'Editar meta' : 'Nueva meta', what: 'Meta guardada',
    values: a ? { title: a.title, about: a.about ?? '', category: a.category, priority: a.priority, due: a.due ?? '', image: a.image ?? '', kind: a.kind, metric: a.metric ?? '', unit: a.unit ?? '', target: a.kind === 'money' ? money(a.target) : String(a.target), base: a.kind === 'money' ? money(a.base) : String(a.base), paused: a.paused ? '1' : '' } : { kind: 'money', priority: 'Media', category: 'Financiera' },
    fields: (v) => [{ n: 'kind', label: 'Cómo se mide', t: 'seg', o: [['money', 'Con dinero'], ['count', 'A mano']] }, { n: 'title', label: 'Meta' },
      ...(v.kind === 'money' ? [{ n: 'metric', label: 'Se mide con', t: 'select', o: [['cash', 'Liquidez'], ['netWorth', 'Patrimonio'], ['income', 'Ingreso cobrado al mes'], ['debt', 'Bajar la deuda'], ...s().accounts.filter((x) => x.cls === 'asset' && x.entity === M.main(s()).id).map((x) => ['account:' + x.id, 'Cuenta: ' + es(x.name)] as [string, string])], hint: 'Se actualiza sola con dinero real, nunca con lo proyectado.' } as Field] : [{ n: 'unit', label: 'Unidad', opt: true, hint: 'Por ejemplo: libros, kg, %' } as Field]),
      { n: 'target', label: v.kind === 'money' ? 'Objetivo (USD)' : 'Objetivo', t: 'number' }, ...(v.kind === 'count' ? [{ n: 'base', label: 'Punto de partida', t: 'number', v: '0' } as Field] : []),
      { n: 'category', label: 'Categoría', t: 'select', o: pick(A.CATEGORIES) }, { n: 'priority', label: 'Prioridad', t: 'select', o: pick(['Alta', 'Media', 'Baja']) }, { n: 'due', label: 'Fecha objetivo', t: 'date', opt: true }, { n: 'image', label: 'Imagen', t: 'file' }, { n: 'about', label: 'Descripción', t: 'area', opt: true }, ...(a ? [{ n: 'paused', label: 'En pausa', t: 'check' } as Field] : [])],
    submit: (v) => {
      if (!v.title?.trim()) throw new Error('Escribe la meta');
      const m = v.kind === 'money', n = (x: string) => { const y = Number(x); if (!x?.trim() || !Number.isFinite(y)) throw new Error('Escribe un número válido'); return y; };
      if (m && !v.metric) throw new Error('Elige con qué se mide');
      const metric = m ? (v.metric as A.Metric) : undefined, target = m ? cents(v.target, 'objetivo') : n(v.target);
      const x: A.Aim = { id: a?.id ?? M.uid(), created: a?.created ?? M.today(), title: v.title.trim(), about: v.about, category: v.category, priority: v.priority as A.Aim['priority'], due: v.due || undefined, image: v.image || undefined, kind: v.kind as A.Aim['kind'], metric, unit: m ? undefined : v.unit, base: m ? 0 : n(v.base), target, history: a?.history ?? [], paused: Boolean(v.paused) };
      if (metric === 'debt') x.base = a?.metric === 'debt' ? a.base : A.valueOn(s(), x);
      if (x.target === x.base) throw new Error('El objetivo debe ser distinto del punto de partida');
      if (a) Object.assign(a, x); else s().aims!.push(x);
    },
    extra: () => ''
  };
}
export function aimView(id: string): Form {
  const a = s().aims!.find((x) => x.id === id)!, x = A.state(s(), a), manual = a.kind === 'count';
  return {
    title: a.title, button: 'Guardar avance', what: 'Avance guardado', values: { now: manual ? String(x.value) : '' },
    fields: () => [{ n: 'x', label: `${a.category} · Prioridad ${a.priority.toLowerCase()}${a.due ? ' · Para el ' + day(a.due) : ''} · ${x.label}`, t: 'note' }, ...(a.about ? [{ n: 'y', label: a.about, t: 'note' } as Field] : []), ...(manual ? [{ n: 'now', label: `Avance actual${a.unit ? ` (${a.unit})` : ''}`, t: 'number' } as Field] : [])],
    submit: manual ? (v) => { const n = Number(v.now); if (!v.now?.trim() || !Number.isFinite(n)) throw new Error('Escribe un número válido'); A.setValue(a, n); } : undefined,
    extra: () => `<div class="more">${a.image ? `<img class="wide" src="${esc(a.image)}" alt="">` : ''}<div class="card card-lg"><div class="row-between"><span>${esc(say(a, x.value))}</span><span class="faint">${esc(say(a, a.target))}</span></div><div style="margin-top:10px">${meter(x.progress)}</div></div>
      <div>${btn('edit-aim', 'Editar', id)}${btn('drop-aim', 'Eliminar', id)}</div>${manual && a.history.length ? `<span class="label">Historial</span>${rows([...a.history].reverse().slice(0, 12).map((h) => ({ title: day(h.date), value: say(a, h.value) })), '')}` : ''}</div>`
  };
}
/** A phone photo becomes a small picture that travels fast and stays private. */
export async function shrink(f: File): Promise<string> {
  const url = URL.createObjectURL(f), img = new Image();
  try { img.src = url; await img.decode(); } catch { throw new Error('Esa imagen no se puede leer'); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  for (const q of [0.78, 0.6, 0.42]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 260000) return d; }
  throw new Error('Esa imagen es demasiado pesada. Prueba con otra.');
}
