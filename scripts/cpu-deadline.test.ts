import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { createFourArmyState, applyFourArmyCommand, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { DeadlineTracker, classifyDeadline, occupancyCause } from './cpu-deadline';
import { analyzeTrace, summarizeTraces } from './cpu-analysis';
import { ClaimTracker } from './cpu-diagnostics';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
const actor = 'army1',
  unitId = 'u1';
const wait = { actor, unitId, type: 'wait' } as const;
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  return map;
}
it('distinguishes a legal unused entry from never reaching the last move', () => {
  const s = value(createFourArmyState(fixture()));
  const copy = structuredClone(s);
  const t = new DeadlineTracker();
  const n = value(applyFourArmyCommand(s, wait));
  t.record(value(observeFourArmy(s, actor)), s, n, wait, 1, []);
  const report = t.report(n, [], 1);
  expect(report.category).toBe('limit');
  const p = report.phases[0]!;
  expect(p.entry).toMatchObject({ unitId, target: 'army2' });
  expect(classifyDeadline(p)).toBe('unused-entry');
  expect(classifyDeadline({ claims: [], closest: { turns: 2 } })).toBe('out-of-range');
  expect(classifyDeadline({ claims: [], closest: { turns: 1 } })).toBe('blocked-entry');
  expect(s).toEqual(copy);
});
it.each(['army1', 'army2'] as const)('separates blocking by %s without moving a real unit', (owner) => {
  const map = fixture();
  map.units.push(fourCpuUnit('u5', owner, { x: 5, y: 0 }));
  const s = value(createFourArmyState(map)),
    o = value(observeFourArmy(s, actor));
  const view = fourArmyPlanningView(o),
    u = view.units.find((v) => v.id === unitId)!;
  const copy = structuredClone(view);
  expect(occupancyCause(view, u, (p) => p.x === 7 && p.y === 0)).toBe(owner === 'army1' ? 'friendly' : 'enemy');
  expect(view).toEqual(copy);
});
it('opens a fresh phase after elimination and ignores the former capital', () => {
  const map = fixture();
  map.units[0]!.position = map.capitals.army2;
  map.units.push(fourCpuUnit('u5', actor, { x: 0, y: 2 }));
  const s = value(createFourArmyState(map));
  s.board.terrain[0]![7]!.capturePoints = 10;
  const t = new DeadlineTracker(),
    claims = new ClaimTracker();
  const capture = { actor, unitId, type: 'capture' } as const;
  const n = value(applyFourArmyCommand(s, capture));
  t.record(value(observeFourArmy(s, actor)), s, n, capture, 1, claims.step(s, n, capture, 1, 1));
  const other = { ...wait, unitId: 'u5' };
  const last = value(applyFourArmyCommand(n, other));
  t.record(value(observeFourArmy(n, actor)), n, last, other, 2, []);
  const phases = t.report(last, [], 2).phases;
  expect(phases).toHaveLength(2);
  expect(phases[0]).toMatchObject({ eliminated: ['army2'], claims: [{ target: 'army2', end: 'completed' }] });
  expect(phases[1]).toMatchObject({ start: 2, round: 1, claims: [] });
  expect(phases[1]!.arrival).toBeUndefined();
});
it('counts a continuing attempt ahead of earlier losses and separates arrival from starting', () => {
  const arrival = { round: 5, step: 10, actor, unitId };
  expect(classifyDeadline({ claims: [], arrival })).toBe('no-start');
  expect(classifyDeadline({ claims: [{ end: 'lost' }], arrival })).toBe('lost');
  expect(classifyDeadline({ claims: [{ end: 'lost' }, { end: 'deadline' }], arrival })).toBe('unfinished');
  expect(classifyDeadline({ claims: [{ end: 'left' }], arrival })).toBe('abandoned');
});
it('checks phase boundaries, survivor sets and the category before summarizing', () => {
  const armies = ['army1', 'army2'];
  const phase = { start: 1, round: 1, armies, eliminated: [], claims: [] };
  function read(category = 'out-of-range', alive = armies, start = 1) {
    return analyzeTrace(
      [
        { type: 'setup', multi: 'skirmish', order: armies },
        { type: 'decision', actor, round: 1, step: 1, command: wait, ended: [] },
        { type: 'result', result: 'deadline', step: 1, ended: [], rejected: 0, claims: {}, deadlineReview: { phases: [{ ...phase, start }], category, alive } },
      ].map((x) => JSON.stringify(x)),
    ).summary;
  }
  expect(summarizeTraces([read(), read()]).deadlineCategories).toEqual({ 'out-of-range': 2 });
  expect(() => read('lost')).toThrow('classification');
  expect(() => read(undefined, ['army1'])).toThrow('survivors');
  expect(() => read(undefined, armies, 2)).toThrow('phase');
});
