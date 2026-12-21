import { missedEntry, withoutCutoff } from './cpu-field-horizon';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { controls, controlMap } from './cpu-field-controls';
import { expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../src/ai/fourArmyCpu.fixture';
import { fourArmyCombatMap } from '../src/game/fourArmyCombat.fixture';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyObservation } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { FieldTrial, projectedDamage, applyFieldOrder } from './cpu-field';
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
  const horizon = new FieldTrial('horizon');
  expect(choose(horizon, o, move)).toBe(move);
  expect(horizon.stats.entry).toBe(1);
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

it('checks damage after changing the mover, even when the original mover was a tank', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 4 };
  map.units.push(fourCpuUnit('u5', actor, { x: 6, y: 1 }, 'tank'));
  const o = value(observeFourArmy(value(createFourArmyState(map)), actor));
  const c = { actor, type: 'move', unitId: 'u5', destination: { x: 7, y: 0 } } as const;
  expect(choose(new FieldTrial('combined'), o, c)).toMatchObject({ type: 'move', unitId: 'u1' });
  o.units.push(fourCpuUnit('u6', 'army2', { x: 7, y: 3 }, 'artillery'));
  const trial = new FieldTrial('combined');
  expect(choose(trial, o, c)).toEqual({ actor, type: 'wait', unitId: 'u1' });
  expect(trial.stats).toMatchObject({ priority: 1, defer: 1 });
});
function homeland() {
  return value(
    createExpandedBattleMap({ sourceMapId: 'four-homelands', seed: 834923, layoutVersion: 28, setupVersion: 2, ending: 'standard', rules: { version: 2, tactics: true } }),
  );
}
it.each(controls)('isolates %s without changing the source, positions, army sizes or starting budget total', (mode) => {
  const map = homeland(),
    before = structuredClone(map);
  const changed = controlMap(map, mode);
  expect(map).toEqual(before);
  expect(createFourArmyState(changed).ok).toBe(true);
  expect(changed.units.map(({ id, owner, position }) => ({ id, owner, position }))).toEqual(map.units.map(({ id, owner, position }) => ({ id, owner, position })));
  expect(changed.order.map((a) => changed.players[a].gold)).toEqual(mode === 'funds' ? [8125, 8125, 8125, 8125] : [6000, 6000, 8000, 12500]);
  if (mode === 'swap') {
    expect(changed.units.filter((u, i) => u.kind !== map.units[i]!.kind).map((u) => u.kind)).toEqual(['mech', 'tank']);
  } else expect(changed.units).toEqual(map.units);
  const diffs = changed.board.terrain.flatMap((row, y) => row.filter((t, x) => t.kind !== map.board.terrain[y]![x]!.kind).map((t) => t.kind));
  expect(diffs).toEqual(mode === 'facilities' ? ['factory', 'city'] : mode === 'coast' ? ['plain', 'plain'] : []);
});
it('rejects map controls outside the target layout', () => {
  expect(() => controlMap(fourCpuMap(), 'swap')).toThrow('layout 28');
});
it('uses the regular rejected order for occupied production without hiding unrelated errors', () => {
  const map = homeland();
  const factory = { x: 2, y: 2 };
  map.units[0]!.position = factory;
  const state = value(createFourArmyState(map));
  const command = { actor, type: 'produce', factory, kind: 'infantry' } as const;
  const result = applyFieldOrder(state, command);
  expect(result.applied).toEqual({ actor, type: 'endTurn' });
  expect(result.next).toEqual(value(applyFourArmyCommand(state, result.applied)));
  expect(() => applyFieldOrder(state, { ...command, factory: { x: 0, y: 0 } })).toThrow();
});

it('preserves a displaced shooter only when its last visible shot is lost', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 4, y: 0 };
  map.units[1]!.position = { x: 7, y: 1 };
  map.units.push(fourCpuUnit('u5', actor, { x: 5, y: 1 }, 'tank'), fourCpuUnit('u6', actor, { x: 6, y: 1 }, 'tank'), fourCpuUnit('u7', actor, { x: 7, y: 2 }, 'tank'));
  const o = value(observeFourArmy(value(createFourArmyState(map)), actor));
  const c = { actor, type: 'move', unitId: 'u5', destination: { x: 7, y: 0 } } as const;
  const trial = new FieldTrial('cover');
  expect(choose(new FieldTrial('assets'), o, c)).toMatchObject({ unitId: 'u1' });
  expect(choose(trial, o, c)).toBe(c);
  expect(trial.stats.protectedShot).toBe(1);
  expect(choose(new FieldTrial('cover'), { ...o, units: o.units.filter((u) => u.id !== 'u6') }, c)).toMatchObject({ unitId: 'u1' });
});
it('counts only verified alternatives to entering and capturing an enemy HQ', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 6, y: 0 };
  const state = value(createFourArmyState(map));
  const o = value(observeFourArmy(state, actor));
  const planner = new OperationPlanner(true);
  const wait = { actor, type: 'wait', unitId: 'u1' } as const;
  expect(missedEntry(state, o, wait, planner, 20)).toEqual({ finish: 2, here: 'plain' });
  expect(missedEntry(state, o, { ...wait, type: 'move', destination: { x: 7, y: 0 } }, planner, 20)).toBeUndefined();
  const occupied = structuredClone(state);
  occupied.units[1]!.position = { x: 7, y: 0 };
  expect(missedEntry(occupied, o, wait, planner, 20)).toBeUndefined();
  expect(() => withoutCutoff(state)).toThrow();
});

it('leaves the city only when the observed HQ can be taken by the deadline', () => {
  const map = fourCpuMap();
  map.units[0]!.position = { x: 6, y: 0 };
  map.board.terrain[0]![6] = { kind: 'city', capturePoints: 10 };
  const o = value(observeFourArmy(value(createFourArmyState(map)), actor));
  const c = { actor, type: 'capture', unitId: 'u1' } as const;
  const trial = new FieldTrial('capital');
  expect(choose(trial, o, c, 1)).toBe(c);
  expect(choose(trial, o, c, 2)).toMatchObject({ type: 'move', destination: { x: 7, y: 0 } });
});
