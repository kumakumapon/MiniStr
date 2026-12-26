import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import type { FourArmyObservation } from '../game/fourArmyEngine';
import type { PlanningSource } from './fieldPlan';
import { multiForecast } from './moveForecastMulti';

/** Reuse the actual viewer's alliance and upkeep projections. Only our own
 * virtual positions are updated. No new observation is requested. */
export function multiPlanning(match: object, o: FourArmyObservation, allies?: PlanningSource['allies']): PlanningSource {
  return {
    match,
    allies,
    army: o.viewer,
    width: o.board.width,
    height: o.board.height,
    snapshot: () => ({
      state: fourArmyPlanningView(o),
      own: new Set(o.units.filter((u) => u.owner === o.viewer).map((u) => u.id)),
      inspect: (state, id, p, en) => {
        const positions = new Map(state.units.map((u) => [u.id, u]));
        return multiForecast(
          {
            ...o,
            units: o.units.map((u) => (u.owner === o.viewer ? { ...positions.get(u.id)!, owner: o.viewer } : u)),
            extensions: o.extensions && { ...o.extensions, revealed: state.tactics?.revealed.red },
          },
          id,
          p,
          en,
        );
      },
    }),
  };
}
