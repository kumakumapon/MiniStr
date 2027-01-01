import { expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import { BRIDGE_RULE_VERSION, type Unit } from '../game/types';
import { fourArmyBridgeBenefit } from './fourArmyCpuRecovery';
import { fourArmyDecisionTrace } from './cpuDecisionTrace';

it('values a bridge for a landed capturer only when the beach gains a route inland', () => {
  const state = { ...createGameState(createBoard(5, 3)), ruleVersion: BRIDGE_RULE_VERSION };
  for (const row of state.board.terrain) row[2] = { kind: 'sea' };
  const infantry: Unit = { owner: 'red', kind: 'infantry', id: 'foot', hp: 100, hasActed: false, hasMoved: false, position: { x: 0, y: 1 } };
  const crossing = { x: 2, y: 1 };
  const goal = [{ x: 4, y: 1 }];
  expect(fourArmyBridgeBenefit(state, crossing, [infantry], goal)).toBe(20);
  expect(fourArmyBridgeBenefit(state, crossing, [infantry], [{ x: 1, y: 1 }])).toBe(0);
  expect(
    fourArmyBridgeBenefit(
      state,
      crossing,
      [
        { ...infantry, position: undefined, embarkedIn: 'ship' },
        { ...infantry, kind: 'tank' },
      ],
      goal,
    ),
  ).toBe(0);
  const cut = { ...state, board: createBoard(5, 3, { kind: 'sea' }), bridges: [] };
  expect(fourArmyBridgeBenefit(cut, crossing, [infantry], goal)).toBe(0);
});

it('explains only the selected landing, excluding a rejected route and unmatched scores', () => {
  const { trace, selected } = fourArmyDecisionTrace();
  const order = { actor: 'army1', type: 'disembark', transportId: 'ship', destination: { x: 2, y: 4 } } as const;
  expect(selected(order)).toBeUndefined();
  trace.candidate(order, 400);
  trace.ranked([{ command: order, score: 400 }]);
  expect(selected(order)).toMatchObject({ factors: [['disembark', 400]] });
  expect(selected({ ...order })).toBeUndefined();
  trace.ranked([{ command: order, score: 408 }]);
  expect(selected(order)).toBeUndefined();
  trace.checkpoint('landing', 400);
  trace.checkpoint('supply', 408);
  trace.candidate(order, 408);
  expect(selected(order)).toMatchObject({
    factors: [
      ['landing', 400],
      ['supply', 8],
    ],
  });
  const blocked = { ...order };
  trace.candidate(blocked, -Infinity);
  trace.ranked([]);
  expect(selected(blocked)).toBeUndefined();
  expect(selected({ actor: 'army1', type: 'endTurn' })).toMatchObject({ rule: 'no-action' });
});
