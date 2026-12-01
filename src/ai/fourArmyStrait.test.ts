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
  it('secures and resupplies at the southeastern island city with a visible enemy nearby', () => {
    const map = value(
      createExpandedBattleMap({
        sourceMapId: 'strait-revised',
        layoutVersion: 19,
        participants: ['army1', 'army2', 'army3', 'army4'],
        order: ['army2', 'army3', 'army4', 'army1'],
        seed: 341617,
        rules: { version: 1, tactics: true },
        setupVersion: 2,
        ending: 'short',
      }),
    );
    let state = value(createFourArmyState(map));
    for (const u of state.units)
      if (u.owner === 'army2') {
        u.hasActed = true;
        u.hasMoved = true;
      }
    state.players.army2.gold = 0;
    Object.assign(
      state.units.find((u) => u.id === 'u8')!,
      { position: { x: 15, y: 10 }, hasActed: false, fuel: 49 },
    );
    state.units.find((u) => u.id === 'u18')!.position = { x: 14, y: 10 };
    const choose = (version: FourArmyCpuVersion) => chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army2')), { difficulty: 'normal', policy: 'balanced' }, version);
    const round = () => {
      do {
        const actor = state.round.order[state.round.index]!;
        state = value(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
      } while (state.round.order[state.round.index] !== 'army2');
    };
    expect(choose('four-army-cpu-v11')).toMatchObject({ type: 'attack', unitId: 'u8' });
    for (let turn = 0; turn < 2; turn++) {
      let command = choose('four-army-cpu-v12')!;
      while (command.type !== 'endTurn' && !('unitId' in command && command.unitId === 'u8')) {
        state = value(applyFourArmyCommand(state, command));
        command = choose('four-army-cpu-v12')!;
      }
      expect(command).toEqual({ actor: 'army2', type: 'capture', unitId: 'u8' });
      state = value(applyFourArmyCommand(state, command));
      round();
    }
    expect(state.board.terrain[10]![15]!.owner).toBe('army2');
    expect(state.units.find((u) => u.id === 'u8')!.fuel).toBeGreaterThan(49);
  });
  it('preserves the opening on the historical crossing under both CPU versions', () => {
    expect(opening(2, 'four-army-cpu-v11')).toEqual(opening(2, 'four-army-cpu-v10'));
    expect(opening(2, 'four-army-cpu-v12')).toEqual(opening(2, 'four-army-cpu-v11'));
  });
});
