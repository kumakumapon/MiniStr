import { operationScenarios, scenarioForState, type GameState } from '../game/classic';
import { operationRevision } from '../game/operationRecords';
import { tacticalScenario } from '../game/tacticalMaps';

export function isLearningOperation(state: GameState): boolean {
  if (state.scenarioId !== 'tactics-logistics' && state.scenarioId !== 'tactics-supply' && state.scenarioId !== 'tactics-crossing') return false;
  const actual = scenarioForState(state),
    canonical = operationScenarios.find((map) => map.id === state.scenarioId);
  return !!actual && !!canonical && [canonical, tacticalScenario(canonical)].some((map) => operationRevision(map) === operationRevision(actual));
}
