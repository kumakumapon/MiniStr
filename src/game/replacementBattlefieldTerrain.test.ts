import { expect, it } from 'vitest';
import { crossingDistances } from '../ai/crossing';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { bridgeBanks } from './bridges';
import { latestExpandedBattleLayout, createExpandedBattleMap } from './expandedBattleMap';
import { isPropertyTerrainKind } from './facilities';
import { createFourArmyState, observeFourArmy, type FourArmyMap } from './fourArmyEngine';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { createFourArmyMap32, createLatestFourArmyMap32 } from './fourArmyMap32';
import { valueOf } from './operations.fixture';
import { FOUR_SITE_ACCESS_LAYOUT_VERSION, EXPANDED_TERRAIN_LAYOUT_VERSION } from './replacementBattlefieldTerrain';
import { positionKey, unitMovementCost } from './terrain';
import { unitDefinitions } from './units';

function checkTerrain(current: FourArmyMap, previous: FourArmyMap): void {
  const { width, height, terrain } = current.board;
  expect({ width, height }).toEqual({ width: previous.board.width, height: previous.board.height });
  expect(current.units).toEqual(previous.units);
  expect(current.capitals).toEqual(previous.capitals);
  expect(current.players).toEqual(previous.players);
  expect(current.order).toEqual(previous.order);
  expect(current.setup).toEqual(previous.setup);
  expect(current.rules).toEqual(previous.rules);
  expect(current.bridges).toEqual(previous.bridges);

  const properties = (board: FourArmyMap['board']) => board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (isPropertyTerrainKind(tile.kind) ? [{ ...tile, x, y }] : [])));
  const facilities = properties(current.board);
  expect(facilities).toEqual(properties(previous.board));
  const landscape = terrain.map((row) => row.map(({ kind }) => (isPropertyTerrainKind(kind) ? 'plain' : kind)));
  expect(landscape).not.toEqual([...landscape].reverse());
  expect(landscape).not.toEqual(landscape.map((row) => [...row].reverse()));
  expect(landscape).not.toEqual([...landscape].reverse().map((row) => [...row].reverse()));

  const state = valueOf(createFourArmyState(current));
  const view = fourArmyPlanningView(valueOf(observeFourArmy(state, current.order[0]!)));
  for (const capital of Object.values(current.capitals)) {
    const land = crossingDistances(view, 'tank', [capital]);
    expect(facilities.every((tile) => land.has(positionKey(tile)))).toBe(true);
  }
  for (const unit of current.units) {
    if (unit.position) expect(Number.isFinite(unitMovementCost(view, unit.position, unit.kind)), unit.id).toBe(true);
  }
  const ports = facilities.filter((tile) => tile.kind === 'port');
  if (ports.length) {
    const previousView = fourArmyPlanningView(valueOf(observeFourArmy(valueOf(createFourArmyState(previous)), previous.order[0]!)));
    for (const { position } of current.bridges ?? []) {
      const banks = bridgeBanks(view.board, position);
      expect(banks).toEqual(bridgeBanks(previousView.board, position));
      expect(banks).toHaveLength(2);
    }
    const sea = crossingDistances(view, 'destroyer', ports.slice(0, 1));
    expect(ports.every((port) => sea.has(positionKey(port)))).toBe(true);
    const ships = current.units.filter((unit) => unit.position && unitDefinitions[unit.kind].movementProfile === 'sea');
    expect(ships.every((ship) => sea.has(positionKey(ship.position!)))).toBe(true);
  }
}

for (const sourceMapId of ['strait', 'frontier'] as const) {
  it.each([2, 3, 4])(`connects the remodeled ${sourceMapId} for %i armies`, (count) => {
    const participants = FOUR_ARMY_IDS.slice(0, count);
    const options = { sourceMapId, participants, setupVersion: count === 2 ? (1 as const) : (2 as const), rules: { version: 1 as const, tactics: true } };
    const previous = valueOf(createExpandedBattleMap({ ...options, layoutVersion: 2 }));
    const current = valueOf(createExpandedBattleMap({ ...options, layoutVersion: EXPANDED_TERRAIN_LAYOUT_VERSION }));
    expect({ ...current.match, layoutVersion: 2 }).toEqual(previous.match);
    checkTerrain(current, previous);
  });
}

it('connects all the original facilities on the remodeled fixed four-army battlefield', () => {
  const rules = { version: 1, tactics: true } as const;
  const previous = valueOf(createFourArmyMap32(42, undefined, 1, rules, 2));
  const current = valueOf(createLatestFourArmyMap32(42, undefined, rules, 2));
  expect(current.id).not.toBe(previous.id);
  checkTerrain(current, previous);
});

it('opens four shore depots and keeps the previous strait and three-army layout intact', () => {
  const earlier = valueOf(createExpandedBattleMap({ sourceMapId: 'strait', layoutVersion: 21 }));
  const current = valueOf(createExpandedBattleMap({ sourceMapId: 'strait', layoutVersion: latestExpandedBattleLayout('strait', 4) }));
  expect(current.match?.layoutVersion).toBe(32);
  expect(current.units).toEqual(earlier.units);
  expect(current.bridges).toEqual(earlier.bridges);
  for (const x of [2, 14])
    for (const y of [5, 9]) {
      expect(earlier.board.terrain[y]![x]!.kind).not.toBe('supplyDepot');
      expect(current.board.terrain[y]![x]).toEqual({ kind: 'supplyDepot', capturePoints: 20 });
      expect(current.units.some((u) => u.kind === 'infantry' && u.position?.x === x && Math.abs(u.position.y - y) === 1)).toBe(true);
    }
  expect(createFourArmyState(current).ok).toBe(true);
  expect(createExpandedBattleMap({ sourceMapId: 'strait', layoutVersion: FOUR_SITE_ACCESS_LAYOUT_VERSION, participants: FOUR_ARMY_IDS.slice(0, 3) }).ok).toBe(false);
});
it('moves each frontier scout off its city toward the neutral factory', () => {
  const previous = valueOf(createExpandedBattleMap({ sourceMapId: 'frontier', layoutVersion: 21 }));
  const current = valueOf(createExpandedBattleMap({ sourceMapId: 'frontier', layoutVersion: latestExpandedBattleLayout('frontier', 4) }));
  expect(current.board).toEqual(previous.board);
  expect(current.players).toEqual(previous.players);
  for (const u of current.units.filter((u) => u.kind === 'recon')) {
    const old = previous.units.find((v) => v.id === u.id)!.position!;
    expect(previous.board.terrain[old.y]![old.x]).toMatchObject({ kind: 'city', owner: u.owner });
    const p = u.position!;
    expect(Math.abs(p.x - old.x) + Math.abs(p.y - old.y)).toBe(2);
    expect(current.board.terrain[p.y + (p.y < 16 ? 1 : -1)]![p.x]).toEqual({ kind: 'factory', capturePoints: 20 });
  }
  expect(createFourArmyState(current).ok).toBe(true);
});
it('frees the southeast reserve port without moving the embarked force or adding units', () => {
  const previous = valueOf(createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion: 28 }));
  const current = valueOf(createExpandedBattleMap({ sourceMapId: 'four-homelands' }));
  expect(current.match?.layoutVersion).toBe(33);
  expect(current.board).toEqual(previous.board);
  expect(current.board.terrain[12]![16]).toMatchObject({ kind: 'port', owner: 'army4' });
  const guard = previous.units.find((u) => u.position?.x === 16 && u.position.y === 12)!;
  expect(guard.kind).toBe('infantry');
  guard.position = { x: 15, y: 12 };
  expect(current.units).toEqual(previous.units);
  expect(createFourArmyState(current).ok).toBe(true);
});
