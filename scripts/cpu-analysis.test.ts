import { expect, it } from 'vitest';
import { analyzeTrace, compareTraces, summarizeTraces } from './cpu-analysis';
import { explainFourArmyDecision, resumeTrace } from './cpu-diagnostics';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { createFourArmyState, observeFourArmy, applyFourArmyCommand } from '../src/game/fourArmyEngine';
import { fourCpuMap } from '../src/ai/fourArmyCpu.fixture';
import type { GameResult } from '../src/game/types';

const setup = { type: 'setup', multi: 'four-homelands', seed: 42, cpu: 'four-army-cpu-v26' };
const tile = { property: 'capital', at: { x: 11, y: 3 } };
const claim = { ...tile, start: 1, army: 'army1', unitId: 'u1', round: 4, attempts: 1 };
const capture = { type: 'decision', step: 1, actor: 'army1', round: 4, command: { type: 'capture', unitId: 'u1' }, progress: { ...tile, required: 2, available: 1 }, ended: [] };
const result = { type: 'result', step: 1, rejected: 0, result: 'deadline', ended: [{ ...claim, end: 'deadline' }], claims: { deadline: 1 } };
const read = (...rows: unknown[]) => analyzeTrace(rows.map((row) => JSON.stringify(row)));

it('links the initial window to the actual terminal event, including truncated runs', () => {
  const timed = read(setup, capture, result);
  expect(timed.summary.firstCapitalRound).toBe(4);
  expect(timed.summary.capital).toMatchObject({ shortAtStart: 1, shortAtDeadline: 1, deadline: 1 });
  const limited = read(setup, capture, { ...result, result: 'limit', ended: [{ ...claim, end: 'limit' }], claims: { limit: 1 } });
  expect(summarizeTraces([timed.summary, limited.summary])).toMatchObject({ matches: 2, deadlines: 1, limits: 1, capital: { starts: 2, shortAtDeadline: 1 } });
});

it('counts a continuation once and separates an observed attack from a timeout', () => {
  const second = { ...capture, step: 2, round: 5 };
  const attack = { type: 'decision', actor: 'army2', step: 3, round: 5, command: { type: 'attack', targetId: 'u1' }, ended: [{ ...claim, attempts: 2, end: 'lost' }] };
  const t = read(setup, { ...capture, progress: { ...capture.progress, available: 3 } }, second, attack, { ...result, step: 3, ended: [], claims: { lost: 1 } });
  expect(t.summary.all).toMatchObject({ starts: 1, lostOnAttack: 1, shortAtStart: 0 });
  expect(t.episodes[0]).toMatchObject({ start: 1, stop: 3, attempts: 2 });
});
it('never counts a rejected capture or assigns its outcome to the fallback', () => {
  const move = { type: 'move', unitId: 'u1' };
  const t = read(
    setup,
    capture,
    { ...capture, step: 2, progress: undefined, error: 'rejected', applied: move, ended: [{ ...claim, end: 'left' }] },
    { ...result, step: 2, rejected: 1, ended: [], claims: { left: 1 } },
  );
  expect(t.summary).toMatchObject({ rejected: 1, all: { starts: 1, leftByMove: 1 } });
});

it('rejects missing, duplicate, mislinked and inconsistent data', () => {
  expect(() => read(setup, capture)).toThrow('Incomplete');
  expect(() => read(setup, capture, capture, result)).toThrow('step');
  expect(() => read(setup, capture, { ...result, ended: [...result.ended, ...result.ended] })).toThrow('duplicate');
  expect(() => read(setup, capture, { ...result, claims: { lost: 1 } })).toThrow('totals');
  expect(() => read(setup, capture, { ...result, ended: [{ ...claim, unitId: 'u2', end: 'deadline' }] })).toThrow('Unmatched');
  expect(() => read(setup, capture, { ...result, ended: [] })).toThrow('Incomplete');
});

it('separates reordering from changing a turn and refuses unmatched seeds', () => {
  const trace = (commands: string[], seed = 42) =>
    read({ ...setup, seed }, ...commands.map((type, i) => ({ ...capture, step: i + 1, command: { type }, progress: undefined })), {
      ...result,
      step: commands.length,
      ended: [],
      claims: {},
    });
  const base = trace(['move', 'produce', 'wait']);
  expect(compareTraces(base, base)).toBeNull();
  expect(compareTraces(base, trace(['move', 'wait', 'produce']))).toMatchObject({ step: 2, sameTurnCommands: true });
  expect(compareTraces(base, trace(['move', 'wait']))).toMatchObject({ step: 2, sameTurnCommands: false });
  expect(() => compareTraces(base, trace(['move'], 43))).toThrow('conditions');
});

it('removes only the island bonus in an offline control and leaves the normal CPU intact', () => {
  function value<T>(r: GameResult<T>) {
    if (!r.ok) throw Error(r.error);
    return r.value;
  }
  const map = value(
    createExpandedBattleMap({ sourceMapId: 'four-homelands', layoutVersion: 28, seed: 19817, setupVersion: 2, ending: 'standard', rules: { version: 2, tactics: true } }),
  );
  let state = value(createFourArmyState(map));
  while (state.round.round < 6 || state.round.order[state.round.index] !== 'army4')
    state = value(applyFourArmyCommand(state, { actor: state.round.order[state.round.index]!, type: 'endTurn' }));
  state.board.terrain[11]![11]!.owner = 'army4';
  state.players.army4.gold = 8000;
  for (const u of state.units) if (u.owner === 'army4') u.hasActed = u.hasMoved = true;
  const view = value(observeFourArmy(state, 'army4'));
  const run = (control: boolean) => explainFourArmyDecision(view, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v26', control);
  const normal = run(false);
  expect(normal.command).toMatchObject({ type: 'produce', kind: 'infantry' });
  const control = run(true);
  expect(control.command).toMatchObject({ type: 'produce', kind: 'tank' });
  expect(control.originalCommand).toEqual(normal.command);
  expect(run(false)).toEqual(normal);
});

it('locates an emerging shortfall after starting within the deadline', () => {
  const initial = { ...capture, progress: { ...capture.progress, available: 2 } };
  const later = { ...capture, step: 2, round: 5 };
  const trace = read(setup, initial, later, { ...result, step: 2, ended: [{ ...claim, attempts: 2, end: 'deadline' }] });
  expect(trace.episodes[0]).toMatchObject({ start: 1, firstShortStep: 2 });
  expect(trace.summary.capital).toMatchObject({ starts: 1, deadline: 1, shortAtStart: 0, shortAfterStart: 1 });
  expect(() => read(setup, capture, { ...result, result: 'victory' })).toThrow('outcome');
});

it('distinguishes an army losing its own capital from a direct attack on its capturer', () => {
  const other = { ...claim, unitId: 'u2', army: 'army2', at: { x: 2, y: 1 }, previousOwner: 'army1', start: 2, end: 'completed' };
  const action = {
    ...capture,
    step: 2,
    actor: 'army2',
    command: { type: 'capture', unitId: 'u2' },
    progress: { ...capture.progress, at: other.at },
    ended: [{ ...claim, end: 'lost' }, other],
  };
  const t = read(setup, capture, action, { ...result, step: 2, ended: [], claims: { completed: 1, lost: 1 } });
  expect(t.summary.capital).toMatchObject({ lostWithCapital: 1, lostOnAttack: 0, completed: 1 });
});

it('keeps neutral properties distinct from enemy-owned capitals', () => {
  const t = read(setup, { ...capture, ended: [{ ...claim, end: 'completed' }] }, { ...result, ended: [], claims: { completed: 1 } });
  expect(t.summary.capital).toMatchObject({ completed: 1, neutralCompletions: 1 });
});

it('resumes the pending session once before observing an unlimited match', () => {
  const initial = createFourArmyState(fourCpuMap());
  if (!initial.ok) throw Error(initial.error);
  const s = initial.value;
  const resumed = resumeTrace({ ...s, paused: true, round: { ...s.round, phase: 'pending', round: 101, startedArmies: [] } });
  expect(resumed?.command).toEqual({ actor: 'army1', type: 'resume' });
  expect(resumed?.next.round.phase).toBe('active');
  expect(resumeTrace(resumed!.next)).toBeUndefined();
});

it('keeps the rejection and visibility evidence separate from the applied order', () => {
  const row = {
    ...capture,
    command: { type: 'produce' },
    progress: undefined,
    top: [{ factors: [{ reason: 'unseen-factory', delta: -1000 }] }],
    error: 'Production facility is occupied',
    applied: { type: 'endTurn' },
  };
  const t = read(setup, row, { ...result, rejected: 1, claims: {}, ended: [] });
  expect(t.rejections).toMatchObject([{ step: 1, unseenFactory: true, applied: { type: 'endTurn' } }]);
  expect(t.summary.all.starts).toBe(0);
});

it('links departure evidence to the applied move and the original claimant only', () => {
  const command = { actor: 'army1', unitId: 'u1', type: 'move', destination: { x: 12, y: 3 } };
  const move = { command, score: 2600, factors: [] };
  const evidence = { start: 1, hp: 100, progress: tile, move, capture: { command: { ...capture.command, actor: 'army1' }, rank: 4 }, probe: { completed: true, remaining: 0 } };
  const run = (departure: unknown) =>
    read(
      { ...setup, departures: true },
      capture,
      { ...capture, step: 2, command, top: [move], progress: undefined, departure, ended: [{ ...claim, end: 'left' }] },
      { ...result, step: 2, ended: [], claims: { left: 1 } },
    );
  expect(run(evidence).episodes[0]).toMatchObject({ departure: evidence, ownMove: true });
  expect(() => run(undefined)).toThrow('Unmatched departure');
  expect(() => run({ ...evidence, start: 2 })).toThrow('Unmatched departure');
  expect(() => run({ ...evidence, capture: { command: { ...evidence.capture.command, unitId: 'u2' }, rank: 4 } })).toThrow('alternative');
  expect(() => run({ ...evidence, probe: { completed: true, remaining: 10 } })).toThrow('evidence');
});
