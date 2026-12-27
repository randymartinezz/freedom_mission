/* Randy's acquisitions: large pictures, few words, real money set aside. */
import * as M from './model.ts';
import * as W from './wishes.ts';
import { btn, cash, cents, day, esc, head, meter, plain, type Field, type Form } from './ui.ts';
import { ctx } from './ctx.ts';

const s = () => ctx.personal, pick = (l: readonly string[]): [string, string][] => l.map((x) => [x, x]);
export const find = (id: string) => s().wishes!.find((w) => w.id === id)!;
const ICON: Record<string, string> = {
  'Automóviles': '<path d="M3 15.500v-3l2.500-1 2.500-3.500h7l3.500 3.500 2.500 1v3h-2M8 15.500h8M3 15.500h1"/><circle cx="6" cy="15.500" r="2"/><circle cx="18" cy="15.500" r="2"/>',
  Relojes: '<circle cx="12" cy="12" r="5.500"/><path d="M12 9v3l2 1.500M9.500 7 10 3h4l.5 4M9.500 17l.5 4h4l.5-4"/>',
  Propiedades: '<path d="M3 20h18M5 20v-9l7-5 7 5v9M10 20v-5h4v5"/>'
};
const when = (w: W.Wish) => (w.date ? day(w.date) : w.year ?? '');
const no = (n: number) => String(n).padStart(2, '0');
function media(w: W.Wish): string {
  return w.image ? `<img src="${esc(w.image)}" alt="${esc(w.name)}" loading="lazy">`
    : `<div class="blankpic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[w.category] ?? ICON.Propiedades}</svg>${btn('wish-pic', 'Añadir imagen', w.id)}</div>`;
}
function card(w: W.Wish, big = false): string {
  const f = W.fund(s(), w), plan = w.priority || when(w);
  const foot = W.owned(w) ? `<span class="s">En tu patrimonio</span><span class="num-sm">${w.account && M.account(s(), w.account) ? cash(M.balances(s()).get(w.account)?.amt ?? 0, M.account(s(), w.account).cur) : ''}</span>`
    : `<span class="s">${f.reserved ? cash(f.reserved) + ' apartados' : 'Nada apartado'}</span><span class="num-sm">${w.price ? cash(w.price) : 'Precio sin definir'}</span>`;
  return `<article class="wish${big ? ' first' : ''}"><div class="pane">${media(w)}${big && w.priority ? `<span class="no" aria-label="Prioridad ${w.priority}">${no(w.priority)}</span>` : ''}</div>
    <button type="button" class="in plainb" data-do="wish" data-id="${esc(w.id)}"><span class="row-between"><span class="s">${esc([w.category, when(w)].filter(Boolean).join(' · '))}</span><span class="s">${esc(w.status)}</span></span><span class="t">${esc(w.name)}</span>${w.specs ? `<span class="s">${esc(w.specs)}</span>` : ''}
    ${!big && plan && !W.owned(w) ? `<span class="s">Es tu adquisición${w.priority ? ' ' + no(w.priority) : ''}${when(w) ? ' de ' + esc(when(w)) : ''}</span>` : ''}${f.part !== undefined && !W.owned(w) ? meter(f.part) : ''}<span class="row-between foot">${foot}</span></button></article>`;
}
export function nextUp(): string {
  const l = W.next(s());
  return head('Por orden de prioridad', btn('new-plan', 'Agregar')) + (l.length ? `<div class="wishes lead">${l.map((w) => card(w, true)).join('')}</div>` : '<p class="empty">Agrega lo que quieres comprar y su año. El avance sale de lo que apartes de verdad.</p>');
}
export function dream(): string {
  const got = s().wishes!.filter(W.owned);
  return `<p class="hint">Nada de esto suma a tu patrimonio hasta que lo adquieras.</p>${W.CATEGORIES.map((c) => { const l = W.collection(s(), c); return head(c, btn('new-wish', 'Agregar', c)) + (l.length ? `<div class="wishes">${l.map((w) => card(w)).join('')}</div>` : '<p class="empty">Vacío por ahora.</p>'); }).join('')}${got.length ? head('Adquiridos') + `<div class="wishes">${got.map((w) => card(w)).join('')}</div>` : ''}`;
}
/** The one on the home screen. */
export const teaser = () => { const w = W.next(s())[0]; return w ? head('Próxima adquisición') + `<div class="wishes">${card(w, true)}</div>` : ''; };

export function view(id: string): Form {
  const w = find(id), f = W.fund(s(), w), g = w.goal ? s().goals.find((x) => x.id === w.goal) : undefined, line = (a: string, b: string) => `<div class="li"><div class="hit"><span class="l"><span class="t">${a}</span></span><span class="v">${esc(b)}</span></div></div>`;
  return { title: w.name, values: {}, fields: () => [], extra: () => `<div class="more wishv">${w.image ? `<img src="${esc(w.image)}" alt="${esc(w.name)}">` : ''}<div>${btn('wish-pic', w.image ? 'Cambiar imagen' : 'Añadir imagen', id)}${w.image ? btn('wish-nopic', 'Quitar imagen', id) : ''}</div>
    <div class="card list">${line('Estado', w.status)}${w.model ? line('Marca y modelo', w.model) : ''}${w.specs ? line('Especificaciones', w.specs) : ''}${when(w) ? line('Fecha objetivo', when(w)) : ''}${w.priority ? line('Prioridad', no(w.priority)) : ''}${W.owned(w) ? '' : line('Precio objetivo', w.price ? cash(w.price) : 'Sin definir') + line('Capital apartado', cash(f.reserved)) + line('Falta', f.left === undefined ? 'Sin precio' : cash(f.left)) + line('Avance', f.part === undefined ? 'Sin precio' : Math.round(f.part * 100) + '%')}</div>
    ${w.notes ? `<p class="hint">${esc(w.notes)}</p>` : ''}${g ? head('Requisitos') + `<ul class="unlock">${g.rules.map((r) => { const met = M.ruleMet(s(), g, r); return `<li class="${met ? 'met' : ''}"><i class="dot"></i><span>${esc(M.es(r.text))}${met ? '<span class="sr"> (cumplido)</span>' : ''}</span></li>`; }).join('')}</ul>` : ''}
    <div>${W.owned(w) ? (w.account ? btn('account', 'Ver activo', w.account) : '') : btn('wish-fund', 'Apartar dinero', id) + btn('wish-got', 'Ya lo adquirí', id)}${btn('edit-wish', 'Editar', id)}${btn('drop-wish', 'Eliminar', id)}</div></div>` };
}
export function form(id = '', start: Partial<W.Wish> = {}): Form {
  const w = id ? find(id) : undefined, x = { ...start, ...w };
  return {
    title: w ? 'Editar' : 'Nueva adquisición', what: 'Guardado',
    values: { name: x.name ?? '', category: x.category ?? 'Automóviles', model: x.model ?? '', specs: x.specs ?? '', price: plain(x.price), year: x.year ?? '', date: x.date ?? '', priority: x.priority ? String(x.priority) : '', status: x.status ?? (start.priority ? 'Planificado' : 'Aspiracional'), collection: x.collection ? '1' : '', notes: x.notes ?? '', image: x.image ?? '' },
    fields: (): Field[] => [{ n: 'name', label: 'Nombre' }, { n: 'category', label: 'Categoría', t: 'select', o: pick(W.CATEGORIES) }, { n: 'model', label: 'Marca y modelo', opt: true }, { n: 'specs', label: 'Especificaciones', opt: true }, { n: 'image', label: 'Imagen', t: 'file' },
      { n: 'price', label: 'Precio objetivo (USD)', t: 'money', opt: true, hint: 'Déjalo vacío hasta que lo sepas.' }, { n: 'year', label: 'Año objetivo', t: 'number', opt: true }, { n: 'date', label: 'Fecha exacta', t: 'date', opt: true }, { n: 'priority', label: 'Prioridad', t: 'number', opt: true, hint: '1 va primero.' },
      ...(w && W.owned(w) ? [] : [{ n: 'status', label: 'Estado', t: 'select', o: pick(W.STATUS.slice(0, 3)) } as Field]), { n: 'collection', label: 'Mostrar también en Patrimonio objetivo', t: 'check' }, { n: 'notes', label: 'Notas privadas', t: 'area', opt: true }],
    submit: (v) => {
      const p = v.priority ? Number(v.priority) : undefined;
      if (p !== undefined && !(Number.isInteger(p) && p > 0 && p < 100)) throw new Error('La prioridad es un número entero desde 1');
      if (v.year && !/^20\d\d$/.test(v.year)) throw new Error('Escribe un año válido');
      W.save(s(), { id: w?.id ?? M.uid(), goal: w?.goal, account: w?.account, name: v.name, category: v.category, model: v.model || undefined, specs: v.specs || undefined, image: v.image || undefined, notes: v.notes || undefined, price: v.price ? cents(v.price, 'precio') || undefined : undefined,
        year: v.date ? v.date.slice(0, 4) : v.year || undefined, date: v.date || undefined, priority: p, collection: v.collection ? true : undefined, status: w && W.owned(w) ? w.status : (v.status as W.Wish['status']) });
    }
  };
}
const mine = () => s().accounts.filter((a) => M.isCash(a));
export function fundForm(id: string): Form {
  const w = find(id), set = (a: string) => s().reserves.find((r) => r.goal === W.key(w) && r.account === a)?.amount;
  return {
    title: 'Apartar dinero', what: 'Capital apartado', values: Object.fromEntries(mine().map((a) => ['a' + a.id, plain(set(a.id))])),
    fields: () => [{ n: 'x', label: mine().length ? `Para ${w.name}. El dinero sigue en tu cuenta, solo deja de contar como disponible.` : 'Primero agrega una cuenta de banco o efectivo.', t: 'note' }, ...mine().map((a): Field => ({ n: 'a' + a.id, label: `${M.es(a.name)} (${a.cur})`, t: 'money', opt: true }))],
    submit: (v) => { for (const a of mine()) W.setAside(s(), w, a.id, cents(v['a' + a.id] || '0')); }
  };
}
export function gotForm(id: string): Form {
  const w = find(id), assets = s().accounts.filter((a) => a.cls === 'asset' && !M.isCash(a) && !s().wishes!.some((x) => x.account === a.id));
  return {
    title: 'Ya lo adquirí', button: 'Agregar a mi patrimonio', what: 'Adquisición registrada', values: { how: 'buy', amount: plain(w.price), date: M.today() },
    fields: (v) => [{ n: 'how', label: 'Cómo se registra', t: 'select', o: [['buy', 'Lo pagué con una de mis cuentas'], ['value', 'Solo agregar su valor'], ...(assets.length ? [['link', 'Ya está entre mis activos'] as [string, string]] : [])] },
      ...(v.how === 'link' ? [{ n: 'asset', label: 'Activo', t: 'select', o: assets.map((a): [string, string] => [a.id, M.es(a.name)]) } as Field]
        : [{ n: 'amount', label: v.how === 'buy' ? `Pagado${v.from ? ' en ' + M.account(s(), v.from).cur : ''}` : 'Valor en USD', t: 'money' } as Field, ...(v.how === 'buy' ? [{ n: 'from', label: 'Pagado con', t: 'select', o: mine().map((a): [string, string] => [a.id, `${M.es(a.name)} (${a.cur})`]) } as Field] : []), { n: 'date', label: 'Fecha', t: 'date', max: M.today() } as Field]),
      { n: 'x', label: v.how === 'buy' ? 'El dinero sale de tu cuenta y entra como activo. No es un gasto y se cuenta una sola vez.' : v.how === 'value' ? 'Si queda un préstamo, agrégalo en Deudas para que tu patrimonio sea real.' : 'Se vincula con el activo que ya tienes. Tu patrimonio no cambia.', t: 'note' }],
    submit: (v) => W.acquire(s(), w, v.how === 'link' ? { how: 'link', account: v.asset } : v.how === 'buy' ? { how: 'buy', from: v.from, amount: cents(v.amount), date: v.date || M.today() } : { how: 'value', amount: cents(v.amount), date: v.date || M.today() })
  };
}
