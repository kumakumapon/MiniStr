import { missionOrder } from './commander';
import { renderLearning } from './learning';
import { reachablePositionsForPlayer } from '../game/commands';
import { deploymentStepAvailable } from '../game/deploymentStep';
import { transportLoadingOrders, type TransportLoadingOrder } from '../game/transportOrders';
import { isDeployedUnit, type DeployedUnit, type GameState, type PlayerId, type Position } from '../game/types';
import { observeLogistics, visiblePositions } from '../game/fog';
import { positionKey } from '../game/terrain';
import { knownThreatBoard } from '../game/threat';
import { forecastCandidates } from './moveForecast';
import type { PlanningSource } from './fieldPlan';
import { classicForecast, classicOpportunities } from './moveForecastClassic';
import { StateMemo } from './stateMemo';
import { TurnAssist, opportunityText } from './turnAssist';
import { openCommander } from './commander';
import type { CpuPlanner } from './cpuPlanner';
import type { GameCommand } from '../game/session';
import { classicMiniMap } from './miniMap';
import { hasProductionCapacity, type ProductionRule } from '../game/facilities';
import { tacticalEnabled } from '../game/tactics';
import { productionSites, type OrganizerSource } from './armyOrganizer';
import { ClassicReview } from './classicReview';

export class ClassicTurnAssist extends TurnAssist {
  readonly learning = renderLearning;
  readonly miniMap = classicMiniMap;
  readonly review = new ClassicReview();
  readonly reports = this.review.reports;
  private memo = new StateMemo<GameState>();
  constructor() {
    super('classic');
  }

  roster(
    match: GameState,
    state: GameState,
    army: PlayerId,
    rule: ProductionRule,
    count: number,
    visit: OrganizerSource['visit'],
    produce: OrganizerSource['produce'],
  ): OrganizerSource {
    return {
      match,
      army,
      round: state.turn,
      count,
      units: state.units.filter((u) => u.owner === army),
      funds: state.players[army].gold,
      full: !hasProductionCapacity(state, army),
      version: state.ruleVersion,
      sites: () => productionSites(state.board.terrain, knownThreatBoard(state, army).units, army, rule, state.ruleVersion, tacticalEnabled(state, 'submarines')),
      visit,
      produce,
    };
  }
  commander(
    match: GameState,
    side: PlayerId,
    en: boolean,
    label: string,
    root: HTMLElement,
    planner: CpuPlanner,
    read: () => GameState | undefined,
    issue: (order: GameCommand) => boolean,
    scene: () => boolean,
  ) {
    let expected = read();
    if (!expected) return;
    openCommander<GameCommand>(
      {
        match,
        army: side,
        legacy: (match.ruleVersion ?? 0) < 12,
        ready: expected.units.filter((u) => u.owner === side && !u.hasActed).length,
        current: () => !!expected && expected.activePlayer === side && expected === read(),
        targets: this.plans.targets(match, side),
        observe: () => this.planning(match, expected!, side).snapshot(),
        advance: (line, members, mission) => missionOrder(this.planning(match, expected!, side).snapshot(), line, members, mission),
        groups: this.organizer.matches.get(match)?.get(side)?.groups.list,
        plan: (policy, members) => {
          const live = expected!;
          const state = members
            ? {
                ...live,
                players: { ...live.players, [side]: { ...live.players[side], gold: 0 } },
                units: live.units.map((u) => (u.owner === side && !members.has(u.id) ? { ...u, hasActed: true } : u)),
              }
            : live;
          return planner.plan({ state, difficulty: 'normal', side, policy });
        },
        apply: (command) => {
          if (!issue(command)) return false;
          expected = read();
          return true;
        },
        cancel: () => planner.cancel(),
        scene,
      },
      en,
      label,
      root,
    );
  }

  planning(match: object, game: GameState, viewer: PlayerId): PlanningSource {
    return {
      match,
      army: viewer,
      width: game.board.width,
      height: game.board.height,
      snapshot: () => {
        const state = observeLogistics(knownThreatBoard(game, viewer), viewer);
        state.rngSeed = 0;
        state.nextUnitId = 0;
        state.evacuatedUnits = undefined;
        if (state.tactics) state.tactics = { ...state.tactics, lastCombat: undefined, revealed: { red: [], blue: [] } };
        if (state.fortifications?.length) {
          const visible = new Set(visiblePositions(game, viewer).map(positionKey));
          state.fortifications = state.fortifications.filter((f) => f.owner === viewer || visible.has(positionKey(f.position)));
        }
        const own = new Set(state.units.filter((u) => u.owner === viewer).map((u) => u.id));
        return {
          state,
          own,
          inspect: (view, id, p, en) => {
            const army = viewer === 'red' ? (en ? 'Blue' : '青軍') : en ? 'Red' : '赤軍';
            return forecastCandidates({ state: view, own, opponents: (view) => () => ({ view, army }) }, id, en)(p);
          },
        };
      },
    };
  }

  production(state: GameState, viewer: PlayerId) {
    return this.memo.get(state, 'production/' + viewer, () => classicOpportunities(state, viewer).produce);
  }
  summary(state: GameState, viewer: PlayerId, en: boolean) {
    return opportunityText(classicOpportunities(state, viewer), en);
  }

  options(state: GameState, viewer: PlayerId, id: string | undefined, readOnly: boolean, ready: DeployedUnit[], loading: TransportLoadingOrder[], en: boolean) {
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
    const inspect = (p: Position) => classicForecast(view, viewer, unit.id, p, en);
    return { units, preview: moves.length ? { moves, inspect } : undefined };
  }
}
