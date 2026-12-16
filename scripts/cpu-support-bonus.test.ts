import { isDeepStrictEqual } from 'node:util';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { supportDestinations } from './cpu-support-bonus';
import { explainFourArmyDecision, type ScoredOrder } from './cpu-diagnostics';
import { analyzeTrace, compareTraces } from './cpu-analysis';
function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1',
  unitId = 'u5';
const move = { actor, unitId, type: 'move', destination: { x: 5, y: 0 } } as const;
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = map.capitals.army2;
  map.units[1]!.position = { x: 6, y: 0 };
  map.units.push(fourCpuUnit(unitId, actor, { x: 4, y: 0 }));
  return value(observeFourArmy(value(createFourArmyState(map)), actor));
}
it('uses only observed, newly reachable threats to another unit on a hostile HQ', () => {
  const o = fixture();
  const evaluate = supportDestinations(o)!;
  expect(evaluate(move)).toEqual([{ claimant: 'u1', enemy: 'u2' }]);
  expect(evaluate({ ...move, unitId: 'u1' })).toEqual([]);
  expect(evaluate({ ...move, destination: { x: 4, y: 1 } })).toEqual([]);
  expect(evaluate({ ...move, destination: { x: 6, y: 1 } })).toHaveLength(1);
  o.units = o.units.filter((u) => u.id !== 'u2');
  expect(supportDestinations(o)).toBeUndefined();
});
it('counts both reachable threats but gives the destination one bonus', () => {
  const o = fixture();
  o.units.push(fourCpuUnit('u6', 'army2', { x: 7, y: 1 }));
  const between = { ...move, destination: { x: 6, y: 1 } };
  expect(supportDestinations(o)!(between)).toEqual([
    { claimant: 'u1', enemy: 'u2' },
    { claimant: 'u1', enemy: 'u6' },
  ]);
  const scores = (bonus: number) => {
    const ranked: ScoredOrder[] = [];
    explainFourArmyDecision(o, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', false, ranked, bonus);
    return ranked.find((r) => isDeepStrictEqual(r.command, between))!.score;
  };
  expect(scores(1100) - scores(0)).toBe(1100);
});
it('does not encourage redundant moves or award points on neutral or allied sites', () => {
  const o = fixture();
  o.units.find((u) => u.id === unitId)!.position = { x: 6, y: 1 };
  expect(supportDestinations(o)!(move)).toEqual([]);
  const { match } = value(createExpandedBattleMap({ allianceRules: 1, teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army3' } }));
  expect(supportDestinations({ ...o, match })).toBeUndefined();
  delete o.board.terrain[0]![7]!.owner;
  expect(supportDestinations(o)).toBeUndefined();
});
it('ignores threats that are too far away and destinations blocked in the observation', () => {
  const o = fixture();
  o.units.push(fourCpuUnit('u6', actor, move.destination));
  expect(supportDestinations(o)!(move)).toEqual([]);
  o.units.find((u) => u.id === 'u2')!.position = { x: 5, y: 1 };
  expect(supportDestinations(o)).toBeUndefined();
});
it('reranks a move once, keeps the ordinary scores at zero bonus and does not mutate the observation', () => {
  const o = fixture();
  const before = structuredClone(o);
  const run = (bonus?: number) => {
    const ranked: ScoredOrder[] = [];
    const decision = explainFourArmyDecision(o, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', false, ranked, bonus);
    return { ranked, decision };
  };
  const base = run();
  expect(run(0).ranked).toEqual(base.ranked);
  const modified = run(2200);
  const row = modified.ranked.find((r) => isDeepStrictEqual(r.command, move));
  const old = base.ranked.find((r) => isDeepStrictEqual(r.command, move));
  expect(row?.score).toBe(old!.score + 2200);
  expect(row?.factors.at(-1)).toEqual({ reason: 'capture-support', delta: 2200 });
  expect(modified.decision.command).toEqual(modified.ranked[0]!.command);
  expect(o).toEqual(before);
});
const wait = { actor, unitId, type: 'wait' };
function read(bonus: number, other = wait, seed = 42) {
  const candidate = { command: move, score: 2500, factors: [{ reason: 'capture-support', delta: bonus }] };
  const second = { type: 'attack', actor, unitId, targetId: 'u2' };
  return analyzeTrace(
    [
      { type: 'setup', multi: 'skirmish', supportBonus: bonus, cpu: 'four-army-cpu-v26', seed },
      {
        type: 'decision',
        step: 1,
        round: 1,
        actor,
        ended: [],
        ...(bonus ? { command: move, originalCommand: other, top: [candidate], supportTargets: [{ claimant: 'u1', enemy: 'u2' }] } : { command: wait }),
      },
      { type: 'decision', step: 2, round: 1, actor, ended: [], command: bonus ? second : { type: 'endTurn', actor } },
      { type: 'result', result: 'victory', rejected: 0, step: 2, ended: [], claims: {} },
    ].map((r) => JSON.stringify(r)),
  );
}
it('compares one changed variable and checks the original order at divergence', () => {
  const a = read(0),
    b = read(1100);
  expect(b.summary.supportTrial).toMatchObject({ moves: 1, followUps: 1 });
  expect(compareTraces(a, b)).toMatchObject({ step: 1 });
  expect(() => compareTraces(b, a)).toThrow(/zero bonus/);
  expect(() => compareTraces(a, read(2200, wait, 77))).toThrow(/conditions/);
  expect(() => compareTraces(a, read(2200, { ...wait, unitId: 'u6' }))).toThrow(/divergence/);
  expect(() => read(2201)).toThrow(/bonus setup/);
});
