import { northCorridorChapters, northCorridorSeaAirConvoy } from './northCorridorMaps';
import { reviseClassicMaps, themeClassicMaps } from './revisedClassicMaps';
import { initialTactics, validTacticalOptions, type TacticalOptions } from './tactics';
import { firstAsymmetricWideFrontData, legacyWideFrontData, wideOperationData } from './wideOperations';
import { validCallsign } from './veteranIdentity';
import { defaultProductionRule, isPropertyTerrainKind, productionRuleSet, type ProductionRule } from './facilities';
import { MAX_EXPERIENCE } from './experience';
import { hasSafeJsonStructure, parseBoundedJson } from './jsonBoundary';
import { seaAirTraining, trainingData } from './training';
import { learningOperationData } from './learningOperations';
import { highlandCrossingData } from './highlandCrossing';
import { asymmetricDuelData } from './asymmetricDuels';
import { peninsulaNeckData } from './peninsulaNeck';
import { expandedScenarioData } from './expandedMaps';
import { specialOperationData } from './specialOperations';
import { standaloneOperationData } from './standaloneOperations';
import { crossingOperationData } from './crossingOperations';
import { frontlineOperationData } from './frontlineOperations';
import { controlOperationData } from './controlOperations';
import { legacyThemedOperationData, reviseThemedOperations } from './themedOperations';
import { createBoard, createGameState, incomePropertyCount } from './state';
import { unitKindSet, unitStats } from './units';
import { SEA_AIR_RULE_VERSION, TACTICAL_RULE_VERSION, STRATEGY_RULE_VERSION, terrainKindSet, type Board, type GameResult, type GameState, type PlayerId, type Position, type TerrainKind, type UnitKind } from './types';

export interface InitialUnit { callsign?: string; kind: UnitKind; owner: PlayerId; x: number; y: number; experience?: number }
export const scenarioThemes = ['temperate', 'desert', 'snow', 'urban', 'coastal'] as const;
export type ScenarioTheme = (typeof scenarioThemes)[number];
export const scenarioThemeSet: ReadonlySet<string> = new Set(scenarioThemes);
export interface MapDefinition { tacticalOptions?: TacticalOptions; id: string; name: string; board: Board; startingGold: number; firstPlayerBonus?: number; secondPlayerBonus?: number; initialUnits: readonly InitialUnit[]; theme: ScenarioTheme }
export type VictoryCondition =
  | { type: 'eliminate' }
  | { type: 'captureCapital' }
  | { type: 'hold'; positions: Position[]; turns: number; requireOwnership?: boolean; groundOnly?: boolean }
  | { type: 'survive'; untilTurn: number }
  | { type: 'score'; target: number }
  | { type: 'control'; positions: Position[]; target: number }
  | { type: 'escort' | 'withdraw'; unitIds: string[]; positions: Position[]; required: number };
export type EvacuationCondition = Extract<VictoryCondition, { type: 'escort' | 'withdraw' }>;
export const isEvacuationCondition = (condition: VictoryCondition): condition is EvacuationCondition => condition.type === 'escort' || condition.type === 'withdraw';
export interface ScenarioDefinition extends MapDefinition {
  briefing: string;
  victoryConditions: VictoryCondition[];
  defeatConditions: VictoryCondition[];
  turnLimit?: number;
  /** Optional round-end decision timing; omission retains the historical 40-round rule. */
  decisionRound?: number;
  /** Optional deterministic combat seed, frozen in the scenario snapshot. */
  battleSeed?: number;
  /** Rules explicitly recorded by new scenario JSON; old JSON uses factory-air compatibility. */
  productionRules: ProductionRule;
}

/** JSON-compatible source shape used for built-in and future imported scenarios. */
export interface ScenarioData {
  tacticalOptions?: TacticalOptions;
  id: string;
  name: string;
  briefing: string;
  startingGold: number;
  /** One-off campaign logistics grant, recorded in the immutable match snapshot. */
  firstPlayerBonus?: number;
  /** One-off opening compensation; omission preserves historical opening funds. */
  secondPlayerBonus?: number;
  board: { width: number; height: number; fill?: TerrainKind; cells: readonly (readonly [number, number, TerrainKind, PlayerId?])[] };
  initialUnits: readonly InitialUnit[];
  victoryConditions: readonly VictoryCondition[];
  defeatConditions: readonly VictoryCondition[];
  turnLimit?: number;
  /** Recorded in new match snapshots so later timing changes cannot alter existing matches. */
  decisionRound?: number;
  /** Optional deterministic combat seed, frozen in the scenario snapshot. */
  battleSeed?: number;
  theme?: ScenarioTheme;
  /** Optional for old custom JSON. Omission intentionally selects legacy factory air production. */
  productionRules?: ProductionRule;
}

export interface ScenarioCatalog {
  scenarios: readonly ScenarioDefinition[];
  /** Set only when the requested source was rejected and the supplied fallback was used. */
  error?: string;
}

export interface ScenarioLoadOptions { defaultProductionRule?: ProductionRule }

export interface ScenarioStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}
export const CUSTOM_SCENARIOS_KEY = 'ministr.scenarios.custom';
export const CUSTOM_SCENARIOS_SCHEMA_VERSION = 1 as const;
export const MAX_CUSTOM_SCENARIO_BYTES = 1_000_000;
export const MAX_CUSTOM_SCENARIOS = 32;
export const MAX_CUSTOM_CATALOG_CELLS = 1_048_576;
export const MAX_CUSTOM_CATALOG_UNITS = 8_192;

const playerIds = new Set<PlayerId>(['red', 'blue']);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isPositiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const isNonNegativeInteger = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isPosition = (value: unknown): value is Position => isRecord(value) && Number.isSafeInteger(value.x) && Number.isSafeInteger(value.y);
const scenarioIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

const cloneJson = (value: unknown): GameResult<unknown> => {
  try { return { ok: true, value: JSON.parse(JSON.stringify(value)) }; }
  catch { return { ok: false, error: 'シナリオ定義はJSON互換である必要があります。' }; }
};

function parseVictoryCondition(value: unknown, width: number, height: number): VictoryCondition | undefined {
  if (!isRecord(value) || typeof value.type !== 'string') return undefined;
  if (value.type === 'eliminate' || value.type === 'captureCapital') return { type: value.type };
  if (value.type === 'control') {
    if (!isPositiveInteger(value.target) || value.target > 100_000) return undefined;
    const hold = parseVictoryCondition({ type: 'hold', positions: value.positions, turns: 1 }, width, height);
    return hold?.type === 'hold' ? { type: 'control', positions: hold.positions, target: value.target } : undefined;
  }
  if (value.type === 'escort' || value.type === 'withdraw') {
    if (!Array.isArray(value.unitIds) || value.unitIds.length === 0 || value.unitIds.length > 64
      || !value.unitIds.every(id => typeof id === 'string' && /^[rb][1-9][0-9]{0,3}$/.test(id))
      || new Set(value.unitIds).size !== value.unitIds.length
      || !isPositiveInteger(value.required) || value.required > value.unitIds.length) return undefined;
    const exits = parseVictoryCondition({ type: 'hold', positions: value.positions, turns: 1 }, width, height);
    return exits?.type === 'hold' ? { type: value.type, unitIds: [...value.unitIds] as string[], positions: exits.positions, required: value.required } : undefined;
  }
  if (value.type === 'hold') {
    if (!Array.isArray(value.positions) || value.positions.length === 0 || value.positions.length > width * height || !isPositiveInteger(value.turns)) return undefined;
    if (value.requireOwnership !== undefined && typeof value.requireOwnership !== 'boolean') return undefined;
    if (value.groundOnly !== undefined && typeof value.groundOnly !== 'boolean') return undefined;
    const positions: Position[] = [];
    const seen = new Set<string>();
    for (const position of value.positions) {
      if (!isPosition(position) || position.x < 0 || position.y < 0 || position.x >= width || position.y >= height) return undefined;
      const key = `${position.x},${position.y}`;
      if (seen.has(key)) return undefined;
      seen.add(key);
      positions.push({ x: position.x, y: position.y });
    }
    return { type: 'hold', positions, turns: value.turns,
      ...(value.requireOwnership === undefined ? {} : { requireOwnership: value.requireOwnership }),
      ...(value.groundOnly === undefined ? {} : { groundOnly: value.groundOnly }) };
  }
  if (value.type === 'survive' && isPositiveInteger(value.untilTurn)) return { type: 'survive', untilTurn: value.untilTurn };
  if (value.type === 'score' && isPositiveInteger(value.target)) return { type: 'score', target: value.target };
  return undefined;
}

function parseScenario(value: unknown, ids: Set<string>, options: ScenarioLoadOptions = {}): GameResult<ScenarioDefinition> {
  if (!isRecord(value)) return { ok: false, error: '各シナリオはオブジェクトである必要があります。' };
  if (typeof value.id !== 'string' || !scenarioIdPattern.test(value.id)) return { ok: false, error: 'シナリオIDは英数字、ハイフン、アンダースコアを1〜64文字で指定してください。' };
  if (ids.has(value.id)) return { ok: false, error: 'シナリオIDが重複しています。' };
  if (typeof value.name !== 'string' || value.name.trim() === '' || typeof value.briefing !== 'string') return { ok: false, error: `シナリオ「${value.id}」の表示文が不正です。` };
  if (value.tacticalOptions !== undefined && !validTacticalOptions(value.tacticalOptions)) return { ok: false, error: 'Invalid tactical options' };
  const startingGold = value.startingGold;
  if (!isNonNegativeInteger(startingGold)) return { ok: false, error: `シナリオ「${value.id}」の開始資金が不正です。` };
  const firstPlayerBonus = value.firstPlayerBonus;
  if (firstPlayerBonus !== undefined && (!isNonNegativeInteger(firstPlayerBonus) || firstPlayerBonus > 1_000_000)) return { ok: false, error: `シナリオ「${value.id}」の出撃支援が不正です。` };
  const secondPlayerBonus = value.secondPlayerBonus;
  if (secondPlayerBonus !== undefined && (!isNonNegativeInteger(secondPlayerBonus) || secondPlayerBonus > 1_000_000)) return { ok: false, error: `シナリオ「${value.id}」の後攻補償が不正です。` };
  const theme = value.theme === undefined ? 'temperate' : value.theme;
  if (typeof theme !== 'string' || !scenarioThemeSet.has(theme)) return { ok: false, error: `シナリオ「${value.id}」のテーマが不正です。` };
  // Existing custom scenario JSON predates the airport terrain and has no
  // rule marker. Keep its established factory-air behavior until it is saved
  // again with an explicit production rule.
  const productionRules = value.productionRules === undefined ? options.defaultProductionRule ?? 'legacy-factory-air' : value.productionRules;
  if (typeof productionRules !== 'string' || !productionRuleSet.has(productionRules)) return { ok: false, error: `シナリオ「${value.id}」の生産ルールが不正です。` };
  if (!isRecord(value.board) || !isPositiveInteger(value.board.width) || !isPositiveInteger(value.board.height)
    || value.board.width > 256 || value.board.height > 256 || !Array.isArray(value.board.cells)) return { ok: false, error: `シナリオ「${value.id}」の盤面が不正です。` };
  const width = value.board.width;
  const height = value.board.height;
  const fill = value.board.fill === undefined ? 'plain' : value.board.fill;
  if (typeof fill !== 'string' || !terrainKindSet.has(fill)) return { ok: false, error: `シナリオ「${value.id}」の既定地形が不正です。` };
  if (value.board.cells.length > width * height) return { ok: false, error: `シナリオ「${value.id}」の地形セルが多すぎます。` };
  const board = createBoard(width, height, { kind: fill as TerrainKind });
  const occupiedCells = new Set<string>();
  for (const cell of value.board.cells) {
    if (!Array.isArray(cell) || (cell.length !== 3 && cell.length !== 4)) return { ok: false, error: `シナリオ「${value.id}」の地形セルが不正です。` };
    const [x, y, terrain, rawOwner] = cell;
    // Owner-less cells round-trip through JSON (e.g. re-importing an exported
    // scenario) as `null`, since JSON.stringify turns an `undefined` array
    // element into `null` rather than omitting it. Treat the two the same.
    const owner = rawOwner === null ? undefined : rawOwner;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= width || y >= height
      || typeof terrain !== 'string' || !terrainKindSet.has(terrain)
      || (owner !== undefined && (typeof owner !== 'string' || !playerIds.has(owner as PlayerId)))) return { ok: false, error: `シナリオ「${value.id}」の地形セルが不正です。` };
    const key = `${x},${y}`;
    if (occupiedCells.has(key)) return { ok: false, error: `シナリオ「${value.id}」に重複した地形セルがあります。` };
    occupiedCells.add(key);
    board.terrain[Number(y)]![Number(x)] = { kind: terrain as TerrainKind, owner: owner as PlayerId | undefined, capturePoints: isPropertyTerrainKind(terrain as TerrainKind) ? 20 : undefined };
  }
  if (!Array.isArray(value.initialUnits) || value.initialUnits.length > width * height) return { ok: false, error: `シナリオ「${value.id}」の初期ユニットが不正です。` };
  const initialUnits: InitialUnit[] = [];
  const unitPositions = new Set<string>();
  const unitCallsigns = new Set<string>();
  for (const unit of value.initialUnits) {
    if (!isRecord(unit)) return { ok: false, error: `シナリオ「${value.id}」の初期ユニットが不正です。` };
    const x = unit.x;
    const y = unit.y;
    if (typeof unit.kind !== 'string' || !unitKindSet.has(unit.kind)
      || typeof unit.owner !== 'string' || !playerIds.has(unit.owner as PlayerId)
      || !isNonNegativeInteger(x) || !isNonNegativeInteger(y) || x >= width || y >= height
      || (unit.callsign !== undefined && !validCallsign(unit.callsign))
      || (unit.experience !== undefined && (!isNonNegativeInteger(unit.experience) || unit.experience > MAX_EXPERIENCE))) return { ok: false, error: `シナリオ「${value.id}」の初期ユニットが不正です。` };
    if (unit.callsign !== undefined) {
      const nameKey = `${unit.owner}:${unit.callsign}`;
      if (unitCallsigns.has(nameKey)) return { ok: false, error: '部隊名が重複しています。' };
      unitCallsigns.add(nameKey);
    }
    if (unit.kind === 'submarine' && !(value.tacticalOptions as TacticalOptions | undefined)?.submarines) return { ok: false, error: 'Submarines require tactical rules' };
    const key = `${x},${y}`;
    if (unitPositions.has(key)) return { ok: false, error: `シナリオ「${value.id}」に重複した初期ユニットがあります。` };
    unitPositions.add(key);
    initialUnits.push({ kind: unit.kind as UnitKind, owner: unit.owner as PlayerId, x, y,
      ...(unit.callsign === undefined ? {} : { callsign: unit.callsign as string }),
      ...(unit.experience === undefined ? {} : { experience: unit.experience as number }) });
  }
  const parseConditions = (conditions: unknown, label: string, player: PlayerId): GameResult<VictoryCondition[]> => {
    if (!Array.isArray(conditions) || conditions.length === 0 || conditions.length > 32) return { ok: false, error: `シナリオ「${value.id}」の${label}が不正です。` };
    const parsed = conditions.map(condition => parseVictoryCondition(condition, width, height));
    const own = initialUnits.filter(unit => unit.owner === player);
    if (parsed.some(condition => condition && isEvacuationCondition(condition) && condition.unitIds.some(id =>
      !own.some((_, index) => id === `${player[0]}${index + 1}`))))
      return { ok: false, error: `シナリオ「${value.id}」の脱出対象は自軍の初期部隊IDで指定してください。` };
    if (parsed.some(condition => (condition?.type === 'control' || condition?.type === 'hold' && condition.requireOwnership)
      && condition.positions.some(position => !isPropertyTerrainKind(board.terrain[position.y]![position.x]!.kind))))
      return { ok: false, error: `シナリオ「${value.id}」の占領保持目標には拠点を指定してください。` };
    return parsed.every((condition): condition is VictoryCondition => condition !== undefined)
      ? { ok: true, value: parsed }
      : { ok: false, error: `シナリオ「${value.id}」の${label}が不正です。` };
  };
  const victoryConditions = parseConditions(value.victoryConditions, '勝利条件', 'red');
  if (!victoryConditions.ok) return victoryConditions;
  const defeatConditions = parseConditions(value.defeatConditions, '敗北条件', 'blue');
  if (!defeatConditions.ok) return defeatConditions;
  const controls = [...victoryConditions.value, ...defeatConditions.value].filter(condition => condition.type === 'control');
  if (controls.length) {
    const key = (condition: Extract<VictoryCondition, { type: 'control' }>) => `${condition.target}:${condition.positions.map(p => `${p.x},${p.y}`).sort().join('|')}`;
    if (controls.length !== 2 || !victoryConditions.value.some(condition => condition.type === 'control') || !defeatConditions.value.some(condition => condition.type === 'control')
      || key(controls[0]!) !== key(controls[1]!) || [...victoryConditions.value, ...defeatConditions.value].some(condition => condition.type === 'score'))
      return { ok: false, error: '拠点支配戦には両軍共通の拠点・目標点を1組指定し、従来スコアと分けてください。' };
  }
  const turnLimit = value.turnLimit;
  // turnLimit is retained as a UI-friendly shorthand for legacy data. Its
  // gameplay effect is normalized into blue's ordinary survive condition so
  // all results are resolved through the same condition evaluator.
  if (turnLimit !== undefined && (!isPositiveInteger(turnLimit) || turnLimit >= Number.MAX_SAFE_INTEGER))
    return { ok: false, error: `シナリオ「${value.id}」のターン制限が不正です。` };
  const battleSeed = value.battleSeed;
  if (battleSeed !== undefined && (!Number.isSafeInteger(battleSeed) || (battleSeed as number) < 0 || (battleSeed as number) > 0xffff_ffff)) return { ok: false, error: '戦闘seedが不正です。' };
  const decisionRound = value.decisionRound;
  if (decisionRound !== undefined && (!isPositiveInteger(decisionRound) || decisionRound >= Number.MAX_SAFE_INTEGER))
    return { ok: false, error: `シナリオ「${value.id}」の判定ラウンドが不正です。` };
  const normalizedDefeatConditions = turnLimit === undefined
    ? defeatConditions.value
    // The numbered limit remains playable. The survival condition completes
    // only after the next round begins, matching the legacy > turnLimit rule.
    : [...defeatConditions.value, { type: 'survive' as const, untilTurn: turnLimit + 1 }];
  ids.add(value.id);
  return { ok: true, value: { id: value.id, name: value.name, briefing: value.briefing, startingGold, ...(value.tacticalOptions === undefined ? {} : { tacticalOptions: value.tacticalOptions as TacticalOptions }), firstPlayerBonus: firstPlayerBonus as number | undefined, secondPlayerBonus: secondPlayerBonus as number | undefined, board, initialUnits, victoryConditions: victoryConditions.value, defeatConditions: normalizedDefeatConditions, turnLimit,
    ...(decisionRound === undefined ? {} : { decisionRound: decisionRound as number }), ...(battleSeed === undefined ? {} : { battleSeed: battleSeed as number }), theme: theme as ScenarioTheme, productionRules: productionRules as ProductionRule } };
}

/** Converts JSON-compatible scenario data into safe board state. No validation is repeated on lookup. */
export function loadScenarioDefinitions(source: unknown, options: ScenarioLoadOptions = {}): GameResult<readonly ScenarioDefinition[]> {
  if (!hasSafeJsonStructure(source)) return { ok: false, error: 'シナリオ定義が複雑すぎます。' };
  const cloned = cloneJson(source);
  if (!cloned.ok) return cloned;
  if (!Array.isArray(cloned.value) || cloned.value.length === 0) return { ok: false, error: 'シナリオ定義は空でない配列である必要があります。' };
  const scenarios: ScenarioDefinition[] = [];
  const ids = new Set<string>();
  for (const value of cloned.value) {
    const scenario = parseScenario(value, ids, options);
    if (!scenario.ok) return scenario;
    scenarios.push(scenario.value);
  }
  return { ok: true, value: scenarios };
}

/** Returns a safe catalog; invalid source never reaches the game and uses the caller's fallback. */
export function createScenarioCatalog(source: unknown, fallback: readonly ScenarioDefinition[], options: ScenarioLoadOptions = {}): ScenarioCatalog {
  const loaded = loadScenarioDefinitions(source, options);
  return loaded.ok ? { scenarios: loaded.value } : { scenarios: fallback, error: loaded.error };
}

const standardVictory = [{ type: 'eliminate' }, { type: 'captureCapital' }] as const;

const rawBuiltInScenarioData = [
  {
    id: 'skirmish', name: '緑の国境', theme: 'temperate', startingGold: 6000,
    briefing: '国境地帯を制圧せよ。敵部隊の全滅、または敵司令部の占領で勝利となる。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 10, height: 8, cells: [[0, 0, 'capital', 'red'], [1, 0, 'factory', 'red'], [3, 0, 'airport', 'red'], [9, 7, 'capital', 'blue'], [8, 7, 'factory', 'blue'], [6, 7, 'airport', 'blue'], [4, 3, 'city'], [5, 4, 'city'], [4, 4, 'mountain'], [5, 3, 'mountain'], [2, 2, 'forest'], [7, 5, 'forest'], [0, 2, 'factory', 'red'], [2, 0, 'city', 'red'], [9, 5, 'factory', 'blue'], [7, 7, 'city', 'blue'], [7, 1, 'factory'], [2, 6, 'factory']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 1 }, { kind: 'tank', owner: 'red', x: 1, y: 1 }, { kind: 'recon', owner: 'red', x: 2, y: 1 }, { kind: 'infantry', owner: 'blue', x: 9, y: 6 }, { kind: 'tank', owner: 'blue', x: 8, y: 6 }, { kind: 'recon', owner: 'blue', x: 7, y: 6 }],
  },
  {
    id: 'islands', name: '群島補給線', theme: 'coastal', startingGold: 9000, briefing: '群島の補給線を確保し、敵の戦力か司令部を無力化せよ。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 12, height: 8, fill: 'sea', cells: [[0, 0, 'airport', 'red'], [1, 0, 'plain'], [2, 0, 'factory', 'red'], [0, 1, 'capital', 'red'], [1, 1, 'factory', 'red'], [2, 1, 'port', 'red'], [0, 2, 'plain'], [1, 2, 'plain'], [2, 2, 'plain'], [9, 5, 'plain'], [10, 5, 'plain'], [11, 5, 'plain'], [9, 6, 'port', 'blue'], [10, 6, 'factory', 'blue'], [11, 6, 'capital', 'blue'], [9, 7, 'factory', 'blue'], [10, 7, 'plain'], [11, 7, 'airport', 'blue'], [4, 3, 'factory'], [5, 3, 'city'], [6, 4, 'city'], [7, 4, 'factory'], [4, 2, 'plain'], [5, 2, 'port'], [7, 5, 'plain'], [6, 5, 'port']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 2 }, { kind: 'fighter', owner: 'red', x: 1, y: 0 }, { kind: 'destroyer', owner: 'red', x: 3, y: 2 }, { kind: 'infantry', owner: 'blue', x: 11, y: 5 }, { kind: 'fighter', owner: 'blue', x: 10, y: 7 }, { kind: 'destroyer', owner: 'blue', x: 8, y: 5 }],
  },
  {
    id: 'landing', name: '海峡上陸作戦', theme: 'coastal', startingGold: 0, turnLimit: 18, briefing: '海峡の向こうにある敵司令部を占領せよ。歩兵は輸送艦に乗船してから航行し、敵島の海岸へ上陸する必要がある。敵司令部を占領すれば勝利、自軍司令部を占領されれば敗北となる。', victoryConditions: [{ type: 'captureCapital' }], defeatConditions: [{ type: 'captureCapital' }],
    board: { width: 10, height: 6, fill: 'sea', cells: [[0, 0, 'plain'], [1, 0, 'plain'], [2, 0, 'plain'], [0, 1, 'capital', 'red'], [1, 1, 'plain'], [2, 1, 'plain'], [0, 2, 'plain'], [1, 2, 'plain'], [2, 2, 'plain'], [0, 3, 'plain'], [1, 3, 'port', 'red'], [2, 3, 'airport', 'red'], [0, 4, 'factory', 'red'], [1, 4, 'plain'], [2, 4, 'plain'], [0, 5, 'plain'], [1, 5, 'plain'], [2, 5, 'plain'], [7, 0, 'plain'], [8, 0, 'plain'], [9, 0, 'plain'], [7, 1, 'plain'], [8, 1, 'plain'], [9, 1, 'factory', 'blue'], [7, 2, 'airport', 'blue'], [8, 2, 'port', 'blue'], [9, 2, 'plain'], [7, 3, 'plain'], [8, 3, 'plain'], [9, 3, 'plain'], [7, 4, 'plain'], [8, 4, 'plain'], [9, 4, 'capital', 'blue'], [7, 5, 'plain'], [8, 5, 'plain'], [9, 5, 'plain'], [4, 2, 'port'], [5, 3, 'port']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 2, y: 2 }, { kind: 'landingShip', owner: 'red', x: 3, y: 2 }, { kind: 'infantry', owner: 'blue', x: 7, y: 3 }, { kind: 'landingShip', owner: 'blue', x: 6, y: 3 }],
  },
  {
    id: 'canyon', name: '峡谷の関門', theme: 'desert', startingGold: 11000, briefing: '峡谷中央の関門を突破し、敵軍を撃破せよ。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 12, height: 10, cells: [[0, 1, 'capital', 'red'], [1, 1, 'factory', 'red'], [2, 0, 'airport', 'red'], [2, 2, 'city', 'red'], [11, 8, 'capital', 'blue'], [10, 8, 'factory', 'blue'], [9, 7, 'city', 'blue'], [9, 9, 'airport', 'blue'], [5, 0, 'mountain'], [5, 1, 'mountain'], [5, 2, 'mountain'], [5, 3, 'mountain'], [5, 4, 'mountain'], [5, 6, 'mountain'], [5, 7, 'mountain'], [5, 8, 'mountain'], [5, 9, 'mountain'], [5, 5, 'road'], [6, 5, 'city'], [4, 5, 'road'], [7, 5, 'road'], [8, 5, 'road'], [3, 4, 'forest'], [7, 6, 'forest'], [0, 3, 'factory', 'red'], [1, 0, 'city', 'red'], [11, 6, 'factory', 'blue'], [10, 9, 'city', 'blue'], [3, 7, 'factory'], [8, 2, 'factory'], [2, 8, 'city'], [9, 1, 'city']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 2 }, { kind: 'tank', owner: 'red', x: 1, y: 2 }, { kind: 'artillery', owner: 'red', x: 2, y: 3 }, { kind: 'rocket', owner: 'red', x: 1, y: 3 }, { kind: 'bomber', owner: 'red', x: 2, y: 1 }, { kind: 'infantry', owner: 'blue', x: 11, y: 7 }, { kind: 'tank', owner: 'blue', x: 10, y: 7 }, { kind: 'artillery', owner: 'blue', x: 9, y: 6 }, { kind: 'rocket', owner: 'blue', x: 10, y: 6 }, { kind: 'bomber', owner: 'blue', x: 9, y: 8 }],
  },
  {
    id: 'siege', name: '首都包囲', theme: 'urban', startingGold: 14000, briefing: '中央都市を足掛かりに首都包囲網を完成させ、敵を降伏させよ。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 14, height: 10, cells: [[0, 0, 'capital', 'red'], [1, 0, 'factory', 'red'], [4, 0, 'airport', 'red'], [2, 1, 'city', 'red'], [13, 9, 'capital', 'blue'], [12, 9, 'factory', 'blue'], [9, 9, 'airport', 'blue'], [11, 8, 'city', 'blue'], [6, 4, 'capital'], [6, 5, 'city'], [7, 4, 'city'], [7, 5, 'factory'], [3, 2, 'forest'], [4, 2, 'forest'], [9, 7, 'forest'], [10, 7, 'forest'], [5, 3, 'road'], [6, 3, 'road'], [7, 3, 'road'], [8, 3, 'road'], [5, 6, 'road'], [6, 6, 'road'], [7, 6, 'road'], [8, 6, 'road'], [0, 2, 'factory', 'red'], [3, 1, 'city', 'red'], [13, 7, 'factory', 'blue'], [10, 8, 'city', 'blue'], [4, 7, 'factory'], [9, 2, 'factory']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 1 }, { kind: 'recon', owner: 'red', x: 1, y: 1 }, { kind: 'tank', owner: 'red', x: 2, y: 0 }, { kind: 'rocket', owner: 'red', x: 2, y: 2 }, { kind: 'fighter', owner: 'red', x: 3, y: 0 }, { kind: 'infantry', owner: 'blue', x: 13, y: 8 }, { kind: 'recon', owner: 'blue', x: 12, y: 8 }, { kind: 'tank', owner: 'blue', x: 11, y: 9 }, { kind: 'rocket', owner: 'blue', x: 11, y: 7 }, { kind: 'fighter', owner: 'blue', x: 10, y: 9 }],
  },
  {
    id: 'river', name: '渡河作戦', theme: 'temperate', startingGold: 10000, briefing: '中央を流れる大河が戦場を二分している。橋頭堡を確保し、対岸の敵を撃破せよ。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 13, height: 9, cells: [[6, 0, 'sea'], [6, 1, 'sea'], [6, 3, 'sea'], [6, 4, 'sea'], [6, 5, 'sea'], [6, 7, 'sea'], [6, 8, 'sea'], [6, 2, 'road'], [6, 6, 'road'], [0, 3, 'airport', 'red'], [0, 4, 'capital', 'red'], [1, 3, 'factory', 'red'], [1, 5, 'factory', 'red'], [2, 2, 'city', 'red'], [2, 6, 'city', 'red'], [5, 4, 'port', 'red'], [12, 5, 'airport', 'blue'], [12, 4, 'capital', 'blue'], [11, 5, 'factory', 'blue'], [11, 3, 'factory', 'blue'], [10, 6, 'city', 'blue'], [10, 2, 'city', 'blue'], [7, 4, 'port', 'blue'], [5, 2, 'city'], [7, 6, 'city'], [4, 0, 'factory'], [8, 8, 'factory'], [4, 8, 'city'], [8, 0, 'city'], [3, 1, 'forest'], [9, 7, 'forest'], [3, 7, 'mountain'], [9, 1, 'mountain'], [4, 2, 'road'], [8, 6, 'road'], [4, 6, 'road'], [8, 2, 'road'], [5, 6, 'forest'], [7, 2, 'forest']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 1, y: 4 }, { kind: 'tank', owner: 'red', x: 2, y: 4 }, { kind: 'artillery', owner: 'red', x: 2, y: 3 }, { kind: 'recon', owner: 'red', x: 2, y: 5 }, { kind: 'antiAir', owner: 'red', x: 3, y: 4 }, { kind: 'infantry', owner: 'blue', x: 11, y: 4 }, { kind: 'tank', owner: 'blue', x: 10, y: 4 }, { kind: 'artillery', owner: 'blue', x: 10, y: 5 }, { kind: 'recon', owner: 'blue', x: 10, y: 3 }, { kind: 'antiAir', owner: 'blue', x: 9, y: 4 }],
  },
  {
    id: 'industrial', name: '工業地帯の争奪', theme: 'urban', startingGold: 8000, turnLimit: 30, briefing: '工場群が密集する工業地帯だ。拠点の占領と敵部隊の撃破でスコアを稼ぎ、先に規定点へ到達せよ。', victoryConditions: [{ type: 'score', target: 12 }, { type: 'captureCapital' }], defeatConditions: [{ type: 'score', target: 12 }, { type: 'captureCapital' }],
    board: { width: 14, height: 10, cells: [[0, 0, 'capital', 'red'], [1, 0, 'factory', 'red'], [3, 0, 'airport', 'red'], [0, 2, 'factory', 'red'], [2, 1, 'city', 'red'], [13, 9, 'capital', 'blue'], [12, 9, 'factory', 'blue'], [10, 9, 'airport', 'blue'], [13, 7, 'factory', 'blue'], [11, 8, 'city', 'blue'], [4, 2, 'factory'], [9, 7, 'factory'], [4, 7, 'factory'], [9, 2, 'factory'], [6, 4, 'factory'], [7, 5, 'factory'], [3, 4, 'city'], [10, 5, 'city'], [6, 1, 'city'], [7, 8, 'city'], [6, 7, 'city'], [7, 2, 'city'], [5, 4, 'road'], [8, 5, 'road'], [5, 5, 'road'], [8, 4, 'road'], [2, 4, 'road'], [11, 5, 'road'], [2, 5, 'road'], [11, 4, 'road'], [3, 8, 'forest'], [10, 1, 'forest'], [5, 2, 'mountain'], [8, 7, 'mountain']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 1 }, { kind: 'infantry', owner: 'red', x: 1, y: 1 }, { kind: 'tank', owner: 'red', x: 2, y: 0 }, { kind: 'recon', owner: 'red', x: 3, y: 1 }, { kind: 'artillery', owner: 'red', x: 1, y: 2 }, { kind: 'antiAir', owner: 'red', x: 2, y: 2 }, { kind: 'infantry', owner: 'blue', x: 13, y: 8 }, { kind: 'infantry', owner: 'blue', x: 12, y: 8 }, { kind: 'tank', owner: 'blue', x: 11, y: 9 }, { kind: 'recon', owner: 'blue', x: 10, y: 8 }, { kind: 'artillery', owner: 'blue', x: 12, y: 7 }, { kind: 'antiAir', owner: 'blue', x: 11, y: 7 }],
  },
  {
    id: 'tundra', name: '凍土の防衛線', theme: 'snow', startingGold: 12000, briefing: '凍てついた山稜が唯一の盾だ。増援を送り込む敵の猛攻を、規定ターンまで凌ぎ切れ。', victoryConditions: [{ type: 'survive', untilTurn: 15 }, { type: 'eliminate' }], defeatConditions: [{ type: 'captureCapital' }, { type: 'eliminate' }],
    board: { width: 12, height: 9, cells: [[4, 0, 'mountain'], [4, 1, 'mountain'], [4, 2, 'mountain'], [4, 3, 'mountain'], [4, 5, 'mountain'], [4, 6, 'mountain'], [4, 8, 'mountain'], [4, 4, 'road'], [4, 7, 'forest'], [1, 4, 'capital', 'red'], [0, 3, 'factory', 'red'], [0, 5, 'factory', 'red'], [2, 1, 'airport', 'red'], [1, 2, 'city', 'red'], [1, 6, 'city', 'red'], [10, 4, 'capital', 'blue'], [11, 3, 'factory', 'blue'], [11, 5, 'factory', 'blue'], [9, 1, 'airport', 'blue'], [10, 1, 'city', 'blue'], [10, 7, 'city', 'blue'], [8, 4, 'factory', 'blue'], [6, 2, 'city'], [6, 6, 'city'], [6, 4, 'factory'], [2, 0, 'city'], [2, 8, 'city'], [3, 1, 'forest'], [3, 7, 'forest'], [7, 2, 'forest'], [7, 6, 'forest']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 2, y: 3 }, { kind: 'infantry', owner: 'red', x: 2, y: 5 }, { kind: 'antiAir', owner: 'red', x: 2, y: 4 }, { kind: 'artillery', owner: 'red', x: 1, y: 3 }, { kind: 'rocket', owner: 'red', x: 1, y: 5 }, { kind: 'tank', owner: 'red', x: 3, y: 4 }, { kind: 'infantry', owner: 'blue', x: 9, y: 3 }, { kind: 'infantry', owner: 'blue', x: 9, y: 5 }, { kind: 'tank', owner: 'blue', x: 9, y: 4 }, { kind: 'tank', owner: 'blue', x: 8, y: 3 }, { kind: 'recon', owner: 'blue', x: 8, y: 5 }, { kind: 'artillery', owner: 'blue', x: 10, y: 3 }, { kind: 'bomber', owner: 'blue', x: 10, y: 5 }, { kind: 'fighter', owner: 'blue', x: 9, y: 2 }],
  },
  {
    id: 'outpost', name: '前哨基地強襲', theme: 'temperate', startingGold: 5000, turnLimit: 20, briefing: '小規模な前哨基地をめぐる短期決戦だ。中央の工場を押さえて数的優位を築け。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 8, height: 6, cells: [[0, 0, 'capital', 'red'], [1, 0, 'factory', 'red'], [0, 2, 'city', 'red'], [0, 3, 'airport', 'red'], [7, 5, 'capital', 'blue'], [6, 5, 'factory', 'blue'], [7, 3, 'city', 'blue'], [7, 2, 'airport', 'blue'], [3, 2, 'factory'], [4, 3, 'factory'], [3, 4, 'city'], [4, 1, 'city'], [2, 3, 'forest'], [5, 2, 'forest'], [2, 1, 'mountain'], [5, 4, 'mountain'], [3, 0, 'road'], [4, 5, 'road']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 1 }, { kind: 'tank', owner: 'red', x: 1, y: 1 }, { kind: 'recon', owner: 'red', x: 2, y: 0 }, { kind: 'infantry', owner: 'blue', x: 7, y: 4 }, { kind: 'tank', owner: 'blue', x: 6, y: 4 }, { kind: 'recon', owner: 'blue', x: 5, y: 5 }],
  },
  {
    id: 'marsh', name: '湿地の突破', theme: 'temperate', startingGold: 7000, briefing: '沼地で装甲部隊の進軍が鈍る。装甲兵員輸送車で歩兵を前へ送り、中央の工場地帯を確保せよ。', victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 10, height: 8, cells: [[0, 0, 'capital', 'red'], [1, 0, 'factory', 'red'], [3, 0, 'airport', 'red'], [0, 2, 'city', 'red'], [9, 7, 'capital', 'blue'], [8, 7, 'factory', 'blue'], [6, 7, 'airport', 'blue'], [9, 5, 'city', 'blue'], [4, 1, 'factory'], [5, 6, 'factory'], [4, 6, 'city'], [5, 1, 'city'], [3, 2, 'swamp'], [4, 2, 'swamp'], [2, 3, 'swamp'], [3, 3, 'swamp'], [4, 3, 'swamp'], [5, 4, 'swamp'], [6, 4, 'swamp'], [7, 4, 'swamp'], [6, 5, 'swamp'], [5, 5, 'swamp'], [4, 4, 'road'], [5, 3, 'road'], [2, 4, 'forest'], [7, 3, 'forest'], [1, 3, 'mountain'], [8, 4, 'mountain']] },
    initialUnits: [{ kind: 'infantry', owner: 'red', x: 0, y: 1 }, { kind: 'apc', owner: 'red', x: 1, y: 1 }, { kind: 'tank', owner: 'red', x: 2, y: 1 }, { kind: 'artillery', owner: 'red', x: 1, y: 2 }, { kind: 'infantry', owner: 'blue', x: 9, y: 6 }, { kind: 'apc', owner: 'blue', x: 8, y: 6 }, { kind: 'tank', owner: 'blue', x: 7, y: 6 }, { kind: 'artillery', owner: 'blue', x: 8, y: 5 }],
  },
  {
    // Phase 9 (#114): the strait is crossed only through the two central ports,
    // which also connect the northern and southern channels for warships.
    id: 'admiralty', name: '海峡総力戦', theme: 'coastal', startingGold: 12000, briefing: '海峡を挟んだ総力戦だ。中央の港湾が唯一の陸路となる。戦艦の艦砲射撃と対戦車歩兵で港湾を突破し、補給車で前線を支えよ。',
    victoryConditions: standardVictory, defeatConditions: standardVictory,
    board: { width: 14, height: 9, cells: [
      [6, 0, 'sea'], [6, 1, 'sea'], [6, 2, 'sea'], [6, 3, 'sea'], [6, 5, 'sea'], [6, 6, 'sea'], [6, 7, 'sea'], [6, 8, 'sea'],
      [7, 0, 'sea'], [7, 1, 'sea'], [7, 2, 'sea'], [7, 3, 'sea'], [7, 5, 'sea'], [7, 6, 'sea'], [7, 7, 'sea'], [7, 8, 'sea'],
      [6, 4, 'port'], [7, 4, 'port'],
      [0, 1, 'capital', 'red'], [1, 0, 'factory', 'red'], [0, 3, 'factory', 'red'], [2, 0, 'airport', 'red'], [5, 1, 'port', 'red'], [1, 2, 'city', 'red'],
      [13, 7, 'capital', 'blue'], [12, 8, 'factory', 'blue'], [13, 5, 'factory', 'blue'], [11, 8, 'airport', 'blue'], [8, 7, 'port', 'blue'], [12, 6, 'city', 'blue'],
      [3, 3, 'city'], [10, 5, 'city'], [4, 6, 'city'], [9, 2, 'city'], [2, 6, 'factory'], [11, 2, 'factory'],
      [3, 1, 'forest'], [10, 7, 'forest'], [1, 5, 'mountain'], [12, 3, 'mountain'], [4, 4, 'road'], [9, 4, 'road'], [5, 4, 'road'], [8, 4, 'road'],
    ] },
    initialUnits: [
      { kind: 'infantry', owner: 'red', x: 0, y: 2 }, { kind: 'tank', owner: 'red', x: 1, y: 1 }, { kind: 'mech', owner: 'red', x: 2, y: 1 }, { kind: 'apc', owner: 'red', x: 1, y: 3 }, { kind: 'destroyer', owner: 'red', x: 6, y: 1 },
      { kind: 'infantry', owner: 'blue', x: 13, y: 6 }, { kind: 'tank', owner: 'blue', x: 12, y: 7 }, { kind: 'mech', owner: 'blue', x: 11, y: 7 }, { kind: 'apc', owner: 'blue', x: 12, y: 5 }, { kind: 'destroyer', owner: 'blue', x: 7, y: 7 },
    ],
  },
] satisfies readonly ScenarioData[];

/** Retain compact revisions for pre-snapshot saves; new matches use the wide catalog. */
export const legacyBuiltInScenarioData = rawBuiltInScenarioData;
const previousExpandedData = expandedScenarioData(rawBuiltInScenarioData);
const previousClassicData = [...reviseClassicMaps(previousExpandedData), highlandCrossingData, peninsulaNeckData, ...asymmetricDuelData];
export const builtInScenarioData = themeClassicMaps(previousClassicData);
const legacyLoad = loadScenarioDefinitions([...legacyBuiltInScenarioData, legacyWideFrontData], { defaultProductionRule });
const asymmetricWideLoad = loadScenarioDefinitions([firstAsymmetricWideFrontData], { defaultProductionRule });
if (!asymmetricWideLoad.ok) throw new Error(asymmetricWideLoad.error);
const previousOperationLoad = loadScenarioDefinitions(legacyThemedOperationData, { defaultProductionRule });
if (!previousOperationLoad.ok) throw new Error(previousOperationLoad.error);
const previousExpandedLoad = loadScenarioDefinitions(previousExpandedData, { defaultProductionRule });
if (!previousExpandedLoad.ok) throw new Error(previousExpandedLoad.error);
const previousExpandedScenarios = previousExpandedLoad.value;
const campaignLoad = loadScenarioDefinitions(northCorridorChapters.map(chapter => chapter.data), { defaultProductionRule });
if (!campaignLoad.ok) throw new Error(campaignLoad.error);
const campaignScenarios = campaignLoad.value;
export function northCorridorScenarioById(id: string): ScenarioDefinition | undefined { return campaignScenarios.find(map => map.id === id); }
export const northCorridorSeaAirScenario = (() => {
  const parsed = loadScenarioDefinitions([northCorridorSeaAirConvoy.data]);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value[0]!;
})();
export function legacyCampaignBase(id: string): ScenarioDefinition | undefined { return previousExpandedScenarios.find(map => map.id === id); }
const revisedIds = new Set(previousClassicData.filter((map, index) => previousExpandedData[index] && previousExpandedData[index] !== map).map(map => map.id));
const previousClassicLoad = loadScenarioDefinitions(previousClassicData.filter((map, index) => builtInScenarioData[index] !== map), { defaultProductionRule });
if (!previousClassicLoad.ok) throw new Error(previousClassicLoad.error);
const legacyBuiltInScenarios = [...(legacyLoad.ok ? legacyLoad.value : []), ...asymmetricWideLoad.value, ...previousExpandedScenarios.filter(map => revisedIds.has(map.id)), ...previousClassicLoad.value, ...previousOperationLoad.value];

// A compact, independently valid fallback keeps the app playable even if a
// future edit corrupts the larger built-in data set. Keep this separate from
// `builtInScenarioData`: it must still work when that entire catalog is bad.
const emergencyScenarioData = [{
  id: 'emergency-skirmish',
  name: '緊急スカーミッシュ',
  briefing: 'シナリオ定義を読み込めなかったため、最小の対戦マップを開始しました。',
  startingGold: 0,
  board: { width: 2, height: 1, cells: [[0, 0, 'capital', 'red'], [1, 0, 'capital', 'blue']] },
  initialUnits: [
    { kind: 'infantry', owner: 'red', x: 0, y: 0 },
    { kind: 'infantry', owner: 'blue', x: 1, y: 0 },
  ],
  victoryConditions: [{ type: 'captureCapital' }],
  defeatConditions: [{ type: 'captureCapital' }],
}] satisfies readonly ScenarioData[];

// Its validity is a source invariant, so fail fast only for this
// developer-owned emergency definition.
const fallbackLoad = loadScenarioDefinitions(emergencyScenarioData, { defaultProductionRule });
if (!fallbackLoad.ok) throw new Error(`Fallback scenario definition is invalid: ${fallbackLoad.error}`);
const fallbackScenarios = fallbackLoad.value;
/** Builds a safe built-in catalog and is exported so fallback behavior is regression-tested. */
export function createBuiltInScenarioCatalog(source: unknown): ScenarioCatalog {
  return createScenarioCatalog(source, fallbackScenarios, { defaultProductionRule });
}
const builtInCatalog = createBuiltInScenarioCatalog(builtInScenarioData);

/** Validated exactly once during module initialization. */
export const maps: readonly ScenarioDefinition[] = builtInCatalog.scenarios;
const operationLoad = loadScenarioDefinitions(reviseThemedOperations([...specialOperationData, ...standaloneOperationData, ...controlOperationData, ...frontlineOperationData, ...crossingOperationData, ...wideOperationData, ...learningOperationData]), { defaultProductionRule });
if (!operationLoad.ok) throw new Error(`Operation definition is invalid: ${operationLoad.error}`);
export const operationScenarios = operationLoad.value;
/** Diagnostics for UI/telemetry; normal built-in data leaves this undefined. */
export const scenarioLoadError: string | undefined = builtInCatalog.error;

// Campaign uses the immutable built-in `maps`; regular play may include these persisted definitions.
const customScenarios = new Map<string, ScenarioDefinition>();
export const trainingScenario = (() => {
  const parsed = loadScenarioDefinitions([trainingData]);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value[0]!;
})();
export const seaAirTrainingScenario = (() => {
  const parsed = loadScenarioDefinitions([seaAirTraining.data]);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value[0]!;
})();
let archivedScenarios: ScenarioDefinition[] = [];
let catalogRevision = 0;
export interface CustomScenarioCatalogSnapshot {
  scenarios: readonly ScenarioDefinition[];
  history: readonly ScenarioDefinition[];
}
export function scenarioCatalogRevision(): number { return catalogRevision; }
export function scenarioHistory(id: string): readonly ScenarioDefinition[] { return [...legacyBuiltInScenarios, ...archivedScenarios].filter(scenario => scenario.id === id); }
export function availableScenarios(): readonly ScenarioDefinition[] { return [...maps, ...operationScenarios, ...customScenarios.values()]; }
export function captureCustomScenarioCatalog(): CustomScenarioCatalogSnapshot {
  return { scenarios: [...customScenarios.values()], history: [...archivedScenarios] };
}
export function restoreCustomScenarioCatalog(snapshot: CustomScenarioCatalogSnapshot): void {
  archivedScenarios = [...snapshot.history];
  replaceCustomScenarios(snapshot.scenarios);
}
export function scenarioById(id: string | undefined): ScenarioDefinition | undefined {
  return id === undefined ? undefined : id === trainingScenario.id ? trainingScenario : id === seaAirTrainingScenario.id ? seaAirTrainingScenario : maps.find(map => map.id === id) ?? operationScenarios.find(map => map.id === id) ?? customScenarios.get(id);
}

const snapshotDefinitions = new WeakMap<object, ScenarioDefinition | undefined>();
/** Resolve a match locally; importing a replay never changes the map catalog. */
export function scenarioForState(state: Pick<GameState, 'scenarioId' | 'scenarioSnapshot'>): ScenarioDefinition | undefined {
  if (state.scenarioSnapshot === undefined) return scenarioById(state.scenarioId);
  const snapshot: unknown = state.scenarioSnapshot;
  if (!isRecord(snapshot)) return undefined;
  if (!snapshotDefinitions.has(snapshot)) {
    const loaded = loadScenarioDefinitions([snapshot]);
    snapshotDefinitions.set(snapshot, loaded.ok ? loaded.value[0] : undefined);
  }
  const definition = snapshotDefinitions.get(snapshot);
  return definition?.id === state.scenarioId ? definition : undefined;
}

/** The only valid turn-one state for a scenario, shared by runtime and persistence checks. */
export function createScenarioInitialState(scenario: ScenarioDefinition): GameState {
  const base = createGameState(scenario.board, scenario.battleSeed ?? 1);
  const nextId: Record<PlayerId, number> = { red: 0, blue: 0 };
  // Red is the first player, so grant its opening income before the first
  // action. Blue receives the same income when red ends the turn; this keeps
  // income equal without changing the end-turn phase. Authored blue compensation
  // is a separate, one-off opening grant.
  const redIncome = incomePropertyCount(base, 'red') * 1000;
  const ruleVersion = scenario.initialUnits.some(unit => unit.kind === 'carrier' || unit.kind === 'longRangeAntiAir')
    ? SEA_AIR_RULE_VERSION : scenario.id === 'tactics-logistics' ? 14 : scenario.tacticalOptions || scenario.id === trainingData.id ? TACTICAL_RULE_VERSION : STRATEGY_RULE_VERSION;
  return {
    ...base, ...(scenario.tacticalOptions ? { tactics: initialTactics(scenario.tacticalOptions, scenario.battleSeed ?? 1) } : {}), scenarioId: scenario.id, scenarioSnapshot: scenarioDefinitionToData(scenario), ruleVersion,
    players: { red: { gold: scenario.startingGold + redIncome + (scenario.firstPlayerBonus ?? 0), income: redIncome }, blue: { gold: scenario.startingGold + (scenario.secondPlayerBonus ?? 0), income: 0 } },
    units: scenario.initialUnits.map(unit => {
      nextId[unit.owner] += 1;
      const stats = unitStats[unit.kind];
      return { id: `${unit.owner[0]}${nextId[unit.owner]}`, kind: unit.kind, owner: unit.owner, position: { x: unit.x, y: unit.y }, hp: 100, fuel: stats.fuel, ammo: stats.ammo, hasMoved: false, hasActed: false,
        ...(unit.callsign === undefined ? {} : { callsign: unit.callsign as string }),
      ...(unit.experience === undefined ? {} : { experience: unit.experience }) };
    }),
  };
}

/**
 * Loading normalizes `turnLimit` into blue's `survive untilTurn: turnLimit + 1`
 * defeat condition. Exporting must drop it again, or every save and reload
 * appends another copy (#116 10.4). Every matching copy is dropped, which also
 * heals data saved while that bug existed; an explicitly authored identical
 * condition is dropped too, but loading recreates an equivalent one. If the
 * normalized condition is the only defeat condition, one copy is kept because
 * an empty list is rejected; such data then stays at two identical copies.
 */
function exportableDefeatConditions(scenario: ScenarioDefinition): VictoryCondition[] {
  const conditions = scenario.defeatConditions.map(condition => structuredClone(condition));
  if (scenario.turnLimit === undefined) return conditions;
  const limit = scenario.turnLimit;
  const isNormalizedLimit = (condition: VictoryCondition) => condition.type === 'survive' && condition.untilTurn === limit + 1;
  const authored = conditions.filter(condition => !isNormalizedLimit(condition));
  return authored.length > 0 ? authored : conditions.slice(0, 1);
}

export function scenarioDefinitionToData(scenario: ScenarioDefinition): ScenarioData {
  const cells: [number, number, TerrainKind, PlayerId?][] = [];
  for (let y = 0; y < scenario.board.height; y += 1) for (let x = 0; x < scenario.board.width; x += 1) {
    const tile = scenario.board.terrain[y]![x]!;
    if (tile.kind !== 'plain' || tile.owner !== undefined) cells.push(tile.owner === undefined ? [x, y, tile.kind] : [x, y, tile.kind, tile.owner]);
  }
  return { id: scenario.id, name: scenario.name, briefing: scenario.briefing, ...(scenario.tacticalOptions ? { tacticalOptions: { ...scenario.tacticalOptions } } : {}), startingGold: scenario.startingGold, firstPlayerBonus: scenario.firstPlayerBonus, secondPlayerBonus: scenario.secondPlayerBonus,
    board: { width: scenario.board.width, height: scenario.board.height, cells }, initialUnits: scenario.initialUnits.map(unit => ({ ...unit })),
    victoryConditions: scenario.victoryConditions.map(condition => structuredClone(condition)), defeatConditions: exportableDefeatConditions(scenario), turnLimit: scenario.turnLimit,
    ...(scenario.decisionRound === undefined ? {} : { decisionRound: scenario.decisionRound }), ...(scenario.battleSeed === undefined ? {} : { battleSeed: scenario.battleSeed }), theme: scenario.theme, productionRules: scenario.productionRules };
}

function replaceCustomScenarios(scenarios: readonly ScenarioDefinition[]): void {
  catalogRevision++;
  customScenarios.clear();
  for (const scenario of scenarios) customScenarios.set(scenario.id, scenario);
}

function reservedScenarioId(id: string): boolean {
  return id === trainingScenario.id || id === seaAirTrainingScenario.id || northCorridorScenarioById(id) !== undefined || [...maps, ...operationScenarios].some(map => map.id === id);
}

function parseCustomScenarioData(value: unknown): GameResult<readonly ScenarioDefinition[]> {
  if (!isRecord(value) || value.schemaVersion !== CUSTOM_SCENARIOS_SCHEMA_VERSION || !Array.isArray(value.scenarios) || value.scenarios.length > MAX_CUSTOM_SCENARIOS)
    return { ok: false, error: 'カスタムシナリオの内容が不正です。' };
  const loaded = value.scenarios.length === 0 ? { ok: true as const, value: [] } : loadScenarioDefinitions(value.scenarios);
  if (!loaded.ok || loaded.value.some(scenario => reservedScenarioId(scenario.id)))
    return { ok: false, error: 'カスタムシナリオの内容が不正です。' };
  return loaded;
}

/** Reject archives with excessive expanded boards before createBoard allocates their rows. */
function withinCustomCatalogBudget(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value.scenarios)) return true;
  const definitions = [...value.scenarios, ...(Array.isArray(value.history) ? value.history : [])];
  let cells = 0;
  let units = 0;
  for (const definition of definitions) {
    if (!isRecord(definition) || !isRecord(definition.board)) continue;
    const { width, height } = definition.board;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)
      || (width as number) <= 0 || (height as number) <= 0
      || (width as number) > 256 || (height as number) > 256) continue;
    cells += (width as number) * (height as number);
    if (Array.isArray(definition.initialUnits)) units += definition.initialUnits.length;
    if (cells > MAX_CUSTOM_CATALOG_CELLS || units > MAX_CUSTOM_CATALOG_UNITS) return false;
  }
  return true;
}

/** Keep archived definitions only while a legacy save without a snapshot needs lookup. */
function pruneUnreferencedHistory(storage: ScenarioStorageLike, history: readonly ScenarioDefinition[]): ScenarioDefinition[] {
  const legacyIds = new Set<string>();
  const keys = new Set(['ministr.save.manual', 'ministr.save.auto']);
  try {
    if (storage.length !== undefined && storage.key) {
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith('ministr.save.slot.') && key !== 'ministr.save.slots') keys.add(key);
      }
    } else {
      const index = parseBoundedJson(storage.getItem('ministr.save.slots') ?? '[]', 32_000);
      if (index.ok && Array.isArray(index.value)) for (const entry of index.value) {
        if (isRecord(entry) && typeof entry.id === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(entry.id))
          keys.add(`ministr.save.slot.${entry.id}`);
      }
    }
    for (const key of keys) {
      const raw = storage.getItem(key);
      if (raw === null) continue;
      const parsed = parseBoundedJson(raw, MAX_CUSTOM_SCENARIO_BYTES);
      if (!parsed.ok || !isRecord(parsed.value) || typeof parsed.value.mapId !== 'string'
        || !isRecord(parsed.value.initialState) || parsed.value.initialState.scenarioSnapshot !== undefined) continue;
      legacyIds.add(parsed.value.mapId);
    }
  } catch {
    return [...history];
  }
  return history.filter(scenario => legacyIds.has(scenario.id));
}

export function loadCustomScenarios(storage: ScenarioStorageLike): GameResult<readonly ScenarioDefinition[]> {
  let serialized: string | null;
  try { serialized = storage.getItem(CUSTOM_SCENARIOS_KEY); } catch { return { ok: false, error: 'カスタムシナリオを読み込めませんでした。' }; }
  if (serialized === null) { replaceCustomScenarios([]); archivedScenarios = []; return { ok: true, value: [] }; }
  if (new TextEncoder().encode(serialized).byteLength > MAX_CUSTOM_SCENARIO_BYTES) return { ok: false, error: 'カスタムシナリオのデータが大きすぎます。' };
  const parsed = parseBoundedJson(serialized, MAX_CUSTOM_SCENARIO_BYTES);
  if (!parsed.ok) return parsed;
  if (!withinCustomCatalogBudget(parsed.value)) return { ok: false, error: 'カスタムシナリオ履歴の展開上限を超えています。不要な履歴を整理してください。' };
  const loaded = parseCustomScenarioData(parsed.value);
  if (!loaded.ok) return loaded;
  const history = isRecord(parsed.value) ? parsed.value.history : undefined;
  const archived: ScenarioDefinition[] = [];
  if (history !== undefined) {
    if (!Array.isArray(history) || history.length > 256) return { ok: false, error: 'シナリオ履歴が不正です。' };
    for (const entry of history) {
      const revision = loadScenarioDefinitions([entry]);
      if (!revision.ok || (reservedScenarioId(revision.value[0]!.id))) return { ok: false, error: 'シナリオ履歴が不正です。' };
      archived.push(revision.value[0]!);
    }
  }
  archivedScenarios = archived;
  replaceCustomScenarios(loaded.value);
  return { ok: true, value: [...loaded.value] };
}

export function saveCustomScenario(storage: ScenarioStorageLike, source: ScenarioData): GameResult<ScenarioDefinition> {
  const loaded = loadScenarioDefinitions([source]);
  if (!loaded.ok) return loaded;
  const scenario = loaded.value[0]!;
  if (reservedScenarioId(scenario.id)) return { ok: false, error: '組み込みシナリオのIDは上書きできません。' };
  const next = new Map(customScenarios); next.set(scenario.id, scenario);
  if (next.size > MAX_CUSTOM_SCENARIOS) return { ok: false, error: `カスタムシナリオは${MAX_CUSTOM_SCENARIOS}件までです。` };
  const previous = customScenarios.get(scenario.id);
  const unchanged = previous !== undefined
    && JSON.stringify(scenarioDefinitionToData(previous)) === JSON.stringify(scenarioDefinitionToData(scenario));
  const retainedHistory = pruneUnreferencedHistory(storage, archivedScenarios);
  const history = previous && !unchanged ? [...retainedHistory, previous] : retainedHistory;
  if (history.length > 256) return { ok: false, error: '旧形式セーブが必要とする履歴を安全に整理できません。該当セーブを読み込んで新形式で保存するか、不要なセーブを削除してください。' };
  const serialized = JSON.stringify({ schemaVersion: CUSTOM_SCENARIOS_SCHEMA_VERSION, scenarios: [...next.values()].map(scenarioDefinitionToData), history: history.map(scenarioDefinitionToData) });
  if (new TextEncoder().encode(serialized).byteLength > MAX_CUSTOM_SCENARIO_BYTES) return { ok: false, error: 'カスタムシナリオのデータが大きすぎます。' };
  try {
    if (storage.getItem(CUSTOM_SCENARIOS_KEY) !== serialized) storage.setItem(CUSTOM_SCENARIOS_KEY, serialized);
  } catch { return { ok: false, error: 'カスタムシナリオを書き込めませんでした。' }; }
  if (!unchanged || history.length !== archivedScenarios.length) {
    archivedScenarios = history;
    replaceCustomScenarios([...next.values()]);
  }
  return { ok: true, value: unchanged ? previous : scenario };
}

/** Removing a catalog entry preserves its old definition for legacy saves. */
export function deleteCustomScenario(storage: ScenarioStorageLike, id: string): GameResult<void> {
  const previous = customScenarios.get(id);
  if (!previous) return { ok: false, error: 'カスタムシナリオが見つかりません。' };
  const next = [...customScenarios.values()].filter(scenario => scenario.id !== id);
  const history = [...pruneUnreferencedHistory(storage, archivedScenarios), previous];
  const serialized = JSON.stringify({ schemaVersion: CUSTOM_SCENARIOS_SCHEMA_VERSION, scenarios: next.map(scenarioDefinitionToData), history: history.map(scenarioDefinitionToData) });
  if (history.length > 256) return { ok: false, error: '旧形式セーブが必要とする履歴を安全に整理できません。該当セーブを読み込んで新形式で保存するか、不要なセーブを削除してください。' };
  if (new TextEncoder().encode(serialized).byteLength > MAX_CUSTOM_SCENARIO_BYTES) return { ok: false, error: 'シナリオ履歴の保存容量を超えています。' };
  try { storage.setItem(CUSTOM_SCENARIOS_KEY, serialized); }
  catch { return { ok: false, error: 'カスタムシナリオを削除できませんでした。' }; }
  archivedScenarios = history;
  replaceCustomScenarios(next);
  return { ok: true, value: undefined };
}
