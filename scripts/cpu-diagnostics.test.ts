import { expect, it } from 'vitest';
import { chooseCpuAction, explainCpuAction } from '../src/ai/rules';
import { balanceInitialState } from '../src/ai/balance';
import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyGameCommand, scenarioById, type GameResult } from '../src/game';
import { createFourArmyState, observeFourArmy, applyFourArmyCommand } from '../src/game/fourArmyEngine';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { captureProgress, ClaimTracker, explainDeparture, explainFourArmyDecision } from './cpu-diagnostics';

function value<T>(r: GameResult<T>): T {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const options = { difficulty: 'normal', policy: 'balanced' } as const;

it('reports the winning rule without changing either side’s orders', () => {
  let s = value(balanceInitialState(scenarioById('skirmish')!, 'modern', 21653));
  const players = new Set<string>();
  for (let step = 0; step < 20; step++) {
    players.add(s.activePlayer);
    const trace = explainCpuAction(s);
    expect(trace.action).toEqual(chooseCpuAction(s));
    expect(trace.rule).not.toBe('inactive');
    if (step === 0) expect(trace.rule).toBe('production');
    s = value(applyGameCommand(s, trace.action));
  }
  expect(players.size).toBe(2);
});

it.each(['four-army-cpu-v25', 'four-army-cpu-v26'] as const)('preserves %s selection, ordering and score totals', (version) => {
  const map = value(
    createExpandedBattleMap({ sourceMapId: 'four-homelands', seed: 21653, setupVersion: 2, layoutVersion: 28, ending: 'standard', rules: { version: 2, tactics: true } }),
  );
  let s = value(createFourArmyState(map));
  const reasons = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const o = value(observeFourArmy(s, s.round.order[s.round.index]!));
    const expected = chooseFourArmyCpuCommand(o, options, version);
    const { command, top } = explainFourArmyDecision(o, options, version);
    expect(command).toEqual(expected);
    if (command.type !== 'endTurn') expect(top[0]?.command).toEqual(expected);
    expect(top.length).toBeLessThanOrEqual(3);
    for (const [idx, c] of top.entries()) {
      expect(c.score).toBeCloseTo(c.factors.reduce((sum, f) => sum + f.delta, 0));
      expect(c.score).toBeLessThanOrEqual(top[idx - 1]?.score ?? Infinity);
      for (const f of c.factors) reasons.add(f.reason);
    }
    s = value(applyFourArmyCommand(s, command));
  }
  expect(reasons.has('capture')).toBe(true);
  expect(reasons.has('unit-cost-and-role')).toBe(true);
});
it('keeps private enemy changes out of decision data', () => {
  const map = fourCpuMap();
  map.units[0] = fourCpuUnit('self', 'army1', { x: 1, y: 0 });
  const trace = () => explainFourArmyDecision(value(observeFourArmy(value(createFourArmyState(map)), 'army1')), options, 'four-army-cpu-v26');
  const before = trace();
  map.units[2]!.hp = 13;
  expect(trace()).toEqual(before);
});

const capture = { type: 'capture', unitId: 'r' };
const start = { x: 0, y: 0 };
function snapshot(capturePoints: number, owner = 'blue', position: typeof start | null = start) {
  return { board: { terrain: [[{ kind: 'capital', capturePoints, owner }]] }, units: position ? [{ position, id: 'r', owner: 'red' }] : [] };
}
function begin() {
  const tracker = new ClaimTracker();
  expect(tracker.step(snapshot(20), snapshot(10), capture, 5, 2)).toEqual([]);
  return tracker;
}
it('joins continuation orders and closes the episode only once', () => {
  const tracker = begin();
  expect(tracker.step(snapshot(10), snapshot(20, 'red'), capture, 10, 3)).toMatchObject([
    { start: 5, army: 'red', previousOwner: 'blue', remaining: 0, end: 'completed', attempts: 2 },
  ]);
  expect(tracker.finish('deadline')).toEqual([]);
  expect(tracker.totals).toEqual({ completed: 1 });
});
it.each([
  ['lost', snapshot(20, 'blue', null)],
  ['left', snapshot(20, 'blue', { x: 1, y: 0 })],
  ['reset', snapshot(20)],
] as const)('separates %s from expiry', (end, after) => {
  const tracker = begin();
  expect(tracker.step(snapshot(10), after, { type: 'move' }, 6, 2)).toMatchObject([{ end, remaining: 10, unitId: 'r' }]);
  expect(tracker.finish('deadline')).toEqual([]);
});
it.each(['deadline', 'limit', 'match-end'] as const)('accounts for unfinished attempts at %s', (end) => {
  const tracker = begin();
  expect(tracker.finish(end)).toMatchObject([{ start: 5, round: 2, attempts: 1, end }]);
  expect(tracker.finish(end)).toEqual([]);
});

it('measures the remaining capture window including the current round', () => {
  const state = { ...snapshot(10), units: [{ id: 'r', position: start, hp: 50, kind: 'infantry' as const }] };
  expect(captureProgress(state, 'r', 32, 32)).toMatchObject({ required: 2, available: 1, before: 10, power: 5 });
  expect(captureProgress(state, 'r', 32).available).toBeUndefined();
});

it.each([100, 50])('checks a departure against a fresh capture from the same snapshot at HP %i', (hp) => {
  const map = fourCpuMap();
  map.units[0]!.position = map.capitals.army2;
  map.units[0]!.hp = hp;
  const state = value(createFourArmyState(map));
  state.board.terrain[0]![7]!.capturePoints = 10;
  const before = structuredClone(state);
  const view = value(observeFourArmy(state, 'army1'));
  const move = { actor: 'army1', unitId: 'u1', type: 'move', destination: { x: 6, y: 0 } } as const;
  const next = value(applyFourArmyCommand(state, move));
  const event = { start: 1, round: 1, unitId: 'u1', army: 'army1', at: map.capitals.army2, property: 'capital', attempts: 1, remaining: 10, end: 'left' } as const;
  const capture = { type: 'capture', unitId: 'u1', actor: 'army1' } as const;
  const ranked = [
    { command: move, score: 2600, factors: [{ reason: 'strike-opportunity', delta: 2598 }] },
    { command: { ...move, destination: { x: 7, y: 1 } }, score: 2500, factors: [{ reason: 'strike-opportunity', delta: 2498 }] },
    { command: { ...move, unitId: 'u5' }, score: 2400, factors: [] },
    { command: capture, score: 2000, factors: [] },
  ];
  expect(explainDeparture(state, next, view, move, ranked, [])).toBeUndefined();
  const report = explainDeparture(state, next, view, move, ranked, [event]);
  expect(report).toMatchObject({
    hp,
    afterMove: 20,
    capture: { rank: 4 },
    probe: { completed: hp === 100, remaining: hp === 100 ? 0 : 5 },
    withoutStrike: { unit: { command: capture }, army: { command: capture } },
  });
  expect(state).toEqual(before);
});
