import { tacticalEnabled } from './tactics';
import { scenarioForState, type ScenarioDefinition, type VictoryCondition } from './maps';
import { playerOwnedProperties } from './state';
import { BALANCED_RULE_VERSION, isDeployedUnit, otherPlayer, usesDecisionRules, usesReconRules, type GameState, type PlayerId, type Position } from './types';
import { unitCategory, unitCost } from './units';
import { evacuationImpossible } from './evacuation';

export interface ConditionProgress { current: number; target: number; complete: boolean }

const positionKey = ({ x, y }: Position) => `${x},${y}`;

/** Stable key used to persist a hold condition's consecutive-turn progress. */
export function holdConditionKey(condition: Extract<VictoryCondition, { type: 'hold' }>): string {
  return `hold:${condition.positions.map(positionKey).join('|')}:${condition.turns}${condition.requireOwnership ? ':owned' : ''}${condition.groundOnly ? ':ground' : ''}`;
}

function playerHoldsPositions(state: GameState, player: PlayerId, positions: readonly Position[], groundOnly = false): boolean {
  return positions.length > 0 && positions.every(position => state.units.some(unit =>
    unit.owner === player && isDeployedUnit(unit) && unit.position.x === position.x && unit.position.y === position.y
    && (!groundOnly || unitCategory[unit.kind] === 'soft' || unitCategory[unit.kind] === 'armor')));
}

export function getConditionProgress(state: GameState, condition: VictoryCondition, player: PlayerId): ConditionProgress {
  let current: number;
  let target: number;
  switch (condition.type) {
    case 'eliminate': {
      const enemies = state.units.filter(unit => unit.owner === otherPlayer(player) && isDeployedUnit(unit)).length;
      current = enemies === 0 ? 1 : 0;
      target = 1;
      break;
    }
    case 'captureCapital': {
      const scenario = scenarioForState(state);
      if (scenario) {
        const enemy = otherPlayer(player);
        // A known scenario establishes which HQs belong to the opponent. Capturing
        // a neutral capital must not complete this objective, even if it increases
        // the player's total number of capitals.
        const capturedEnemyCapital = scenario.board.terrain.some((row, y) => row.some((initialTile, x) =>
          initialTile.kind === 'capital'
          && initialTile.owner === enemy
          && state.board.terrain[y]?.[x]?.kind === 'capital'
          && state.board.terrain[y]?.[x]?.owner === player));
        current = capturedEnemyCapital ? 1 : 0;
      } else {
        const ownedCapitals = state.board.terrain.flat().filter(tile => tile.kind === 'capital' && tile.owner === player).length;
        const enemyCapitals = state.board.terrain.flat()
          .filter(tile => tile.kind === 'capital' && tile.owner === otherPlayer(player)).length;
        // Legacy saves without a resolvable scenario keep their board-only rule.
        current = enemyCapitals === 0 && ownedCapitals > 0 ? 1 : 0;
      }
      target = 1;
      break;
    }
    case 'hold':
      current = state.objectiveHoldTurns?.[player]?.[holdConditionKey(condition)] ?? 0;
      target = condition.turns;
      break;
    case 'survive':
      current = state.turn;
      target = condition.untilTurn;
      break;
    case 'score':
      current = state.scores?.[player] ?? 0;
      target = condition.target;
      break;
    case 'control':
      current = usesReconRules(state) ? state.controlScores?.[player] ?? 0 : 0;
      target = condition.target;
      break;
    case 'escort':
    case 'withdraw':
      current = (state.evacuatedUnits ?? []).filter(unit => unit.owner === player && condition.unitIds.includes(unit.id)).length;
      target = condition.required;
      break;
  }
  return { current, target, complete: current >= target };
}

export function isVictoryConditionMet(state: GameState, condition: VictoryCondition, player: PlayerId): boolean {
  return getConditionProgress(state, condition, player).complete;
}

export function describeVictoryCondition(condition: VictoryCondition): string {
  switch (condition.type) {
    case 'eliminate': return '敵部隊を全滅させる';
    case 'captureCapital': return '敵司令部を占領する';
    case 'hold': return `指定${condition.requireOwnership ? '拠点を占領し、' : '地点を'}${condition.groundOnly ? '地上部隊で' : ''}${condition.turns}ターン連続で保持する`;
    case 'survive': return `${condition.untilTurn}ターンまで生存する`;
    case 'score': return `スコア${condition.target}を獲得する`;
    case 'control': return `指定拠点の所有でラウンド終了時に加点し、${condition.target}点に到達する`;
    case 'escort': return `護衛対象 ${condition.unitIds.join('・')} のうち${condition.required}部隊を脱出地点へ送り撤退させる（対象不足で敗北）`;
    case 'withdraw': return `指定部隊 ${condition.unitIds.join('・')} のうち${condition.required}部隊を脱出地点から撤退させる（対象不足で敗北）`;
  }
}

/**
 * Counts destroyed deployed units for score and replay summaries. Cargo lost
 * with a transport is intentionally not counted: it was not a board combatant
 * at the time it disappeared.
 */
export function countDestroyedDeployedUnits(previous: GameState, next: GameState): Record<PlayerId, number> {
  const destroyed: Record<PlayerId, number> = { red: 0, blue: 0 };
  const survivors = new Set(next.units.map(unit => unit.id));
  for (const unit of next.evacuatedUnits ?? []) survivors.add(unit.id);
  for (const unit of previous.units) {
    if (isDeployedUnit(unit) && !survivors.has(unit.id)) destroyed[otherPlayer(unit.owner)] += 1;
  }
  return destroyed;
}

/**
 * Records one completed turn for hold objectives. Progress is consecutive: leaving
 * any required tile resets that player's counter. Other players' progress is kept.
 */
export function updateScenarioProgress(state: GameState, scenario: ScenarioDefinition, player: PlayerId): GameState {
  const holdConditions = [...scenario.victoryConditions, ...scenario.defeatConditions]
    .filter((condition): condition is Extract<VictoryCondition, { type: 'hold' }> => condition.type === 'hold');
  if (holdConditions.length === 0) return state;
  const previous = state.objectiveHoldTurns?.[player] ?? {};
  const next = { ...previous };
  const updated = new Set<string>();
  for (const condition of holdConditions) {
    const key = holdConditionKey(condition);
    if (updated.has(key)) continue;
    updated.add(key);
    const owned = !condition.requireOwnership || condition.positions.every(position => state.board.terrain[position.y]?.[position.x]?.owner === player);
    next[key] = owned && playerHoldsPositions(state, player, condition.positions, condition.groundOnly) ? (previous[key] ?? 0) + 1 : 0;
  }
  return { ...state, objectiveHoldTurns: { ...state.objectiveHoldTurns, [player]: next } };
}

/** Adds one point per enemy destroyed and per property newly captured in a command. */
export function updateScenarioScores(previous: GameState, next: GameState): GameState {
  const scores = { red: previous.scores?.red ?? 0, blue: previous.scores?.blue ?? 0 };
  const destroyed = countDestroyedDeployedUnits(previous, next);
  scores.red += destroyed.red;
  scores.blue += destroyed.blue;
  for (let y = 0; y < next.board.height; y += 1) {
    for (let x = 0; x < next.board.width; x += 1) {
      const before = previous.board.terrain[y]?.[x]?.owner;
      const after = next.board.terrain[y]?.[x]?.owner;
      if (after && after !== before) scores[after] += 1;
    }
  }
  return scores.red === (previous.scores?.red ?? 0) && scores.blue === (previous.scores?.blue ?? 0)
    ? next : { ...next, scores };
}

/**
 * Scenarios describe the red player's victory list and the blue player's mirrored
 * defeat list. If both sides meet a condition on the same state, the active player
 * wins, making simultaneous resolution deterministic. Version 4 score races
 * instead resolve after both turns, compare points, and continue equal scores.
 * Legacy turn limits are
 * normalized to blue's survive condition while loading a scenario.
 */
export function evaluateScenario(state: GameState, scenario: ScenarioDefinition, tieBreaker: PlayerId = state.activePlayer, roundComplete = true): PlayerId | undefined {
  if (state.draw) return undefined;
  if (state.winner) return state.winner;
  const redFailed = evacuationImpossible(state, 'red'), blueFailed = evacuationImpossible(state, 'blue');
  if (redFailed || blueFailed) return redFailed && blueFailed ? tieBreaker : redFailed ? 'blue' : 'red';
  if ((state.ruleVersion ?? 0) >= BALANCED_RULE_VERSION) {
    const nonScore = (conditions: readonly VictoryCondition[], player: PlayerId) => conditions.some(condition => condition.type !== 'score' && condition.type !== 'control' && isVictoryConditionMet(state, condition, player));
    const redImmediate = nonScore(scenario.victoryConditions, 'red'), blueImmediate = nonScore(scenario.defeatConditions, 'blue');
    if (redImmediate || blueImmediate) return redImmediate && blueImmediate ? tieBreaker : redImmediate ? 'red' : 'blue';
    if (!roundComplete) return undefined;
    const scored = (conditions: readonly VictoryCondition[], player: PlayerId) => conditions.some(condition => (condition.type === 'score' || condition.type === 'control') && isVictoryConditionMet(state, condition, player));
    const redScored = scored(scenario.victoryConditions, 'red'), blueScored = scored(scenario.defeatConditions, 'blue');
    if (redScored && blueScored) {
      const scores = scenario.victoryConditions.some(condition => condition.type === 'control') ? state.controlScores : state.scores;
      const red = scores?.red ?? 0, blue = scores?.blue ?? 0;
      return red === blue ? undefined : red > blue ? 'red' : 'blue';
    }
    return redScored ? 'red' : blueScored ? 'blue' : undefined;
  }
  const redWon = scenario.victoryConditions.some(condition => isVictoryConditionMet(state, condition, 'red'));
  const blueWon = scenario.defeatConditions.some(condition => isVictoryConditionMet(state, condition, 'blue'));
  if (redWon && blueWon) return tieBreaker;
  if (redWon) return 'red';
  if (blueWon) return 'blue';
  return undefined;
}

/** Applies a selected scenario, or only the event-specific rule supplied for legacy states. */
export function withEvaluatedWinner(
  state: GameState,
  legacyConditions: readonly VictoryCondition[] = [],
  tieBreaker: PlayerId = state.activePlayer,
  roundComplete = false,
): GameState {
  if (state.draw || state.winner) return state;
  const scenario = scenarioForState(state);
  if (tacticalEnabled(state, 'simultaneous')) {
    const immediate = (player: PlayerId) => scenario
      ? (player === 'red' ? scenario.victoryConditions : scenario.defeatConditions).some(c => c.type !== 'score' && c.type !== 'control' && isVictoryConditionMet(state, c, player))
      : !state.units.some(u => u.owner !== player);
    if (immediate('red') && immediate('blue') || evacuationImpossible(state, 'red') && evacuationImpossible(state, 'blue')) return { ...state, winner: undefined, draw: true };
    if (!scenario && (immediate('red') || immediate('blue'))) return { ...state, winner: immediate('red') ? 'red' : 'blue' };
  }
  const winner = scenario
    ? evaluateScenario(state, scenario, tieBreaker, roundComplete)
    : legacyConditions.some(condition => isVictoryConditionMet(state, condition, state.activePlayer))
      ? state.activePlayer : state.winner;
  return winner === state.winner ? state : { ...state, winner };
}

/** Historical decision timing retained for legacy definitions and rule-version-3 matches. */
export const DECISION_ROUND = 40;

/** Scenarios decided only by elimination or capital capture have no built-in end, so they get a decision. */
export function isDecisionScenario(scenario: ScenarioDefinition): boolean {
  return [...scenario.victoryConditions, ...scenario.defeatConditions]
    .every(condition => condition.type === 'eliminate' || condition.type === 'captureCapital');
}

/** The decision round for this match, or undefined when no decision victory applies. */
export function decisionRound<T extends Pick<GameState, 'ruleVersion' | 'scenarioId' | 'scenarioSnapshot'>>(state: T, scenario: ScenarioDefinition | undefined = scenarioForState(state)): number | undefined {
  if (!usesDecisionRules(state) || !scenario || !isDecisionScenario(scenario)) return undefined;
  return (state.ruleVersion ?? 0) >= BALANCED_RULE_VERSION ? scenario.decisionRound ?? DECISION_ROUND : DECISION_ROUND;
}

export interface DecisionStanding {
  properties: number;
  /** Sum of unit price × HP (integer; divide by 100 for funds), including embarked cargo. */
  unitValue: number;
}

export function decisionStanding(state: GameState, player: PlayerId): DecisionStanding {
  return {
    properties: playerOwnedProperties(state, player).length,
    unitValue: state.units.filter(unit => unit.owner === player).reduce((total, unit) => total + unitCost(unit.kind, state.ruleVersion) * unit.hp, 0),
  };
}

/**
 * Decision victory: more owned properties wins; equal properties fall back to
 * unit value. A complete tie decides nothing, so the next round-end decides
 * again (sudden death).
 */
export function decisionWinner(state: GameState): PlayerId | undefined {
  const red = decisionStanding(state, 'red');
  const blue = decisionStanding(state, 'blue');
  if (red.properties !== blue.properties) return red.properties > blue.properties ? 'red' : 'blue';
  if (red.unitValue !== blue.unitValue) return red.unitValue > blue.unitValue ? 'red' : 'blue';
  return undefined;
}

export type VictoryReason = VictoryCondition['type'] | 'decision' | 'objectiveLost';

/**
 * Why the match ended. Scenario conditions take precedence, matching how the
 * engine evaluates them before any decision. 'decision' is reported only for a
 * rule-version-3 decision scenario past the decision round; anything else that
 * cannot be explained (e.g. a legacy state without a scenario) is undefined.
 */
export function victoryReason(state: GameState, scenario: ScenarioDefinition | undefined = scenarioForState(state)): VictoryReason | undefined {
  if (!state.winner || !scenario) return undefined;
  if (evacuationImpossible(state, otherPlayer(state.winner))) return 'objectiveLost';
  const conditions = state.winner === 'red' ? scenario.victoryConditions : scenario.defeatConditions;
  const met = conditions.find(condition => isVictoryConditionMet(state, condition, state.winner!));
  if (met) return met.type;
  const round = decisionRound(state, scenario);
  return round !== undefined && state.turn > round ? 'decision' : undefined;
}
