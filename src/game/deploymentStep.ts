import { isGroundUnit } from './logistics';
import { DEPLOYMENT_TRIAL_RULE_VERSION, type GameState, type Position, type Unit } from './types';

export const usesDeploymentTrial = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= DEPLOYMENT_TRIAL_RULE_VERSION;

export const deploymentStepAvailable = (state: Pick<GameState, 'ruleVersion'>, unit: Unit): boolean => usesDeploymentTrial(state) && unit.deploymentStep === true;

export function clearDeploymentStep<T extends Pick<Unit, 'deploymentStep'>>(unit: T): T {
  if (unit.deploymentStep === undefined) return unit;
  const ready = { ...unit };
  delete ready.deploymentStep;
  return ready;
}

export function finishDeployment(state: GameState, unit: Unit, destination: Position): Unit {
  return {
    ...unit,
    position: { ...destination },
    embarkedIn: undefined,
    hasMoved: true,
    hasActed: true,
    ...(usesDeploymentTrial(state) && isGroundUnit(unit.kind) ? { deploymentStep: true } : {}),
  };
}
