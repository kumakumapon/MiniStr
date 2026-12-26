import { defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from './fourArmyEngine';
import { fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { encodeFourResearch } from './fourArmyResearch';
import type { FourArmySpectatorSave } from './fourArmySpectatorSave';
import { createSmallBattleMap } from './smallBattleMap';
import type { GameResult } from './types';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
export function fourResearchFixture(count: 3 | 4) {
  const map = value(createSmallBattleMap(count, 1521, undefined, 'short', { version: 1, tactics: true }));
  const start = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [{ actor: 'army1', type: 'endTurn' }];
  const fork = value(applyFourArmyCommand(start, commands[0]!));
  const unit = fork.units.find((u) => u.owner === 'army2' && u.position)!;
  commands.push({ actor: 'army2', type: 'wait', unitId: unit.id });
  const state = value(applyFourArmyCommand(fork, commands[1]!));
  const save: FourArmySpectatorSave = {
    format: 'ministr-four-army-configurable',
    schemaVersion: 5,
    cpuVersion: 'four-army-cpu-v5',
    controllers: fourArmyControllers(['army2']),
    experience: fourArmyExperienceManifest(initialFourArmyExperience(fork, 1)),
    name: 'Variant',
    savedAt: '2026-11-16T00:00:00.000Z',
    view: 'army2',
    speed: 2,
    settings: defaultFourArmyCpuSettings(),
    archive: { format: 'ministr-four-army-save', schemaVersion: 4, ruleset: 'four-army-v4', payload: { map, commands, state } },
  };
  return { start, fork, state, save, commands, raw: value(encodeFourResearch(save, 1)) };
}
