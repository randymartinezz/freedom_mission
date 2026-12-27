/* The one control that changes between private and shared, and who is greeted. */
import * as M from './model.ts';
import { WHO } from './habits.ts';
import { ctx } from './ctx.ts';

export const workspace = () => `<span class="ws"><label class="sr" for="ws">Espacio</label><select id="ws" data-space>${([['personal', 'Personal'], ['shared', 'En pareja']] as const).map(([k, n]) => `<option value="${k}"${ctx.space === k ? ' selected' : ''}>${n}</option>`).join('')}</select></span>`;
/** By the clock of the person's own time zone. */
export function greeting(now = new Date()): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: M.zone() }).format(now));
  return `${h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'}, ${WHO[ctx.me]}.`;
}
