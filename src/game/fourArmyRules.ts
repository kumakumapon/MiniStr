import { fourArmyRoster } from './smallBattle';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { combinedTactics } from './tactics';
import { DEPLOYMENT_TRIAL_RULE_VERSION, LOGISTICS_RULE_VERSION, SEA_AIR_RULE_VERSION, STRATEGY_RULE_VERSION, type GameState, type Position } from './types';

export interface FourArmyRules {
  version: 1 | 2;
  tactics: boolean;
  deploymentMove?: 1;
}
export interface FourArmyRecon {
  remaining: number;
  centers: Position[];
}
export interface FourArmyFortification {
  owner: FourArmyId;
  position: Position;
}
export interface FourArmyExtensions {
  recon: Record<FourArmyId, FourArmyRecon>;
  fortifications: FourArmyFortification[];
  repairReserve: Record<FourArmyId, number>;
  weatherSeed: number;
  revealed?: Record<FourArmyId, string[]>;
}
/** Only the viewing army's charges, budget and known positions leave the engine. */
export interface FourArmyRuleObservation {
  recon: FourArmyRecon;
  fortifications: FourArmyFortification[];
  repairReserve: number;
  weatherSeed: number;
  revealed?: string[];
}
export const isFourArmyRules = (v: unknown): v is FourArmyRules =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  (Object.keys(v).sort().join() === 'tactics,version' ||
    (Object.keys(v).sort().join() === 'deploymentMove,tactics,version' && (v as FourArmyRules).version === 2 && (v as FourArmyRules).deploymentMove === 1)) &&
  ((v as FourArmyRules).version === 1 || (v as FourArmyRules).version === 2) &&
  typeof (v as FourArmyRules).tactics === 'boolean';
export function initialFourArmyExtensions(seed: number, participants: readonly FourArmyId[] = FOUR_ARMY_IDS, rules?: FourArmyRules): FourArmyExtensions {
  return {
    recon: fourArmyRoster(participants, () => ({ remaining: 2, centers: [] })),
    fortifications: [],
    repairReserve: Object.fromEntries(participants.map((a) => [a, 0])) as FourArmyExtensions['repairReserve'],
    weatherSeed: (seed ^ 0x57454154) >>> 0,
    ...(rules?.version === 2 ? { revealed: fourArmyRoster(participants, () => []) } : {}),
  };
}
export const fourArmyRuleVersion = (rules?: FourArmyRules) =>
  rules?.deploymentMove === 1 ? DEPLOYMENT_TRIAL_RULE_VERSION : rules?.version === 2 ? SEA_AIR_RULE_VERSION : rules ? LOGISTICS_RULE_VERSION : STRATEGY_RULE_VERSION;

export function fourArmyRuleProjection(
  rules: FourArmyRules | undefined,
  extensions: FourArmyRuleObservation | undefined,
  viewer: FourArmyId,
): Pick<GameState, 'ruleVersion' | 'recon' | 'fortifications' | 'repairReserve' | 'tactics'> {
  if (!rules || !extensions) return { ruleVersion: STRATEGY_RULE_VERSION };
  return {
    ruleVersion: fourArmyRuleVersion(rules),
    recon: { remaining: { red: extensions.recon.remaining, blue: 2 }, centers: extensions.recon.centers },
    fortifications: extensions.fortifications.map((site) => ({ ...site, owner: site.owner === viewer ? 'red' : 'blue' })),
    repairReserve: { red: extensions.repairReserve, blue: 0 },
    ...(rules.tactics
      ? {
          tactics: {
            options: { ...combinedTactics, submarines: rules.version === 2 },
            weatherSeed: extensions.weatherSeed,
            revealed: { red: extensions.revealed ?? [], blue: [] },
          },
        }
      : {}),
  };
}
