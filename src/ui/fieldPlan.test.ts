import { expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { createBoard, createGameState } from '../game/state';
import { initialTactics, combinedTactics } from '../game/tactics';
import { SEA_AIR_RULE_VERSION, type GameResult, type Unit } from '../game/types';
import { ClassicTurnAssist } from './classicTurnAssist';
import { FieldNotes, VirtualMoves } from './fieldPlan';
import { multiPlanning } from './multiPlanning';

const p = (x: number, y = 0) => ({ x, y });
const infantry = (x: number, y = 0, owner: Unit['owner'] = 'red'): Unit => ({
  id: 'unit-' + x + '-' + y,
  owner,
  kind: 'infantry',
  hp: 100,
  hasMoved: false,
  hasActed: false,
  position: p(x, y),
});
function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

it('edits one marker or route point at a time, including reversible replacement and clearing', () => {
  const notes = new FieldNotes();
  notes.pin(p(0), 'defend');
  notes.pin(p(0), 'attack');
  expect(notes.count).toBe(1);
  notes.undo();
  notes.change(notes.find(p(0))!, p(1));
  expect(notes.ink.pins).toEqual([{ at: p(1), kind: 'defend' }]);
  notes.pin(p(1), 'defend');
  expect(notes.count).toBe(0);
  notes.pin(p(0), 'rally');
  notes.append(p(2), true);
  notes.append(p(3), false);
  notes.append(p(5), false);
  notes.append(p(6), true);
  notes.change(notes.find(p(3))!, p(4));
  notes.change(notes.find(p(6))!);
  expect(notes.ink.routes).toEqual([[p(2), p(4), p(5)]]);
  notes.clear();
  expect(notes.count).toBe(0);
  notes.undo();
  expect(notes.count).toBe(2);
  expect(notes.ink.routes[0]).toEqual([p(2), p(4), p(5)]);
});

it('simulates multiple units, including a vacated origin, and undoes without touching real state', () => {
  const state = createGameState(createBoard(7, 2));
  state.board.terrain[0]![3] = { kind: 'city', owner: 'blue' };
  state.units = [infantry(0), infantry(1), { ...infantry(0, 1), hasActed: true }];
  const original = structuredClone(state);
  const trial = new VirtualMoves(new ClassicTurnAssist().planning({}, state, 'red').snapshot());
  expect(trial.tap(p(0, 1), false)).toBe('spent');
  expect(trial.tap(p(1), false)).toBe('destination');
  expect(trial.tap(p(6), false)).toBe('blocked');
  expect(trial.tap(p(3), false)).toBe('moved');
  expect(trial.steps[0]!.forecast.actions).toContain('占領');
  expect(trial.tap(p(3), false)).toBe('spent');
  trial.tap(p(0), false);
  expect(trial.choices).toContainEqual(p(1));
  expect(trial.choices).not.toContainEqual(p(3));
  expect(trial.tap(p(1), false)).toBe('moved');
  expect(trial.summary()).toMatchObject({ moves: 2, captures: 1, exposed: 0 });
  trial.compare();
  expect(trial.steps).toHaveLength(0);
  trial.tap(p(1), false);
  trial.tap(p(1, 1), false);
  expect(trial.summary()?.moves).toBe(1);
  expect(trial.summary(true)?.moves).toBe(2);
  trial.swap();
  expect(trial.steps).toHaveLength(2);
  trial.undo();
  expect(trial.steps).toHaveLength(1);
  trial.tap(p(0), true);
  expect(trial.choices).toContainEqual(p(1));
  trial.clear();
  expect(trial.selected).toBeUndefined();
  expect(trial.steps).toHaveLength(0);
  trial.tap(p(0), true);
  expect(trial.choices).not.toContainEqual(p(1));
  expect(state).toEqual(original);
});

it('keeps fog and the original contacts fixed even when entering a hidden enemy tile', () => {
  const simulate = (hidden: boolean) => {
    const state = createGameState(createBoard(8, 2));
    state.ruleVersion = SEA_AIR_RULE_VERSION;
    state.tactics = initialTactics({ ...combinedTactics, weather: false }, 111);
    state.rngSeed = hidden ? 22 : 57;
    state.players.blue.gold = hidden ? 999 : 0;
    state.units = [infantry(0), infantry(0, 1, 'blue')];
    if (hidden) {
      state.units.push(infantry(3, 0, 'blue'), infantry(4, 0, 'blue'));
      state.fortifications = [{ position: p(4), owner: 'blue' }];
    }
    const original = structuredClone(state);
    const snapshot = new ClassicTurnAssist().planning({}, state, 'red').snapshot();
    expect(snapshot.state.units).toHaveLength(2);
    expect(snapshot.state.players.blue.gold).toBe(0);
    expect(snapshot.state.fortifications ?? []).toEqual([]);
    const trial = new VirtualMoves(snapshot);
    trial.tap(p(0), true);
    const choices = trial.choices;
    const result = trial.tap(p(3), true);
    expect(state).toEqual(original);
    return { choices, result, forecast: trial.steps.at(-1)?.forecast };
  };
  const empty = simulate(false);
  expect(empty.result).toBe('moved');
  expect(empty.forecast!.actions).not.toContain('Attack');
  expect(simulate(true)).toEqual(empty);
});

it('uses the allied observation as blockers but cannot move an ally or enemy', () => {
  const map = value(createExpandedBattleMap({ teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' }, rules: { version: 2, tactics: false } }));
  const o = value(observeFourArmy(value(createFourArmyState(map)), 'army1'));
  o.board.terrain = o.board.terrain.map((row) => row.map(() => ({ kind: 'plain' })));
  o.units = [
    { ...infantry(0), owner: 'army1' },
    { ...infantry(1), owner: 'army1' },
    { ...infantry(2, 1), owner: 'army2' },
    { ...infantry(3), owner: 'army3' },
  ];
  const original = structuredClone(o);
  const trial = new VirtualMoves(multiPlanning(map, o).snapshot());
  expect(trial.tap(p(2, 1), false)).toBe('select');
  expect(trial.tap(p(3), false)).toBe('select');
  trial.tap(p(1), true);
  expect(trial.choices).not.toContainEqual(p(2, 1));
  expect(trial.tap(p(2), true)).toBe('moved');
  expect(trial.steps[0]!.forecast.actions).toContain('Attack');
  expect(trial.steps[0]!.forecast.enemies.map((e) => e.text)).toEqual([expect.stringContaining('Army 3')]);
  trial.tap(p(0), true);
  expect(trial.tap(p(1), true)).toBe('moved');
  expect(trial.steps[1]!.forecast.actions).not.toContain('Attack');
  expect(o).toEqual(original);
});
