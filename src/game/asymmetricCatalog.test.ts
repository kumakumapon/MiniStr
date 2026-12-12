import { expect, it } from 'vitest';
import { isObservedFourArmyCommand, chooseFourArmyCpuCommand } from '../ai/fourArmyCpu';
import { crossingDistances } from '../ai/crossing';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { asymmetricDuelData } from './asymmetricDuels';
import { authoredBattlefield, authoredFourSources, HIGHLAND_HOMELAND_LAYOUT_VERSION, HOMELAND_SUPPLY_LAYOUT_VERSION, latestAuthoredFourLayout } from './asymmetricFourSites';
import { createExpandedBattleMap } from './expandedBattleMap';
import { parseFourArmyArchive, serializeFourArmyArchive } from './fourArmyArchive';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from './fourArmyEngine';
import { alliedArmies } from './smallBattle';
import { applyGameCommand, createScenarioInitialState, scenarioById, tacticalScenario } from './index';
import { positionKey, unitMovementCost } from './terrain';
import { LOGISTICS_RULE_VERSION, type GameResult, type GameState } from './types';
import { FourArmyReplay } from '../ui/fourArmyReplay';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

it.each(asymmetricDuelData.map((data) => data.id))('keeps playable deployments and objectives with either tactical option in %s', (id) => {
  const map = scenarioById(id)!;
  expect(map.id).toBe(id);
  expect(map.victoryConditions.length).toBeGreaterThan(0);
  expect(map.defeatConditions.length).toBeGreaterThan(0);
  expect(tacticalScenario(map).board).toEqual(map.board);
  for (const scenario of [map, tacticalScenario(map)]) {
    const state = { ...createScenarioInitialState(scenario), ruleVersion: LOGISTICS_RULE_VERSION };
    expect(value(applyGameCommand(state, { type: 'endTurn' })).activePlayer).toBe('blue');
    for (const unit of state.units) expect(unitMovementCost(state, unit.position!, unit.kind)).toBeLessThan(Infinity);
  }
});

it('leaves a sea route from both mainland landing ships to the island shore', () => {
  const map = scenarioById('island-fortress')!;
  const state = { ...createScenarioInitialState(map), ruleVersion: LOGISTICS_RULE_VERSION };
  const redHQ = { x: 3, y: 5 };
  const ground = crossingDistances(state, 'infantry', [redHQ]);
  for (const ship of state.units.filter((u) => u.owner === 'blue' && u.kind === 'landingShip')) {
    expect(ground.has(positionKey({ x: ship.position!.x + 1, y: ship.position!.y }))).toBe(false);
    const sea = crossingDistances(state, 'landingShip', [ship.position!]);
    expect(
      [...sea.keys()].some((k) => {
        const [x, y] = k.split(',').map(Number);
        return [
          { x: x! - 1, y: y! },
          { x: x! + 1, y: y! },
          { x: x!, y: y! - 1 },
          { x: x!, y: y! + 1 },
        ].some((p) => ground.has(positionKey(p)));
      }),
    ).toBe(true);
  }
});

it('resolves relief and siege as different ownership objectives', () => {
  const map = scenarioById('relief-corridor')!;
  const initial = { ...createScenarioInitialState(map), ruleVersion: LOGISTICS_RULE_VERSION };
  const finish = (side: 'red' | 'blue') => {
    let s: GameState = structuredClone(initial);
    const hold = (side === 'red' ? map.victoryConditions : map.defeatConditions).find((c) => c.type === 'hold')!;
    const troops = s.units.filter((unit) => unit.owner === side && unit.kind === 'infantry');
    for (const [i, { x, y }] of hold.positions.entries()) {
      s.board.terrain[y]![x]!.owner = side;
      troops[i]!.position = { x, y };
    }
    for (let i = 0; i < hold.turns * 2 && !s.winner; i++) s = value(applyGameCommand(s, { type: 'endTurn' }));
    return s;
  };
  expect(finish('red').winner).toBe('red');
  expect(finish('blue').winner).toBe('blue');
});

it.each(authoredFourSources)('round-trips and validates four ordered sites in %s', (sourceMapId) => {
  const sites = ['army3', 'army1', 'army4', 'army2'] as const;
  const order = ['army2', 'army4', 'army3', 'army1'] as const;
  const map = value(createExpandedBattleMap({ sourceMapId, siteArmies: sites, order, rules: { version: 1, tactics: true } }));
  const spec = authoredBattlefield(sourceMapId);
  expect(map.match).toMatchObject({ layoutVersion: latestAuthoredFourLayout(sourceMapId), siteArmies: sites, initialOrder: order });
  for (const [i, army] of sites.entries()) {
    expect(map.players[army].gold).toBe(spec.sites[i]!.gold);
    for (const [kind, x, y] of spec.sites[i]!.facilities) expect(map.board.terrain[y]![x]).toMatchObject({ kind, owner: army });
    for (const [j, other] of sites.entries()) expect(alliedArmies(map.match, army, other)).toBe(i === j || (!!spec.teams && spec.teams[i] === spec.teams[j]));
  }
  const state = value(createFourArmyState(map));
  const observation = value(observeFourArmy(state, state.round.order[state.round.index]!));
  const action = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v7')!;
  expect(isObservedFourArmyCommand(observation, action)).toBe(true);
  const next = value(applyFourArmyCommand(state, action));
  const save = value(serializeFourArmyArchive(map, [action], next));
  const parsed = value(parseFourArmyArchive(save));
  expect(parsed.payload).toEqual({ map, commands: [action], state: next });
  parsed.payload.map.players[sites[0]].gold++;
  expect(parseFourArmyArchive(JSON.stringify(parsed)).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId, layoutVersion: 7 }).ok).toBe(false);
});

it('retains the old coastal capitals and keeps new crossings open to both ground and ships', () => {
  const west = (layoutVersion?: 8) => value(createExpandedBattleMap({ sourceMapId: 'ocean-alliance', layoutVersion })).capitals.army3;
  expect(west(8)).toEqual({ x: 3, y: 6 });
  expect(west()).toEqual({ x: 2, y: 8 });

  const old = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion: 12 }));
  const current = value(createExpandedBattleMap({ sourceMapId: 'four-homelands' }));
  expect(old.bridges).toHaveLength(0);
  expect(old.board.terrain[11]![10]!.kind).toBe('plain');
  expect(current.board.terrain[11]![10]).toEqual({ kind: 'factory', capturePoints: 20 });
  expect(current.bridges?.map((bridge) => bridge.position)).toEqual([
    { x: 4, y: 8 },
    { x: 12, y: 11 },
  ]);
  const start = value(createFourArmyState(current));
  for (const bridge of current.bridges!) {
    const view = fourArmyPlanningView(value(observeFourArmy(start, bridge.owner)));
    expect(unitMovementCost(view, bridge.position, 'infantry')).toBe(1);
    expect(unitMovementCost(view, bridge.position, 'landingShip')).toBe(1);
  }
});

it('adds a northeast mountain range while retaining the old Four Homelands setup and playable roads', () => {
  const old = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion: 16 }));
  const current = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion: HIGHLAND_HOMELAND_LAYOUT_VERSION }));
  const northeast = current.board.terrain.slice(0, 6).flatMap((row) => row.slice(11));
  expect(northeast.filter((tile) => tile.kind === 'mountain')).toHaveLength(23);
  expect(current).toMatchObject({ capitals: old.capitals, players: old.players, units: old.units, bridges: old.bridges });
  expect(current.board.terrain.slice(6)).toEqual(old.board.terrain.slice(6));
  const start = value(createFourArmyState(current));
  const view = fourArmyPlanningView(value(observeFourArmy(start, 'army2')));
  const road = crossingDistances(view, 'tank', [current.capitals.army2]);
  expect(road.has(positionKey({ x: 9, y: 4 }))).toBe(true);
  expect(road.has(positionKey({ x: 11, y: 7 }))).toBe(true);
});

it('connects the second site to a neutral port and depot without increasing starting properties or troops', () => {
  const options = { sourceMapId: 'four-homelands', siteArmies: ['army2', 'army3', 'army4', 'army1'] } as const;
  const previous = value(createExpandedBattleMap({ ...options, layoutVersion: HIGHLAND_HOMELAND_LAYOUT_VERSION }));
  const map = value(createExpandedBattleMap(options));
  expect(map.match?.layoutVersion).toBe(HOMELAND_SUPPLY_LAYOUT_VERSION);
  expect(map.units).toEqual(previous.units);
  expect(map.players).toEqual(previous.players);
  const owned = (terrain: typeof map.board.terrain) => terrain.flat().filter((tile) => tile.owner === 'army3');
  expect(owned(map.board.terrain)).toHaveLength(owned(previous.board.terrain).length);
  const tiles = map.board.terrain;
  expect(owned(tiles).filter((tile) => tile.kind === 'factory')).toHaveLength(1);
  expect(tiles[2]![13]).toMatchObject({ kind: 'city', owner: 'army3' });
  expect(tiles[4]![12]).toMatchObject({ kind: 'factory', owner: 'army3' });
  expect(tiles[5]![13]!.kind).toBe('road');
  expect(tiles[6]![13]).toEqual({ kind: 'port', capturePoints: 20 });
  expect(tiles[5]![11]).toEqual({ kind: 'supplyDepot', capturePoints: 20 });
  expect(previous.board.terrain[3]![15]).toMatchObject({ kind: 'city', owner: 'army3' });
  expect(previous.board.terrain[5]![13]!.kind).toBe('mountain');
  const start = value(createFourArmyState(map));
  const view = fourArmyPlanningView(value(observeFourArmy(start, 'army3')));
  const route = crossingDistances(view, 'infantry', [{ x: 12, y: 4 }]);
  expect(route.get('13,6')).toBe(3);
  expect(route.get('11,5')).toBe(2);
});
it.each([8, 12, 16, HIGHLAND_HOMELAND_LAYOUT_VERSION, HOMELAND_SUPPLY_LAYOUT_VERSION] as const)(
  'restores the original Four Homelands map with layout %i',
  async (layoutVersion) => {
    const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion }));
    const start = value(createFourArmyState(map));
    const command = { type: 'endTurn', actor: 'army1' } as const;
    const next = value(applyFourArmyCommand(start, command));
    const parsed = value(parseFourArmyArchive(value(serializeFourArmyArchive(map, [command], next))));
    expect(parsed.payload.map.board).toEqual(map.board);
    const replay = new FourArmyReplay(parsed.payload.map, parsed.payload.commands);
    expect(await replay.seek(1)).toEqual(next);
    expect(await replay.seek(0)).toEqual(start);
  },
);
