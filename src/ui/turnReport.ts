import { isPropertyTerrainKind, type PropertyTerrainKind } from '../game/facilities';
import { manhattanDistance, positionKey } from '../game/terrain';
import type { GameState, Position, TerrainKind, Unit, UnitKind } from '../game/types';
import { unitStats } from '../game/units';
import { weaponAmmo, weaponsForUnit } from '../game/weapons';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

export interface TurnReportItem {
  text: string;
  important: boolean;
  position?: Position;
  marker?: 'damage' | 'ownership';
}
export interface TurnReport {
  round: number;
  partial: boolean;
  items: TurnReportItem[];
}

type OwnUnit = Pick<Unit, 'id' | 'position' | 'kind' | 'hp' | 'fuel' | 'ammo' | 'secondaryAmmo'>;
type Contact = { kind: UnitKind; position: Position };
type Site = { position: Position; kind: PropertyTerrainKind; owner?: string; points?: number };
interface Observation {
  own: Map<string, OwnUnit>;
  contacts: Map<string, Contact>;
  sites: Map<string, Site>;
  goals: Position[];
  escorts: Set<string>;
  income: number;
  rules: Pick<GameState, 'ruleVersion' | 'tactics'>;
}

/** Only projected contacts may enter here. Property ownership is public, capture points require visibility. */
export function reportObservation(input: {
  units: OwnUnit[];
  enemies: Pick<OwnUnit, 'id' | 'kind' | 'position'>[];
  terrain: { kind: TerrainKind; owner?: string; capturePoints?: number }[][];
  visible: ReadonlySet<string>;
  goals: Position[];
  escorts?: string[];
  income: number;
  rules: Observation['rules'];
}): Observation {
  const contacts = new Map<string, Contact>();
  for (const { id, kind, position } of input.enemies) if (position) contacts.set(id, { kind, position });
  const sites = new Map<string, Site>();
  input.terrain.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (!isPropertyTerrainKind(tile.kind)) return;
      const position = { x, y };
      const key = positionKey(position);
      sites.set(key, { kind: tile.kind, owner: tile.owner, position, points: input.visible.has(key) ? tile.capturePoints : undefined });
    }),
  );
  return {
    own: new Map(input.units.map((unit) => [unit.id, unit])),
    contacts,
    sites,
    goals: input.goals,
    escorts: new Set(input.escorts),
    income: input.income,
    rules: input.rules,
  };
}

// The outgoing army cannot merge or move its own troops between turns. The observation just
// before handover separates incoming damage from start-of-turn repairs, even with no net HP loss.
interface Interval {
  start: Observation;
  last: Observation;
  sightings: Map<string, Contact & { round: number }>;
  captures: Map<string, { points: number; round: number }>;
  partial: boolean;
}

function begin(view: Observation, round: number, partial: boolean): Interval {
  const sightings = new Map<string, Contact & { round: number }>();
  for (const [id, contact] of view.contacts) sightings.set(id, { ...contact, round });
  return { start: view, last: view, sightings, captures: new Map(), partial };
}

function record(interval: Interval, view: Observation, round: number): Interval {
  const sightings = new Map(interval.sightings);
  for (const [id, contact] of view.contacts) sightings.set(id, { ...contact, round });
  const captures = new Map(interval.captures);
  for (const [key, site] of view.sites) {
    const prior = interval.last.sites.get(key);
    if (site.owner !== prior?.owner) captures.delete(key);
    if (site.points !== undefined && site.points < (prior?.points ?? 20)) captures.set(key, { points: site.points, round });
  }
  return { ...interval, last: view, sightings, captures };
}

const siteNames: Record<PropertyTerrainKind, [string, string]> = {
  capital: ['司令部', 'HQ'],
  city: ['都市', 'City'],
  factory: ['工場', 'Factory'],
  port: ['港湾', 'Port'],
  airport: ['空港', 'Airport'],
  supplyDepot: ['前線補給所', 'Supply depot'],
};

function finish(viewer: string, interval: Interval, prior: Observation, round: number, en: boolean): TurnReport {
  const { start, last: view, captures, sightings, partial } = interval;
  const names = en ? englishUnitNames : japaneseUnitNames;
  const items: { priority: number; item: TurnReportItem }[] = [];
  function add(priority: number, text: string, position?: Position, important = priority <= 2, marker?: TurnReportItem['marker']) {
    items.push({ priority, item: { text, important, ...(marker ? { marker } : {}), ...(position ? { position } : {}) } });
  }
  const goals = new Set(view.goals.map(positionKey));
  const enemies = [...view.contacts.values()];
  const threatened = (p: Position) => enemies.some((contact) => manhattanDistance(contact.position, p) <= 1);
  for (const [key, site] of view.sites) {
    const { position, owner, kind } = site;
    const old = start.sites.get(key);
    const critical = goals.has(key) || (kind === 'capital' && old?.owner === viewer);
    const name = siteNames[kind][en ? 1 : 0];
    const capture = captures.get(key);
    if (old?.owner === viewer && owner !== viewer) {
      add(critical ? 0 : 1, en ? `${name} lost` : `${name}を喪失`, position, true, 'ownership');
    } else if (capture && (owner === viewer || goals.has(key))) {
      const when = site.points === capture.points ? '' : en ? ` (seen R${capture.round})` : `（R${capture.round}に確認）`;
      add(critical ? 0 : 1, (en ? `${name} under capture · ${capture.points} left` : `${name}の占領進行 · 残り${capture.points}`) + when, position);
    } else if (old && owner !== old.owner) {
      add(critical ? 0 : 3, en ? `${name} changed hands` : `${name}の所属が変化`, position, critical, 'ownership');
    } else if (kind === 'capital' && owner === viewer && threatened(position)) {
      add(0, en ? 'Enemy near HQ' : '司令部に敵が接近', position);
    } else continue;
    goals.delete(key);
  }
  for (const goal of view.goals) if (goals.delete(positionKey(goal)) && threatened(goal)) add(0, en ? 'Enemy near objective' : '作戦目標に敵が接近', goal);

  for (const [id, original] of start.own) {
    const unit = view.own.get(id);
    const before = prior.own.get(id);
    const name = names[original.kind];
    const priority = start.escorts.has(id) ? 0 : 2;
    if (!unit) {
      add(priority, en ? `${name} lost` : `${name}を喪失`, before?.position ?? original.position, true, 'damage');
      continue;
    }
    const { kind, position, hp } = unit;
    const low = Math.min(hp, before?.hp ?? hp);
    if (low < original.hp) add(priority, en ? `${name} damaged · HP −${original.hp - low}` : `${name}が損傷 · HP −${original.hp - low}`, position, true, 'damage');
    if (hp > low) add(5, en ? `${name} repaired · HP +${hp - low}` : `${name}を修理 · HP +${hp - low}`, position);
    const fuel = unit.fuel ?? unitStats[kind].fuel;
    if (fuel < unitStats[kind].fuel / 3) add(4, en ? `${name} low fuel · ${fuel}` : `${name}の燃料残り${fuel}`, position, fuel === 0);
    let supplied = before !== undefined && fuel > (before.fuel ?? unitStats[kind].fuel);
    const ammo = weaponsForUnit(kind, view.rules).map((weapon, index) => {
      const slot = index === 0 ? 0 : 1;
      const remaining = weaponAmmo(unit, slot);
      if (before && remaining > weaponAmmo(before, slot)) supplied = true;
      return remaining < weapon.ammo / 3 ? remaining : undefined;
    });
    const lowest = Math.min(...ammo.filter((n) => n !== undefined));
    if (Number.isFinite(lowest)) add(4, en ? `${name} low ammo · ${lowest}` : `${name}の弾薬残り${lowest}`, position, lowest === 0);
    if (supplied) add(5, en ? `${name} resupplied` : `${name}を補給`, position);
  }
  for (const [id, contact] of sightings) {
    const name = names[contact.kind];
    if (!view.contacts.has(id)) add(3, en ? `Enemy ${name} · last seen R${contact.round}` : `敵${name} · 最終目撃 R${contact.round}`, contact.position);
    else if (!start.contacts.has(id)) add(3, en ? `Enemy spotted · ${name}` : `敵${name}を新たに確認`, contact.position);
  }
  if (view.income) add(5, en ? `Income +${view.income}` : `収入 +${view.income}`);
  return { round, partial, items: items.sort((a, b) => a.priority - b.priority).map(({ item }) => item) };
}

type Frame<A> = {
  round: number;
  pending: Map<A, Interval>;
  complete: Map<A, [TurnReport, TurnReport]>;
};

export function createReports<S extends object, A extends string>(adapter: {
  round(state: S): number;
  active(state: S): A | undefined;
  viewers(state: S): readonly A[];
  observe(state: S, viewer: A): Observation | undefined;
}) {
  let history = new WeakMap<S, Frame<A>>();
  let frame: Frame<A> = { round: 1, pending: new Map(), complete: new Map() };

  function remember(state: S) {
    history.set(state, frame);
  }
  function reset(state: S, partial = false) {
    history = new WeakMap();
    const round = adapter.round(state);
    frame = { round, pending: new Map(), complete: new Map() };
    for (const viewer of adapter.viewers(state)) {
      const view = adapter.observe(state, viewer);
      if (!view) continue;
      const interval = begin(view, round, partial);
      if (viewer !== adapter.active(state)) frame.pending.set(viewer, interval);
      else if (!partial) frame.complete.set(viewer, [finish(viewer, interval, view, round, false), finish(viewer, interval, view, round, true)]);
    }
    remember(state);
  }

  function advance(before: S, after: S) {
    const round = adapter.round(after);
    const active = adapter.active(after);
    const previous = adapter.active(before);
    const next: Frame<A> = { round, pending: new Map(), complete: new Map() };
    for (const viewer of adapter.viewers(after)) {
      const report = frame.complete.get(viewer);
      if (report) next.complete.set(viewer, report);
      if (viewer === previous && active === viewer && adapter.round(before) === round) continue;
      const view = adapter.observe(after, viewer);
      if (!view) {
        next.complete.delete(viewer);
        continue;
      }
      const waiting = frame.pending.get(viewer);
      if (active === viewer) {
        const interval = waiting ? record(waiting, view, round) : begin(view, round, false);
        const prior = waiting?.last ?? view;
        next.complete.set(viewer, [finish(viewer, interval, prior, round, false), finish(viewer, interval, prior, round, true)]);
      } else {
        next.pending.set(viewer, waiting ? record(waiting, view, round) : begin(view, round, false));
      }
    }
    frame = next;
    remember(after);
  }

  function rewind(state: S) {
    const saved = history.get(state);
    if (saved) frame = saved;
    else reset(state, true);
  }

  function get(viewer: A, en: boolean): TurnReport {
    return frame.complete.get(viewer)?.[en ? 1 : 0] ?? { round: frame.round, items: [], partial: true };
  }
  return { reset, advance, get, remember, rewind };
}
