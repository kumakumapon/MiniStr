import { FactoryTrial } from './cpu-factory-trial';
import { selectOperation } from './cpu-operation-trial';
import type { FourArmyCommand } from '../src/game/fourArmyEngine';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { OperationPlanner, OperationTracker } from './cpu-operations';
import { analyzeTrace, compareTraces, summarizeTraces } from './cpu-analysis';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1',
  unitId = 'u1';
const move = { actor, type: 'move', unitId, destination: { x: 7, y: 0 } } as const;
const wait = { actor, type: 'wait', unitId } as const;
function fixture(block = false) {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  if (block) map.units.push(fourCpuUnit('u5', actor, { x: 5, y: 0 }, 'tank'));
  const state = value(createFourArmyState(map));
  const o = value(observeFourArmy(state, actor));
  o.alive = ['army1', 'army2'];
  return { state, o };
}
it('counts a move and first capture in the same round and checks exact deadlines', () => {
  const { o } = fixture();
  const copy = structuredClone(o),
    planner = new OperationPlanner();
  expect(planner.inspect(o, 2)).toMatchObject({ reason: 'feasible', plan: { target: 'army2', unitId, required: 2, arrival: 1, finish: 2, delay: 'none' } });
  expect(planner.inspect(o, 1).reason).toBe('too-late');
  expect(o).toEqual(copy);
  o.units[0]!.hasMoved = true;
  expect(planner.inspect(o, 2)).toMatchObject({ reason: 'delay', plan: { finish: 3, delay: 'spent' } });
  o.units[0]!.position = move.destination;
  o.visible.push(move.destination);
  o.board.terrain[0]![7]!.capturePoints = 10;
  expect(planner.inspect(o, 1)).toMatchObject({ reason: 'feasible', plan: { turns: 0, required: 1, finish: 1 } });
  o.units[0]!.hasActed = true;
  expect(planner.inspect(o, 1)).toMatchObject({ reason: 'delay', plan: { arrival: 1, finish: 2 } });
});
it('resets progress on replacement, isolates visible threats and excludes neutralized capitals', () => {
  const { o } = fixture();
  const planner = new OperationPlanner();
  o.board.terrain[0]![7]!.capturePoints = 1;
  o.units.push(fourCpuUnit('u6', 'army2', { x: 7, y: 1 }, 'tank'));
  expect(planner.inspect(o, 2).plan).toMatchObject({ points: 20, attack: { unitId: 'u6' } });
  o.units = o.units.filter((u) => u.id !== 'u6');
  expect(planner.inspect(o, 2).plan?.attack).toBeUndefined();
  o.units = o.units.filter((u) => u.owner !== actor);
  expect(planner.inspect(o, 2).reason).toBe('no-capturer');
  delete o.board.terrain[0]![7]!.owner;
  expect(planner.inspect(o, 2).reason).toBe('no-target');
});
it('does not treat an unknown land route as proof of a missed deadline', () => {
  const { o } = fixture();
  for (const row of o.board.terrain) row[5] = { kind: 'sea' };
  expect(new OperationPlanner().inspect(o, 2).reason).toBe('unknown-route');
});
it.each([move, wait])('tracks an opening through the assigned unit action $type', (command) => {
  const { state, o } = fixture(true);
  const tracker = new OperationTracker();
  const inspect = tracker.planner.inspect(o, 2);
  expect(inspect).toMatchObject({ reason: 'delay', plan: { delay: 'friendly', forward: [] } });
  const clear = { ...move, unitId: 'u5', destination: { x: 5, y: 2 } };
  const next = value(applyFourArmyCommand(state, clear));
  tracker.record(o, inspect, clear, next, 1);
  const current = value(observeFourArmy(next, actor));
  current.alive = o.alive;
  const last = value(applyFourArmyCommand(next, command));
  tracker.record(current, tracker.planner.inspect(current, 2), command, last, 2);
  expect(tracker.report(2, 'limit')).toMatchObject({
    episodes: [{ start: 1, stop: 2, end: 'limit' }],
    openings: [{ step: 1, stop: 2, by: 'u5', unitId, end: command.type === 'move' ? 'used' : 'unused' }],
  });
});
it('ends an assignment when the unit is lost and links the replacement without overlapping', () => {
  const { state, o } = fixture();
  const t = new OperationTracker();
  const next = { ...state, units: state.units.filter((u) => u.id !== unitId) };
  t.record(o, t.planner.inspect(o, 2), wait, next, 1);
  o.units[0]!.id = 'u9';
  t.record(o, t.planner.inspect(o, 2), { ...wait, unitId: 'u9' }, { ...state, units: o.units }, 2);
  expect(t.report(2, 'deadline').episodes).toMatchObject([
    { start: 1, stop: 1, end: 'lost' },
    { start: 2, stop: 2, end: 'deadline' },
  ]);
});
it('validates diagnosis intervals and refuses command differences', () => {
  const { state, o } = fixture();
  const t = new OperationTracker();
  const operation = t.record(o, t.planner.inspect(o, 2), wait, state, 1);
  const operations = t.report(1, 'limit');
  const armies = o.alive;
  function read(enabled: boolean, command: typeof wait | typeof move = wait) {
    return analyzeTrace(
      [
        { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', deadline: 2, order: armies, ...(enabled && { operations: true }) },
        { type: 'decision', actor, round: 1, step: 1, command, ended: [], ...(enabled && { operation }) },
        {
          type: 'result',
          step: 1,
          rejected: 0,
          result: 'limit',
          claims: {},
          ended: [],
          deadlineReview: { phases: [{ start: 1, round: 1, armies, eliminated: [], claims: [] }], alive: armies, category: 'limit' },
          ...(enabled && { operations }),
        },
      ].map((r) => JSON.stringify(r)),
    );
  }
  expect(compareTraces(read(false), read(true))).toBeNull();
  expect(read(true).summary.operations?.ends).toEqual({ limit: 1 });
  expect(() => compareTraces(read(false, move), read(true))).toThrow('changed play');
  expect(summarizeTraces([read(true).summary, read(false).summary]).operations).toMatchObject({ matches: 1, episodes: 1, reasons: { feasible: 1 } });
  operation.plan!.finish++;
  expect(() => read(true)).toThrow('estimate');
  operation.plan!.finish--;
  operations.episodes[0]!.stop = 2;
  expect(() => read(true)).toThrow('episode');
});
it('distinguishes a completed capture from a change of target or unit', () => {
  const { state, o } = fixture();
  const tracker = new OperationTracker();
  const first = tracker.planner.inspect(o, 10);
  tracker.record(o, first, wait, state, 1);
  o.units.push(fourCpuUnit('u8', actor, { x: 7, y: 0 }));
  o.visible.push(move.destination);
  o.board.terrain[0]![7]!.capturePoints = 5;
  const next = structuredClone(state);
  next.board.terrain[0]![7]!.owner = actor;
  tracker.record(o, tracker.planner.inspect(o, 10), { actor, type: 'capture', unitId: 'u8' }, next, 2);
  expect(tracker.report(2, 'victory').episodes).toMatchObject([
    { start: 1, stop: 1, end: 'reassigned' },
    { start: 2, stop: 2, end: 'completed' },
  ]);
});
it('links a first missed estimate to the prior order and records later recovery', () => {
  const { state, o } = fixture();
  const t = new OperationTracker();
  const armies = o.alive;
  const decisions = [false, true, false].map((spent, index) => {
    o.units[0]!.hasMoved = spent;
    const step = index + 1;
    const operation = t.record(o, t.planner.inspect(o, 2), wait, state, step);
    return { type: 'decision', actor, round: 1, step, command: wait, ended: [], operation };
  });
  const trace = analyzeTrace(
    [
      { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', deadline: 2, order: armies, operations: true },
      ...decisions,
      {
        type: 'result',
        step: 3,
        rejected: 0,
        result: 'limit',
        claims: {},
        ended: [],
        deadlineReview: { phases: [{ start: 1, round: 1, armies, eliminated: [], claims: [] }], alive: armies, category: 'limit' },
        operations: t.report(3, 'limit'),
      },
    ].map((r) => JSON.stringify(r)),
  );
  expect(trace.summary.operations?.firstRisk).toMatchObject([{ previousStep: 1, transition: 'wait', step: 2, reason: 'delay', recoveredAt: 3 }]);
});

function candidates(...commands: FourArmyCommand[]) {
  return commands.map((command, i) => ({ command, score: 100 - i, factors: [] }));
}

it('redirects only the assigned unit, at the inclusive deadline, and leaves defence and combat alone', () => {
  const { o, state } = fixture();
  const planner = new OperationPlanner(true);
  const choose = (normal: FourArmyCommand, deadline = 2) => selectOperation(o, normal, candidates(normal, move), planner, planner.inspect(o, deadline), deadline);
  const copy = structuredClone(o);
  expect(choose(wait)).toEqual({ command: move, originalCommand: wait, operationChoice: { rank: 2, blocked: 0 } });
  expect(applyFourArmyCommand(state, move).ok).toBe(true);
  expect(choose(wait, 1)).toBeUndefined();
  expect(choose({ ...wait, unitId: 'u5' })).toBeUndefined();
  expect(choose({ actor, type: 'attack', unitId, targetId: 'u2' })).toBeUndefined();
  expect(choose(move)).toBeUndefined();
  expect(o).toEqual(copy);
  o.units.push(fourCpuUnit('u6', 'army2', o.capitals[actor]));
  expect(choose(wait)).toBeUndefined();
});

it('uses the next route when ranking spent units and avoids a blocked advance in projected moves', () => {
  const { o } = fixture(true);
  const u = o.units[0]!;
  const plan = new OperationPlanner(),
    route = new OperationPlanner(true);
  u.hasMoved = true;
  expect(plan.inspect(o, 3).reason).toBe('feasible');
  expect(route.inspect(o, 3)).toMatchObject({ reason: 'delay', plan: { finish: 4, nextBlocked: true, delay: 'spent' } });
  u.hasMoved = false;
  u.position = { x: 3, y: 0 };
  const direct = { ...move, destination: { x: 4, y: 0 } },
    detour = { ...move, destination: { x: 5, y: 1 } };
  const ranked = candidates(direct, detour);
  const copy = structuredClone(o);
  expect(selectOperation(o, direct, ranked, plan, plan.inspect(o, 3), 3)).toBeUndefined();
  expect(selectOperation(o, direct, ranked, route, route.inspect(o, 3), 3)).toMatchObject({ command: detour, operationChoice: { blocked: 1 } });
  expect(selectOperation(o, direct, [ranked[0]!], route, route.inspect(o, 3), 3)).toBeUndefined();
  expect(o).toEqual(copy);
});

it('can start a capture after entering the planned HQ without inventing a missing candidate', () => {
  const { o } = fixture();
  o.units[0]!.position = move.destination;
  o.units[0]!.hasMoved = true;
  const capture = { actor, unitId, type: 'capture' } as const;
  const planner = new OperationPlanner(true);
  const inspection = planner.inspect(o, 2);
  expect(selectOperation(o, wait, candidates(wait), planner, inspection, 2)).toBeUndefined();
  expect(selectOperation(o, wait, candidates(wait, capture), planner, inspection, 2)?.command).toEqual(capture);
});

it('requires a matched baseline and validates operation interventions and first divergence', () => {
  const { state, o } = fixture();
  function read(variant: boolean, original: FourArmyCommand = wait) {
    const t = new OperationTracker(variant);
    const command = variant ? move : wait;
    const operation = t.record(o, t.planner.inspect(o, 2), command, value(applyFourArmyCommand(state, command)), 1);
    return analyzeTrace(
      [
        { type: 'setup', multi: 'skirmish', cpu: 'four-army-cpu-v26', deadline: 2, order: o.alive, operations: true, ...(variant && { operationMode: 'route' }) },
        {
          type: 'decision',
          actor,
          round: 1,
          step: 1,
          command,
          ended: [],
          operation,
          // Raw rank 3 can be the second observed command after filtering.
          top: candidates(original, move, { ...move, destination: { x: 4, y: 2 } }),
          ...(variant && { originalCommand: original, operationChoice: { rank: 3, blocked: 0 } }),
        },
        {
          type: 'result',
          step: 1,
          rejected: 0,
          result: 'limit',
          claims: {},
          ended: [],
          deadlineReview: { phases: [{ start: 1, round: 1, armies: o.alive, eliminated: [], claims: [] }], alive: o.alive, category: 'limit' },
          operations: t.report(1, 'limit'),
        },
      ].map((r) => JSON.stringify(r)),
    );
  }
  const base = read(false),
    test = read(true);
  expect(compareTraces(base, test)).not.toBeNull();
  expect(() => compareTraces(test, base)).toThrow('Expected --operations');
  expect(() => read(true, move)).toThrow('operation override');
  expect(() => compareTraces(base, read(true, { ...move, destination: { x: 4, y: 1 } }))).toThrow('divergence');
});

it.each(['keep', 'split', 'relay'] as const)('preserves the factory and limits backup assignment in %s', (mode) => {
  const planner = new OperationPlanner(true);
  for (const elapsed of [0, 1, 2]) {
    const trial = new FactoryTrial(mode);
    const { o } = fixture();
    const factory = { ...move, destination: { x: 4, y: 1 } };
    o.board.terrain[1]![4] = { kind: 'factory', capturePoints: 20 };
    const choices = candidates(factory, move);
    const first = trial.select(o, factory, choices, planner, planner.inspect(o, 10), 10);
    expect(first.change).toBeUndefined();
    expect(first.factory).toMatchObject({ worker: unitId, target: 'army2', avoided: move });
    o.units[0]!.position = factory.destination;
    o.units[0]!.hasMoved = true;
    const backup = { ...move, unitId: 'u8' };
    o.units.push(fourCpuUnit('u8', actor, { x: 4, y: 0 }));
    o.round.round += elapsed;
    const idle = { ...wait, unitId: 'u8' };
    const choice = trial.select(o, idle, candidates(idle, backup), planner, planner.inspect(o, 10, { unitId }), 10);
    if (mode === 'keep' || elapsed > (mode === 'relay' ? 1 : 0)) expect(choice.factory).toBeUndefined();
    else {
      expect(choice.change?.command).toEqual(backup);
      expect(choice.factory).toMatchObject({ backup: 'u8', redirected: true });
      expect(trial.select(o, idle, candidates(idle, backup), planner, planner.inspect(o, 10, { unitId }), 10).factory).toBeUndefined();
    }
  }
});
it('keeps route selection when the factory already belongs to the acting army', () => {
  const planner = new OperationPlanner(true);
  const { o } = fixture();
  o.board.terrain[1]![4] = { kind: 'factory', owner: actor, capturePoints: 20 };
  const normal = { ...move, destination: { x: 4, y: 1 } };
  const choice = new FactoryTrial('relay').select(o, normal, candidates(normal, move), planner, planner.inspect(o, 10), 10);
  expect(choice.change?.command).toEqual(move);
  expect(choice.factory).toBeUndefined();
});

it('can allocate an earlier mover while the eventual factory worker is still ready', () => {
  const { o } = fixture();
  o.board.terrain[1]![4] = { kind: 'factory', capturePoints: 20 };
  o.units.push(fourCpuUnit('u8', actor, { x: 6, y: 1 }));
  const planner = new OperationPlanner(true),
    trial = new FactoryTrial('reserve');
  const current = { ...wait, unitId: 'u8' },
    preferred = { ...move, destination: { x: 4, y: 1 } },
    advance = { ...move, unitId: 'u8' };
  const inspection = planner.inspect(o, 5, { unitId });
  const select = () => trial.select(o, current, candidates(current, preferred, move, advance), planner, inspection, 5);
  expect(select()).toMatchObject({ factory: { worker: unitId, backup: 'u8', preferred }, change: { command: advance } });
  expect(select().factory).toBeUndefined();
});

it('rejects factory trials without the full route comparison', () => {
  for (const options of [{ operationMode: 'plan' }, { operationMode: 'route', operationScope: 'others' }]) {
    const armies = ['army1', 'army2', 'army3', 'army4'];
    const setup = { type: 'setup', multi: 'four-homelands', order: armies, siteArmies: armies, operations: true, cpu: 'four-army-cpu-v26', factoryMode: 'split', ...options };
    expect(() => analyzeTrace([JSON.stringify(setup)])).toThrow('Invalid factory trial');
  }
});
