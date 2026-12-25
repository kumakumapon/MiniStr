import type { FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { fourArmyObjective } from '../game/fourArmyObjective';
import { observedArmyFrame } from '../game/fourArmyExperience';
import { alliedArmies } from '../game/smallBattle';
import { createReports, reportObservation } from './turnReport';

export function multiReports() {
  return createReports<FourArmyState, FourArmyId>({
    active: (state) => (!state.paused && state.round.phase === 'active' ? state.round.order[state.round.index] : undefined),
    round: (state) => state.round.round,
    viewers: (state) => (state.outcome.type === 'ongoing' ? state.alive : []),
    observe(state, viewer) {
      const frame = observedArmyFrame(state, viewer);
      if (!frame) return undefined;
      const { units, visible, rules } = frame;
      const { board, match } = state;
      const objective = fourArmyObjective(match);
      return reportObservation({
        units: units.filter((unit) => unit.owner === viewer),
        enemies: units.filter((unit) => !alliedArmies(match, viewer, unit.owner)),
        visible,
        terrain: board.terrain,
        goals: objective ? [objective.position] : [],
        income: state.players[viewer].income,
        rules,
      });
    },
  });
}
