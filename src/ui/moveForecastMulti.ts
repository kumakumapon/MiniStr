import { smallBattlePositionRank } from '../game/smallBattle';
import { homePositionRank } from '../game/homePositionRank';
import { positionKey } from '../game/terrain';
import { isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { idleProductionFacilities } from '../game/facilities';
import type { FourArmyObservation } from '../game/fourArmyEngine';
import type { GameState, Position } from '../game/types';
import { fourArmyEnemyViews } from './fourArmyIntel';
import { countOpportunities, forecastCandidates, type MoveForecast, type Opportunities } from './moveForecast';

const candidates = new WeakMap<FourArmyObservation, { unitId: string; en: boolean; preview: ReturnType<typeof forecastCandidates> }>();

function ownUnits(observation: FourArmyObservation) {
  return new Set(observation.units.filter((unit) => unit.owner === observation.viewer).map((unit) => unit.id));
}

/** Vision and movement use coalitions. Upkeep only uses the actor's own facilities and vehicles. */
function upkeepView(o: FourArmyObservation, state: GameState, own: ReadonlySet<string>): GameState {
  return {
    ...state,
    board: {
      ...state.board,
      terrain: state.board.terrain.map((row, y) =>
        row.map((tile, x) => (tile.owner === 'red' && o.board.terrain[y]![x]!.owner !== o.viewer ? { ...tile, owner: undefined } : tile)),
      ),
    },
    units: state.units.filter((unit) => own.has(unit.id)),
  };
}

export function multiForecast(observation: FourArmyObservation, unitId: string, destination: Position, en: boolean): MoveForecast | undefined {
  let selection = candidates.get(observation);
  if (!selection || selection.unitId !== unitId || selection.en !== en) {
    const owners = new Map(observation.units.map((unit) => [unit.id, unit.owner]));
    const state = fourArmyPlanningView(observation);
    const own = ownUnits(observation);
    const home = observation.capitals[observation.viewer];
    const rank = (p: Position) =>
      observation.match ? smallBattlePositionRank(observation.board, home, p, observation.match.participants.length === 3) : homePositionRank(home, p);
    const preview = forecastCandidates(
      {
        state,
        own,
        visible: new Set(observation.visible.map(positionKey)),
        compare: (a, b) => rank(a) - rank(b),
        upkeep: upkeepView(observation, state, own),
        opponents: (state) => {
          const view = fourArmyEnemyViews(observation, state);
          return (enemy) => {
            const army = owners.get(enemy.id)!;
            return { view: view(army), army: en ? `Army ${army.slice(-1)}` : `第${army.slice(-1)}軍` };
          };
        },
      },
      unitId,
      en,
    );
    selection = { unitId, en, preview };
    candidates.set(observation, selection);
  }
  return selection.preview(destination);
}

export function multiOpportunities(observation: FourArmyObservation): Opportunities {
  const state = fourArmyPlanningView(observation);
  const actor = observation.viewer;
  const produce = idleProductionFacilities(state, 'red', 'facility-v2').filter(
    ({ position, kinds }) =>
      observation.board.terrain[position.y]?.[position.x]?.owner === actor &&
      kinds.some((kind) => isObservedFourArmyCommand(observation, { type: 'produce', actor, factory: position, kind })),
  ).length;
  const own = ownUnits(observation);
  return countOpportunities(state, own, produce, upkeepView(observation, state, own));
}
