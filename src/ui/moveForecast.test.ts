import { focusFire, teamFire } from './focusFire';
import { forecastCandidates, simulateAttack } from './moveForecast';
import { describe, expect, it } from 'vitest';
import { moveUnit, movementPreview, reachablePositionsForPlayer } from '../game/commands';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { createFourArmyState, observeFourArmy, type FourArmyObservation, type FourArmyUnit } from '../game/fourArmyEngine';
import { isExpandedBattle } from '../game/smallBattle';
import { createBoard, createGameState } from '../game/state';
import { initialTactics, combinedTactics } from '../game/tactics';
import { visibleEnemyThreats } from '../game/threat';
import { DEPLOYMENT_TRIAL_RULE_VERSION, SEA_AIR_RULE_VERSION, type DeployedUnit, type GameResult, type Unit, type UnitKind } from '../game/types';
import { classicForecast, classicOpportunities } from './moveForecastClassic';
import { multiForecast, multiOpportunities } from './moveForecastMulti';

const p = (x: number, y = 0) => ({ x, y });
const unit = (kind: UnitKind, x: number, y = 0, owner: Unit['owner'] = 'red'): Unit => ({
  id: `${kind}${x}-${y}`,
  kind,
  owner,
  position: p(x, y),
  hp: 100,
  hasMoved: false,
  hasActed: false,
});

describe('movement preview on an observed board', () => {
  it('counts one contact per unit and opens the vacated square, without moving or drawing random numbers', () => {
    const state = createGameState(createBoard(7, 1));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const mover = unit('recon', 2);
    state.units = [mover, { ...unit('tank', 0, 0, 'blue'), fuel: 0, ammo: 0, secondaryAmmo: 0, hasActed: true, hasMoved: true }, unit('tank', 5, 0, 'blue')];
    const before = structuredClone(state);
    const expected = moveUnit(before, mover.id, p(4));
    const f = classicForecast(state, 'red', mover.id, p(4), false)!;
    expect(f.current).toBe(2);
    expect(f.sequence!.max).toBeGreaterThanOrEqual(f.damage!.max);
    expect(f.currentSequence!.max).toBeLessThanOrEqual(mover.hp);
    expect(f.enemies[0]!.counter!.min).toBeGreaterThanOrEqual(0);
    expect(f.enemies).toHaveLength(2);
    expect(f.enemies[0]!.text).toMatch(/青軍 戦車.*移動後/);
    expect(f.enemies[1]!.text).toContain('現在位置から');
    expect(f.enemies.every((enemy) => enemy.range.some((pos) => pos.x === 4 && pos.y === 0))).toBe(true);
    expect(f.actions).toContain('攻撃');
    expect(classicForecast(state, 'red', mover.id, p(3), false)!.actions).not.toContain('攻撃');
    expect(classicForecast(state, 'red', mover.id, p(4), false)).toBe(f);
    expect(classicForecast(state, 'red', mover.id, p(4), true)!.enemies[0]!.text).toContain('after moving');
    expect(classicForecast(state, 'red', mover.id, p(5), false)).toBeUndefined();
    expect(classicForecast(state, 'red', mover.id, p(99), false)).toBeUndefined();
    expect(state).toEqual(before);
    expect(moveUnit(state, mover.id, p(4))).toEqual(expected);
  });

  it('compares road, forest and friendly defenses for the same incoming shot without reading enemy ammunition', () => {
    const state = createGameState(createBoard(5, 1), 1307);
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const mover = unit('recon', 1);
    const enemy = unit('tank', 3, 0, 'blue');
    state.units = [mover, { ...enemy, hasActed: true, hasMoved: true, ammo: 0, fuel: 0, secondaryAmmo: 0 }];
    state.board.terrain[0]![1] = { kind: 'road' };
    state.board.terrain[0]![2] = { kind: 'forest' };
    const before = structuredClone(state);
    const forecast = classicForecast(state, 'red', mover.id, p(2), true)!;
    // 75 damage on roads, 60 in forests, with the combat roll's ±10% bounds.
    expect(forecast.currentDamage).toEqual({ min: 68, max: 83 });
    expect(forecast.damage).toEqual({ min: 54, max: 66 });
    expect(forecast.enemies[0]!.damage).toEqual(forecast.damage);
    expect(classicForecast({ ...state, units: [mover, enemy], rngSeed: 87 }, 'red', mover.id, p(2), true)).toEqual(forecast);
    const fortified = classicForecast({ ...state, fortifications: [{ position: p(2), owner: 'red' }] }, 'red', mover.id, p(2), true)!;
    expect(fortified.damage).toEqual({ min: 48, max: 58 });
    expect(state).toEqual(before);
    const damaged = classicForecast({ ...state, units: [{ ...mover, hp: 15 }, enemy] }, 'red', mover.id, p(2), true)!;
    expect(damaged.damage).toEqual({ min: 15, max: 15 });
    expect(damaged.currentDamage).toEqual(damaged.damage);
  });

  it('keeps indirect fire stationary and forecasts the weaker mobile weapon when a move is needed', () => {
    const state = createGameState(createBoard(7, 1, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const mover = unit('recon', 3);
    state.units = [mover, unit('artillery', 5, 0, 'blue')];
    const out = classicForecast(state, 'red', mover.id, p(1), true)!;
    expect(out.currentDamage).toEqual({ min: 73, max: 89 });
    expect(out.damage).toEqual({ min: 23, max: 28 });
    expect(out.enemies[0]!.text).toContain('after moving');
    const old = classicForecast({ ...state, ruleVersion: undefined }, 'red', mover.id, p(1), true)!;
    expect(old.currentDamage).toEqual(out.currentDamage);
    expect(old.damage).toBeUndefined();
    expect(old.enemies).toHaveLength(0);
  });

  it('uses potential anti-submarine fire without consulting private sonar results', () => {
    const state = createGameState(createBoard(7, 1, { kind: 'sea' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const tactics = initialTactics({ ...combinedTactics, weather: false }, 1);
    state.tactics = tactics;
    const mover = { ...unit('submarine', 3), submerged: true };
    state.units = [mover, unit('destroyer', 0, 0, 'blue')];
    const preview = classicForecast(state, 'red', mover.id, p(5), true)!;
    // A 3% initiative bonus raises the depth charge's base damage from 91 to 94.
    expect(preview.damage).toEqual({ min: 85, max: 100 });
    expect(preview.enemies[0]!.text).toContain('after moving');
    expect(tactics.revealed.blue).toEqual([]);
    expect(classicForecast({ ...state, tactics: { ...tactics, revealed: { red: [], blue: [mover.id] } } }, 'red', mover.id, p(5), true)).toEqual(preview);
  });

  it('matches each candidate to the combined overlay through a narrow vacated path', () => {
    const state = createGameState(createBoard(8, 1));
    const mover = unit('recon', 2);
    state.units = [mover, unit('tank', 0, 0, 'blue')];
    const danger = visibleEnemyThreats(state, 'red', mover.kind, false, mover.id);
    expect(danger.has('5,0')).toBe(true);
    for (const x of [1, 3, 4, 5, 6, 7]) {
      const preview = classicForecast(state, 'red', mover.id, p(x), false)!;
      expect(danger.has(`${x},0`)).toBe(preview.enemies.length > 0);
    }
  });

  it('does not leak an unknown encounter at the destination, newly visible units, cargo or enemy ammunition', () => {
    const state = createGameState(createBoard(6, 2));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const mover = unit('infantry', 0);
    const contact = unit('tank', 1, 1, 'blue');
    const transport = unit('apc', 0, 1, 'blue');
    state.units = [mover, contact, transport];
    const changed = {
      ...state,
      units: [
        mover,
        { ...contact, ammo: 0, secondaryAmmo: 0, fuel: 0 },
        transport,
        { ...unit('infantry', 3, 1, 'blue'), position: undefined, embarkedIn: transport.id },
        unit('tank', 3, 0, 'blue'),
        unit('tank', 4, 0, 'blue'),
      ],
    };
    const known = classicForecast(state, 'red', mover.id, p(3), true)!;
    expect(known.enemies).toHaveLength(2);
    expect(known.actions).not.toContain('Attack');
    expect(classicForecast(changed, 'red', mover.id, p(3), true)).toEqual(known);
    expect(classicOpportunities(changed, 'red')).toEqual(classicOpportunities(state, 'red'));
  });

  it('respects the inner and outer limits of indirect fire, and the selected target type on the overlay', () => {
    const state = createGameState(createBoard(8, 1));
    const scout = unit('recon', 2);
    state.units = [scout, unit('artillery', 5, 0, 'blue')];
    expect(classicForecast(state, 'red', scout.id, p(4), false)).toMatchObject({ current: 1, enemies: [] });
    expect(classicForecast(state, 'red', scout.id, p(3), false)!.enemies).toHaveLength(1);
    expect(classicForecast(state, 'red', scout.id, p(1), false)!.enemies).toHaveLength(0);
    const aa = { ...state, ruleVersion: SEA_AIR_RULE_VERSION, units: [scout, unit('longRangeAntiAir', 5, 0, 'blue')] };
    expect(classicForecast(aa, 'red', scout.id, p(3), false)).toMatchObject({ current: 0, enemies: [] });
    expect(visibleEnemyThreats(aa, 'red', 'recon').size).toBe(0);
    expect(visibleEnemyThreats(aa, 'red', 'fighter').has('3,0')).toBe(true);
    const plane = unit('fighter', 2);
    expect(classicForecast({ ...aa, units: [plane, aa.units[1]!] }, 'red', plane.id, p(3), false)!.enemies).toHaveLength(1);
  });

  it('keeps submerged submarines out of surface fire except where entering a port forces them to surface', () => {
    const state = createGameState(createBoard(4, 2, { kind: 'sea' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    state.tactics = initialTactics({ ...combinedTactics, weather: false }, 1);
    const submarine = { ...unit('submarine', 0), submerged: true };
    state.units = [submarine, unit('tank', 2, 0, 'blue')];
    state.board.terrain[0]![2] = { kind: 'plain' };
    state.board.terrain[0]![1] = { kind: 'port' };
    const danger = visibleEnemyThreats(state, 'red', submarine.kind, true, submarine.id);
    expect(danger.has('1,0')).toBe(true);
    expect(danger.has('2,1')).toBe(false);
    expect(classicForecast(state, 'red', submarine.id, p(1), false)!.enemies).toHaveLength(1);
    expect(classicForecast(state, 'red', submarine.id, p(2, 1), false)!.enemies).toHaveLength(0);
  });

  it('uses movement, ammunition, facility and deployment rules for possible actions', () => {
    const state = createGameState(createBoard(5, 2));
    state.ruleVersion = DEPLOYMENT_TRIAL_RULE_VERSION;
    const mover = unit('infantry', 0);
    state.units = [mover, unit('tank', 2, 0, 'blue'), unit('apc', 1, 1)];
    state.board.terrain[0]![1] = { kind: 'city', owner: 'blue' };
    expect(classicForecast(state, 'red', mover.id, p(1), true)!.actions).toEqual(['Attack', 'Capture', 'Embark', 'Wait', 'Resupply next turn']);
    const empty = { ...state, units: [{ ...mover, ammo: 0, secondaryAmmo: 0 }, ...state.units.slice(1)] };
    expect(classicForecast(empty, 'red', mover.id, p(1), true)!.actions).not.toContain('Attack');
    const step = { ...state, units: [{ ...mover, hasActed: true, hasMoved: true, deploymentStep: true }, ...state.units.slice(1)] };
    expect(classicForecast(step, 'red', mover.id, p(1), false)!.actions).toEqual(['追加移動で行動終了']);
    expect(classicForecast(step, 'red', mover.id, p(2, 1), false)).toBeUndefined();
    const gun = unit('artillery', 0);
    const legacy = { ...state, ruleVersion: undefined, units: [gun, unit('tank', 3, 0, 'blue')] };
    expect(classicForecast(legacy, 'red', gun.id, p(1), true)!.actions).not.toContain('Attack');
  });

  it('evaluates the carrier instead of the boarded aircraft, including after a move to board', () => {
    const state = createGameState(createBoard(6, 1, { kind: 'sea' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const plane = unit('fighter', 0);
    state.units = [plane, unit('carrier', 3), unit('submarine', 4, 0, 'blue'), unit('longRangeAntiAir', 5, 0, 'blue')];
    state.board.terrain[0]![5] = { kind: 'plain' };
    const f = classicForecast(state, 'red', plane.id, p(3), false)!;
    expect(f).toMatchObject({ current: 1, aboard: true, actions: ['搭載'] });
    expect(f.enemies).toHaveLength(1);
    expect(f.enemies[0]!.text).toContain('潜水艦');
    expect(f.damage).toEqual({ min: 81, max: 99 });
    const carrier = state.units[1]!;
    const loaded = { ...state, units: [carrier, { ...plane, position: undefined, embarkedIn: carrier.id }] };
    expect(classicForecast(loaded, 'red', carrier.id, p(2), true)!.actions).toContain('Launch');
  });

  it('counts units once, omitting acted units, unaffordable and occupied production facilities', () => {
    const state = createGameState(createBoard(7, 2));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    state.board.terrain[0]![0] = { kind: 'city', owner: 'blue' };
    for (const x of [2, 4]) state.board.terrain[0]![x] = { kind: 'factory', owner: 'red' };
    state.players.red.gold = 1000;
    state.units = [{ ...unit('infantry', 0), ammo: 8 }, unit('tank', 1, 0, 'blue'), unit('apc', 0, 1), { ...unit('tank', 2), hasActed: true }];
    expect(classicOpportunities(state, 'red')).toEqual({ attack: 1, capture: 1, supply: 1, produce: 1 });
    state.units[2]!.supplyStock = 9;
    expect(classicOpportunities(state, 'red').supply).toBe(0);
    state.units[0]!.fuel = 1;
    expect(classicOpportunities(state, 'red').supply).toBe(1);
    state.players.red.gold = 999;
    expect(classicOpportunities(state, 'red').produce).toBe(0);
  });
});

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
function observedBattle(): FourArmyObservation {
  const map = value(createExpandedBattleMap({ teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' }, rules: { version: 2, tactics: false } }));
  const o = value(observeFourArmy(value(createFourArmyState(map)), 'army1'));
  o.board.terrain = o.board.terrain.map((row) => row.map(() => ({ kind: 'plain' })));
  o.player.gold = 1000;
  o.units = [];
  return o;
}
const army = (owner: FourArmyUnit['owner'], kind: UnitKind, x: number, y = 0): FourArmyUnit => ({ ...unit(kind, x, y), owner });

describe('multiple armies', () => {
  it('separates hostile armies, honors allied blockers and excludes allies from commands and supply', () => {
    const o = observedBattle();
    const mover = army('army1', 'infantry', 1);
    o.units = [mover, army('army2', 'apc', 2, 1), army('army3', 'tank', 3), army('army4', 'infantry', 0)];
    o.board.terrain[0]![2] = { kind: 'city', owner: 'army2' };
    const before = structuredClone(o);
    const f = multiForecast(o, mover.id, p(2), false)!;
    expect(f.current).toBe(2);
    expect(f.enemies.map((e) => e.text)).toEqual([expect.stringContaining('第3軍'), expect.stringContaining('第4軍')]);
    // Allied city cover benefits the mover. Overlapping enemy firing positions do not stack.
    expect(f.currentDamage).toEqual({ min: 61, max: 75 });
    expect(f.damage).toEqual({ min: 48, max: 58 });
    expect(f.enemies.map((e) => e.damage)).toEqual([f.damage, { min: 35, max: 43 }]);
    expect(f.actions).toEqual(['攻撃', '待機']);
    expect(multiForecast(o, mover.id, p(2, 1), false)).toBeUndefined();
    expect(multiForecast(o, o.units[1]!.id, p(3, 1), false)).toBeUndefined();
    expect(o).toEqual(before);
  });

  it('projects the third army’s zone of control from the attacker’s perspective', () => {
    const o = observedBattle();
    o.rules = { version: 2, tactics: true };
    o.board.terrain[1] = o.board.terrain[1]!.map(() => ({ kind: 'sea' }));
    o.board.terrain[1]![2] = { kind: 'plain' };
    const mover = army('army1', 'recon', 4);
    o.units = [mover, army('army3', 'tank', 0), army('army4', 'infantry', 2, 1)];
    const destination = p(5);
    expect(multiForecast(o, mover.id, destination, true)!.enemies.some((e) => e.text.includes('Army 3'))).toBe(false);
    const allied = structuredClone(o);
    if (!isExpandedBattle(allied.match)) throw Error('Expected team battle');
    allied.match.teams.army4 = 'army3';
    expect(multiForecast(allied, mover.id, destination, true)!.enemies.some((e) => e.text.includes('Army 3'))).toBe(true);
    const blocked = structuredClone(allied);
    blocked.units[2]!.position = p(2);
    expect(multiForecast(blocked, mover.id, destination, true)!.enemies.some((e) => e.text.includes('Army 3'))).toBe(false);
  });

  it('reuses repeated candidate checks with 128 contacts on a 32×32 observation', () => {
    const o = observedBattle();
    o.rules = { version: 2, tactics: true };
    o.board = { width: 32, height: 32, terrain: Array.from({ length: 32 }, () => Array.from({ length: 32 }, () => ({ kind: 'plain' as const }))) };
    const mover = army('army1', 'fighter', 16, 16);
    o.units = Array.from({ length: 128 }, (_, n) => (n === 0 ? mover : army(o.round.order[n % 4]!, 'tank', (n % 16) * 2, Math.floor(n / 16) * 4 + 1)));
    const candidates = Array.from({ length: 8 }, (_, n) => p(n + 12, 16)).filter((q) => q.x !== 16);
    const forecasts = candidates.map((q) => multiForecast(o, mover.id, q, false));
    for (const [i, q] of candidates.entries()) {
      expect(forecasts[i]).toBeDefined();
      expect(multiForecast(o, mover.id, q, false)).toBe(forecasts[i]);
    }
  });

  it('uses the actual owner for embarkation, end-turn actions and production', () => {
    const o = observedBattle();
    const mover = army('army1', 'infantry', 1);
    o.units = [mover, army('army1', 'apc', 3), army('army2', 'tank', 0), army('army3', 'tank', 1, 1)];
    o.board.terrain[0]![1] = { kind: 'city', owner: 'army3' };
    o.board.terrain[0]![4] = { kind: 'factory', owner: 'army1' };
    o.board.terrain[0]![5] = { kind: 'factory', owner: 'army2' };
    expect(multiForecast(o, mover.id, p(3), true)).toMatchObject({ aboard: true, actions: ['Embark'] });
    expect(multiOpportunities(o)).toEqual({ attack: 1, capture: 1, supply: 0, produce: 1 });
  });
});

it('reserves a narrow firing tile only once and reports potential unseen ambushes separately', () => {
  const state = createGameState(createBoard(8, 1));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const mover = unit('tank', 1);
  state.units = [mover, unit('tank', 4, 0, 'blue'), unit('tank', 5, 0, 'blue'), unit('infantry', 6)];
  const f = classicForecast(state, 'red', mover.id, p(2), false)!;
  expect(f.enemies.length).toBeGreaterThan(0);
  expect(f.sequence).toEqual(f.damage);
  const empty = createGameState(createBoard(8, 1));
  empty.ruleVersion = SEA_AIR_RULE_VERSION;
  empty.tactics = initialTactics({ ...combinedTactics, weather: false }, 1);
  empty.units = [mover];
  const route = classicForecast(empty, 'red', mover.id, p(6), false)!;
  expect(route.routeRisk?.blind).toBeGreaterThan(0);
  expect(route.routeRisk?.example).toBeGreaterThan(0);
  expect(route.sequence).toBeUndefined();
});

it('counts two attackers but only one shot through a shared opening', () => {
  const state = createGameState(createBoard(5, 3));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const mover = unit('infantry', 1, 1);
  state.units = [mover, unit('infantry', 2), unit('infantry', 2, 2), unit('tank', 3, 2, 'blue'), unit('tank', 3, 0, 'blue')];
  const forecast = classicForecast(state, 'red', mover.id, p(2, 1), false)!;
  expect(forecast.enemies).toHaveLength(2);
  expect(forecast.blocked).toBe(1);
  expect(forecast.sequence).toEqual(forecast.damage);
});

it('reprojects the board after a lethal covering shot and respects empty friendly magazines', () => {
  const state = createGameState(createBoard(6, 3));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const mover = unit('infantry', 1, 1);
  const guard = unit('tank', 4, 0);
  state.units = [mover, guard, { ...unit('tank', 4, 1, 'blue'), hp: 1 }];
  const before = structuredClone(state);
  expect(classicForecast(state, 'red', mover.id, p(2, 1), false)?.cover).toMatchObject([{ ownShot: false, remaining: 0 }]);
  expect(state).toEqual(before);
  const empty = { ...state, units: state.units.map((u) => (u === guard ? { ...guard, ammo: 0, secondaryAmmo: 0 } : u)) };
  expect(classicForecast(empty, 'red', mover.id, p(2, 1), false)?.cover).toEqual([]);
  expect(classicForecast(state, 'red', mover.id, p(3, 1), false)?.cover?.[0]?.ownShot).toBe(true);
});

it('compares both orders without using private ammunition or consuming RNG', async () => {
  const { knockoutChance } = await import('./focusFire');
  expect(knockoutChance(50, 50)).toBeCloseTo(0.55);
  expect(knockoutChance(50, 45)).toBe(1);
  expect(knockoutChance(50, 56)).toBe(0);
  const state = createGameState(createBoard(6, 3));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const mover = unit('tank', 1, 1);
  state.units = [mover, unit('infantry', 4, 0), unit('tank', 4, 1, 'blue')];
  const before = structuredClone(state);
  const plans = classicForecast(state, 'red', mover.id, p(3, 1), false)?.firePlans ?? [];
  expect(plans).toHaveLength(2);
  expect(plans[0]!.order).toEqual([...plans[1]!.order].reverse());
  expect(plans[0]!.chance).toBeGreaterThanOrEqual(plans[1]!.chance);
  expect(state).toEqual(before);
});

it('compares three legal approaches once per destination and finds a fresh unit to take the cleared city', () => {
  const state = createGameState(createBoard(7, 5));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const mover = { ...unit('tank', 1, 2), hp: 55 };
  state.board.terrain[2]![3] = { kind: 'city', owner: 'blue' };
  state.units = [mover, { ...unit('tank', 3, 0), hp: 60 }, { ...unit('tank', 3, 4), hp: 50 }, unit('infantry', 4, 2), unit('tank', 3, 2, 'blue')];
  const before = structuredClone(state);
  const f = classicForecast(state, 'red', mover.id, p(2, 2), false)!;
  const plans = simulateAttack(f, 0)!;
  expect(plans).toHaveLength(6);
  expect(simulateAttack(f, 0)).toBe(plans);
  expect(new Set(plans.map((plan) => JSON.stringify(plan.origins))).size).toBe(6);
  for (const plan of plans) {
    expect(plan.order).toHaveLength(3);
    expect(plan.order).toEqual(expect.arrayContaining([p(2, 2), p(3, 1), p(3, 3)]));
    expect(plan.chance).toBeGreaterThan(0);
    expect(plan.chance).toBeLessThanOrEqual(1);
    expect(plan.advances).toHaveLength(1);
    expect(plan.advances[0]!.outlook).toMatchObject({
      threats: 0,
      loss: 0,
      captureTurns: 2,
      turns: [
        { hp: 100, remaining: 10 },
        { hp: 100, remaining: 0 },
      ],
    });
    expect(plan.advances[0]).toMatchObject({ from: p(4, 2), cost: 1, remaining: 10 });
  }
  expect(state).toEqual(before);
  state.units[3]!.hp = 55;
  const slower = simulateAttack(classicForecast(structuredClone(state), 'red', mover.id, p(2, 2), false)!, 0)!;
  expect(slower[0]!.advances[0]!.outlook?.nextTurn?.third).toMatchObject({ hp: 55, loss: 0 });
});

it('refuses shared approach tiles, empty magazines and allied shooters in a multi-army forecast', () => {
  const o = observedBattle();
  const mover = army('army1', 'infantry', 0, 2);
  o.units = [
    mover,
    army('army2', 'tank', 2, 1),
    army('army2', 'tank', 2, 3),
    army('army3', 'tank', 2, 2),
    army('army1', 'tank', 4, 1),
    army('army1', 'tank', 4, 3),
    { ...army('army1', 'tank', 3, 5), ammo: 0, secondaryAmmo: 0 },
  ];
  const f = multiForecast(o, mover.id, p(1, 2), true)!;
  const plans = simulateAttack(f, 0)!;
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    expect(plan.order).toHaveLength(2);
    expect(plan.order).toEqual(expect.arrayContaining([p(1, 2), p(3, 2)]));
    expect(plan.origins).not.toContainEqual(p(3, 5));
  }
});

describe('counterfire and approach alternatives', () => {
  const deployed = (kind: UnitKind, x: number, y: number, owner: Unit['owner'] = 'red'): DeployedUnit => ({ ...unit(kind, x, y, owner), position: p(x, y), embarkedIn: undefined });
  it('uses a second route to leave the only low-fuel shot open', () => {
    const state = createGameState(createBoard(6, 4, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    state.board.terrain[2]![2] = { kind: 'sea' };
    const first = deployed('tank', 3, 0);
    const second = { ...deployed('infantry', 2, 1), fuel: 1 };
    const target = deployed('tank', 3, 2, 'blue');
    state.units = [first, second, target];
    const plans = teamFire(state, new Set([first.id, second.id]), target);
    expect(plans).toHaveLength(2);
    expect(plans.find((s) => s.origins[0] === first.position)).toMatchObject({ order: [p(4, 2), p(3, 1)], cost: 4 });
    expect(plans.every((s) => s.order.length === 2)).toBe(true);
  });
  it('compares cover against standing still, but cannot relocate a unit that already moved', () => {
    const state = createGameState(createBoard(5, 3, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    state.board.terrain[0]![3] = { kind: 'city', owner: 'red' };
    const shooter = deployed('infantry', 2, 1);
    const target = deployed('tank', 3, 1, 'blue');
    const own = new Set([shooter.id]);
    const [safer] = teamFire({ ...state, units: [shooter, target] }, own, target);
    const [still] = teamFire({ ...state, units: [{ ...shooter, hasMoved: true }, target] }, own, target);
    expect(safer).toMatchObject({ order: [p(3, 0)], cost: 2 });
    expect(still).toMatchObject({ order: [p(2, 1)], cost: 0 });
    expect(safer!.counter).toBeLessThan(still!.counter);
  });
  it('weights fatal and nonfatal replies separately when a kill promotes the defender', () => {
    const state = createGameState(createBoard(5, 3, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const a = { ...deployed('tank', 1, 1), hp: 48 };
    const b = { ...deployed('tank', 3, 1), hp: 88 };
    const estimate = (experience: number) => {
      const target = { ...deployed('tank', 2, 1, 'blue'), experience };
      return focusFire({ ...state, units: [a, b, target] }, [a, b], target).find((x) => x.order[0] === a.position)!.chance;
    };
    // Counter damage can cross 48 HP. At 1 XP only a fatal reply reaches rank 1.
    // Integrating the first hit (32–40 damage) gives a second base attack of
    // 63 on a fatal reply, 66 otherwise. The branches have different weights.
    expect(estimate(1)).toBeCloseTo(0.5596324, 7);
    expect(estimate(0)).toBeGreaterThan(estimate(1));
    expect(estimate(1)).toBeGreaterThan(estimate(2));
    state.ruleVersion = undefined;
    expect(estimate(0)).toBe(estimate(2));
  });
  it('includes a simultaneous last shot and applies an earned promotion to the covering unit', () => {
    const state = createGameState(createBoard(5, 3, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const shooter = deployed('tank', 1, 1);
    const weak = { ...deployed('tank', 3, 1, 'blue'), hp: 40 };
    const other = deployed('tank', 2, 2, 'blue');
    const estimate = (experience: number) => {
      const board = { ...state, units: [{ ...shooter, experience }, weak, other] };
      return classicForecast(board, 'red', shooter.id, p(2, 1), false)!.cover![0]!;
    };
    expect(estimate(0)).toMatchObject({ ownShot: true, counter: 0, loss: { max: 83 } });
    expect(estimate(1)).toMatchObject({ ownShot: true, counter: 0, loss: { max: 78 } });
    state.tactics = initialTactics({ ...combinedTactics, weather: false }, 1);
    expect(estimate(1).counter).toBeGreaterThan(0);
  });
  it('spends one counter round then switches to the secondary weapon on a projected board', () => {
    const state = createGameState(createBoard(5, 3, { kind: 'road' }));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const shooters = [deployed('infantry', 1, 1), deployed('infantry', 3, 1)];
    const estimate = (ammo: number, secondaryAmmo: number) => {
      const target = { ...deployed('tank', 2, 1, 'blue'), ammo, secondaryAmmo };
      const before = structuredClone(target);
      const [result] = focusFire({ ...state, units: [...shooters, target] }, shooters, target);
      expect(target).toEqual(before);
      return result!.counter;
    };
    expect(estimate(1, 0)).toBeLessThan(estimate(1, 1));
    expect(estimate(1, 1)).toBeLessThan(estimate(2, 1));
  });
  it('keeps simulated routes, promotions and counter losses independent of enemy stores, unseen contacts and the real seed', () => {
    const state = createGameState(createBoard(12, 3));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    const mover = unit('tank', 1, 1);
    const target = { ...unit('tank', 4, 1, 'blue'), experience: 2 };
    const own = [mover, unit('infantry', 4, 0)];
    const forecast = (enemy: Unit, seed: number, extra: Unit[]) =>
      simulateAttack(classicForecast({ ...state, rngSeed: seed, units: [...own, enemy, ...extra] }, 'red', mover.id, p(3, 1), false)!, 0);
    const plans = forecast(target, 42, []);
    expect(plans).toHaveLength(2);
    expect(forecast({ ...target, ammo: 0, secondaryAmmo: 0 }, 7, [unit('tank', 11, 1, 'blue')])).toEqual(plans);
  });
});

it('ranks follow-up capture choices by remaining progress after a guaranteed kill', () => {
  const state = createGameState(createBoard(6, 5));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.board.terrain[2]![3] = { kind: 'city', owner: 'blue' };
  const enemy = { ...unit('infantry', 3, 2, 'blue'), hp: 1 } as DeployedUnit;
  const tank = { ...unit('tank', 2, 2), hasMoved: true };
  state.units = [tank, { ...unit('infantry', 3, 1), hp: 50 }, unit('infantry', 4, 2), enemy];
  const plans = teamFire(state, new Set(state.units.slice(0, 3).map((u) => u.id)), enemy);
  expect(plans.find((plan) => plan.origins[0]?.x === 2)?.advances).toEqual([
    { from: p(4, 2), cost: 1, remaining: 10 },
    { from: p(3, 1), cost: 1, remaining: 15 },
  ]);
});

it('projects a surviving enemy reply against the follow-up capturer', () => {
  const state = createGameState(createBoard(7, 5));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.board.terrain[2]![3] = { kind: 'city', owner: 'blue' };
  const tank = unit('tank', 1, 2);
  state.units = [tank, unit('infantry', 4, 2), { ...unit('infantry', 3, 2, 'blue'), hp: 1 }, unit('tank', 3, 3, 'blue')];
  const before = structuredClone(state);
  const f = classicForecast(state, 'red', tank.id, p(2, 2), false)!;
  const plans = f.enemies.flatMap((_, i) => simulateAttack(f, i) ?? []);
  const next = plans.find((plan) => plan.enemy.y === 2 && plan.origins[0]?.x === 2)?.advances[0]?.outlook;
  expect(next?.threats).toBe(1);
  expect(next?.loss).toBeGreaterThan(0);
  expect(next?.nextTurn?.hp).toBe(0);
  expect(next?.nextTurn?.third).toBeUndefined();
  expect(next!.turns[0]!.hp).toBe(100 - next!.loss);
  expect(next!.turns.at(-1)!.hp).toBe(0);
  expect(next!.captureTurns).toBeUndefined();
  expect(state).toEqual(before);
});

it('retains movement ordering and visibility across multiple scoped CPU searches', () => {
  const state = createGameState(createBoard(8, 4));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.tactics = initialTactics({ ...combinedTactics, weather: false }, 23);
  state.units = [unit('tank', 0, 1), unit('infantry', 1, 3), unit('tank', 2, 1, 'blue'), unit('infantry', 7, 2, 'blue')];
  const moves = movementPreview(state, 'red');
  for (const u of state.units.slice(0, 2)) {
    const expected = reachablePositionsForPlayer(state, u.id, 'red');
    expect(moves(u.id)).toEqual(expected);
    moves(u.id).reverse();
    expect(moves(u.id)).toEqual(expected);
  }
});

it.each([0, 1])('spends the projected volley and compares reinforcements with %i secondary rounds', (secondaryAmmo) => {
  const state = createGameState(createBoard(11, 5));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  const tank = unit('tank', 1, 2);
  state.board.terrain[2]![3] = { kind: 'city', owner: 'blue' };
  const gun = { ...unit('artillery', 3, 0, 'blue'), ammo: 1, secondaryAmmo, hp: 20 };
  state.units = [tank, { ...unit('infantry', 4, 2), hp: 65 }, { ...unit('infantry', 3, 2, 'blue'), hp: 1 }, gun, unit('infantry', 9, 2, 'blue')];
  const original = structuredClone(state);
  const f = forecastCandidates({ state, own: new Set(state.units.slice(0, 2).map((u) => u.id)), opponents: (view) => () => ({ view, army: 'Blue' }) }, tank.id, true)(p(2, 2))!;
  const plans = f.enemies.flatMap((_, i) => simulateAttack(f, i) ?? []);
  const outlook = plans.find((plan) => plan.enemy.x === 3 && plan.enemy.y === 2 && plan.origins[0]?.x === 2)?.advances[0]?.outlook;
  expect(outlook?.loss).toBeGreaterThan(0);
  expect(outlook?.noReinforcements).toMatchObject({ shots: secondaryAmmo, approaching: 0 });
  if (!secondaryAmmo) expect(outlook?.noReinforcements?.loss).toBe(0);
  expect(outlook?.nextTurn).toMatchObject({ approaching: 1, shots: 1 + secondaryAmmo });
  expect(outlook!.nextTurn!.hp).toBeLessThan(outlook!.noReinforcements!.hp);
  expect(state).toEqual(original);
});
