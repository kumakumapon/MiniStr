import { expect, it } from 'vitest';
import { fourCpuMap } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import type { GameResult } from '../src/game/types';
import { explainFourArmyDecision, type ScoredOrder } from './cpu-diagnostics';
import { finishEvaluation, type FinishMode } from './cpu-finish-trial';
import { analyzeTrace, compareTraces } from './cpu-analysis';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1',
  unitId = 'u1';
const capture = { type: 'capture', actor, unitId } as const;
const move = { type: 'move', actor, unitId, destination: { x: 6, y: 0 } } as const;
function fixture(remaining = 10, hp = 100) {
  const map = fourCpuMap();
  map.units[0]!.position = map.capitals.army2;
  map.units[0]!.hp = hp;
  const o = value(observeFourArmy(value(createFourArmyState(map)), actor));
  o.board.terrain[0]![7]!.capturePoints = remaining;
  return o;
}
it('uses current HP and requires a started capture on the actual hostile HQ', () => {
  const o = fixture(6, 60);
  expect(finishEvaluation(o, 'priority')?.priority(capture)).toBe(true);
  expect(finishEvaluation(fixture(6.1, 60), 'priority')?.priority(capture)).toBeFalsy();
  expect(finishEvaluation(fixture(20), 'both')).toBeUndefined();
  expect(finishEvaluation({ ...o, alive: ['army1', 'army3', 'army4'] }, 'priority')?.priority(capture)).toBeFalsy();
  const { match } = value(createExpandedBattleMap({ allianceRules: 1, teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army3' } }));
  expect(finishEvaluation({ ...o, match }, 'priority')?.priority(capture)).toBeFalsy();
  o.board.terrain[0]![7]!.owner = 'army3';
  expect(finishEvaluation(o, 'both')?.priority(capture)).toBeFalsy();
  delete o.board.terrain[0]![7]!.owner;
  expect(finishEvaluation(o, 'priority')?.priority(capture)).toBeFalsy();
});
it('deducts lost progress only from moves of the claimant, including ordinary properties', () => {
  const o = fixture(12.5);
  o.board.terrain[0]![7]!.kind = 'city';
  const e = finishEvaluation(o, 'penalty')!;
  expect(e.penalty(move)).toBe(750);
  expect(e.penalty({ ...move, unitId: 'u2' })).toBe(0);
  expect(e.penalty(capture)).toBe(0);
  expect(finishEvaluation(o, 'priority')?.penalty(move)).toBe(0);
  expect(finishEvaluation(o, 'both')?.priority(capture)).toBeFalsy();
});
it('keeps the normal ordering in baseline and applies both adjustments without changing the observation', () => {
  const o = fixture(),
    before = structuredClone(o);
  function run(mode?: FinishMode) {
    const ranked: ScoredOrder[] = [];
    const result = explainFourArmyDecision(o, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', false, ranked, undefined, mode);
    return { ranked, result };
  }
  const base = run();
  expect(run('baseline')).toEqual(base);
  const both = run('both');
  expect(both.result.command).toEqual(capture);
  expect(both.ranked[0]!.score).toBeGreaterThan(base.ranked[0]!.score);
  const moves = both.ranked.filter((r) => r.command.type === 'move');
  expect(moves.length).toBeGreaterThan(1);
  for (const r of moves) expect(r.factors.at(-1)).toEqual({ reason: 'lost-progress', delta: -1000 });
  expect(o).toEqual(before);
});
function read(finishMode: string, original: Omit<typeof move, 'destination'> & { destination: { x: number; y: number } } = move, seed = 1) {
  const wait = { type: 'wait', unitId, actor };
  const change = finishMode !== 'baseline';
  return analyzeTrace(
    [
      { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', seed, finishMode },
      {
        type: 'decision',
        actor,
        round: 1,
        step: 1,
        ended: [],
        command: change ? wait : move,
        ...(change && { top: [{ command: wait, factors: [] }], originalCommand: original, originalFactors: [{ reason: 'lost-progress', delta: -1000 }] }),
      },
      { type: 'result', result: 'victory', step: 1, rejected: 0, ended: [], claims: {} },
    ].map((r) => JSON.stringify(r)),
  );
}
it('validates mode, intervention and first divergence against the baseline', () => {
  const a = read('baseline'),
    b = read('penalty');
  expect(compareTraces(a, b)).toMatchObject({ step: 1 });
  expect(b.summary.finishTrial?.penaltyChanges).toBe(1);
  expect(() => read('other')).toThrow('setup');
  expect(() => read('priority')).toThrow('penalty');
  expect(() => compareTraces(b, a)).toThrow('baseline');
  expect(() => compareTraces(a, read('both', move, 2))).toThrow('conditions');
  expect(() => compareTraces(a, read('penalty', { ...move, destination: { x: 5, y: 0 } }))).toThrow('divergence');
});

it('counts a priority override only when capture actually completes', () => {
  const at = { x: 7, y: 0 },
    property = 'capital';
  const start = { type: 'decision', actor, step: 1, round: 1, command: capture, progress: { at, property, required: 2 }, ended: [] };
  const end = { start: 1, round: 1, at, property, unitId, army: actor, attempts: 2, previousOwner: 'army2', end: 'completed' };
  const run = (required: number) =>
    analyzeTrace(
      [
        { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', finishMode: 'priority' },
        start,
        {
          ...start,
          step: 2,
          round: 2,
          progress: { at, property, required },
          originalCommand: move,
          top: [{ command: capture, factors: [{ reason: 'finish-capital', delta: 601 }] }],
          ended: [end],
        },
        { type: 'result', result: 'victory', step: 2, rejected: 0, ended: [], claims: { completed: 1 } },
      ].map((r) => JSON.stringify(r)),
    );
  expect(run(1).summary.finishTrial).toMatchObject({ promotionChanges: 1, promoted: 1, completed: 1, penaltyChanges: 0 });
  expect(() => run(2)).toThrow('immediate HQ');
});
