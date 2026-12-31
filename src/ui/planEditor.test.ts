import { expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import { ClassicTurnAssist } from './classicTurnAssist';
import { PlanEditor } from './fieldPlanView';

function scenario() {
  const game = createGameState(createBoard(10, 2));
  game.units = [{ id: 'red1', kind: 'infantry', owner: 'red', position: { x: 0, y: 1 }, hp: 100, hasMoved: false, hasActed: false }];
  const plan = new PlanEditor();
  const source = new ClassicTurnAssist().planning({}, game, 'red');
  plan.bind(source);
  return { game, plan, source };
}

it('separates private destinations, nicknames and objectives from other armies and new matches', () => {
  const { game, plan, source } = scenario();
  const original = structuredClone(game);
  plan.nickname = (id) => (id === 'red1' ? '<Rook>' : undefined);
  plan.choose('march');
  expect(plan.render(true)).toContain('&lt;Rook&gt;');
  plan.tap({ x: 0, y: 1 }, true);
  plan.tap({ x: 9, y: 1 }, true);
  plan.choose('march-save');
  expect(plan.guide).toMatchObject({ id: 'red1', from: { x: 0, y: 1 }, next: { x: 3, y: 1 }, goal: { x: 9, y: 1 } });
  plan.choose('back');
  plan.choose('goals');
  plan.choose('goal-new');
  plan.inputGoal('Hold the pass');
  plan.tap({ x: 8, y: 1 }, true);
  plan.choose('goal-save');
  plan.choose('goal-toggle-0');
  expect(plan.progress).toBe('1/1');
  expect(plan.planTarget).toEqual({ x: 8, y: 1 });
  expect(game).toEqual(original);
  plan.detach();
  for (const another of [
    { ...source, army: 'blue' },
    { ...source, match: {} },
  ]) {
    plan.bind(another);
    expect(plan.progress).toBe('');
    expect(plan.guide).toBeUndefined();
    plan.choose('goals');
    expect(plan.render(true)).not.toContain('Hold the pass');
  }
  plan.bind(source, 'red1');
  expect(plan.progress).toBe('1/1');
  expect(plan.reservations).toBe(1);
  plan.choose('march');
  plan.choose('march-cancel');
  expect(plan.reservations).toBe(0);
  expect(plan.guide).toBeUndefined();
});

it('retains a valid reservation if replacement fails and clears on arrival', () => {
  const { game, plan, source } = scenario();
  plan.choose('march');
  plan.choose('march-unit-0');
  plan.tap({ x: 8, y: 1 }, false);
  plan.choose('march-save');
  plan.tap({ x: 0, y: 1 }, false);
  plan.choose('march-save');
  expect(plan.render(false)).toContain('移動できません');
  expect(plan.guide?.goal).toEqual({ x: 8, y: 1 });
  plan.leave();
  game.units[0]!.position = { x: 8, y: 1 };
  plan.bind(source);
  expect(plan.reservations).toBe(0);
});

it('offers a coordinated attack after a trial move and drops the projection on swapping plans', () => {
  const { game, plan } = scenario();
  game.units.push({ ...game.units[0]!, id: 'guard', owner: 'blue', position: { x: 2, y: 1 } });
  plan.bind(new ClassicTurnAssist().planning({}, game, 'red'));
  const before = structuredClone(game);
  plan.choose('virtual');
  plan.tap({ x: 0, y: 1 }, true);
  plan.tap({ x: 1, y: 1 }, true);
  expect(plan.render(true)).toContain('salvo-0');
  plan.choose('salvo-0');
  expect(plan.render(true)).toContain('Firing order');
  plan.choose('compare');
  expect(plan.render(true)).not.toContain('salvo-0');
  plan.choose('swap');
  expect(plan.render(true)).toContain('salvo-0');
  expect(game).toEqual(before);
});
