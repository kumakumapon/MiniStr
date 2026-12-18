import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { OperationPlanner } from './cpu-operations';
import { predictTurn, TurnForecast } from './cpu-operation-forecast';
import { combineForecasts, forecastReview } from './cpu-forecast-analysis';

function value<T>(result: GameResult<T>) {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const actor = 'army1',
  enemy = 'army2';
function fixture() {
  const state = value(createFourArmyState(fourCpuMap()));
  const o = value(observeFourArmy(state, actor));
  o.alive = [actor, enemy];
  o.units = [fourCpuUnit('u1', actor, { x: 4, y: 0 })];
  o.units[0]!.hasActed = true;
  const planner = new OperationPlanner();
  const inspect = () => planner.inspect(o, 3).plan!;
  return { o, inspect, planner, forecast: () => predictTurn(planner, o, inspect(), 3)! };
}
it('reopens the movement budget exactly once and detects preexisting congestion', () => {
  const { o, forecast } = fixture();
  expect(forecast()).toMatchObject({ delay: 'none', finish: { baseline: 3, route: 3 } });
  o.units.push(fourCpuUnit('u5', actor, { x: 5, y: 0 }, 'tank'));
  const copy = structuredClone(o);
  expect(forecast()).toMatchObject({ delay: 'friendly', forward: [], finish: { baseline: 3, route: 4, combined: 4 } });
  expect(o).toEqual(copy);
});
it('ignores fresh orders and the last turn, preserves HQ progress when spent', () => {
  const { o, planner, inspect, forecast } = fixture();
  expect(predictTurn(planner, o, inspect(), 1)).toBeUndefined();
  o.units[0]!.hasActed = false;
  expect(forecast()).toBeUndefined();
  o.units[0]!.hasActed = true;
  o.units[0]!.position = o.capitals[enemy];
  o.visible.push(o.capitals[enemy]);
  o.board.terrain[0]![7]!.capturePoints = 8;
  expect(forecast().finish).toMatchObject({ baseline: 2, route: 2, damage: 2 });
});
it('separates moving attacks from stationary shots and does not fire twice with one unit', () => {
  const { o, forecast } = fixture();
  o.units.push(fourCpuUnit('u6', enemy, { x: 4, y: 2 }));
  const { shots, finish } = forecast();
  expect(shots.stationary).toBeUndefined();
  expect(shots.single?.moved).toBe(true);
  expect(shots.pair).toHaveLength(1);
  expect(finish.damage).toBeGreaterThan(finish.stationary!);
  expect(finish.focus).toEqual(finish.combined);
  o.units[1]!.fuel = 0;
  expect(forecast().shots.single).toBeUndefined();
});
it('marks lethal exposure and requires different firing tiles for concentrated fire', () => {
  const { o, forecast } = fixture();
  o.units.push(fourCpuUnit('u6', enemy, { x: 4, y: 1 }), fourCpuUnit('u7', enemy, { x: 3, y: 0 }));
  const { shots, finish } = forecast();
  expect(new Set(shots.pair.map((s) => s.from)).size).toBe(2);
  expect(finish.stationary).not.toBeNull();
  expect(finish.focus).toBeNull();
  o.units[0]!.hp = 30;
  expect(forecast().finish.damage).toBeNull();
});
it('holds the old assignment fixed even when the planner picks another capturer', () => {
  const { o, inspect } = fixture();
  const tracker = new TurnForecast();
  const first = tracker.record(o, inspect(), true, 8, 3);
  expect(first?.prediction?.unitId).toBe('u1');
  o.round.round++;
  o.units = [fourCpuUnit('u8', actor, { x: 5, y: 0 })];
  expect(inspect().unitId).toBe('u8');
  expect(tracker.record(o, inspect(), false, 22, 3)?.check).toMatchObject({ step: 8, status: 'lost' });
  expect(tracker.record(o, inspect(), false, 23, 3)).toBeUndefined();
});
it('counts misses, false alarms, prior cases and censored events without mixing armies', () => {
  const { o, forecast, inspect } = fixture();
  o.units.push(fourCpuUnit('u5', actor, { x: 5, y: 0 }, 'tank'));
  const prediction = forecast();
  const orders = [
    { actor, round: 1, command: { type: 'endTurn' } },
    { actor: enemy, round: 1, command: { type: 'wait' } },
    { actor, round: 2, command: { type: 'wait' } },
  ];
  const frames = new Map([
    [1, { plan: inspect() }],
    [2, {}],
    [3, {}],
  ]);
  function read(check: object) {
    return forecastReview(
      orders,
      frames,
      new Map<number, Record<string, unknown>>([
        [1, { prediction }],
        [3, { check }],
      ]),
      3,
      new Set([3]),
    );
  }
  const fail = read({ step: 1, status: 'observed', hp: 100, finish: 4 });
  expect(fail.modes.route).toMatchObject({ detected: 1, priorDetected: 1 });
  expect(fail.modes.baseline?.missed).toBe(1);
  const clear = read({ step: 1, status: 'observed', hp: 100, finish: 3 });
  expect(clear.modes.route?.falseAlarm).toBe(1);
  const missing = read({ step: 1, status: 'target-gone' });
  expect(combineForecasts([fail, clear, missing])).toMatchObject({ checked: 2, failed: 1, 'target-gone': 1 });
  expect(() => read({ step: 2, status: 'lost' })).toThrow('Unmatched');
  // A rejected production order ends the turn through the fallback.
  const rejected = [{ actor, round: 1, command: { type: 'produce' } }, ...orders.slice(1)];
  const fallback = forecastReview(
    rejected,
    frames,
    new Map<number, Record<string, unknown>>([
      [1, { prediction }],
      [3, { check: { step: 1, status: 'lost' } }],
    ]),
    3,
    new Set(),
    new Map([[1, { type: 'endTurn' }]]),
  );
  expect(fallback.lost).toBe(1);
  prediction.finish.combined = 1;
  expect(() => read({ step: 1, status: 'lost' })).toThrow('combined');
});
