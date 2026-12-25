import { visibleEnemies, visiblePositions } from '../game/fog';
import { scenarioById } from '../game/maps';
import { positionKey } from '../game/terrain';
import { isGameOver, type GameState, type PlayerId } from '../game/types';
import { createReports, reportObservation } from './turnReport';

export function classicReports() {
  return createReports<GameState, PlayerId>({
    active: (state) => state.activePlayer,
    round: (state) => state.turn,
    viewers: (state) => (isGameOver(state) ? [] : ['red', 'blue']),
    observe(state, viewer) {
      const scenario = state.scenarioSnapshot ?? scenarioById(state.scenarioId);
      const objectives = scenario ? [...scenario.victoryConditions, ...scenario.defeatConditions] : [];
      return reportObservation({
        units: state.units.filter((unit) => unit.owner === viewer),
        enemies: visibleEnemies(state, viewer),
        visible: new Set(visiblePositions(state, viewer).map(positionKey)),
        terrain: state.board.terrain,
        goals: objectives.flatMap((condition) => ('positions' in condition ? condition.positions : [])),
        escorts: objectives.flatMap((condition) => ('unitIds' in condition ? condition.unitIds : [])),
        income: state.players[viewer].income,
        rules: { ruleVersion: state.ruleVersion, tactics: state.tactics },
      });
    },
  });
}
