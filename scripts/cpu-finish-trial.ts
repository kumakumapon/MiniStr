import { isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { propertyCaptureProgress } from '../src/game/commands';
import type { FourArmyCommand, FourArmyObservation } from '../src/game/fourArmyEngine';
import { alliedArmies } from '../src/game/smallBattle';
import { samePosition } from '../src/game/terrain';

export const finishModes = ['baseline', 'priority', 'penalty', 'both'] as const;
export type FinishMode = (typeof finishModes)[number];

// The observation is the only input. One full-strength infantry action
// (10 points) is valued at the base score for one capture order (1000).
export function finishEvaluation(o: FourArmyObservation, mode: FinishMode) {
  const progress = new Map<string, { loss: number; finish: boolean }>();
  for (const unit of o.units) {
    if (unit.owner !== o.viewer || unit.hasActed || !unit.position) continue;
    const at = unit.position;
    const tile = o.board.terrain[at.y]![at.x]!;
    if (tile.capturePoints === undefined || tile.capturePoints >= 20 || tile.owner === o.viewer) continue;
    const { before, power, remaining } = propertyCaptureProgress(tile, unit);
    if (power <= 0) continue;
    const owner = tile.owner;
    const finish =
      !!owner && tile.kind === 'capital' && o.alive.includes(owner) && !alliedArmies(o.match, o.viewer, owner) && samePosition(o.capitals[owner], at) && remaining <= 0;
    progress.set(unit.id, { loss: (20 - before) * 100, finish });
  }
  if (!progress.size || mode === 'baseline') return;
  return {
    penalty(command: FourArmyCommand) {
      return (mode === 'penalty' || mode === 'both') && command.type === 'move' ? (progress.get(command.unitId)?.loss ?? 0) : 0;
    },
    priority(command: FourArmyCommand) {
      return (mode === 'priority' || mode === 'both') && command.type === 'capture' && progress.get(command.unitId)?.finish && isObservedFourArmyCommand(o, command);
    },
  };
}
