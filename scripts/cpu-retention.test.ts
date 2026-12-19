import { FactoryTrial } from './cpu-factory-trial';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, observeFourArmy, type FourArmyObservation } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { analyzeTrace } from './cpu-analysis';
import { OpeningTrial } from './cpu-opening-trial';
import { OperationPlanner } from './cpu-operations';
import { Retention } from './cpu-retention';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1';
const move = { actor, type: 'move', unitId: 'u1', destination: { x: 7, y: 0 } } as const;
const worker = { actor, type: 'move', unitId: 'u5', destination: { x: 4, y: 1 } } as const;
const capture = { actor, type: 'capture', unitId: 'u5' } as const;
const end = { actor, type: 'endTurn' } as const;

function fixture(accepted = true) {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 5 };
  map.units.push(fourCpuUnit('u5', actor, { x: 3, y: 1 }));
  map.board.terrain[1]![4] = { kind: 'factory', capturePoints: 20 };
  const state = value(createFourArmyState(map));
  const o = value(observeFourArmy(state, actor));
  const planner = new OperationPlanner(true);
  const retention = new Retention();
  const trial = new OpeningTrial('protect');
  const plan = planner.inspect(o, 10, { target: 'army2', unitId: 'u1' });
  const ranked = [worker, move].map((command) => ({ command, score: 1, factors: [] }));
  const first = trial.select(o, worker, ranked, planner, plan, 10);
  retention.record(o, first, move, 1, true);
  const assigned = retention.record(o, { opening: undefined, stage: 3, command: capture, previous: undefined }, capture, 3, accepted);
  function inspect(round: number, view: FourArmyObservation = o, deadline = 10) {
    const now = { ...view, round: { ...view.round, round } };
    const other = planner.inspect(now, deadline, { target: 'army3', unitId: 'u5' });
    return retention.inspect(now, end, [], planner, other, deadline);
  }
  return { assigned, inspect, o, retention };
}
it('preserves the designated unit and HQ only for the next three turns', () => {
  const f = fixture();
  expect(f.assigned).toEqual({ round: 1, target: 'army2', unitId: 'u1' });
  expect(f.inspect(1).retention).toBeUndefined();
  for (const round of [2, 3, 4]) {
    expect(f.inspect(round)).toMatchObject({ inspection: { plan: { unitId: 'u1', target: 'army2' } }, retention: { reason: 'feasible', overrode: true } });
  }
  expect(f.inspect(5)).toMatchObject({ inspection: { plan: { unitId: 'u5' } }, retention: { reason: 'expired' } });
  expect(f.inspect(6).retention).toBeUndefined();
});
it('requires an accepted capture and keeps different armies independent', () => {
  expect(fixture(false).inspect(2).retention).toBeUndefined();
  const f = fixture();
  expect(f.inspect(2, { ...f.o, viewer: 'army2' }).retention).toBeUndefined();
  expect(f.inspect(2).retention?.reason).toBe('feasible');
});
it('releases missing units, lost targets and impossible deadlines without reviving them', () => {
  const f = fixture();
  expect(f.inspect(2, { ...f.o, units: f.o.units.filter((u) => u.id !== 'u1') }).retention?.reason).toBe('unavailable');
  expect(f.inspect(3).retention).toBeUndefined();
  expect(fixture().inspect(2, { ...f.o, alive: ['army1', 'army3'] }).retention?.reason).toBe('no-target');
  expect(fixture().inspect(2, f.o, 2).retention?.reason).toBe('too-late');
});
it('rejects incompatible modes and unearned assignments', () => {
  const setup = {
    type: 'setup',
    multi: 'four-homelands',
    cpu: 'four-army-cpu-v26',
    operations: true,
    operationMode: 'route',
    factoryMode: 'keep',
    openingMode: 'protect',
    retain: true,
  };
  expect(() => analyzeTrace([JSON.stringify({ ...setup, openingMode: 'push' })])).toThrow('Invalid retention trial');
  const row = { type: 'decision', actor, step: 1, round: 1, command: move, operation: {}, assigned: { unitId: 'u1', target: 'army2', round: 1 } };
  expect(() => analyzeTrace([setup, row].map((r) => JSON.stringify(r)))).toThrow('Wrong retention start');
});

it('changes a wait into an HQ advance when only the retained plan selects the mover', () => {
  const { o, retention } = fixture();
  const now = { ...o, round: { ...o.round, round: 2 } };
  const planner = new OperationPlanner(true);
  const base = planner.inspect(now, 10, { target: 'army3', unitId: 'u5' });
  const wait = { actor, type: 'wait', unitId: 'u1' } as const;
  const ranked = [wait, move].map((command) => ({ command, score: 1, factors: [] }));
  const keep = new FactoryTrial('keep');
  expect(keep.select(now, wait, ranked, planner, base, 10).change).toBeUndefined();
  const fixed = retention.inspect(now, wait, ranked, planner, base, 10);
  const chosen = keep.select(now, wait, ranked, planner, fixed.inspection, 10);
  expect(chosen.change?.command).toEqual(move);
  retention.record(now, { opening: undefined }, chosen.change!.command, 10, true);
  expect(retention.first).toEqual({ step: 10, previous: wait });
});
