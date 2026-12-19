import { intercept } from './cpu-interception';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult, Position } from '../src/game/types';
import { ClaimTracker } from './cpu-diagnostics';
import { inspectSupport, SupportTracker, overrideMove, supportMove } from './cpu-support';
import { analyzeTrace } from './cpu-analysis';

function value<T>(result: GameResult<T>) {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
const actor = 'army1',
  at = { x: 7, y: 0 },
  unitId = 'u1',
  targetId = 'u2';
const claim = { actor, at, unitId, start: 1 } as const;
const capture = { actor, unitId, type: 'capture' } as const;
const support = { actor, unitId: 'u5', type: 'attack', targetId, weaponSlot: 0 } as const;
function fixture(position?: Position) {
  const map = fourCpuMap();
  map.units[0]!.position = at;
  map.units[1]!.position = { x: 6, y: 0 };
  if (position) map.units.push(fourCpuUnit('u5', actor, position));
  const state = value(createFourArmyState(map));
  const observation = value(observeFourArmy(state, actor));
  return {
    state,
    observation,
    applied: capture,
    step: 1,
    ranked: [
      { command: capture, score: 2000, factors: [] },
      { command: support, score: 1000, factors: [] },
    ],
  };
}

it('does not count the capturer as its own escort or use unseen targets', () => {
  const frame = fixture();
  expect(inspectSupport([frame], claim, targetId)).toMatchObject({ reason: 'no-option', choices: [], distance: 1 });
  frame.observation.units = frame.observation.units.filter((u) => u.id !== targetId);
  expect(inspectSupport([frame], claim, targetId)).toMatchObject({ reason: 'unseen', visibleSteps: 0, choices: [] });
});
it('reports the original score and checks the branch without modifying the game', () => {
  const frame = fixture({ x: 6, y: 1 });
  const initial = structuredClone(frame.state);
  const analysis = inspectSupport([frame], claim, targetId);
  expect(analysis).toMatchObject({ reason: 'available', choices: [{ option: { unitId: 'u5', score: 1000 }, winner: 2000, probe: expect.any(Number) }] });
  expect(frame.state).toEqual(initial);
  expect(inspectSupport([{ ...frame, applied: support }], claim, targetId)).toMatchObject({ reason: 'supported', actual: [1] });
});
it('detects movement outside the ranked list, and distinguishes an opportunity before arrival', () => {
  const frame = fixture({ x: 4, y: 0 });
  const result = inspectSupport([frame], claim, targetId);
  expect(result.reason).toBe('available');
  expect(result.choices[0]?.option.move).toBeDefined();
  expect(result.choices[0]?.option.score).toBeUndefined();
  expect(typeof result.choices[0]?.probe).toBe('number');
  expect(inspectSupport([frame], { ...claim, at: { x: 7, y: 7 } }, targetId).reason).toBe('before-arrival');
});
it('separates distance from expended actions', () => {
  const frame = fixture({ x: 0, y: 1 });
  expect(inspectSupport([frame], claim, targetId)).toMatchObject({ reason: 'no-option', reachGap: 3 });
  frame.observation.units.find((u) => u.id === 'u5')!.hasActed = true;
  expect(inspectSupport([frame], claim, targetId).reachGap).toBeUndefined();
});
it.each([false, true])('tracks an attack through loss on a capital tile (former=%s)', (former) => {
  const first = fixture();
  if (former) first.observation.board.terrain[0]![7]!.owner = 'army3';
  const claims = new ClaimTracker(),
    tracker = new SupportTracker();
  const state = value(applyFourArmyCommand(first.state, capture));
  tracker.record(first, state, claims.step(first.state, state, capture, 1, 1));
  const end = { actor, type: 'endTurn' } as const;
  const next = value(applyFourArmyCommand(state, end));
  tracker.record({ step: 2, state, applied: end, observation: value(observeFourArmy(state, actor)), ranked: [] }, next, []);
  const attack = { actor: 'army2', unitId: targetId, targetId: unitId, type: 'attack', weaponSlot: 0 } as const;
  const after = { ...next, units: next.units.filter((u) => u.id !== unitId) };
  const frame = { step: 3, state: next, observation: value(observeFourArmy(next, 'army2')), applied: attack, ranked: [] };
  const hit = tracker.record(frame, after, claims.step(next, after, attack, 3, 1));
  expect(!!hit?.claim.former).toBe(former);
  expect(hit).toMatchObject({ turnStart: 1, turnEnd: 2, claim, reason: 'no-option', after: 0 });
  expect(tracker.record({ ...frame, step: 4 }, after, [])).toBeUndefined();
});
it('checks support evidence against the open episode and actual order', () => {
  const read = (attacker: string) =>
    analyzeTrace(
      [
        { type: 'setup', multi: 'skirmish' },
        { type: 'decision', step: 1, round: 1, actor, command: capture, progress: { at, property: 'capital', required: 2 }, ended: [] },
        {
          type: 'decision',
          step: 2,
          round: 1,
          actor: 'army2',
          command: { type: 'attack', unitId: targetId, targetId: unitId },
          support: { claim, attacker, before: 70, after: 0, reason: 'unseen' },
          ended: [{ at, start: 1, unitId, army: actor, property: 'capital', round: 1, attempts: 1, end: 'lost' }],
        },
        { type: 'result', step: 2, rejected: 0, ended: [], claims: { lost: 1 }, result: 'victory' },
      ].map((row) => JSON.stringify(row)),
    );
  expect(read(targetId).episodes[0]?.hits).toEqual([{ step: 2, attacker: targetId, before: 70, after: 0, reason: 'unseen' }]);
  expect(() => read('other')).toThrow(/support/);
});

it('replays only a different legal move by the same unit from the ranking', () => {
  const { observation } = fixture({ x: 4, y: 0 });
  const move = { actor, type: 'move', unitId: 'u5', destination: { x: 4, y: 1 } } as const;
  const candidate = { command: { ...move, destination: { x: 5, y: 0 } }, score: 111, factors: [] };
  const request = supportMove('7,u5,5,0');
  expect(overrideMove(observation, move, [candidate], request)).toEqual({ originalCommand: move, command: candidate.command, supportMove: candidate });
  const city = { ...capture, unitId: 'u5' };
  observation.board.terrain[0]![4] = { kind: 'city', capturePoints: 20 };
  expect(overrideMove(observation, city, [candidate], request).command).toEqual(candidate.command);
  observation.board.terrain[0]![4] = { kind: 'capital', owner: 'army2', capturePoints: 20 };
  expect(() => overrideMove(observation, city, [candidate], request)).toThrow(/capital/);
  expect(() => overrideMove(observation, capture, [candidate], request)).toThrow();
  expect(() => overrideMove(observation, move, [], request)).toThrow();
  expect(() => overrideMove(observation, move, [candidate], { ...request, unitId: 'u6' })).toThrow();
  expect(() => supportMove('0,u1,3,11')).toThrow();
});

it('checks real one- and two-helper interception branches without reusing a helper or the occupier', () => {
  const f = fixture({ x: 6, y: 1 });
  const frame = { ...f, actor } as const;
  const state = structuredClone(f.state);
  expect(intercept([], unitId, targetId)).toMatchObject({ frames: 0, seen: 0, reason: 'no-turn' });
  expect(intercept([frame], unitId, 'u999')).toMatchObject({ frames: 1, seen: 0, options: 0, reason: 'unseen' });
  const first = intercept([frame], unitId, targetId).best!;
  expect(first.hp).toBeGreaterThan(0);
  expect(first.helpers.map((h) => h.unitId)).toEqual(['u5']);
  expect(f.state).toEqual(state);
  const weak = structuredClone(state);
  weak.units[1]!.hp = 1;
  expect(intercept([{ ...frame, state: weak }], unitId, targetId).best?.hp).toBe(0);
  const pair = structuredClone(state);
  pair.units.push(fourCpuUnit('u6', actor, { x: 5, y: 0 }));
  pair.nextUnitId = 7;
  const both = intercept([{ ...frame, state: pair }], unitId, targetId).best!;
  expect(both.hp).toBeLessThan(first.hp);
  expect(new Set(both.helpers.map((h) => h.unitId))).toEqual(new Set(['u5', 'u6']));
});
