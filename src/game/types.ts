import type { unitDefinitions } from './units';
import type { LogisticsOrder } from './logisticsOrders';
import type { ScenarioData } from './maps';
import type { TacticalState } from './tactics';

export type PlayerId = 'red' | 'blue';
export type UnitKind = keyof typeof unitDefinitions;
export const terrainKinds = ['plain', 'forest', 'road', 'mountain', 'swamp', 'sea', 'beach', 'city', 'factory', 'airport', 'port', 'capital', 'supplyDepot'] as const;
export type TerrainKind = (typeof terrainKinds)[number];
export const terrainKindSet: ReadonlySet<string> = new Set(terrainKinds);

export interface Position { x: number; y: number }

export interface Terrain {
  kind: TerrainKind;
  owner?: PlayerId;
  capturePoints?: number;
}

export interface Unit {
  logistics?: LogisticsOrder;
  callsign?: string;
  id: string;
  kind: UnitKind;
  owner: PlayerId;
  /** Present only while this unit is deployed on the board. */
  position?: Position;
  /** ID of the transport carrying this unit. Embarked units have no position. */
  embarkedIn?: string;
  hp: number;
  fuel?: number;
  /** Remaining rounds, an integer from 0 to this kind's ammo capacity; absent means full. */
  ammo?: number;
  /** Secondary weapon rounds in rule v5; absent means a full secondary magazine. */
  secondaryAmmo?: number;
  /** Rule v10 APC supplies. Absent means a full initial load. */
  supplyStock?: number;
  hasMoved: boolean;
  hasActed: boolean;
  /** One adjacent movement after a successful ground deployment in trial rules. */
  deploymentStep?: boolean;
  /** Combat experience (0-10). Present only in modern-rule games; absent means 0. */
  experience?: number;
  /** v13: one reserved direct shot; cleared by firing or the next own turn. */
  ambush?: 0 | 1;
  submerged?: boolean;
  diveTurns?: number;
}

export type DeployedUnit = Unit & { position: Position; embarkedIn?: undefined };

export function isDeployedUnit(unit: Unit): unit is DeployedUnit {
  return unit.position !== undefined && unit.embarkedIn === undefined;
}

export interface Board {
  width: number;
  height: number;
  terrain: Terrain[][];
}

export interface PlayerState { gold: number; income: number }

export const transportTrials = ['coastal-beaches-v1', 'helicopter-slots-v1', 'carrier-repair-v1', 'cargo-damage-v1'] as const;
export type TransportTrial = (typeof transportTrials)[number];

export interface GameState {
  transportTrial?: TransportTrial;
  repairReserve?: Partial<Record<PlayerId, number>>;
  board: Board;
  /** Rule v8: ground cover, distinct from the original terrain. */
  fortifications?: { position: Position; owner: PlayerId }[];
  /** Rule v9: public, permanent crossings over the original sea terrain. */
  bridges?: { position: Position; owner: PlayerId }[];
  units: Unit[];
  /** Units that reached an authored exit in rule v6; kept for results and veterans. */
  evacuatedUnits?: Unit[];
  players: Record<PlayerId, PlayerState>;
  activePlayer: PlayerId;
  /** Completed full rounds, starting at 1 and advancing when blue hands play back to red. */
  turn: number;
  winner?: PlayerId;
  /** A real terminal draw, distinct from a simulation round limit. */
  draw?: true;
  tactics?: TacticalState;
  /** Optional for backwards-compatible save/replay loading. */
  scenarioId?: string;
  /** Immutable definition recorded at match creation (save/replay schema v4). */
  scenarioSnapshot?: ScenarioData;
  /** Scenario-defined score; absent values are treated as zero. */
  scores?: Partial<Record<PlayerId, number>>;
  /** Rule v7: points from ownership of the public control objectives. */
  controlScores?: Partial<Record<PlayerId, number>>;
  /** Rule v7: remaining army scans and the current player's temporary scan centers. */
  recon?: { remaining: Record<PlayerId, number>; centers: Position[] };
  /** Consecutive completed turns for each hold-condition key. */
  objectiveHoldTurns?: Partial<Record<PlayerId, Record<string, number>>>;
  /** State for the deterministic LCG consumed by commands that resolve random outcomes. */
  rngSeed: number;
  nextUnitId: number;
  /**
   * Rule set this match is played with. Absent means the classic rules that
   * saves and replays written before Phase 9 were recorded with; 2 is the
   * Phase 9 modern rules; 3 adds the unit limit and decision victory (#119);
   * 4 makes opening fuel upkeep equal, resolves score races after both turns,
   * and caps each army at 64 units; 5 adds a secondary weapon with independent
   * damage, range and ammunition; 6 adds escort/withdrawal objectives and evacuation.
   */
  ruleVersion?: RuleVersion;
}

/** Phase 9 rules: supply vehicles, paid repairs at compatible facilities, experience, and new units. */
export const MODERN_RULE_VERSION = 2 as const;
/** #119 rules: modern rules plus a per-side unit limit and a decision victory. */
export const DECISION_RULE_VERSION = 3 as const;
/** Equal opening fuel, round-end score races, and a force cap for large interactive boards. */
export const BALANCED_RULE_VERSION = 4 as const;
/** Up to two weapons with independent damage, range and magazines. */
export const DUAL_WEAPON_RULE_VERSION = 5 as const;
/** Escort/withdrawal objectives, explicit evacuation and coordinated CPU operations. */
export const OPERATIONS_RULE_VERSION = 6 as const;
/** Rule version assigned to newly started scenario matches. */
export const RECON_CONTROL_RULE_VERSION = 7 as const;
export const FRONTLINE_RULE_VERSION = 8 as const;
export const BRIDGE_RULE_VERSION = 9 as const;
export const FINITE_SUPPLY_RULE_VERSION = 10 as const;
export const AIRLIFT_RULE_VERSION = 11 as const;
/** v1.1.0: bridge demolition and strategy expansion. */
export const STRATEGY_RULE_VERSION = 12 as const;
export const TACTICAL_RULE_VERSION = 13 as const;
export const LOGISTICS_RULE_VERSION = 14 as const;
export const SEA_AIR_RULE_VERSION = 15 as const;
export const SEA_AIR_UNLIMITED_RULE_VERSION = 16 as const;
/** Free play retains the sea/air rules with a 32-unit ceiling per army. */
export const FREE_PLAY_RULE_VERSION = 17 as const;
export const FREE_PLAY_UNLIMITED_RULE_VERSION = 18 as const;
export const DEPLOYMENT_TRIAL_RULE_VERSION = 19 as const;
export const FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION = 20 as const;
export const FREE_PLAY_UNLIMITED_DEPLOYMENT_TRIAL_RULE_VERSION = 21 as const;
export const NEW_MATCH_UNIT_CEILING = 32;
/** Standard/campaign/daily baseline; v13 is selected explicitly for new standalone play. */
export const CURRENT_RULE_VERSION = STRATEGY_RULE_VERSION;
export const usesFiniteSupplyRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= FINITE_SUPPLY_RULE_VERSION
  && state.ruleVersion !== SEA_AIR_UNLIMITED_RULE_VERSION && state.ruleVersion !== FREE_PLAY_UNLIMITED_RULE_VERSION && state.ruleVersion !== FREE_PLAY_UNLIMITED_DEPLOYMENT_TRIAL_RULE_VERSION;
export const usesFreePlayUnitLimit = (state: Pick<GameState, 'ruleVersion'>): boolean => state.ruleVersion === FREE_PLAY_RULE_VERSION || state.ruleVersion === FREE_PLAY_UNLIMITED_RULE_VERSION || (state.ruleVersion ?? 0) >= FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION;
export const usesSeaAirRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= SEA_AIR_RULE_VERSION;
export const usesBridgeRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= BRIDGE_RULE_VERSION;
export const usesFrontlineRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= FRONTLINE_RULE_VERSION;
export const ruleVersions = [MODERN_RULE_VERSION, DECISION_RULE_VERSION, BALANCED_RULE_VERSION, DUAL_WEAPON_RULE_VERSION, OPERATIONS_RULE_VERSION, RECON_CONTROL_RULE_VERSION, FRONTLINE_RULE_VERSION, BRIDGE_RULE_VERSION, FINITE_SUPPLY_RULE_VERSION, AIRLIFT_RULE_VERSION, STRATEGY_RULE_VERSION, TACTICAL_RULE_VERSION, LOGISTICS_RULE_VERSION, SEA_AIR_RULE_VERSION, SEA_AIR_UNLIMITED_RULE_VERSION, FREE_PLAY_RULE_VERSION, FREE_PLAY_UNLIMITED_RULE_VERSION, DEPLOYMENT_TRIAL_RULE_VERSION, FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION, FREE_PLAY_UNLIMITED_DEPLOYMENT_TRIAL_RULE_VERSION] as const;
export type RuleVersion = (typeof ruleVersions)[number];
export const isGameOver = (state: Pick<GameState, 'winner' | 'draw'>): boolean => state.winner !== undefined || state.draw === true;
export const usesReconRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= RECON_CONTROL_RULE_VERSION;
export const usesOperationsRules = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= OPERATIONS_RULE_VERSION;
export const usesDualWeapons = (state: Pick<GameState, 'ruleVersion'>): boolean => (state.ruleVersion ?? 0) >= DUAL_WEAPON_RULE_VERSION;

/** Modern features (supply vehicles, repairs, experience, new units) apply from rule version 2 on. */
export const usesModernRules = (state: Pick<GameState, 'ruleVersion'>): boolean => state.ruleVersion !== undefined;
/** The unit limit and decision victory apply from rule version 3 on. */
export const usesDecisionRules = (state: Pick<GameState, 'ruleVersion'>): boolean => state.ruleVersion !== undefined && state.ruleVersion >= DECISION_RULE_VERSION;

export type GameResult<T = GameState> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export const otherPlayer = (player: PlayerId): PlayerId => player === 'red' ? 'blue' : 'red';
