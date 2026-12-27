/* Every form for money, wealth and settings. Each one ends in the model. */
import * as M from './model.ts';
import { btn, cash, cents, day, esc, monthName, plain, rows, type Field, type Form, type Values } from './ui.ts';
import { prefs } from './store.ts';
import { ctx, now, ours } from './ctx.ts';

const NEW = '+', OWN = 'own';
const { es } = M;
const CASH_KINDS: [string, string][] = [['bank', 'Cuenta bancaria'], ['cash', 'Efectivo']];
const CUR: [string, string][] = M.CURS.map((c) => [c, c]);
const s = () => now();
export const entities = (): [string, string][] => s().entities.map((e) => [e.id, es(e.name)]);
const label = (a: M.Account) => `${es(a.name)}${a.cur === 'USD' ? '' : ` (${a.cur})`}`;
const accts = (test: (a: M.Account) => boolean, full = false): [string, string][] => s().accounts.filter(test).map((a) => [a.id, `${full && s().entities.length > 1 ? es(M.entity(s(), a.entity).name) + ' · ' : ''}${label(a)}`]);
const contacts = (): [string, string][] => [...s().contacts].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name] as [string, string]).concat([[NEW, '+ Nuevo contacto']]);
const contactFields = (v: Values, text = 'Contacto', opt = true): Field[] => [{ n: 'contact', label: text, t: 'select', o: contacts(), opt }, ...(v.contact === NEW ? [{ n: 'contactNew', label: 'Nombre del contacto' }] : [])];
function contactOf(v: Values, type: string): string | undefined {
  if (v.contact !== NEW) return v.contact || undefined;
  if (!v.contactNew?.trim()) throw new Error('Escribe el nombre del contacto');
  const c = { id: M.uid(), name: v.contactNew.trim(), type };
  s().contacts.push(c);
  return c.id;
}
export const categoryFields = (v: Values, dir: string, e: string): Field[] => {
  const o = accts((a) => a.entity === e && a.cls === (dir === 'in' ? 'income' : 'expense')).concat([[NEW, '+ Nueva categoría']]);
  if (v.category && !o.some(([k]) => k === v.category)) v.category = '';
  return [{ n: 'category', label: 'Categoría', t: 'select', o }, ...(v.category === NEW ? [{ n: 'categoryNew', label: 'Nombre de la categoría' }] : [])];
};
export function categoryOf(v: Values, dir: string, e: string): string {
  if (v.category === NEW) {
    if (!v.categoryNew?.trim()) throw new Error('Escribe el nombre de la categoría');
    return M.named(s(), e, dir === 'in' ? 'income' : 'expense', v.categoryNew);
  }
  if (!v.category) throw new Error('Elige una categoría');
  return v.category;
}
export const rateFields = (curs: M.Cur[], date: string): Field[] => [...new Set(curs)].filter((c) => c !== 'USD').flatMap((c): Field[] => [
  { n: 'rate' + c, label: `${c} por 1 USD`, t: 'number', v: String(M.rateOn(s(), c, date) ?? ''), hint: 'Se guarda con esta fecha' }, { n: 'source' + c, label: `Fuente de la tasa ${c}`, v: s().rates.filter((r) => r.cur === c).pop()?.source ?? '' }]);
export function keepRates(v: Values, curs: M.Cur[], date: string) {
  for (const c of new Set(curs)) if (c !== 'USD') {
    if (!v['source' + c]?.trim()) throw new Error('Escribe de dónde sale la tasa de cambio');
    if (Number(v['rate' + c]) !== M.rateOn(s(), c, date)) M.setRate(s(), date, c, Number(v['rate' + c]), v['source' + c].trim());
  }
}
const dateField = (text = 'Fecha'): Field => ({ n: 'date', label: text, t: 'date', v: M.today(), max: M.today() });
export const need = (v: string | undefined, what: string) => { if (!v?.trim()) throw new Error(what); return v.trim(); };
const pickCash = (v: Values, e: string, more?: (a: M.Account) => boolean, extra: [string, string][] = []): [string, string][] => {
  const o = [...extra, ...accts((a) => a.entity === e && (M.isCash(a) || Boolean(more?.(a))))];
  if (!o.some(([k]) => k === v.account)) v.account = o.some(([k]) => k === prefs.last[e]) ? prefs.last[e] : o[0]?.[0] ?? '';
  return o;
};
/** In the household: my own accounts, seen only by me. */
const myCash = (): [string, string][] => ctx.personal.accounts.filter((a) => M.isCash(a) && a.entity === M.main(ctx.personal).id).map((a) => ['mine:' + a.id, 'Mi cuenta · ' + label(a)]);
export const payOptions = (): [string, string][] => (ours() ? [[OWN, 'Dinero personal'], ...myCash()] : []);
export const curOf = (account: string, fallback: M.Cur = 'USD'): M.Cur => (account?.startsWith('mine:') ? M.account(ctx.personal, account.slice(5)).cur : account === OWN ? fallback : M.account(s(), account)?.cur ?? 'USD');
/** Spends in the household. When my own account pays, that side is written only in my private space. */
export function spend(m: { entity: string; date: string; account: string; category: string; amount: number; memo: string; contact?: string; cur: M.Cur; ref?: string; month?: string }): M.Tx {
  if (m.account !== OWN && !m.account.startsWith('mine:')) return M.move(s(), 'out', m);
  if (m.account === OWN) return M.spendOwn(s(), m);
  const a = M.account(ctx.personal, m.account.slice(5)), pair = M.uid();
  if (a.cur !== 'USD' && !M.rateOn(ctx.personal, a.cur, m.date)) M.setRate(ctx.personal, m.date, a.cur, M.rateOn(s(), a.cur, m.date)!, 'En pareja');
  M.gaveHome(ctx.personal, { date: m.date, account: a.id, amount: m.amount, memo: 'Hogar: ' + m.memo, pair });
  return M.spendOwn(s(), { ...m, cur: a.cur, pair });
}

/* ---------------------------------------------------------------- dinero */

const MORE: [string, string][] = [['new-in', 'Por cobrar'], ['new-out', 'Por pagar'], ['pay-debt', 'Pago de deuda'], ['buy', 'Comprar un activo'], ['new-account', 'Cuenta']];
export function quick(e: string, dir = 'out'): Form {
  return {
    title: 'Agregar', values: { dir, entity: e }, what: 'Movimiento registrado',
    fields: (v) => {
      const seg: Field = { n: 'dir', label: 'Tipo', t: 'seg', o: [['out', 'Gasto'], ['in', 'Ingreso'], ['move', 'Transferencia']] };
      if (v.dir === 'move') {
        const all = accts(M.isCash, true), a = M.account(s(), v.from), b = M.account(s(), v.to);
        if (all.length < 2) return [seg, { n: 'x', label: 'Una transferencia necesita dos cuentas de banco o efectivo.', t: 'note' }];
        return [seg, { n: 'amount', label: `Monto${a ? ' en ' + a.cur : ''}`, t: 'money' }, { n: 'from', label: 'Desde', t: 'select', o: all }, { n: 'to', label: 'Hacia', t: 'select', o: all },
          ...(a && b && a.cur !== b.cur ? [{ n: 'received', label: `Recibido en ${b.cur}`, t: 'money' } as Field] : []), dateField(), ...(a && b ? rateFields([a.cur, b.cur], v.date || M.today()) : []), { n: 'memo', label: 'Nota', opt: true },
          ...(a && b && a.entity !== b.entity ? [{ n: 'x', label: 'Entre entidades: se registra en ambos lados y nunca cuenta como ingreso ni gasto.', t: 'note' } as Field] : [])];
      }
      const o = pickCash(v, v.entity, v.dir === 'out' ? (a) => a.cls === 'liability' && a.sub === 'card' : undefined, v.dir === 'out' ? payOptions() : []);
      const who: Field[] = s().entities.length > 1 ? [{ n: 'entity', label: 'Entidad', t: 'select', o: entities() }] : [];
      if (!o.length) return [seg, ...who, { n: 'x', label: 'Esta entidad todavía no tiene una cuenta de banco o efectivo.', t: 'note' }];
      const cur = curOf(v.account, (v.cur || 'USD') as M.Cur);
      return [seg, { n: 'amount', label: `Monto en ${cur}`, t: 'money' }, ...categoryFields(v, v.dir, v.entity), { n: 'account', label: v.dir === 'in' ? 'Entró en' : 'Pagado con', t: 'select', o },
        ...(v.account === OWN ? [{ n: 'cur', label: 'Moneda', t: 'select', o: CUR, v: 'USD' } as Field] : []), ...who, dateField(), ...rateFields([cur], v.date || M.today()), ...contactFields(v), { n: 'memo', label: 'Nota', opt: true },
        ...(v.account?.startsWith('mine:') ? [{ n: 'x', label: 'El gasto se ve en pareja. Tu cuenta y su saldo siguen siendo solo tuyos.', t: 'note' } as Field] : [])];
    },
    submit: (v) => {
      const date = v.date;
      if (v.dir === 'move') {
        const a = M.account(s(), need(v.from, 'Elige de dónde sale el dinero')), b = M.account(s(), need(v.to, 'Elige a dónde llega el dinero'));
        keepRates(v, [a.cur, b.cur], date);
        M.transfer(s(), { date, from: a.id, to: b.id, amount: cents(v.amount), received: a.cur === b.cur ? undefined : cents(v.received, 'monto recibido'), memo: v.memo || 'Transferencia' });
        return;
      }
      const account = need(v.account, 'Primero agrega una cuenta'), dir = v.dir as 'in' | 'out', amount = cents(v.amount), cur = curOf(account, (v.cur || 'USD') as M.Cur);
      keepRates(v, [cur], date);
      const category = categoryOf(v, dir, v.entity), m = { entity: v.entity, date, account, category, amount, memo: v.memo || es(M.account(s(), category).name), contact: contactOf(v, dir === 'in' ? 'Cliente' : 'Proveedor'), cur };
      if (dir === 'in') M.move(s(), 'in', m); else spend(m);
      prefs.last[v.entity] = account;
    },
    extra: () => `<div class="more"><span class="label">Más</span><div>${MORE.map(([a, n]) => btn(a, n)).join('')}</div></div>`
  };
}

const shareField = (): Field[] => (ours() ? [{ n: 'randy', label: 'Parte de Randy (%)', t: 'number', opt: true, hint: 'Solo indica de quién es. Sol tiene el resto. No divide gastos.' }] : []);
const pctOf = (x: string | undefined) => { if (!x?.trim()) return undefined; const n = Number(x); if (!(n >= 0 && n <= 100)) throw new Error('El porcentaje va de 0 a 100'); return n; };
export function accountForm(e: string, group: 'cash' | 'asset' | 'debt'): Form {
  return {
    title: group === 'cash' ? 'Nueva cuenta' : group === 'asset' ? 'Nuevo activo' : 'Nueva deuda', values: { entity: e, cur: 'USD' }, what: group === 'debt' ? 'Deuda agregada' : group === 'asset' ? 'Activo agregado' : 'Cuenta agregada',
    fields: (v) => [{ n: 'name', label: 'Nombre' },
      { n: 'sub', label: 'Tipo', t: 'select', o: group === 'cash' ? CASH_KINDS : group === 'asset' ? [['property', 'Propiedad o vehículo'], ['investment', 'Inversión'], ['business', 'Participación en negocio'], ['other', 'Otro']] : [['card', 'Tarjeta de crédito'], ['loan', 'Préstamo'], ['other', 'Otra obligación']], v: group === 'cash' ? 'bank' : group === 'asset' ? 'property' : 'card' },
      ...(s().entities.length > 1 ? [{ n: 'entity', label: 'Entidad', t: 'select', o: entities() } as Field] : []), { n: 'cur', label: 'Moneda', t: 'select', o: CUR },
      { n: 'value', label: group === 'debt' ? 'Lo que se debe hoy' : group === 'cash' ? 'Saldo hoy' : 'Valor hoy', t: 'money', v: '0' }, ...rateFields([v.cur as M.Cur], M.today()), ...shareField(),
      ...(group === 'asset' ? [{ n: 'estimated', label: 'Es un valor estimado. No sumarlo al patrimonio.', t: 'check' } as Field] : []), ...(group === 'debt' ? debtFields(v) : [])],
    submit: (v) => {
      const value = cents(v.value, 'valor'), cur = v.cur as M.Cur;
      keepRates(v, [cur], M.today());
      M.addAccount(s(), { entity: v.entity, name: need(v.name, 'Escribe un nombre'), cls: group === 'debt' ? 'liability' : 'asset', sub: v.sub, cur, estimated: Boolean(v.estimated), randy: pctOf(v.randy), ...(group === 'debt' ? { ...debtOf(v), baseline: value } : {}) }, value, M.today());
    }
  };
}
const debtFields = (v: Values): Field[] => [...contactFields(v, 'Acreedor'), { n: 'min', label: 'Pago mínimo mensual', t: 'money', opt: true }, { n: 'dueDay', label: 'Día de pago', t: 'number', opt: true }, { n: 'rate', label: 'Interés anual %', t: 'number', opt: true },
  { n: 'shortTerm', label: 'Vence en menos de un año', t: 'check' }, { n: 'consumer', label: 'Es deuda de consumo', t: 'check' }];
function debtOf(v: Values): Partial<M.Account> {
  const d = v.dueDay ? Number(v.dueDay) : undefined, r = v.rate ? Number(v.rate) : undefined;
  if (d !== undefined && !(Number.isInteger(d) && d >= 1 && d <= 31)) throw new Error('El día de pago va del 1 al 31');
  if (r !== undefined && !(r >= 0)) throw new Error('Escribe un interés válido');
  return { contact: contactOf(v, 'Acreedor'), min: v.min ? cents(v.min, 'mínimo') : undefined, dueDay: d, rate: r, shortTerm: Boolean(v.shortTerm), consumer: Boolean(v.consumer) };
}
export function accountView(id: string): Form {
  const a = M.account(s(), id), debt = a.cls === 'liability', bal = M.balances(s()).get(id)?.amt ?? 0;
  const moves = s().txs.filter((t) => t.lines.some((l) => l.a === id)).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 12);
  return {
    title: es(a.name), button: 'Guardar cambios', what: 'Cambios guardados',
    values: { name: es(a.name), contact: a.contact ?? '', min: plain(a.min), dueDay: String(a.dueDay ?? ''), rate: String(a.rate ?? ''), shortTerm: a.shortTerm ? '1' : '', consumer: a.consumer ? '1' : '', estimated: a.estimated ? '1' : '', randy: String(a.randy ?? '') },
    fields: (v) => [{ n: 'x', label: `${es(M.entity(s(), a.entity).name)} · ${debt ? 'Se debe' : 'Saldo'} ${cash(debt ? -bal : bal, a.cur, true)}${a.checked ? ` · Conciliada el ${day(a.checked.date)}` : M.isCash(a) ? ' · Sin conciliar' : ''}`, t: 'note' },
      { n: 'name', label: 'Nombre' }, ...shareField(), ...(debt ? debtFields(v) : !M.isCash(a) ? [{ n: 'estimated', label: 'Es un valor estimado. No sumarlo al patrimonio.', t: 'check' } as Field] : [])],
    submit: (v) => { Object.assign(a, { name: need(v.name, 'Escribe un nombre'), estimated: Boolean(v.estimated), randy: pctOf(v.randy) }, debt ? debtOf(v) : {}); },
    extra: () => `<div class="more"><div>${M.isCash(a) ? btn('reconcile', 'Conciliar', id) : debt ? btn('pay-debt', 'Registrar pago', id) : ''}${M.isCash(a) ? '' : btn('revalue', debt ? 'Corregir saldo' : 'Actualizar valor', id)}</div>
      <span class="label">Últimos movimientos</span>${rows(moves.map((t) => ({ title: es(t.memo), sub: `${day(t.date)}${t.void ? ' · Anulado' : ''}`, value: cash(t.lines.find((l) => l.a === id)!.amt, a.cur, true), tone: t.void ? 'off' : '', act: 'tx', id: t.id })), 'Sin movimientos todavía.')}</div>`
  };
}
export function reconcile(id: string): Form {
  const a = M.account(s(), id), bal = M.balances(s()).get(id)?.amt ?? 0;
  return {
    title: 'Conciliar ' + es(a.name), button: 'Confirmar', what: 'Cuenta conciliada', values: {},
    fields: () => [{ n: 'x', label: `Freedom Mission tiene ${cash(bal, a.cur, true)}. Escribe lo que muestra tu banco o tu conteo.`, t: 'note' }, { n: 'real', label: `Saldo real en ${a.cur}`, t: 'money' }],
    submit: (v) => {
      const real = cents(v.real, 'saldo');
      if (real !== bal) throw new Error(`Hay una diferencia de ${cash(real - bal, a.cur, true)}. Registra el movimiento que falta o anula el equivocado, y prueba otra vez.`);
      a.checked = { date: M.today(), balance: real };
    }
  };
}
export function revalue(id: string): Form {
  const a = M.account(s(), id);
  return {
    title: es(a.name), button: 'Actualizar', what: 'Valor actualizado', values: {},
    fields: (v) => [{ n: 'value', label: `${a.cls === 'liability' ? 'Lo que se debe' : 'Valor'} en ${a.cur}`, t: 'money' }, dateField(), ...rateFields([a.cur], v.date || M.today()), { n: 'reason', label: 'Motivo o fuente' }],
    submit: (v) => { keepRates(v, [a.cur], v.date); if (!M.setValue(s(), a, cents(v.value, 'valor'), v.date, need(v.reason, 'Escribe el motivo o la fuente'), 'revaluation')) throw new Error('Ya tiene ese valor'); }
  };
}
export function payDebt(id: string): Form {
  return {
    title: 'Pago de deuda', values: { debt: id }, button: 'Registrar pago', what: 'Pago registrado',
    fields: (v) => {
      const o = accts((a) => a.cls === 'liability' && M.owed(s(), a.id) > 0, true);
      if (!o.length) return [{ n: 'x', label: 'No hay deudas con saldo.', t: 'note' }];
      if (!o.some(([k]) => k === v.debt)) v.debt = o[0][0];
      const d = M.account(s(), v.debt), from = pickCash(v, d.entity).filter(([k]) => M.account(s(), k).cur === d.cur);
      if (!from.some(([k]) => k === v.account)) v.account = from[0]?.[0] ?? '';
      return [{ n: 'debt', label: 'Deuda', t: 'select', o }, { n: 'principal', label: `Baja la deuda (${d.cur})`, t: 'money', hint: `Se debe ${cash(M.owed(s(), d.id), d.cur, true)}` }, { n: 'interest', label: 'Intereses y cargos', t: 'money', opt: true, hint: 'Solo esta parte es un gasto' },
        from.length ? { n: 'account', label: 'Pagado con', t: 'select', o: from } : { n: 'x', label: `Primero agrega una cuenta en ${d.cur}.`, t: 'note' }, dateField(), ...rateFields([d.cur], v.date || M.today())];
    },
    submit: (v) => {
      const d = M.account(s(), need(v.debt, 'Elige una deuda')); keepRates(v, [d.cur], v.date);
      M.payDebt(s(), { date: v.date, debt: d.id, from: need(v.account, 'Elige una cuenta'), principal: v.principal ? cents(v.principal) : 0, interest: v.interest ? cents(v.interest, 'interés') : 0, memo: 'Pago de ' + es(d.name) });
    }
  };
}
export function buy(e: string): Form {
  return {
    title: 'Comprar un activo', values: { entity: e }, button: 'Registrar compra', what: 'Compra registrada',
    fields: (v) => {
      const o = pickCash(v, v.entity), cur = M.account(s(), v.account)?.cur ?? 'USD';
      return [...(s().entities.length > 1 ? [{ n: 'entity', label: 'Entidad', t: 'select', o: entities() } as Field] : []), { n: 'name', label: 'Qué compraste' }, { n: 'sub', label: 'Tipo', t: 'select', o: [['investment', 'Inversión'], ['property', 'Propiedad o vehículo'], ['other', 'Otro']], v: 'investment' },
        { n: 'amount', label: `Monto en ${cur}`, t: 'money', hint: 'El dinero se convierte en un activo. No es un gasto.' }, ...(o.length ? [{ n: 'account', label: 'Pagado con', t: 'select', o } as Field] : [{ n: 'x', label: 'Primero agrega una cuenta de banco o efectivo.', t: 'note' } as Field]), dateField(), ...rateFields([cur], v.date || M.today())];
    },
    submit: (v) => {
      const c = M.account(s(), need(v.account, 'Primero agrega una cuenta')); keepRates(v, [c.cur], v.date);
      const x = M.addAccount(s(), { entity: v.entity, name: need(v.name, 'Escribe qué compraste'), cls: 'asset', sub: v.sub, cur: c.cur }, 0, v.date);
      M.buyAsset(s(), { date: v.date, from: c.id, asset: x.id, amount: cents(v.amount), memo: x.name });
    }
  };
}
export function billForm(dir: 'in' | 'out', e: string): Form {
  return {
    title: dir === 'in' ? 'Dinero por cobrar' : 'Cuenta por pagar', what: dir === 'in' ? 'Cobro agregado' : 'Pago pendiente agregado', values: { entity: e, cur: 'USD' },
    fields: (v) => [{ n: 'amount', label: 'Monto', t: 'money' }, { n: 'cur', label: 'Moneda', t: 'select', o: CUR }, ...rateFields([v.cur as M.Cur], M.today()), ...contactFields(v, dir === 'in' ? 'Quién debe' : 'A quién se debe', false), { n: 'memo', label: 'Concepto' },
      { n: 'due', label: dir === 'in' ? 'Se espera el' : 'Vence el', t: 'date', v: M.addDays(M.today(), 15) }, ...(s().entities.length > 1 ? [{ n: 'entity', label: 'Entidad', t: 'select', o: entities() } as Field] : []), { n: 'x', label: dir === 'in' ? 'Será ingreso solo cuando lo cobres.' : 'Será gasto solo cuando lo pagues.', t: 'note' }],
    submit: (v) => {
      const amount = cents(v.amount); if (!amount) throw new Error('Escribe un monto mayor que cero');
      keepRates(v, [v.cur as M.Cur], M.today());
      s().bills.push({ id: M.uid(), dir, entity: v.entity, contact: need(contactOf(v, dir === 'in' ? 'Cliente' : 'Proveedor'), 'Elige un contacto'), memo: need(v.memo, 'Escribe el concepto'), amount, cur: v.cur as M.Cur, issued: M.today(), due: need(v.due, 'Elige una fecha') });
    }
  };
}
export function settle(id: string): Form {
  const b = s().bills.find((x) => x.id === id)!, left = M.open(s(), b), inn = b.dir === 'in', paid = s().txs.filter((t) => t.ref === id);
  return {
    title: b.memo, button: inn ? 'Marcar como cobrado' : 'Marcar como pagado', what: inn ? 'Cobro registrado' : 'Pago registrado', values: { amount: plain(left) },
    fields: (v) => {
      const info: Field = { n: 'x', label: `${M.contactName(s(), b.contact)} · Faltan ${cash(left, b.cur, true)} de ${cash(b.amount, b.cur, true)} · Vence el ${day(b.due)}`, t: 'note' };
      if (!left) return [info];
      const o = [...(inn ? [] : payOptions().filter(([k]) => k === OWN || curOf(k) === b.cur)), ...accts((a) => a.entity === b.entity && a.cur === b.cur && (M.isCash(a) || (!inn && a.sub === 'card')))];
      if (!o.some(([k]) => k === v.account)) v.account = o[0]?.[0] ?? '';
      return [info, { n: 'amount', label: inn ? 'Monto cobrado' : 'Monto pagado', t: 'money' }, ...categoryFields(v, b.dir, b.entity), o.length ? { n: 'account', label: inn ? 'Entró en' : 'Pagado con', t: 'select', o } : { n: 'y', label: `Primero agrega una cuenta en ${b.cur}.`, t: 'note' }, dateField(), ...rateFields([b.cur], v.date || M.today())];
    },
    submit: left ? (v) => {
      keepRates(v, [b.cur], v.date);
      const amount = cents(v.amount), account = need(v.account, 'Elige una cuenta'), category = categoryOf(v, b.dir, b.entity);
      if (amount > M.open(s(), b)) throw new Error('Eso es más de lo que falta');
      if (inn) M.settle(s(), b, { date: v.date, account, category, amount }); else spend({ entity: b.entity, date: v.date, account, category, amount, memo: b.memo, contact: b.contact, cur: b.cur, ref: b.id });
    } : undefined,
    extra: () => `<div class="more"><div>${left && !b.cancelled ? btn('move-bill', 'Cambiar fecha', id) + btn('cancel-bill', 'Cancelar', id) : ''}</div>${paid.length ? `<span class="label">Pagos</span>${rows(paid.map((t) => ({ title: day(t.date), sub: t.void ? 'Anulado' : '', value: cash(Math.abs(t.lines[0].amt), b.cur, true), tone: t.void ? 'off' : '', act: 'tx', id: t.id })), '')}` : ''}</div>`
  };
}
export const moveBill = (id: string): Form => { const b = s().bills.find((x) => x.id === id)!; return { title: 'Cambiar fecha', what: 'Fecha cambiada', values: { due: b.due }, fields: () => [{ n: 'due', label: 'Nueva fecha', t: 'date' }], submit: (v) => { b.due = need(v.due, 'Elige una fecha'); } }; };
export function recurring(e: string, id = ''): Form {
  const r = s().recurring.find((x) => x.id === id);
  return {
    title: r ? r.name : 'Movimiento recurrente', what: 'Recurrente guardado', values: r ? { dir: r.dir, entity: r.entity, name: r.name, amount: plain(r.amount), account: r.account, category: r.category, day: String(r.day), off: r.off ? '1' : '' } : { dir: 'out', entity: e },
    fields: (v) => {
      const o = pickCash(v, v.entity, v.dir === 'out' ? (a) => a.sub === 'card' : undefined);
      return [{ n: 'dir', label: 'Tipo', t: 'seg', o: [['out', 'Gasto'], ['in', 'Ingreso']] }, { n: 'name', label: 'Nombre' }, { n: 'amount', label: `Monto en ${M.account(s(), v.account)?.cur ?? 'USD'}`, t: 'money' }, { n: 'day', label: 'Día del mes', t: 'number' },
        ...(s().entities.length > 1 ? [{ n: 'entity', label: 'Entidad', t: 'select', o: entities() } as Field] : []), ...categoryFields(v, v.dir, v.entity), o.length ? { n: 'account', label: 'Cuenta', t: 'select', o } : { n: 'x', label: 'Primero agrega una cuenta de banco o efectivo. Para planificar sin cuenta, usa el Planificador.', t: 'note' }, ...(r ? [{ n: 'off', label: 'En pausa', t: 'check' } as Field] : [])];
    },
    submit: (v) => {
      const d = Number(v.day); if (!(Number.isInteger(d) && d >= 1 && d <= 31)) throw new Error('El día va del 1 al 31');
      const x = { dir: v.dir as 'in' | 'out', entity: v.entity, name: need(v.name, 'Escribe un nombre'), amount: cents(v.amount), account: need(v.account, 'Elige una cuenta'), category: categoryOf(v, v.dir, v.entity), day: d, off: Boolean(v.off) };
      if (r) Object.assign(r, x); else s().recurring.push({ ...x, id: M.uid(), from: M.today(), skipped: [] });
    }
  };
}
export function confirmRecurring(key: string): Form {
  const [id, month] = key.split('|'), r = s().recurring.find((x) => x.id === id)!, a = M.account(s(), r.account);
  return {
    title: r.name, button: r.dir === 'in' ? 'Confirmar cobro' : 'Confirmar pago', what: 'Confirmado', values: { amount: plain(r.amount) },
    fields: (v) => [{ n: 'amount', label: `Monto en ${a.cur}`, t: 'money' }, dateField(), ...rateFields([a.cur], v.date || M.today()), { n: 'x', label: `${es(M.entity(s(), r.entity).name)} · ${es(a.name)}`, t: 'note' }],
    submit: (v) => { keepRates(v, [a.cur], v.date); M.move(s(), r.dir, { entity: r.entity, date: v.date, account: r.account, category: r.category, amount: cents(v.amount), memo: r.name, ref: r.id, month }); },
    extra: () => `<div class="more"><div>${btn('skip', 'Omitir este mes', key)}${btn('recurring', 'Editar', id)}</div></div>`
  };
}
export function budget(e: string): Form {
  const list = s().accounts.filter((a) => a.entity === e && a.cls === 'expense');
  return {
    title: 'Límites por categoría', what: 'Límites guardados', values: Object.fromEntries(list.map((a) => [a.id, plain(a.budget)])),
    fields: () => [{ n: 'x', label: 'En USD al mes. Déjalo vacío si no hay límite.', t: 'note' }, ...list.map((a): Field => ({ n: a.id, label: es(a.name), t: 'number', opt: true }))],
    submit: (v) => { for (const a of list) a.budget = v[a.id] ? cents(v[a.id], 'límite') : undefined; }
  };
}
export function txView(id: string): Form {
  const t = s().txs.find((x) => x.id === id)!, other = ctx.space === 'personal' ? ctx.shared : ctx.personal, twin = t.pair ? other.txs.find((x) => x.pair === t.pair && !x.void) : undefined;
  return {
    title: es(t.memo) || es(t.kind), button: 'Anular este registro', what: 'Registro anulado', values: {},
    fields: () => [{ n: 'x', label: `${es(M.entity(s(), t.entity).name)} · ${day(t.date)} · ${es(t.kind)}${t.contact ? ' · ' + M.contactName(s(), t.contact) : ''}`, t: 'note' },
      ...(t.void ? [{ n: 'y', label: `Anulado el ${day(t.void.at.slice(0, 10))}: ${t.void.reason}`, t: 'note' } as Field] : [{ n: 'reason', label: 'Motivo para anular', hint: `Sigue visible y deja de contar.${t.pair ? ' También se anula el registro vinculado.' : ''}` }])],
    submit: t.void ? undefined : (v) => { const why = need(v.reason, 'Escribe el motivo'); M.voidTx(s(), id, why); if (twin) M.voidTx(other, twin.id, why); },
    extra: () => `<div class="more"><span class="label">Los dos lados</span>${rows(t.lines.map((l) => { const a = M.account(s(), l.a), c = a.cls === 'asset' || a.cls === 'liability' ? a.cur : t.cur ?? 'USD'; return { title: es(a.name), sub: c === 'USD' ? es(a.cls) : `${es(a.cls)} · ${cash(l.usd, 'USD', true)}`, value: cash(c === 'USD' ? l.usd : l.amt, c, true) }; }), '')}</div>`
  };
}

/* ---------------------------------------------------------------- metas originales, tablero y ajustes */

export function reserveForm(goal: string): Form {
  const g = s().goals.find((x) => x.id === goal)!, me = M.main(s()).id, manual = g.rules.map((r, i) => [r, i] as const).filter(([r]) => !r.metric), set = (a: string) => s().reserves.find((r) => r.goal === goal && r.account === a)?.amount;
  return {
    title: g.name, what: 'Meta actualizada', values: Object.fromEntries(manual.map(([r, i]) => ['r' + i, r.met ? '1' : ''])),
    fields: (v) => {
      const o = pickCash(v, me), a = M.account(s(), v.account);
      return [{ n: 'x', label: `${cash(M.saved(s(), goal))} apartados de ${cash(g.price)}`, t: 'note' },
        ...(o.length ? [{ n: 'account', label: 'Cuenta', t: 'select', o } as Field, { n: 'set' + v.account, label: `Total apartado ahí (${a.cur})`, t: 'money', v: plain(set(v.account)) || '0', hint: 'El dinero sigue en la cuenta y sale de tu liquidez disponible.' } as Field] : []), ...manual.map(([r, i]): Field => ({ n: 'r' + i, label: r.text, t: 'check' }))];
    },
    submit: (v) => { if (v.account) M.reserve(s(), goal, v.account, cents(v['set' + v.account] || '0')); for (const [r, i] of manual) r.met = Boolean(v['r' + i]); }
  };
}
const num = (x: string) => { const n = Number(x); if (x === '' || !(n >= 0)) throw new Error('Escribe un número válido'); return n; };
export function lifeForm(): Form {
  const list = s().board.vision as any[];
  return {
    title: 'Actualizar Vida', what: 'Tablero actualizado', values: Object.fromEntries(list.flatMap((g) => [[g.id, String(g.current ?? '')], [g.id + 'S', g.status ?? ''], [g.id + 'F', String(g.from ?? '')], [g.id + 'R', g.reading?.title ?? '']])),
    fields: () => list.flatMap((g): Field[] => g.metric ? [] : [
      ...(g.kind === 'status' ? [] : [{ n: g.id, label: `${g.name}: actual${g.kind === 'kg' ? ' (kg)' : ''}`, t: 'number', opt: true } as Field]), ...(g.direction === 'down' ? [{ n: g.id + 'F', label: `${g.name}: peso inicial (kg)`, t: 'number', opt: true } as Field] : []),
      ...('reading' in g ? [{ n: g.id + 'R', label: 'Leyendo ahora', opt: true } as Field] : []), { n: g.id + 'S', label: `${g.name}: estado`, t: 'select', opt: true, o: [['not_started', 'Por empezar'], ['in_progress', 'En progreso'], ['completed', 'Lograda']] }]),
    submit: (v) => { for (const g of list) if (!g.metric) {
      if (g.kind !== 'status') g.current = v[g.id] === '' ? null : num(v[g.id]);
      if (g.direction === 'down') g.from = v[g.id + 'F'] === '' ? null : num(v[g.id + 'F']);
      if ('reading' in g) g.reading = v[g.id + 'R'].trim() ? { title: v[g.id + 'R'].trim(), status: 'En progreso' } : null;
      if (v[g.id + 'S']) g.status = v[g.id + 'S']; else if (g.kind === 'status') g.status = 'not_started'; else delete g.status;
    } }
  };
}
export function businessForm(): Form {
  const list = s().board.businesses as any[];
  return {
    title: 'Actualizar Negocios', what: 'Tablero actualizado',
    values: Object.fromEntries(list.flatMap((b, i) => [[`v${i}`, String(b.value)], [`a${i}`, b.action], ...b.milestones.map((m: any, j: number) => [`m${i}_${j}`, m.done ? '1' : '']), ...b.money.map((m: any, j: number) => [`$${i}_${j}`, String(m.value)])])),
    fields: () => list.flatMap((b, i): Field[] => [{ n: `v${i}`, label: `${b.name}: ${b.unit}`, t: 'number' }, ...b.money.map((m: any, j: number): Field => ({ n: `$${i}_${j}`, label: `${b.name}: ${m.label} (USD)`, t: 'number' })), ...b.milestones.flatMap((m: any, j: number): Field[] => (m.done === undefined ? [] : [{ n: `m${i}_${j}`, label: m.name, t: 'check' }])), { n: `a${i}`, label: 'Siguiente acción' }]),
    submit: (v) => list.forEach((b, i) => { b.value = num(v[`v${i}`]); b.action = v[`a${i}`]; b.money.forEach((m: any, j: number) => { m.value = num(v[`$${i}_${j}`]); }); b.milestones.forEach((m: any, j: number) => { if (m.done !== undefined) m.done = Boolean(v[`m${i}_${j}`]); }); })
  };
}
export function periodForm(): Form {
  const y = Number(M.today().slice(0, 4)) + 1;
  return {
    title: 'Nuevo período', what: 'Período agregado', values: { start: `${y}-01-01`, end: `${y}-03-31` }, fields: () => [{ n: 'start', label: 'Primer día', t: 'date' }, { n: 'end', label: 'Último día', t: 'date' }, { n: 'x', label: 'Tu registro actual se conserva.', t: 'note' }],
    submit: (v) => {
      if (!v.start || v.end < v.start || v.end > M.addDays(v.start, 370)) throw new Error('Elige un período de hasta un año');
      if (s().challenges.some((c) => v.start <= c.end && v.end >= c.start)) throw new Error('Se cruza con otro período');
      s().challenges.push({ start: v.start, end: v.end });
    }
  };
}
export function entityForm(id = ''): Form {
  const e = s().entities.find((x) => x.id === id);
  return {
    title: e ? es(e.name) : 'Nuevo negocio', what: e ? 'Entidad actualizada' : 'Negocio agregado', values: e ? { name: es(e.name), share: e.share === null ? '' : String(e.share), legal: e.legal ?? '', tax: String(e.taxRate ?? '') } : {},
    fields: () => [{ n: 'name', label: 'Nombre' }, ...(e?.kind === 'personal' || ours() ? [] : [{ n: 'share', label: 'Tu participación %', t: 'number', opt: true, hint: 'Vacío: no suma a tu patrimonio consolidado.' } as Field]),
      ...(e && e.kind !== 'business' ? [] : [{ n: 'legal', label: 'Estructura legal', opt: true, hint: 'Por ejemplo: LLC, SRL, sin registrar' } as Field, { n: 'tax', label: 'Impuesto estimado %', t: 'number', opt: true, hint: 'Solo para estimar. Confírmalo con tu contador.' } as Field])],
    submit: (v) => {
      const name = need(v.name, 'Escribe un nombre'), x = e ?? M.addEntity(s(), 'business', name);
      x.name = name; if (x.kind !== 'personal' && !ours()) x.share = pctOf(v.share) ?? null; if (x.kind === 'business') { x.legal = v.legal; x.taxRate = pctOf(v.tax); }
    }
  };
}
export const rateForm = (): Form => ({
  title: 'Tasa de cambio', what: 'Tasa guardada', values: { cur: 'DOP' }, fields: (v) => [{ n: 'cur', label: 'Moneda', t: 'select', o: CUR.slice(1) }, { n: 'rate', label: `${v.cur} por 1 USD`, t: 'number' }, dateField(), { n: 'source', label: 'Fuente', hint: 'Por ejemplo: Banco Central' }],
  submit: (v) => M.setRate(s(), v.date, v.cur as M.Cur, Number(v.rate), need(v.source, 'Escribe la fuente'))
});
export const decisionForm = (e: string): Form => ({
  title: 'Nueva decisión', what: 'Decisión guardada', values: { entity: e }, fields: () => [{ n: 'title', label: 'Qué se decidió' }, { n: 'verdict', label: 'Conclusión', t: 'select', o: ['Aprobar', 'Posponer', 'Rechazar', 'Requiere información'].map((x) => [x, x]) }, { n: 'reason', label: 'Motivo, con cifras', t: 'area' }],
  submit: (v) => { s().decisions.push({ id: M.uid(), date: M.today(), title: need(v.title, 'Escribe la decisión'), verdict: need(v.verdict, 'Elige una conclusión'), reason: need(v.reason, 'Escribe el motivo'), entity: v.entity }); }
});
export { esc, monthName };
