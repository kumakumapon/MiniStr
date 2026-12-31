import { advanceRoute, missionOrder, taskState } from './commander';
import { expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { valueOf } from '../game/operations.fixture';
import { createBoard, createGameState } from '../game/state';
import { combinedTactics, initialTactics } from '../game/tactics';
import { DEPLOYMENT_TRIAL_RULE_VERSION, type Unit } from '../game/types';
import { ClassicTurnAssist } from './classicTurnAssist';
import { MarchPlan } from './marchPlan';
import { multiPlanning } from './multiPlanning';

const p = (x: number, y = 0) => ({ x, y });
function scenario(height = 1) {
  const state = createGameState(createBoard(9, height));
  state.ruleVersion = DEPLOYMENT_TRIAL_RULE_VERSION;
  const unit: Unit = { id: 'i', owner: 'red', kind: 'infantry', position: p(0), hp: 100, hasMoved: false, hasActed: false };
  state.units = [unit];
  const source = new ClassicTurnAssist().planning({}, state, 'red');
  const plan = new MarchPlan();
  const reserve = (x = 8) => plan.reserve(source.snapshot(), unit.id, p(x));
  const suggest = () => plan.suggest(source.snapshot(), unit.id);
  return { state, unit, source, plan, reserve, suggest };
}

it('recalculates each turn and supports independent replacements, cancellation and arrival', () => {
  const { state, unit, source, plan, reserve, suggest } = scenario();
  state.units.push({ ...unit, id: 'b', position: p(8) });
  const opening = structuredClone(state);
  expect(suggest().status).toBe('missing');
  expect(reserve(6)).toBe(true);
  expect(plan.reserve(source.snapshot(), 'b', p(1))).toBe(true);
  expect(reserve(7)).toBe(true);
  expect(reserve(0)).toBe(false);
  expect(reserve(9)).toBe(false);
  expect(plan.destinations.get(unit.id)).toEqual(p(7));
  plan.cancel('b');
  expect(plan.destinations.size).toBe(1);
  expect(suggest()).toEqual({ status: 'ready', next: p(3) });
  expect(state).toEqual(opening);
  unit.position = p(3);
  unit.hasMoved = true;
  expect(suggest().status).toBe('spent');
  unit.hasMoved = false;
  expect(suggest().next).toEqual(p(6));
  unit.position = p(7);
  expect(suggest().status).toBe('arrived');
  plan.sync(source.snapshot());
  expect(plan.destinations.size).toBe(0);
});

it('respects weighted movement, fuel, one-step deployment and transport suspension', () => {
  const { state, unit, plan, source, reserve, suggest } = scenario();
  state.board.terrain[0]![1] = { kind: 'mountain' };
  expect(reserve()).toBe(true);
  expect(suggest().next).toEqual(p(2));
  unit.fuel = 2;
  expect(suggest().next).toEqual(p(1));
  unit.fuel = 0;
  expect(suggest().status).toBe('fuel');
  unit.fuel = 10;
  unit.hasActed = true;
  unit.deploymentStep = true;
  expect(suggest().next).toEqual(p(1));
  state.units.push({ ...unit, id: 'c', kind: 'apc' });
  unit.position = undefined;
  unit.embarkedIn = 'c';
  plan.sync(source.snapshot());
  expect(reserve(2)).toBe(false);
  expect(suggest().status).toBe('aboard');
  state.units = [];
  expect(suggest().status).toBe('missing');
  plan.sync(source.snapshot());
  expect(plan.destinations.size).toBe(0);
});

it('accounts for bridge construction, destruction and temporary blockers without overwriting a valid order', () => {
  const { state, unit, reserve, suggest } = scenario();
  state.board.terrain[0]![2] = { kind: 'sea' };
  expect(reserve()).toBe(false);
  state.bridges = [{ position: p(2), owner: 'blue' }];
  expect(reserve()).toBe(true);
  expect(suggest().next).toEqual(p(3));
  state.units.push({ ...unit, id: 'b', position: p(2) });
  expect(suggest().status).toBe('blocked');
  state.units.pop();
  state.bridges = [];
  expect(reserve(2)).toBe(false);
  expect(suggest().status).toBe('unreachable');
  state.bridges = [{ position: p(2), owner: 'red' }];
  expect(suggest().next).toEqual(p(3));
});

it('takes a detour around known traffic, approaches an occupied goal and ignores unseen units', () => {
  const { state, unit, reserve, suggest } = scenario(2);
  state.units.push({ ...unit, id: 'b', position: p(6) });
  expect(reserve(6)).toBe(true);
  expect(suggest().next).toEqual(p(3));
  state.units.push({ ...unit, id: 'hidden', position: p(3), owner: 'blue' });
  expect(suggest().next).toEqual(p(3));
  state.units.pop();
  state.units.push({ ...unit, id: 'screen', position: p(1) });
  expect(suggest().next).toEqual(p(2, 1));
  unit.position = p(5);
  expect(suggest().status).toBe('blocked');
  state.units.splice(1, 1);
  expect(suggest().next).toEqual(p(6));
});

it('stops in a visible zone of control', () => {
  const { state, unit, reserve, suggest } = scenario(2);
  state.tactics = initialTactics({ ...combinedTactics, weather: false }, 123);
  state.units.push({ ...unit, id: 'enemy', owner: 'blue', position: p(1, 1) });
  expect(reserve()).toBe(true);
  expect(suggest().next).toEqual(p(1));
});

it('treats allies as blockers, never as controllable units in the multiplayer projection', () => {
  const map = valueOf(createExpandedBattleMap({ teams: { army2: 'army1' } }));
  const o = valueOf(observeFourArmy(valueOf(createFourArmyState(map)), 'army1'));
  const { unit } = scenario();
  o.board.terrain = o.board.terrain.map((row) => row.map(() => ({ kind: 'plain' })));
  o.units = [
    { ...unit, owner: 'army1' },
    { ...unit, owner: 'army2', id: 'ally', position: p(1) },
    { ...unit, owner: 'army3', id: 'enemy', position: p(2) },
  ];
  const original = structuredClone(o);
  const plan = new MarchPlan();
  const snapshot = multiPlanning(map, o).snapshot();
  expect(plan.reserve(snapshot, 'ally', p(6))).toBe(false);
  expect(plan.reserve(snapshot, 'enemy', p(6))).toBe(false);
  expect(plan.reserve(snapshot, 'i', p(6))).toBe(true);
  expect(plan.suggest(snapshot, 'i').next).toEqual(p(2, 1));
  expect(o).toEqual(original);
});
it('advances only selected units along a route without mutating the plan', () => {
  const { source, unit } = scenario();
  const line = [p(0), p(8)];
  expect(advanceRoute(source.snapshot(), line, new Set())).toBeUndefined();
  expect(advanceRoute(source.snapshot(), line)?.destination).toEqual(p(3));
  unit.position = p(3);
  expect(advanceRoute(source.snapshot(), line)?.destination).toEqual(p(6));
  unit.position = p(8);
  expect(advanceRoute(source.snapshot(), line)).toBeUndefined();
});

it('captures with the selected infantry, holds a defensive line and attacks visible threats only', () => {
  const { state, source, unit } = scenario();
  state.board.terrain[0]![0] = { kind: 'city', owner: 'blue' };
  const order = (kind: 'capture' | 'guard' | 'engage') => missionOrder(source.snapshot(), [p(0)], undefined, kind);
  expect(order('capture')).toEqual({ type: 'capture', unitId: 'i' });
  expect(order('guard')).toBeUndefined();
  state.units.push({ ...unit, id: 'enemy', owner: 'blue', position: p(1), hp: 10 });
  expect(order('guard')).toMatchObject({ type: 'attack', targetId: 'enemy' });
  expect(order('engage')).toMatchObject({ type: 'attack', targetId: 'enemy' });
  expect(missionOrder(source.snapshot(), [p(0)], new Set(), 'engage')).toBeUndefined();
});
it('distinguishes arrival, holding and impossible capture', () => {
  const { source } = scenario();
  expect(taskState(source.snapshot(), [p(0)], 'march')).toBe('complete');
  expect(taskState(source.snapshot(), [p(1)], 'guard')).toBe('holding');
  expect(taskState(source.snapshot(), [p(1)], 'capture')).toBe('invalid');
  expect(taskState(source.snapshot(), [p(0)], 'march', new Set())).toBe('missing');
});
