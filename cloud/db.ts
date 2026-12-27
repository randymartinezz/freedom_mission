import { createClient } from '@supabase/supabase-js';

export const url: string = import.meta.env.VITE_SUPABASE_URL ?? '';
const key: string = import.meta.env.VITE_SUPABASE_KEY ?? '';
export const configured = Boolean(url && key);
export const sb = createClient(url || 'http://localhost', key || 'none');

export type Day = { items: Record<string, number>; saved: boolean };
export type Entity = { id: string; kind: 'personal' | 'family' | 'business'; name: string; position: number };
export type Workspace = {
  entities: Entity[];
  personal: string;
  board: Record<string, any>;
  challenge: { start: string; end: string };
  days: Record<string, Day>;
};

function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

// The API answers at most 1,000 rows at a time.
async function all(table: string, order: string[], entity?: string): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    let q = sb.from(table).select('*');
    if (entity) q = q.eq('entity_id', entity);
    for (const o of order) q = q.order(o);
    const page = must(await q.range(rows.length, rows.length + 999)) as any[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** null means nobody has set the workspace up yet (or this user has no access). */
export async function open(): Promise<Workspace | null> {
  const entities = (await all('entities', ['position', 'id'])) as Entity[];
  const personal = entities.find((e) => e.kind === 'personal')?.id;
  if (!personal) return null;
  const [items, challenges, logs] = await Promise.all([
    all('vision_items', ['section'], personal),
    all('challenges', ['starts_on'], personal),
    all('daily_logs', ['day'], personal)
  ]);
  const last = challenges[challenges.length - 1];
  return {
    entities,
    personal,
    board: Object.fromEntries(items.map((i) => [i.section, i.data])),
    challenge: { start: last.starts_on, end: last.ends_on },
    days: Object.fromEntries(logs.map((l) => [l.day, { items: l.items, saved: l.saved }]))
  };
}

export async function setUp(file: unknown) {
  must(await sb.rpc('set_up', { p: file }));
}

export async function importDays(entity: string, days: unknown): Promise<number> {
  return must(await sb.rpc('import_days', { e: entity, days })) as number;
}

export async function saveDay(entity: string, day: string, entry: Day) {
  const { error } = await sb.from('daily_logs').upsert({ entity_id: entity, day, ...entry });
  if (error) throw new Error(error.message);
}

export async function addBusiness(name: string) {
  must(await sb.rpc('add_business', { n: name }));
}

export async function backup(w: Workspace) {
  return {
    format: 'freedom-mission',
    version: 2,
    exported_at: new Date().toISOString(),
    board: w.board,
    challenge: w.challenge,
    days: w.days,
    tables: {
      entities: await all('entities', ['position', 'id']),
      entity_members: await all('entity_members', ['entity_id', 'user_id']),
      vision_items: await all('vision_items', ['entity_id', 'section']),
      challenges: await all('challenges', ['id']),
      daily_logs: await all('daily_logs', ['entity_id', 'day']),
      audit_log: await all('audit_log', ['id'])
    }
  };
}
