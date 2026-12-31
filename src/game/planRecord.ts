import { unitKindSet } from './units';
import type { Position, UnitKind } from './types';
import { validCallsign } from './veteranIdentity';

/** Per-army annotations. No game state, visibility, virtual moves or command history. */
export interface ArmyPlanRecord {
  army: string;
  missions?: { path: string; mission: 'march' | 'guard' | 'capture' | 'engage'; group?: string }[];
  goals?: { title: string; done: boolean; at?: Position }[];
  queue?: { factory: Position; kind: UnitKind; due: number }[];
  favorites?: string[];
  pins: { at: Position; kind: 'attack' | 'defend' | 'rally' }[];
  routes: Position[][];
  hidden: boolean;
  names: [string, string][];
  groups: { name: string; members: string[] }[];
  destinations: [string, Position][];
}
export interface PlanBoard {
  board: { width: number; height: number };
  units: readonly { id: string; owner: string; position?: Position }[];
}

const shape = (v: unknown, size: number): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === size;
/** The key callback accepts a valid row by returning its identifier. */
function unique(list: unknown, key: (row: unknown) => string | undefined) {
  if (!Array.isArray(list)) return false;
  const seen = new Set<string>();
  for (const item of list) {
    const id = key(item);
    if (id === undefined || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

export function validPlans(value: unknown, state: PlanBoard, armies: readonly string[]): value is ArmyPlanRecord[] {
  const coord = (x: unknown, size: number) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < size;
  const point = (p: unknown) => shape(p, 2) && coord(p.x, state.board.width) && coord(p.y, state.board.height);
  const name = (n: unknown): n is string => validCallsign(n) && n === n.trim();
  return (
    Array.isArray(value) &&
    value.length <= armies.length &&
    unique(value, (v) => {
      if (
        !shape(v, 7 + ['favorites', 'goals', 'queue', 'missions'].filter((k) => !!v && Object.hasOwn(v, k)).length) ||
        typeof v.army !== 'string' ||
        !armies.includes(v.army) ||
        typeof v.hidden !== 'boolean'
      )
        return;
      const own = new Set(state.units.filter((u) => u.owner === v.army).map((u) => u.id));
      const member = (id: unknown) => (typeof id === 'string' && own.has(id) ? id : undefined);
      if (v.favorites !== undefined && !unique(v.favorites, member)) return;
      if (
        v.goals !== undefined &&
        (!Array.isArray(v.goals) ||
          !v.goals.every(
            (g) =>
              shape(g, g?.at === undefined ? 2 : 3) &&
              typeof g.title === 'string' &&
              g.title.trim() &&
              g.title.length <= 60 &&
              typeof g.done === 'boolean' &&
              (g.at === undefined || point(g.at)),
          ))
      )
        return;
      if (
        v.queue !== undefined &&
        !unique(v.queue, (r) =>
          shape(r, 3) &&
          typeof r.kind === 'string' &&
          unitKindSet.has(r.kind) &&
          typeof r.due === 'number' &&
          Number.isSafeInteger(r.due) &&
          r.due > 0 &&
          shape(r.factory, 2) &&
          point(r.factory)
            ? [r.factory.x, r.factory.y, r.due].join(',')
            : undefined,
        )
      )
        return;
      const pairs = (a: unknown, test: (v: unknown) => boolean) => unique(a, (p) => (Array.isArray(p) && p.length === 2 && test(p[1]) ? member(p[0]) : undefined));
      const groups = unique(v.groups, (g) =>
        shape(g, 2) && name(g.name) && g.name.length <= 24 && Array.isArray(g.members) && g.members.length > 0 && unique(g.members, member) ? g.name.toLowerCase() : undefined,
      );
      const pins = Array.isArray(v.pins) && v.pins.every((p) => shape(p, 2) && point(p.at) && (p.kind === 'attack' || p.kind === 'defend' || p.kind === 'rally'));
      const routes = Array.isArray(v.routes) && v.routes.every((r) => Array.isArray(r) && r.length > 0 && r.every(point));
      const aliases = pairs(v.names, name) && unique(v.names, (p) => (Array.isArray(p) ? p[1].toLowerCase() : undefined));
      if (v.missions !== undefined) {
        if (!pins || !routes || !groups || !Array.isArray(v.missions) || v.missions.length > 8) return;
        const plan = v as unknown as ArmyPlanRecord;
        const paths = planPaths(plan);
        if (
          !unique(v.missions, (m) =>
            shape(m, m && Object.hasOwn(m, 'group') ? 3 : 2) &&
            typeof m.path === 'string' &&
            paths.has(m.path) &&
            typeof m.mission === 'string' &&
            ['march', 'guard', 'capture', 'engage'].includes(m.mission) &&
            (m.group === undefined || plan.groups.some((g) => g.name === m.group))
              ? JSON.stringify([m.path, m.group, m.mission])
              : undefined,
          )
        )
          return;
      }
      return pins && routes && aliases && groups && pairs(v.destinations, point) ? v.army : undefined;
    })
  );
}

function planPaths(p: ArmyPlanRecord) {
  return new Set([...p.pins.map((pin) => [pin.at]), ...(p.goals ?? []).flatMap((g) => (g.at && !g.done ? [[g.at]] : [])), ...p.routes].map((r) => JSON.stringify(r)));
}
/** Remove lost units even if the army's own panel hasn't opened since combat. */
export function prunePlans(plans: ArmyPlanRecord[], state: PlanBoard): ArmyPlanRecord[] {
  return plans.flatMap((p) => {
    const own = new Map(state.units.filter((u) => u.owner === p.army).map((u) => [u.id, u]));
    const favorites = p.favorites?.filter((id) => own.has(id));
    const names = p.names.filter(([id]) => own.has(id));
    const groups = p.groups.map((g) => ({ name: g.name, members: g.members.filter((id) => own.has(id)) })).filter((g) => g.members.length);
    const missions = p.missions?.filter((m) => (!m.group || groups.some((g) => g.name === m.group)) && planPaths(p).has(m.path));
    const destinations = p.destinations.filter(([id, pos]) => {
      const unit = own.get(id);
      return unit && (unit.position?.x !== pos.x || unit.position?.y !== pos.y);
    });
    return favorites?.length || p.queue?.length || p.goals?.length || names.length || groups.length || destinations.length || p.pins.length || p.routes.length
      ? [{ ...p, ...(missions ? { missions } : {}), ...(favorites ? { favorites } : {}), names, groups, destinations }]
      : [];
  });
}
