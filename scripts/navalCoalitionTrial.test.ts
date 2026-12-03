import { expect, it } from 'vitest';
import { convoyEscortTrial } from './navalCoalitionTrial';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { chooseFourArmyCpuCommand } from '../src/ai/fourArmyCpu';

const take = <T>(v: GameResult<T>) => {
  if (!v.ok) throw Error(v.error);
  return v.value;
};

it.each([true, false])('escorts a ferry when the enemy submarine is visible (%s)', (contact) => {
  const state = take(createFourArmyState(take(createExpandedBattleMap({ sourceMapId: 'ocean-alliance', seed: 37301, rules: { version: 2, tactics: true } }))));
  const actor = 'army1';
  const own = state.units.filter((u) => u.owner === actor);
  for (const u of own) u.hasActed = true;
  const sub = {
    hp: 100,
    hasActed: false,
    hasMoved: false,
    id: 'enemy-sub',
    kind: 'submarine' as const,
    owner: 'army3' as const,
    position: { x: 5, y: 4 },
    submerged: !contact,
    diveTurns: 0,
  };
  state.units = [
    ...own,
    sub,
    ...(['army2', 'army4'] as const).map((owner) => ({ id: owner, owner, kind: 'infantry' as const, hp: 100, hasActed: false, hasMoved: false, position: state.capitals[owner] })),
  ];
  state.players[actor].gold = 13000;
  const o = take(observeFourArmy(state, actor));
  expect(o.units.some((u) => u.id === sub.id)).toBe(contact);
  const options = { difficulty: 'hard', policy: 'balanced' } as const;
  const old = chooseFourArmyCpuCommand(o, options, 'four-army-cpu-v12')!;
  const command = convoyEscortTrial(o, old);
  if (contact) {
    expect(old).toMatchObject({ type: 'produce', kind: 'submarine' });
    expect(command).toMatchObject({ type: 'produce', kind: 'destroyer' });
  } else expect(command).toEqual(old);
  expect(convoyEscortTrial(o, { type: 'endTurn', actor })).toEqual({ type: 'endTurn', actor });
  expect(applyFourArmyCommand(state, command).ok).toBe(true);
});
