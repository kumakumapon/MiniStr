import { expect, it } from 'vitest';
import { createScenarioInitialState } from '../game/maps';
import { operation, valueOf } from '../game/operations.fixture';
import { applyGameCommand } from '../game/session';
import { combinedTactics } from '../game/tactics';
import { MODERN_RULE_VERSION, type GameState } from '../game/types';
import { classicUnitAttacks } from './classicUnitAttacks';

function game(): GameState {
  return createScenarioInitialState(
    operation({
      tacticalOptions: { ...combinedTactics, weather: false, zoc: false },
      initialUnits: [
        { kind: 'artillery', owner: 'red', x: 0, y: 1 },
        { kind: 'infantry', owner: 'red', x: 2, y: 0 },
        { kind: 'infantry', owner: 'blue', x: 2, y: 1 },
        { kind: 'infantry', owner: 'blue', x: 7, y: 3 },
      ],
      victoryConditions: [{ type: 'eliminate' }],
      defeatConditions: [{ type: 'eliminate' }],
    }),
  );
}

it('uses only the secondary weapon after moving indirect artillery and leaves forecasts uncommitted', () => {
  const initial = game();
  expect(classicUnitAttacks(initial, initial.units[0]).map(({ enemy, forecasts }) => [enemy.id, forecasts.map((f) => f.attackWeapon)])).toEqual([['b1', [0]]]);
  const moved = valueOf(applyGameCommand(initial, { type: 'move', unitId: 'r1', destination: { x: 1, y: 1 } }));
  const frozen = structuredClone(moved);
  const choices = classicUnitAttacks(moved, moved.units[0]);
  expect(choices.map(({ enemy, forecasts }) => [enemy.id, forecasts.map((f) => f.attackWeapon)])).toEqual([['b1', [1]]]);
  expect(moved).toEqual(frozen);
  expect(applyGameCommand(moved, { type: 'attack', unitId: 'r1', targetId: 'b1', weaponSlot: 1 }).ok).toBe(true);
  const exhausted = { ...moved.units[0]!, ammo: 0, secondaryAmmo: 0 };
  expect(classicUnitAttacks(moved, exhausted)).toEqual([]);
  expect(classicUnitAttacks(moved, { ...moved.units[0]!, hasActed: true })).toEqual([]);
  expect(
    classicUnitAttacks(
      moved,
      moved.units.find((u) => u.owner === 'blue'),
    ),
  ).toEqual([]);
});

it('does not forecast a weapon for moved indirect units under legacy rules', () => {
  const initial = game();
  const legacy = { ...initial, ruleVersion: MODERN_RULE_VERSION, tactics: undefined };
  expect(classicUnitAttacks(legacy, { ...legacy.units[0]!, hasMoved: true })).toEqual([]);
});
