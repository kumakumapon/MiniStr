import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { fourArmyCombatMap } from '../src/game/fourArmyCombat.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyObservation } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { FieldTrial, projectedDamage } from './cpu-field';
import { OperationPlanner } from './cpu-operations';

const actor = 'army1';
function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function choose(t: FieldTrial, o: FourArmyObservation, c: FourArmyCommand, deadline = 10) {
  const planner = new OperationPlanner(true);
  return t.choose(o, c, [], planner, planner.inspect(o, deadline), deadline);
}
it('only preempts the last advance when it preserves other capture options', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  map.units.push(fourCpuUnit('u5', actor, { x: 6, y: 1 }, 'tank'));
  const o = value(observeFourArmy(value(createFourArmyState(map)), actor));
  const move = { actor, type: 'move', unitId: 'u5', destination: { x: 7, y: 0 } } as const;
  expect(choose(new FieldTrial('assets'), o, move)).toEqual({ ...move, unitId: 'u1' });
  expect(choose(new FieldTrial('assets'), o, { ...move, destination: { x: 6, y: 0 } })).toMatchObject({ unitId: 'u5' });
  const trial = new FieldTrial('assets');
  o.board.terrain[1]![4] = { kind: 'port', capturePoints: 20 };
  expect(choose(trial, o, move)).toBe(move);
  expect(trial.stats.property).toBe(1);
});
const move = { type: 'move', actor, unitId: 'u1', destination: { x: 5, y: 1 } } as const;
function fixture() {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 2, y: 1 };
  map.units[1] = fourCpuUnit('u2', 'army2', { x: 6, y: 2 }, 'artillery');
  return value(createFourArmyState({ ...map, setup: fourArmyCombatMap(true).setup, rules: { version: 2, tactics: true } }));
}
it('waits for a visible gun with slack but not on consecutive turns', () => {
  const state = fixture();
  const trial = new FieldTrial('gun');
  expect(choose(trial, value(observeFourArmy(state, actor)), move)).toBe(move);
  const scan = value(applyFourArmyCommand(state, { actor, type: 'recon', center: move.destination }));
  const o = value(observeFourArmy(scan, actor));
  expect(choose(trial, o, move, 1)).toBe(move);
  expect(choose(trial, o, move).type).toBe('wait');
  expect(choose(trial, { ...o, round: { ...o.round, round: 2 } }, move)).toBe(move);
  expect(choose(new FieldTrial('damage'), o, move).type).toBe('wait');
});
it('estimates tank damage at the current tile and keeps the observation intact', () => {
  const o = value(observeFourArmy(fixture(), actor));
  o.units.push(fourCpuUnit('u5', 'army2', { x: 0, y: 1 }, 'tank'));
  const before = structuredClone(o);
  expect(projectedDamage(o, 'u1', { x: 2, y: 1 })).toBeGreaterThan(0);
  expect(o).toEqual(before);
});
it('withholds only the final charge from ordinary scoring and spends it on approach', () => {
  const state = fixture();
  const trial = new FieldTrial('reserve');
  const before = value(observeFourArmy(state, actor));
  expect(trial.ordinary(before)).toBe(before);
  const scan = value(applyFourArmyCommand(state, { actor, type: 'recon', center: { x: 0, y: 0 } }));
  const o = value(observeFourArmy(scan, actor));
  expect(trial.ordinary(o).extensions?.recon.remaining).toBe(0);
  expect(o.extensions?.recon.remaining).toBe(1);
  expect(choose(trial, o, move)).toEqual({ actor, type: 'recon', center: move.destination });
});
it('varies land and starting forces independently without altering capitals or funds', () => {
  const map = fourCpuMap();
  map.units.push(fourCpuUnit('u5', actor, { x: 6, y: 2 }, 'tank'));
  map.board.terrain[1]![1] = { kind: 'forest' };
  const units = new FieldTrial('units').setup(map);
  const land = new FieldTrial('land').setup(map);
  const both = new FieldTrial('both').setup(map);
  expect(units.units).toHaveLength(4);
  expect(units.board).toEqual(map.board);
  expect(land.units).toEqual(map.units);
  expect(land.board.terrain[1]![1]?.kind).toBe('plain');
  expect(both).toEqual({ ...map, units: units.units, board: land.board });
  expect(() => new FieldTrial('bad')).toThrow('Invalid mode');
});
it('keeps advancing when other visible attackers make waiting more dangerous', () => {
  const state = fixture();
  const scan = value(applyFourArmyCommand(state, { actor, type: 'recon', center: move.destination }));
  const o = value(observeFourArmy(scan, actor));
  o.units.find((u) => u.id === 'u2')!.hp = 10;
  o.units.push(fourCpuUnit('u5', 'army2', { x: 0, y: 1 }, 'mech'));
  expect(choose(new FieldTrial('gun'), o, move).type).toBe('wait');
  const trial = new FieldTrial('damage');
  expect(choose(trial, o, move)).toBe(move);
  expect(trial.stats.here).toBeGreaterThan(trial.stats.there);
});
