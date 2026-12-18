import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { OperationPlanner } from './cpu-operations';
import { assessChange, OperationLossTracker } from './cpu-operation-loss';
import { analyzeTrace, summarizeTraces } from './cpu-analysis';

function value<T>(result: GameResult<T>) {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const actor = 'army1',
  enemy = 'army2',
  unitId = 'u1';
const end = { actor, type: 'endTurn' } as const;
const shot = { actor: enemy, type: 'attack', unitId: 'u2', targetId: unitId } as const;
const wait = { actor, type: 'wait', unitId } as const;
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 4, y: 1 };
  const state = value(createFourArmyState(map));
  const before = value(observeFourArmy(state, actor));
  before.alive = [actor, enemy];
  before.units[0]!.hasActed = true;
  const after = structuredClone(before);
  after.round.round++;
  after.units[0]!.hasActed = false;
  const planner = new OperationPlanner(),
    tracker = new OperationLossTracker();
  const initial = planner.inspect(before, 3);
  tracker.record(before, initial, end, state, state, 1, 3);
  const other = value(observeFourArmy(state, enemy));
  return { planner, tracker, state, before, after, other, initial };
}
function damage(hp: number) {
  const { planner, tracker, state, after, other, initial } = fixture();
  const next = structuredClone(state);
  if (hp) {
    next.units[0]!.hp = hp;
    after.units[0]!.hp = hp;
  } else {
    next.units.shift();
    after.units.shift();
  }
  tracker.record(other, planner.inspect(other, 3), shot, state, next, 2, 3);
  const observed = planner.inspect(after, 3);
  const copy = structuredClone(after);
  const loss = tracker.record(after, observed, hp ? wait : end, next, next, 3, 3);
  expect(after).toEqual(copy);
  return { loss, observed, initial };
}
it('isolates damage from elapsed time and retains the actual attack step', () => {
  expect(damage(50).loss).toMatchObject({
    previousStep: 1,
    elapsed: 1,
    ready: { finish: 3 },
    status: 'kept',
    previous: { finish: 5 },
    restoreUnit: { finish: 3 },
    extraRounds: 2,
    hits: [{ step: 2, attacker: 'u2', before: 100, after: 50 }],
  });
});
it('reports a missing capturer separately and only revives it for the probe', () => {
  const { loss, observed } = damage(0);
  expect(observed.reason).toBe('no-capturer');
  expect(loss).toMatchObject({ status: 'lost', change: 'no-plan', restoreUnit: { unitId, finish: 3 } });
  expect(loss?.previous).toBeUndefined();
});
it.each([false, true])('rolls back visible movement unless the original tile is occupied (%s)', (occupied) => {
  const { planner, tracker, state, after, other } = fixture();
  const destination = { x: 5, y: 0 };
  const next = structuredClone(state);
  next.units[1]!.position = destination;
  after.units.find((u) => u.id === 'u2')!.position = destination;
  if (occupied) after.units.push(fourCpuUnit('u8', actor, { x: 4, y: 1 }, 'tank'));
  tracker.record(other, planner.inspect(other, 3), { actor: enemy, type: 'move', unitId: 'u2', destination }, state, next, 2, 3);
  const loss = tracker.record(after, planner.inspect(after, 3), wait, next, next, 3, 3);
  expect(loss).toMatchObject({ moved: ['u2'], conflict: occupied, previous: { finish: 4 }, ready: { finish: 3 } });
  if (!loss || !('undoMoves' in loss)) throw Error('Missing probe');
  if (occupied) expect(loss.undoMoves).toBeUndefined();
  else expect(loss.undoMoves).toMatchObject({ finish: 3 });
});
it('distinguishes a faster alternative from a necessary replacement and an insufficient change', () => {
  const { planner, after, initial } = fixture();
  after.units.push(fourCpuUnit('u8', actor, { x: 7, y: 0 }));
  after.visible.push({ x: 7, y: 0 });
  after.board.terrain[0]![7]!.capturePoints = 5;
  const old = initial.plan!;
  const check = (deadline: number) => assessChange(planner, after, deadline, old, planner.inspect(after, deadline).plan);
  expect(check(4)).toMatchObject({ change: 'unit', status: 'optional', previous: { finish: 4 }, chosen: { finish: 2 } });
  after.units[0]!.hp = 50;
  expect(check(4).status).toBe('restored');
  expect(check(1).status).toBe('still-late');
});
it('does not carry risk across an elimination', () => {
  const { planner, tracker, state, after, other } = fixture();
  tracker.record(other, planner.inspect(other, 3), shot, state, { ...state, alive: [actor, enemy] }, 2, 3);
  after.units[0]!.hp = 50;
  expect(tracker.record(after, planner.inspect(after, 3), wait, state, state, 3, 3)).toBeUndefined();
});
it('selects only the first next-turn risk in an unreached final phase and verifies attack attribution', () => {
  const { loss, observed, initial } = damage(50);
  const armies = [actor, enemy];
  function read(command: object, category = 'out-of-range') {
    const rows = [
      { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', deadline: 3, order: armies, operations: true, operationLoss: true },
      { type: 'decision', step: 1, actor, round: 1, command: end, operation: { ...initial, start: 1 }, ended: [] },
      { type: 'decision', step: 2, actor: enemy, round: 1, command, operation: { reason: 'no-capturer' }, ended: [] },
      { type: 'decision', step: 3, actor, round: 2, command: wait, operation: { ...observed, start: 1 }, operationLoss: loss, ended: [] },
      {
        type: 'result',
        step: 3,
        result: category === 'limit' ? 'limit' : 'deadline',
        rejected: 0,
        claims: {},
        ended: [],
        operations: { episodes: [{ start: 1, stop: 3, actor, target: enemy, unitId, end: category === 'limit' ? 'limit' : 'deadline' }], openings: [] },
        deadlineReview: { phases: [{ start: 1, round: 1, armies, eliminated: [], claims: [] }], alive: armies, category },
      },
    ];
    return analyzeTrace(rows.map((row) => JSON.stringify(row))).summary;
  }
  expect(read(shot, 'limit').operationLoss?.cases).toEqual([]);
  expect(summarizeTraces([read(shot)]).operationLoss).toMatchObject({ cases: 1, hit: 1, probes: { 'restoreUnit/yes': 1 } });
  expect(() => read({ ...shot, targetId: 'u9' })).toThrow('attacker');
});
