import { isPropertyTerrainKind } from './facilities';
import type { FourArmyMap } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { FOUR_ARMY_UNIT_CEILING, inFourArmyStartZone } from './fourArmySetup';
import { fourArmyUnitLimit, isExpandedBattle, type ExpandedBattle } from './smallBattle';
import { manhattanDistance, positionKey, terrainRules } from './terrain';
import type { Position } from './types';
import { unitStats } from './units';

export const MANUAL_HANDICAP_GOLD_LIMIT = 1_000_000;
export interface HandicapAmount {
  gold: number;
  /** Added units in v1, a signed change from the authored roster in v2. */
  units: number;
}
export type FourArmyHandicap = { version: 1; mode: 'auto' } | { version: 1 | 2; mode: 'manual'; teams: Partial<Record<FourArmyId, HandicapAmount>> };
type TeamRoster = Pick<ExpandedBattle, 'participants' | 'teams'>;
type Reinforcement = 'infantry' | 'recon';

export function fourArmyTeamGroups(match: TeamRoster) {
  return FOUR_ARMY_IDS.flatMap((team) => {
    const members = match.participants.filter((army) => match.teams[army] === team);
    return members.length ? [{ team, members }] : [];
  });
}
export function unevenFourArmyTeams(match: TeamRoster): boolean {
  return match.participants.length >= 3 && new Set(fourArmyTeamGroups(match).map(({ members }) => members.length)).size > 1;
}

export function allowsManualFourArmyHandicap(match: TeamRoster): boolean {
  const teams = fourArmyTeamGroups(match).length;
  return match.participants.length >= 3 && teams >= 2 && teams < match.participants.length;
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export function validFourArmyHandicap(value: unknown, match: TeamRoster): value is FourArmyHandicap {
  if (!record(value) || (value.version !== 1 && value.version !== 2)) return false;
  if (value.version === 1 ? !unevenFourArmyTeams(match) : !allowsManualFourArmyHandicap(match)) return false;
  if (value.mode === 'auto') return value.version === 1 && Object.keys(value).length === 2;
  if (value.mode !== 'manual' || Object.keys(value).length !== 3 || !record(value.teams)) return false;
  const teams = new Set<string>(fourArmyTeamGroups(match).map(({ team }) => team));
  const minUnits = value.version === 1 ? 0 : -FOUR_ARMY_UNIT_CEILING;
  return Object.entries(value.teams).every(
    ([team, amount]) =>
      teams.has(team) &&
      record(amount) &&
      Object.keys(amount).length === 2 &&
      whole(amount.gold, 0, MANUAL_HANDICAP_GOLD_LIMIT) &&
      whole(amount.units, minUnits, FOUR_ARMY_UNIT_CEILING),
  );
}

export function fourArmyOpeningResources(map: FourArmyMap, army: FourArmyId) {
  const units = map.units.filter((unit) => unit.owner === army);
  const properties = map.board.terrain.flat().filter((tile) => tile.owner === army && isPropertyTerrainKind(tile.kind));
  return {
    units,
    properties: properties.length,
    income: properties.filter((tile) => tile.kind !== 'supplyDepot').length * 1000,
    gold: map.players[army].gold,
    value: units.reduce((total, unit) => total + unitStats[unit.kind].cost, 0),
  };
}

/** The opening before this handicap, including any selected coastal or reinforced deployment. */
export function fourArmyHandicapRequests(map: FourArmyMap, handicap?: FourArmyHandicap) {
  if (!isExpandedBattle(map.match)) return [];
  const teams = fourArmyTeamGroups(map.match).map((group) => {
    const assets = group.members.map((army) => fourArmyOpeningResources(map, army));
    return {
      ...group,
      gold: assets.reduce((total, army) => total + army.gold, 0),
      value: assets.reduce((total, army) => total + army.value, 0),
      income: assets.reduce((total, army) => total + army.income, 0),
    };
  });
  const largest = teams.reduce((a, b) => (a.members.length >= b.members.length ? a : b));
  return teams.map((team) => {
    const difference = largest.members.length - team.members.length;
    const alreadySupported = handicap?.mode === 'auto' && difference > 0 && team.value >= largest.value && team.income >= largest.income;
    const automatic = handicap?.mode === 'auto' && difference > 0 && !alreadySupported;
    const manual = handicap?.mode === 'manual' ? handicap.teams[team.team] : undefined;
    return {
      ...team,
      extraGold: automatic ? Math.min(difference * 3000, Math.max(0, Math.floor((largest.gold - team.gold) / 2000)) * 1000) : (manual?.gold ?? 0),
      extraUnits: automatic ? difference * 2 : Math.max(0, manual?.units ?? 0),
      removeUnits: Math.max(0, -(manual?.units ?? 0)),
      budget: automatic ? Math.min(difference * 6000, Math.max(0, Math.floor((largest.value - team.value) / 2))) : Infinity,
      alreadySupported,
    };
  });
}

function adjacent({ x, y }: Position): Position[] {
  return [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
}

function reinforcementCells(map: FourArmyMap, army: FourArmyId, occupied: Set<string>, bridges: Set<string>) {
  const zone = map.setup!.startZones[army];
  const home = map.capitals[army];
  const margin = { x: zone.x - 1, y: zone.y - 1, width: zone.width + 2, height: zone.height + 2 };
  const tileAt = (p: Position) => map.board.terrain[p.y]?.[p.x]?.kind;
  const cells: Position[] = [];
  for (let y = zone.y; y < zone.y + zone.height; y++) {
    for (let x = zone.x; x < zone.x + zone.width; x++) {
      const kind = tileAt({ x, y });
      if (kind === 'plain' || kind === 'forest') cells.push({ x, y });
    }
  }
  cells.sort((a, b) => manhattanDistance(a, home) - manhattanDistance(b, home) || a.y - b.y || a.x - b.x);
  const open = (p: Position, kind: Reinforcement) => {
    const terrain = tileAt(p);
    return terrain !== undefined && !occupied.has(positionKey(p)) && (bridges.has(positionKey(p)) || Number.isFinite(terrainRules[terrain].movement[kind]));
  };
  // A new occupied cell must leave its adjacent routes connected, including across the start-zone boundary.
  const hasPassage = (cell: Position, kind: Reinforcement) => {
    const neighbours = adjacent(cell).filter((p) => open(p, kind));
    if (neighbours.length < 2) return neighbours.length === 0;
    const queue = [neighbours[0]!];
    const visited = new Set([positionKey(cell), positionKey(queue[0]!)]);
    for (const p of queue) {
      for (const next of adjacent(p)) {
        const key = positionKey(next);
        if (visited.has(key) || !inFourArmyStartZone(next, margin) || !open(next, kind)) continue;
        visited.add(key);
        queue.push(next);
      }
    }
    return neighbours.every((p) => visited.has(positionKey(p)));
  };
  return (kind: Reinforcement) =>
    cells.find((cell) => {
      const key = positionKey(cell);
      return (
        !bridges.has(key) &&
        open(cell, kind) &&
        adjacent(cell).filter((p) => open(p, kind)).length >= 2 &&
        hasPassage(cell, 'infantry') &&
        (!open(cell, 'recon') || hasPassage(cell, 'recon'))
      );
    });
}

function removeOpeningUnits(map: FourArmyMap, members: FourArmyId[], count: number) {
  const loaded = new Set(map.units.flatMap((unit) => (unit.embarkedIn ? [unit.embarkedIn] : [])));
  const removals = members.flatMap((army, site) => {
    const roster = map.units.filter((unit) => unit.owner === army);
    const capturer = roster.find((unit) => unitStats[unit.kind].capturePower > 0) ?? roster[0];
    const transport = roster.find((unit) => unit.kind === 'landingShip' || unit.kind === 'transportHelicopter');
    return roster
      .filter((unit) => unit !== capturer && unit !== transport && !unit.embarkedIn && !loaded.has(unit.id))
      .reverse()
      .map((unit, index) => ({ id: unit.id, index, site }));
  });
  removals.sort((a, b) => a.index - b.index || a.site - b.site);
  const removed = new Set(removals.slice(0, count).map(({ id }) => id));
  map.units = map.units.filter((unit) => !removed.has(unit.id));
}

/** Apply setup adjustments to a newly generated opening, before any reserve is activated. */
export function applyFourArmyHandicap(map: FourArmyMap): FourArmyMap {
  const match = map.match;
  if (!isExpandedBattle(match) || !match.handicap || !map.setup) return map;
  const requests = fourArmyHandicapRequests(map, match.handicap);
  const sites = match.siteArmies ?? match.participants;
  let nextUnitId = map.units.length + 1;
  for (const request of requests) {
    if (request.removeUnits)
      removeOpeningUnits(
        map,
        sites.filter((army) => request.members.includes(army)),
        request.removeUnits,
      );
  }
  const occupied = new Set(map.units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : [])));
  const bridges = new Set((map.bridges ?? []).map(({ position }) => positionKey(position)));
  const armyCounts = Object.fromEntries(match.participants.map((army) => [army, map.units.filter((unit) => unit.owner === army).length])) as Record<FourArmyId, number>;
  for (const request of requests) {
    const members = sites.filter((army) => request.members.includes(army));
    const each = Math.floor(request.extraGold / members.length);
    members.forEach((army, i) => {
      map.players[army].gold += each + Number(i < request.extraGold % members.length);
    });
    if (!request.extraUnits) continue;
    const placements = members.map((army) => reinforcementCells(map, army, occupied, bridges));
    let budget = request.budget;
    for (let index = 0; index < request.extraUnits && map.units.length < FOUR_ARMY_UNIT_CEILING; index++) {
      let placed = false;
      for (let attempt = 0; attempt < members.length && !placed; attempt++) {
        const slot = (index + attempt) % members.length;
        const army = members[slot]!;
        if (armyCounts[army] >= fourArmyUnitLimit(match, map.setup.unitLimitPerArmy, army, map.setup.version)) continue;
        const kinds: Reinforcement[] = index % 2 === 0 ? ['infantry', 'recon'] : ['recon', 'infantry'];
        for (const kind of kinds) {
          const { cost, ammo, fuel } = unitStats[kind];
          if (budget < cost) continue;
          const position = placements[slot]!(kind);
          if (!position) continue;
          map.units.push({ id: `u${nextUnitId++}`, owner: army, position, kind, hp: 100, ammo, fuel, hasMoved: false, hasActed: false });
          occupied.add(positionKey(position));
          armyCounts[army]++;
          budget -= cost;
          placed = true;
          break;
        }
      }
      if (!placed) break;
    }
  }
  return map;
}
