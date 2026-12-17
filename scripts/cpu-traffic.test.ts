import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { TrafficTrial, EntryProbe, Survival } from './cpu-traffic';
import { analyzeTrace, compareTraces } from './cpu-analysis';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1';
const blocker = { actor, type: 'move', unitId: 'u5', destination: { x: 5, y: 0 } } as const;
const clear = { ...blocker, destination: { x: 5, y: 2 } };
const entry = { ...blocker, unitId: 'u1', destination: { x: 7, y: 0 } } as const;
const wait = { actor, type: 'wait', unitId: 'u1' } as const;
const ranked = [
  { command: blocker, score: 500, factors: [] },
  { command: clear, score: 430, factors: [] },
  { command: entry, score: 300, factors: [] },
];
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  map.units.push(fourCpuUnit('u5', actor, { x: 5, y: 1 }, 'tank'));
  const state = value(createFourArmyState(map));
  return { state, o: value(observeFourArmy(state, actor)) };
}
it('promotes only an advancing top choice of a capturer and keeps the original ranking', () => {
  const { o } = fixture();
  const before = structuredClone({ o, ranked });
  expect(new TrafficTrial('baseline').select(o, blocker, ranked)).toEqual({});
  for (const mode of ['first', 'both'] as const)
    expect(new TrafficTrial(mode).select(o, blocker, ranked)).toMatchObject({ originalCommand: blocker, command: entry, traffic: { first: true, rank: 3 } });
  const trial = new TrafficTrial('first');
  expect(trial.select(o, blocker, [ranked[0]!, { command: wait, score: 490, factors: [] }, ...ranked.slice(1)])).toEqual({});
  expect(trial.select(o, wait, ranked)).toEqual({});
  expect(trial.select(o, entry, ranked)).toEqual({});
  expect({ o, ranked }).toEqual(before);
});
it('can keep a lane open without changing the mover, and respects a larger score gap', () => {
  const { o } = fixture();
  const trial = new TrafficTrial('clear');
  expect(trial.select(o, blocker, ranked)).toMatchObject({ command: clear, traffic: { first: false, block: { unitId: 'u1', before: 1, after: 0 } } });
  expect(trial.select(o, blocker, [ranked[0]!, ranked[2]!])).toEqual({});
  o.units[0]!.hasActed = true;
  expect(trial.select(o, blocker, ranked)).toEqual({});
});
it('compares consecutive opening cohorts once per round and excludes newcomers', () => {
  const { state } = fixture();
  const s = new Survival();
  s.observe(state);
  s.observe(state);
  expect(s.all.exposed).toBe(0);
  s.observe({ ...state, round: { ...state.round, round: 2 }, units: [...state.units.slice(1), fourCpuUnit('u6', actor, { x: 4, y: 0 })] });
  expect(s.all).toEqual({ exposed: 5, survived: 4 });
  expect(s.capturers).toEqual({ exposed: 4, survived: 3 });
});
it('branches only at a scored executable entry and its follow-up capture', () => {
  const { state, o } = fixture(),
    probe = new EntryProbe(15);
  const capture = { actor, type: 'capture', unitId: 'u1' } as const;
  expect(probe.select(14, o, state, wait, ranked)).toEqual({});
  expect(() => probe.select(15, o, state, wait, ranked)).toThrow('attack or capture');
  expect(() => probe.select(15, o, state, capture, [])).toThrow('No executable');
  expect(probe.select(15, o, state, capture, ranked)).toMatchObject({ command: entry });
  const next = value(applyFourArmyCommand(state, entry));
  expect(probe.select(16, value(observeFourArmy(next, actor)), next, wait, [])).toMatchObject({ command: capture });
  expect(probe.completed).toBe(true);
  expect(probe.select(17, o, state, wait, [])).toEqual({});
});
function read(mode: string, survived = 1, traffic: object = { first: true, rank: 3 }) {
  const armies = ['army1', 'army2'];
  const survival = { exposed: 1, survived };
  return analyzeTrace(
    [
      { type: 'setup', cpu: 'four-army-cpu-v26', trafficMode: mode, multi: 'skirmish', order: armies },
      {
        type: 'decision',
        actor,
        round: 1,
        step: 1,
        ended: [],
        top: ranked,
        ...(mode === 'baseline' ? { command: blocker } : { originalCommand: blocker, command: entry, traffic }),
      },
      {
        type: 'result',
        result: 'limit',
        step: 1,
        ended: [],
        rejected: 0,
        claims: {},
        survival: { all: survival, capturers: survival },
        deadlineReview: { phases: [{ start: 1, round: 1, armies, eliminated: [], claims: [] }], alive: armies, category: 'limit' },
      },
    ].map((r) => JSON.stringify(r)),
  );
}
it('checks the baseline, adjustment mode and survival counts', () => {
  const a = read('baseline'),
    b = read('first');
  expect(compareTraces(a, b)).toMatchObject({ step: 1 });
  expect(b.summary.trafficTrial?.firstMoves).toBe(1);
  expect(() => compareTraces(b, a)).toThrow('baseline');
  expect(() => read('first', 2)).toThrow('survival');
  expect(() => read('clear')).toThrow('priority');
  expect(() => read('invalid')).toThrow('traffic mode');
});
it('waits for eliminations and protects the final advance even when only its path is blocked', () => {
  const { o } = fixture();
  for (const mode of ['late-clear', 'late-last', 'late-open', 'late-both'] as const) {
    const trial = new TrafficTrial(mode);
    expect(trial.select(o, blocker, ranked)).toEqual({});
    expect(trial.select({ ...o, alive: ['army1', 'army2', 'army3'] }, blocker, ranked)).toEqual({});
    const choice = trial.select({ ...o, alive: ['army1', 'army2'] }, blocker, ranked);
    if (mode === 'late-open') expect(choice).toEqual({});
    else expect(choice).toMatchObject({ command: clear, traffic: { block: { unitId: 'u1', before: 1, after: 0 } } });
  }
});
it('distinguishes losing some forward choices from losing the last one', () => {
  const { o } = fixture();
  o.alive = ['army1', 'army2'];
  o.units.find((u) => u.id === 'u1')!.position = { x: 3, y: 0 };
  expect(new TrafficTrial('late-clear').select(o, blocker, ranked)).toMatchObject({ command: clear });
  expect(new TrafficTrial('late-last').select(o, blocker, ranked)).toEqual({});
});
it('rewards vacating an existing obstruction only if the destination restores an advance', () => {
  const { o } = fixture();
  o.alive = ['army1', 'army2'];
  o.units.find((u) => u.id === 'u5')!.position = blocker.destination;
  const stillBlocked = { ...blocker, destination: { x: 6, y: 0 } };
  const candidates = [{ ...ranked[0]!, command: stillBlocked }, ranked[1]!];
  expect(new TrafficTrial('late-last').select(o, stillBlocked, candidates)).toEqual({});
  for (const mode of ['late-open', 'late-both'] as const) {
    const trial = new TrafficTrial(mode);
    expect(trial.select(o, stillBlocked, candidates)).toMatchObject({ command: clear, traffic: { opened: { unitId: 'u1', before: 0, after: 1 } } });
    expect(trial.select(o, stillBlocked, [candidates[0]!, { ...ranked[1]!, score: 380 }])).toEqual({});
  }
});
it('rejects partial losses, invalid openings and intervention in an original two-army match', () => {
  const adjustment = { first: false, rank: 3 };
  const change = { unitId: 'u6', before: 0, after: 1 };
  expect(() => read('late-last', 1, { ...adjustment, block: { ...change, before: 2 } })).toThrow('traffic loss');
  expect(() => read('late-open', 1, { ...adjustment, opened: { ...change, before: 1 } })).toThrow('traffic opening');
  expect(() => read('late-open', 1, { ...adjustment, opened: change })).toThrow('outside final two');
});
