/* Who is here and which workspace is on screen. */
import type { State } from './model.ts';
import type { Slot } from './habits.ts';

export type Space = 'personal' | 'shared';
export const ctx: { space: Space; me: Slot; personal: State; shared: State } = { space: 'personal', me: 'randy', personal: null as any, shared: null as any };
export const now = () => ctx[ctx.space];
export const ours = () => ctx.space === 'shared';
