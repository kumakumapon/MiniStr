export const layoutKey = 'ministr.assistLayout';
export const layoutKeys = { phone: 'ministr.assistLayout.phone', wide: 'ministr.assistLayout.wide' };
export const layouts = {
  reset: '0/plan/commander/organizer/compare/groups',
  command: '0/commander/plan/groups/-organizer/-compare',
  production: '0/organizer/compare/groups/plan/-commander',
  minimal: '0/plan/-commander/-organizer/-compare/-groups',
};
export const tools = ['plan', 'commander', 'organizer', 'compare', 'groups'] as const;
export type Tool = (typeof tools)[number];
export function readLayout(raw: string | null) {
  if (!raw || raw.length > 200) return;
  const [flag, ...order] = raw.split('/');
  if ((flag !== '0' && flag !== '1') || order.length !== tools.length) return;
  const keys = order.map((x) => x.replace(/^-/, ''));
  if (!tools.every((k) => keys.includes(k))) return;
  return { compact: flag === '1', order: keys as Tool[], hidden: new Set(tools.filter((k) => order.includes('-' + k))) };
}
