import { describe, expect, it } from 'vitest';
import { defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { createExpandedBattleMap } from './expandedBattleMap';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from './fourArmyEngine';
import { fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import type { FourArmyId } from './fourArmyFoundation';
import { canReplayFourArmySave } from './fourArmySaveMetadata';
import { serializeFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import type { GameResult } from './types';

function value<T>(r: GameResult<T>): T {
  if (!r.ok) throw Error(r.error);
  return r.value;
}

function reservedSave(commands: FourArmyCommand[], humans: FourArmyId[] = ['army3', 'army4']) {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'four-homelands',
      reservations: [
        { army: 'army3', round: 2 },
        { army: 'army4', round: 2 },
      ],
    }),
  );
  const state = commands.reduce((previous, command) => value(applyFourArmyCommand(previous, command)), value(createFourArmyState(map)));
  const controllers = fourArmyControllers(humans);
  const save = {
    format: 'ministr-four-army-configurable',
    schemaVersion: 8,
    cpuVersion: 'four-army-cpu-v9',
    name: 'Reserved seats',
    savedAt: '2026-11-28T00:00:00.000Z',
    settings: defaultFourArmyCpuSettings(),
    view: humans[0]!,
    speed: 1,
    controllers,
    controlHistory: { initial: controllers, events: [] },
    experience: fourArmyExperienceManifest(initialFourArmyExperience(state, commands.length)),
    archive: { format: 'ministr-four-army-save', schemaVersion: 7, ruleset: 'four-army-v7', payload: { map, commands, state } },
  } satisfies FourArmySpectatorSave;
  value(serializeFourArmySpectatorSave(save));
  return save;
}

describe('replay privacy during delayed entry', () => {
  const cancel3 = { type: 'cancelReservation', actor: 'army3' } as const;
  const cancel4 = { type: 'cancelReservation', actor: 'army4' } as const;
  it('blocks hotseat replay until the last waiting human has cancelled', () => {
    const waiting = reservedSave([]);
    expect(waiting.archive.payload.state.alive).toEqual(['army1', 'army2']);
    expect(canReplayFourArmySave(waiting)).toBe(false);
    expect(canReplayFourArmySave(reservedSave([cancel3]))).toBe(false);
    expect(canReplayFourArmySave(reservedSave([cancel3, cancel4]))).toBe(true);
  });

  it('allows a single human to replay from their own perspective', () => {
    expect(canReplayFourArmySave(reservedSave([], ['army3']))).toBe(true);
  });
});
