import { expect, it } from 'vitest';
import { fourCpuMap } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { CapitalTrial, competingCapture } from './cpu-capital-trial';
import { analyzeTrace, compareTraces } from './cpu-analysis';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1',
  unitId = 'u1';
const attack = { type: 'attack', actor, unitId, targetId: 'u2', weaponSlot: 0 } as const;
const capture = { type: 'capture', actor, unitId } as const;
const option = { command: capture, score: 2000, factors: [] };
const ranking = [{ command: attack, score: 4232, factors: [] }, option];
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = map.capitals.army2;
  map.units[1]!.position = { x: 6, y: 0 };
  const state = value(createFourArmyState(map));
  return { state, o: value(observeFourArmy(state, actor)) };
}
it('keeps scores intact and switches only in the priority arm', () => {
  const { state, o } = fixture();
  const copy = structuredClone(ranking);
  const baseline = new CapitalTrial('baseline');
  const priority = new CapitalTrial('priority');
  expect(baseline.select(o, attack, ranking, 8)).toEqual({ competingCapture: option });
  expect(priority.select(o, attack, ranking, 8)).toEqual({ originalCommand: attack, command: capture, competingCapture: option });
  expect(baseline.report()).toEqual(priority.report());
  expect(applyFourArmyCommand(state, capture).ok).toBe(true);
  expect(applyFourArmyCommand(state, attack).ok).toBe(true);
  expect(ranking).toEqual(copy);
});
it('requires a valid same-unit candidate and an actual attack', () => {
  const { o } = fixture();
  expect(competingCapture(o, capture, ranking)).toBeUndefined();
  expect(competingCapture(o, attack, [{ ...option, command: { ...capture, unitId: 'u2' } }])).toBeUndefined();
  expect(competingCapture(o, attack, [])).toBeUndefined();
  o.units.find((u) => u.id === unitId)!.hasActed = true;
  expect(competingCapture(o, attack, ranking)).toBeUndefined();
});
it('excludes a neutral site, a defeated owner and a friendly capital', () => {
  const { o } = fixture();
  const tile = o.board.terrain[0]![7]!;
  delete tile.owner;
  expect(competingCapture(o, attack, ranking)).toBeUndefined();
  tile.owner = 'army2';
  expect(competingCapture({ ...o, alive: ['army1', 'army3', 'army4'] }, attack, ranking)).toBeUndefined();
  const { match } = value(createExpandedBattleMap({ allianceRules: 1, teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army3' } }));
  expect(competingCapture({ ...o, match }, attack, ranking)).toBeUndefined();
});
it('tracks only the first identical opportunity through the next own turn', () => {
  const { state, o } = fixture();
  const trial = new CapitalTrial('priority');
  trial.select(o, attack, ranking, 3);
  trial.observe(state);
  expect(trial.report()).toMatchObject({ survival: 'censored' });
  trial.observe({ ...state, round: { ...state.round, round: 2 } });
  trial.observe({ ...state, units: [] });
  trial.select(o, attack, ranking, 7);
  expect(trial.report()).toMatchObject({ first: { step: 3 }, survival: 'alive', opportunities: 2 });
  const lost = new CapitalTrial('baseline');
  lost.select(o, attack, ranking, 3);
  lost.observe({ ...state, units: [] });
  expect(lost.report().survival).toBe('lost');
});
function read(priority: boolean, opportunities = 1, seed = 1) {
  const at = { x: 7, y: 0 },
    property = 'capital';
  const row = { type: 'decision', step: 1, round: 1, actor, ended: [], competingCapture: option };
  return analyzeTrace(
    [
      { type: 'setup', multi: 'skirmish', seed, cpu: 'four-army-cpu-v26', control: priority ? 'capital-priority' : 'capital-baseline' },
      priority ? { ...row, originalCommand: attack, command: capture, progress: { at, property, required: 2 } } : { ...row, command: attack },
      {
        type: 'result',
        step: 1,
        rejected: 0,
        result: 'deadline',
        capitalTrial: { opportunities, first: { step: 1, round: 1, actor, unitId }, survival: 'censored' },
        claims: priority ? { deadline: 1 } : {},
        ended: priority ? [{ at, property, start: 1, round: 1, unitId, army: actor, attempts: 1, previousOwner: 'army2', end: 'deadline' }] : [],
      },
    ].map((r) => JSON.stringify(r)),
  );
}
it('pairs the baseline and priority runs at their first common choice', () => {
  const priority = read(true);
  expect(priority.summary.capitalTrial).toMatchObject({ firstRound: 1, starts: 1, completed: 0 });
  expect(compareTraces(read(false), priority)).toMatchObject({ step: 1 });
  expect(() => compareTraces(priority, read(false))).toThrow(/matched capital/);
  expect(() => compareTraces(read(false), read(true, 1, 2))).toThrow(/conditions/);
  expect(() => read(true, 2)).toThrow(/totals/);
});
