/* Puts new markup on screen by changing only what differs, so nothing that
   stays the same is drawn again and nothing blinks. */
const same = (a: Node, b: Node): boolean => {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  if (!(a instanceof Element) || !(b instanceof Element)) return true;
  if (a.id !== b.id) return false;
  if (a instanceof HTMLImageElement) return a.getAttribute('src') === b.getAttribute('src');
  return !(a instanceof HTMLInputElement) || (a.type === (b as HTMLInputElement).type && a.name === (b as HTMLInputElement).name);
};
function patch(a: Node, b: Node) {
  if (!(a instanceof Element) || !(b instanceof Element)) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  // what the page itself added after loading stays
  if (a instanceof HTMLImageElement && a.classList.contains('in')) b.classList.add('in');
  if (a.querySelector(':scope > img.in') && same(a.querySelector(':scope > img')!, b.querySelector(':scope > img') ?? b)) b.querySelector(':scope > .ph')?.remove();
  if ((a as HTMLElement).dataset?.seen) (b as HTMLElement).dataset.seen = '1';
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a instanceof HTMLTextAreaElement) { const v = (b as HTMLTextAreaElement).value; if (a.value !== v) a.value = v; return; }
  kids(a, b);
  if (a instanceof HTMLInputElement) {
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked'); else { const v = b.getAttribute('value') ?? ''; if (a.type !== 'file' && a.value !== v) a.value = v; }
  }
  if (a instanceof HTMLSelectElement) { const i = [...a.options].findIndex((o) => o.hasAttribute('selected')); if (i >= 0 && a.selectedIndex !== i) a.selectedIndex = i; }
}
function kids(a: Node, b: Node) {
  const old = [...a.childNodes], next = [...b.childNodes];
  next.forEach((n, i) => { const o = old[i]; if (!o) a.appendChild(n); else if (same(o, n)) patch(o, n); else (o as ChildNode).replaceWith(n); });
  for (const o of old.slice(next.length)) o.remove();
}
export function morph(el: Element, html: string) {
  const t = document.createElement('template');
  t.innerHTML = html;
  kids(el, t.content);
}
