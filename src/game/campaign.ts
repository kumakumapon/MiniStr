import { validCallsign } from './veteranIdentity';
import { legacyCampaignBase, northCorridorScenarioById } from './maps';
import { northCorridorChapters } from './northCorridorMaps';
import { parseBoundedJson } from './jsonBoundary';
import { isCampaignAttemptId, isGameState, type StorageLike } from './session';
import { MAX_EXPERIENCE } from './experience';
import { unitKindSet } from './units';
import type { GameResult, GameState, PlayerId, UnitKind } from './types';

export const CAMPAIGN_SCHEMA_VERSION = 5 as const;
export const CAMPAIGN_STORAGE_KEY = 'ministr.campaign.progress';
export const MAX_CAMPAIGN_BYTES = 64_000;
export type CampaignGrade = 'S' | 'A' | 'B' | 'C';

export interface CampaignStage { scenarioId: string; recommendedTurns: number }
export const campaignStages: readonly CampaignStage[] = [
  { scenarioId: 'skirmish', recommendedTurns: 22 },
  { scenarioId: 'islands', recommendedTurns: 26 },
  { scenarioId: 'canyon', recommendedTurns: 28 },
  { scenarioId: 'siege', recommendedTurns: 32 },
  { scenarioId: 'river', recommendedTurns: 30 },
  { scenarioId: 'tundra', recommendedTurns: 24 },
  // Append new stages so every v2 unlocked-prefix and grade remains valid.
  // Landing follows the existing river operation, where players first learn ports.
  { scenarioId: 'outpost', recommendedTurns: 22 },
  { scenarioId: 'landing', recommendedTurns: 26 },
  { scenarioId: 'industrial', recommendedTurns: 32 },
  // Appending preserves valid v3 saves from the original nine-stage campaign.
  { scenarioId: 'marsh', recommendedTurns: 28 },
];

export interface CampaignProgress {
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  campaignId?: typeof NORTH_CORRIDOR_ID;
  appliedResults?: string[];
  unlockedScenarioIds: string[];
  bestGrades: Partial<Record<string, CampaignGrade>>;
  updatedAt: string;
  /** The latest victorious roster for each operation; replays replace, never accumulate it. */
  predecessors?: Partial<Record<string, string>>;
  veteransByScenario?: Partial<Record<string, CampaignVeteran[]>>;
}

export interface CampaignVeteran { kind: UnitKind; experience: number; callsign?: string }
export const campaignSuccessors: Readonly<Record<string, readonly string[]>> = {
  skirmish: ['islands', 'canyon'], islands: ['canyon', 'siege'], canyon: ['siege'], siege: ['river'], river: ['tundra'],
  tundra: ['outpost', 'landing'], outpost: ['landing', 'industrial'], landing: ['industrial'], industrial: ['marsh'], marsh: [],
};
export const NORTH_CORRIDOR_ID = 'north-corridor';
export const NORTH_CORRIDOR_PROGRESS_KEY = 'ministr.campaign.north-corridor.progress';
export const northCorridorStages = northCorridorChapters.map(({ data, recommendedTurns }) => ({ scenarioId: data.id, recommendedTurns }));
const northCorridorIds = northCorridorStages.map(stage => stage.scenarioId);
const northCorridorSuccessors = Object.fromEntries(northCorridorIds.map((id, index) => [id, northCorridorIds.slice(index + 1, index + 2)]));
export function campaignGraph(progress: Pick<CampaignProgress, 'campaignId'>) {
  return progress.campaignId === NORTH_CORRIDOR_ID
    ? { ids: northCorridorIds, successors: northCorridorSuccessors, scenario: northCorridorScenarioById }
    : { ids: legacyIds, successors: campaignSuccessors, scenario: legacyCampaignBase };
}
export function campaignPredecessor(progress: CampaignProgress, id: string): string | undefined {
  const { ids, successors } = campaignGraph(progress);
  return progress.predecessors?.[id] ?? ids.filter(stageId => successors[stageId]?.includes(id) && progress.bestGrades[stageId]).at(-1);
}

function migrateCampaignV1ToV2(value: Record<string, unknown>): Record<string, unknown> {
  return { ...structuredClone(value), schemaVersion: 2 };
}

function migrateCampaignV2ToV3(value: Record<string, unknown>): Record<string, unknown> {
  // The three added stages are appended, so a v2 prefix remains a valid v3 prefix.
  return { ...structuredClone(value), schemaVersion: 3 };
}

function migrateCampaign(value: Record<string, unknown>): Record<string, unknown> | undefined {
  if (value.schemaVersion === CAMPAIGN_SCHEMA_VERSION) return value;
  const v3 = value.schemaVersion === 1 ? migrateCampaignV2ToV3(migrateCampaignV1ToV2(value))
    : value.schemaVersion === 2 ? migrateCampaignV2ToV3(value) : value.schemaVersion === 3 || value.schemaVersion === 4 ? value : undefined;
  if (v3) return { ...structuredClone(v3), schemaVersion: CAMPAIGN_SCHEMA_VERSION };
  return undefined;
}
export interface CampaignGradeResult {
  grade: CampaignGrade;
  score: number;
  survivingUnits: number;
  averageSurvivingHp: number;
  losses: number;
  elapsedTurns: number;
}
export interface CampaignBattleMetrics {
  initialState: GameState;
  finalState: GameState;
  losses: number;
  recommendedTurns: number;
  player?: PlayerId;
}

const fail = <T>(error: string): GameResult<T> => ({ ok: false, error });
const ok = <T>(value: T): GameResult<T> => ({ ok: true, value });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
const grades = new Set<CampaignGrade>(['S', 'A', 'B', 'C']);
const legacyIds = campaignStages.map(stage => stage.scenarioId);
const gradeRank: Record<CampaignGrade, number> = { C: 0, B: 1, A: 2, S: 3 };
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function createCampaignProgress(updatedAt = new Date().toISOString(), campaignId?: typeof NORTH_CORRIDOR_ID): CampaignProgress {
  const { ids } = campaignGraph({ campaignId });
  return { schemaVersion: CAMPAIGN_SCHEMA_VERSION, ...(campaignId ? { campaignId, appliedResults: [] } : {}), unlockedScenarioIds: [ids[0]!], bestGrades: {}, updatedAt };
}
export const isCampaignScenarioUnlocked = (progress: CampaignProgress, scenarioId: string): boolean =>
  progress.unlockedScenarioIds.includes(scenarioId);
export const isCampaignScenarioCompleted = (progress: CampaignProgress, scenarioId: string): boolean =>
  progress.bestGrades[scenarioId] !== undefined;

export function gradeCampaignBattle(metrics: CampaignBattleMetrics): GameResult<CampaignGradeResult> {
  const player = metrics.player ?? 'red';
  if (!isGameState(metrics.initialState) || !isGameState(metrics.finalState)
    || metrics.finalState.turn < metrics.initialState.turn
    || metrics.initialState.scenarioId !== metrics.finalState.scenarioId)
    return fail('評価対象のゲーム状態が不正です。');
  if (metrics.finalState.winner !== player) return fail('勝利した対局だけ評価できます。');
  if (!Number.isSafeInteger(metrics.losses) || metrics.losses < 0
    || !Number.isSafeInteger(metrics.recommendedTurns) || metrics.recommendedTurns < 1)
    return fail('評価指標が不正です。');
  const survivors = [...metrics.finalState.units, ...(metrics.finalState.evacuatedUnits ?? [])].filter(unit => unit.owner === player);
  const survivingUnits = survivors.length;
  const averageSurvivingHp = survivingUnits
    ? survivors.reduce((sum, unit) => sum + unit.hp, 0) / survivingUnits : 0;
  const deployed = survivingUnits + metrics.losses;
  const strengthRatio = clamp01(averageSurvivingHp / 100);
  const lossRatio = deployed ? clamp01(metrics.losses / deployed) : 1;
  const elapsedTurns = Math.max(1, metrics.finalState.turn - metrics.initialState.turn + 1);
  const speedRatio = clamp01(metrics.recommendedTurns / elapsedTurns);
  const score = Math.round(45 * strengthRatio + 35 * (1 - lossRatio) + 20 * speedRatio);
  const grade: CampaignGrade = score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : 'C';
  return ok({ grade, score, survivingUnits, averageSurvivingHp, losses: metrics.losses, elapsedTurns });
}

export function recordCampaignVictory(
  progress: CampaignProgress,
  scenarioId: string,
  grade: CampaignGrade,
  updatedAt = new Date().toISOString(),
): GameResult<CampaignProgress> {
  if (!isCampaignProgress(progress)) return fail('キャンペーンデータの内容が不正です。');
  const { ids, successors } = campaignGraph(progress);
  const index = ids.indexOf(scenarioId);
  if (index < 0) return fail('キャンペーンに存在しないシナリオです。');
  if (!grades.has(grade)) return fail('評価が不正です。');
  if (!isCampaignScenarioUnlocked(progress, scenarioId)) return fail('未解放のシナリオです。');
  const previous = progress.bestGrades[scenarioId];
  const bestGrades = { ...progress.bestGrades };
  if (!previous || gradeRank[grade] > gradeRank[previous]) bestGrades[scenarioId] = grade;
  const unlocked = new Set(progress.unlockedScenarioIds);
  const predecessors = { ...progress.predecessors };
  for (const next of successors[scenarioId] ?? []) { unlocked.add(next); predecessors[next] = scenarioId; }
  return ok({
    ...structuredClone(progress),
    predecessors,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    unlockedScenarioIds: ids.filter(id => unlocked.has(id)),
    bestGrades,
    updatedAt,
  });
}

/** Keep survivors (including transported troops); refit and reinforcement occur at the next deployment. */
export function recordCampaignVeterans(progress: CampaignProgress, finalState: GameState): GameResult<CampaignProgress> {
  if (!isCampaignProgress(progress) || !isGameState(finalState) || finalState.winner !== 'red'
    || !finalState.scenarioId || !isCampaignScenarioCompleted(progress, finalState.scenarioId))
    return fail('生還部隊を記録できません。');
  const usedNames = new Set([...finalState.units, ...(finalState.evacuatedUnits ?? [])].flatMap(unit => unit.owner === 'red' && unit.callsign ? [unit.callsign] : []));
  const generatedName = (id: string): string => {
    const base = `V${campaignGraph(progress).ids.indexOf(finalState.scenarioId!) + 1}-${id}`.slice(0, 24);
    let result = base, counter = 2;
    while (usedNames.has(result)) result = `${base}-${counter++}`;
    usedNames.add(result);
    return result;
  };
  const veterans = [...finalState.units, ...(finalState.evacuatedUnits ?? [])].filter(unit => unit.owner === 'red')
    .map(unit => ({ kind: unit.kind, callsign: unit.callsign ?? generatedName(unit.id), experience: Math.min(MAX_EXPERIENCE, (unit.experience ?? 0) + 1) }))
    .sort((a, b) => b.experience - a.experience || a.kind.localeCompare(b.kind)).slice(0, 64);
  return ok({ ...progress, veteransByScenario: { ...progress.veteransByScenario, [finalState.scenarioId]: veterans } });
}

export function renameCampaignVeteran(progress: CampaignProgress, scenarioId: string, index: number, callsign: string): GameResult<CampaignProgress> {
  if (!isCampaignProgress(progress) || !validCallsign(callsign) || !Number.isSafeInteger(index) || index < 0) return fail('部隊名が不正です。');
  const roster = progress.veteransByScenario?.[scenarioId];
  if (!roster?.[index] || roster.some((unit, at) => at !== index && unit.callsign === callsign)) return fail('部隊名が不正です。');
  const result = structuredClone(progress);
  result.veteransByScenario![scenarioId]![index]!.callsign = callsign;
  return ok(result);
}

export function isCampaignProgress(value: unknown): value is CampaignProgress {
  if (!isRecord(value)
    || !hasOnlyKeys(value, ['schemaVersion', 'unlockedScenarioIds', 'bestGrades', 'updatedAt',
      ...(Object.hasOwn(value, 'campaignId') ? ['campaignId'] : []),
      ...(Object.hasOwn(value, 'appliedResults') ? ['appliedResults'] : []),
      ...(Object.hasOwn(value, 'predecessors') ? ['predecessors'] : []),
      ...(Object.hasOwn(value, 'veteransByScenario') ? ['veteransByScenario'] : [])])
    || value.schemaVersion !== CAMPAIGN_SCHEMA_VERSION
    || !Array.isArray(value.unlockedScenarioIds) || !isRecord(value.bestGrades)
    || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))
    || new Date(value.updatedAt).toISOString() !== value.updatedAt) return false;
  const campaignId = value.campaignId;
  if (campaignId !== undefined && campaignId !== NORTH_CORRIDOR_ID) return false;
  if (campaignId === NORTH_CORRIDOR_ID) {
    if (!Array.isArray(value.appliedResults) || !value.appliedResults.every(isCampaignAttemptId) || new Set(value.appliedResults).size !== value.appliedResults.length) return false;
  } else if (value.appliedResults !== undefined) return false;
  const { ids: stageIds, successors, scenario } = campaignGraph({ campaignId });
  const stageIdSet = new Set(stageIds);
  const recordedGrades = value.bestGrades;
  const unlocked = value.unlockedScenarioIds;
  if (unlocked.length < 1 || unlocked.length > stageIds.length
    || unlocked[0] !== stageIds[0] || unlocked.some(id => typeof id !== 'string' || !stageIdSet.has(id))
    || stageIds.filter(id => unlocked.includes(id)).join() !== unlocked.join()) return false;
  const unlockedSet = new Set(unlocked as string[]);
  for (let index = 1; index < unlocked.length; index += 1) {
    if (!stageIds.some(id => successors[id]?.includes(unlocked[index] as string) && grades.has(recordedGrades[id] as CampaignGrade))) return false;
  }
  for (const [id, grade] of Object.entries(value.bestGrades)) {
    if (!stageIdSet.has(id) || !grades.has(grade as CampaignGrade) || !unlockedSet.has(id)) return false;
  }
  if (value.veteransByScenario !== undefined) {
    if (!isRecord(value.veteransByScenario)) return false;
    for (const [id, veterans] of Object.entries(value.veteransByScenario)) {
      if (!stageIdSet.has(id) || !Object.hasOwn(value.bestGrades, id) || !Array.isArray(veterans) || veterans.length > 64
        || veterans.some(unit => !isRecord(unit) || !hasOnlyKeys(unit, ['kind', 'experience', ...(Object.hasOwn(unit, 'callsign') ? ['callsign'] : [])])
          || (unit.callsign !== undefined && !validCallsign(unit.callsign))
          || typeof unit.kind !== 'string' || !unitKindSet.has(unit.kind)
          || !Number.isSafeInteger(unit.experience) || (unit.experience as number) < 1 || (unit.experience as number) > MAX_EXPERIENCE)) return false;
      const names = veterans.flatMap(unit => isRecord(unit) && typeof unit.callsign === 'string' ? [unit.callsign] : []);
      if (new Set(names).size !== names.length) return false;
    }
  }
  if (value.predecessors !== undefined) {
    if (!isRecord(value.predecessors) || Object.entries(value.predecessors).some(([id, parent]) => typeof parent !== 'string' || !stageIdSet.has(parent) || !unlockedSet.has(id) || !successors[parent]?.includes(id) || !grades.has(recordedGrades[parent] as CampaignGrade))) return false;
  }
  return stageIds.every(id => scenario(id) !== undefined);
}

export function parseCampaignProgress(serialized: string, campaignId?: typeof NORTH_CORRIDOR_ID): GameResult<CampaignProgress> {
  if (new TextEncoder().encode(serialized).byteLength > MAX_CAMPAIGN_BYTES) return fail('キャンペーンデータが大きすぎます。');
  const parsed = parseBoundedJson(serialized);
  if (!parsed.ok) return fail('キャンペーンデータが壊れています。');
  const value = parsed.value;
  if (!isRecord(value)) return fail('キャンペーンデータの形式が不正です。');
  const migrated = campaignId ? value : migrateCampaign(value);
  if (!migrated) return fail('未対応のキャンペーンデータです。');
  return isCampaignProgress(migrated) && migrated.campaignId === campaignId ? ok(structuredClone(migrated)) : fail('キャンペーンデータの内容が不正です。');
}

export function loadCampaignProgress(storage: StorageLike, campaignId?: typeof NORTH_CORRIDOR_ID): GameResult<CampaignProgress> {
  let raw: string | null;
  try { raw = storage.getItem(campaignId ? NORTH_CORRIDOR_PROGRESS_KEY : CAMPAIGN_STORAGE_KEY); } catch { return fail('キャンペーンデータを読み込めませんでした。'); }
  return raw === null ? ok(createCampaignProgress(undefined, campaignId)) : parseCampaignProgress(raw, campaignId);
}
export function saveCampaignProgress(storage: StorageLike, progress: CampaignProgress): GameResult<void> {
  if (!isCampaignProgress(progress)) return fail('キャンペーンデータの内容が不正です。');
  const serialized = JSON.stringify(progress);
  if (new TextEncoder().encode(serialized).byteLength > MAX_CAMPAIGN_BYTES) return fail('キャンペーンデータが大きすぎます。');
  try { storage.setItem(progress.campaignId ? NORTH_CORRIDOR_PROGRESS_KEY : CAMPAIGN_STORAGE_KEY, serialized); return ok(undefined); }
  catch { return fail('キャンペーンデータを書き込めませんでした。'); }
}

export function recordNorthCorridorResult(progress: CampaignProgress, state: GameState, grade: CampaignGrade, attemptId: string): GameResult<CampaignProgress> {
  if (!isCampaignProgress(progress) || progress.campaignId !== NORTH_CORRIDOR_ID || !isCampaignAttemptId(attemptId) || state.winner !== 'red' || !state.scenarioId)
    return fail('キャンペーンの作戦結果が不正です。');
  if (progress.appliedResults?.includes(attemptId)) return ok(progress);
  const cleared = recordCampaignVictory(progress, state.scenarioId, grade);
  if (!cleared.ok) return cleared;
  const veterans = recordCampaignVeterans(cleared.value, state);
  if (!veterans.ok) return veterans;
  return ok({ ...veterans.value, appliedResults: [...(progress.appliedResults ?? []), attemptId] });
}
