import { describe, expect, it } from 'vitest';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand } from '../game/fourArmyEngine';
import type { GameResult } from '../game/types';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';
import type { FourArmyCpuVersion } from './fourArmyCpuVersion';

function value<T>(r: GameResult<T>): T {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function opening(layoutVersion: 2 | 21, version: FourArmyCpuVersion) {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      layoutVersion,
      participants: ['army1', 'army2', 'army3'],
      setupVersion: 2,
      ending: 'short',
      seed: 33821,
      rules: { version: 1, tactics: true },
    }),
  );
  let state = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  while (state.round.order[state.round.index] === 'army1' && commands.length < 24) {
    const command = chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army1')), { difficulty: 'normal', policy: 'balanced' }, version)!;
    commands.push(command);
    state = value(applyFourArmyCommand(state, command));
  }
  return commands;
}

describe('Cross Strait naval campaign', () => {
  it('sails toward an enemy shore and produces capture reinforcements on the new board', () => {
    const current = opening(21, 'four-army-cpu-v11');
    expect(current[0]?.type).toBe('move');
    expect(current).toContainEqual(expect.objectContaining({ type: 'produce', kind: 'infantry' }));
    expect(current.at(-1)?.type).toBe('endTurn');
    expect(opening(21, 'four-army-cpu-v10')[0]).toMatchObject({ type: 'disembark', destination: { x: 7, y: 4 } });
  });
  it('preserves the opening on the historical crossing under both CPU versions', () => {
    expect(opening(2, 'four-army-cpu-v11')).toEqual(opening(2, 'four-army-cpu-v10'));
  });
});
