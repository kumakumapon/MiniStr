import { reachablePositionsForPlayer } from '../game/commands';
import { deploymentStepAvailable } from '../game/deploymentStep';
import { transportLoadingOrders, type TransportLoadingOrder } from '../game/transportOrders';
import { isDeployedUnit, type DeployedUnit, type GameState, type PlayerId, type Position } from '../game/types';
import { getLocale } from './locale';
import { classicForecast, classicOpportunities } from './moveForecastClassic';
import { StateMemo } from './stateMemo';
import { TurnAssist, opportunityText } from './turnAssist';
import { classicReports } from './turnReportClassic';

export class ClassicTurnAssist extends TurnAssist {
  readonly reports = classicReports();
  private memo = new StateMemo<GameState>();
  constructor() {
    super('classic');
  }

  production(state: GameState, viewer: PlayerId) {
    return this.memo.get(state, 'production/' + viewer, () => classicOpportunities(state, viewer).produce);
  }
  summary(state: GameState, viewer: PlayerId) {
    return opportunityText(classicOpportunities(state, viewer), getLocale() === 'en');
  }

  options(state: GameState, viewer: PlayerId, id: string | undefined, readOnly: boolean, ready: DeployedUnit[], loading: TransportLoadingOrder[]) {
    // For off-turn replay inspection, grant movement only. Do not run upkeep or add vision.
    const view =
      readOnly && viewer !== state.activePlayer
        ? this.memo.get<GameState>(state, viewer, () => ({
            ...state,
            activePlayer: viewer,
            recon: state.recon && { ...state.recon, centers: [] },
            units: state.units.map((u) => (u.owner === viewer ? { ...u, hasActed: false, hasMoved: false, deploymentStep: undefined } : u)),
          }))
        : state;
    const units = readOnly ? view.units.filter((u): u is DeployedUnit => u.owner === viewer && isDeployedUnit(u) && !u.hasActed) : ready;
    const unit = id && view.units.find((u) => u.owner === viewer && u.id === id);
    if (!unit || !isDeployedUnit(unit)) return { units };
    const moves = this.memo.get(state, `${viewer}/${id}/${readOnly}`, () => {
      const canMove = (!unit.hasMoved && !unit.hasActed) || deploymentStepAvailable(view, unit);
      const destinations = canMove ? reachablePositionsForPlayer(view, unit.id, viewer) : [];
      const orders = readOnly ? transportLoadingOrders(view, unit) : loading;
      for (const order of orders) {
        const position = view.units.find((u) => u.id === order.command.transportId)?.position;
        if (position) destinations.push(position);
      }
      return destinations;
    });
    const inspect = (p: Position) => classicForecast(view, viewer, unit.id, p, getLocale() === 'en');
    return { units, preview: moves.length ? { moves, inspect } : undefined };
  }
}
