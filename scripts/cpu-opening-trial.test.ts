import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { OpeningTrial } from './cpu-opening-trial';
import { OperationPlanner } from './cpu-operations';
import { analyzeTrace } from './cpu-analysis';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1';
const advance = { actor, type: 'move', unitId: 'u1', destination: { x: 7, y: 0 } } as const;
const factory = { actor, type: 'move', unitId: 'u5', destination: { x: 4, y: 1 } } as const;
const capture = { actor, type: 'capture', unitId: 'u5' } as const;
const ranked = [factory, advance].map((command) => ({ command, score: 100, factors: [] }));
function fixture(mode: 'push' | 'protect', threat = true) {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = threat ? { x: 2, y: 2 } : { x: 7, y: 5 };
  map.units.push(fourCpuUnit('u5', actor, { x: 3, y: 1 }));
  map.board.terrain[1]![4] = { kind: 'factory', capturePoints: 20 };
  let state = value(createFourArmyState(map));
  const trial = new OpeningTrial(mode);
  const planner = new OperationPlanner(true);
  return {
    play(c: FourArmyCommand) {
      state = value(applyFourArmyCommand(state, c));
    },
    select(c: FourArmyCommand, deadline = 10) {
      const o = value(observeFourArmy(state, actor));
      return trial.select(o, c, ranked, planner, planner.inspect(o, deadline, { target: 'army2', unitId: 'u1' }), deadline);
    },
  };
}
it('reserves both roles before the first order but lets unrelated commands go first', () => {
  const f = fixture('push');
  const other = { actor, type: 'wait', unitId: 'u9' } as const;
  const start = f.select(other);
  expect(start.opening).toMatchObject({ advance, factory, protectedShot: false, workerShots: ['u2'] });
  expect(start.command).toBeUndefined();
  expect(f.select(factory)).toMatchObject({ stage: 1, command: advance, previous: factory });
  f.play(advance);
  expect(f.select(factory)).toMatchObject({ stage: 2, command: factory, previous: undefined });
  f.play(factory);
  expect(f.select(capture)).toMatchObject({ stage: 3, command: capture });
  f.play(capture);
  expect(f.select(factory).command).toBeUndefined();
});
it('protects visible attack opportunities and does not reassign mid-turn', () => {
  const f = fixture('protect');
  expect(f.select(factory).opening).toMatchObject({ protectedShot: true, workerShots: ['u2'] });
  expect(f.select(factory).command).toBeUndefined();
  expect(fixture('protect', false).select(factory).command).toEqual(advance);
});
it('honors deadlines and cancels a stale reservation', () => {
  expect(fixture('push').select(factory, 1).opening).toBeUndefined();
  const f = fixture('push');
  f.select({ actor, type: 'wait', unitId: 'u9' });
  f.play({ actor, type: 'wait', unitId: 'u1' });
  expect(f.select(factory)).toMatchObject({ cancelled: true });
  expect(f.select(factory).command).toBeUndefined();
});
it('rejects invalid controls and out-of-order reservation steps', () => {
  const setup = { type: 'setup', multi: 'four-homelands', cpu: 'four-army-cpu-v26', operations: true, operationMode: 'route', factoryMode: 'keep', openingMode: 'protect' };
  expect(() => analyzeTrace([JSON.stringify({ ...setup, factoryMode: 'split' })])).toThrow('Invalid opening trial');
  const decision = { type: 'decision', step: 1, round: 1, actor, operation: {}, command: advance, opening: { command: advance, stage: 2 } };
  expect(() => analyzeTrace([setup, decision].map((r) => JSON.stringify(r)))).toThrow('Invalid opening order');
});
