import { DAILY_D2_TEMPLATES, dailyD2Scenario, dailyD2Templates, type DailyD2Template, type DailyRole } from './dailyTerrainD2';
import { dailyD5Scenario } from './dailyTerrainD5';
import { dailyD6Scenario } from './dailyTerrainD6';
import { parseBoundedJson } from './jsonBoundary';
import { generateSymmetricMap, type MapGenerationOptions } from './mapGenerator';
import { loadScenarioDefinitions, scenarioDefinitionToData, scenarioForState, type ScenarioDefinition } from './maps';
import { canonicalOperationValue, replayOperationOutcome } from './operationRecords';
import { isGameState, matchesScenarioInitialState, withinReplayBudget, type GameCommand, type StorageLike } from './session';
import { CURRENT_RULE_VERSION, FINITE_SUPPLY_RULE_VERSION, SEA_AIR_RULE_VERSION, ruleVersions, type GameResult, type GameState, type PlayerId } from './types';

/**
 * Daily challenge (#230). Today's battlefield is derived from the UTC date alone, with no
 * server and no randomness beyond the date. Each derivation generation is frozen: a past
 * date must keep producing the same battlefield, so a changed table becomes `d2`, never an
 * edit of `d1`.
 */
export const DAILY_RECORDS_KEY = 'ministr.daily.records';
export const WEEKLY_RECORDS_KEY = 'ministr.weekly.records';
export const DAILY_GOAL_KEY = 'ministr.daily.goal';
export const MAX_DAILY_RECORDS = 60;
export const MAX_DAILY_RECORD_BYTES = 32_000;
export const DAILY_GENERATIONS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'] as const;
export const DAILY_D2_START = '2026-12-01';
export const DAILY_COASTAL_START = '2026-12-14';
export const DAILY_D5_START = '2026-12-21';
export const DAILY_D6_START = '2026-12-25';
export type DailyGeneration = (typeof DAILY_GENERATIONS)[number];
export const isDailyGeneration = (value: unknown): value is DailyGeneration => DAILY_GENERATIONS.some((generation) => generation === value);
export type DailyPreset = 'standard' | 'frontline';

export type DailyConditions = {
  /** UTC calendar date. */
  date: string;
  weekly?: true;
  size: MapGenerationOptions['size'];
  sea: MapGenerationOptions['sea'];
  seed: string;
  code: string;
} & ({ generation: 'd1'; preset: DailyPreset } | { generation: 'd2' | 'd5' | 'd6'; preset: 'natural'; template: DailyD2Template; role: DailyRole });
export interface DailyRecord {
  date: string;
  generation: DailyGeneration;
  ruleVersion: NonNullable<GameState['ruleVersion']>;
  bestTurns: number;
  bestLosses: number;
  bestRemainingHp?: number;
  updatedAt: string;
}
export interface DailyRecords {
  schemaVersion: 1;
  /** Newest date first. */
  records: DailyRecord[];
}
export interface DailyMatchContext {
  difficulty: 'easy' | 'normal' | 'hard';
  matchMode: 'cpu' | 'hotseat' | 'spectate';
  humanPlayer?: PlayerId;
}

/**
 * Frozen d1 derivation table: every size x sea x preset combination whose balance review
 * (docs/reviews/230-daily-balance.md) did not find an extreme first/second-player skew.
 * Append-only per generation: never reorder or remove, or past dates change.
 */
export const DAILY_TABLE_D1: readonly (readonly [MapGenerationOptions['size'], MapGenerationOptions['sea'], DailyPreset])[] = [
  [16, 'none', 'standard'],
  [16, 'none', 'frontline'],
  [16, 'coast', 'standard'],
  [16, 'coast', 'frontline'],
  [16, 'ocean', 'standard'],
  [16, 'ocean', 'frontline'],
  [20, 'none', 'standard'],
  [20, 'none', 'frontline'],
  [20, 'coast', 'standard'],
  [20, 'coast', 'frontline'],
  [20, 'ocean', 'standard'],
  [20, 'ocean', 'frontline'],
  [24, 'none', 'standard'],
  [24, 'none', 'frontline'],
  [24, 'coast', 'standard'],
  [24, 'coast', 'frontline'],
  [24, 'ocean', 'standard'],
  [24, 'ocean', 'frontline'],
];

const fail = <T>(error: string): GameResult<T> => ({ ok: false, error });
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).length === keys.length && Object.keys(value).every((key) => keys.includes(key));
const emptyRecords = (): DailyRecords => ({ schemaVersion: 1, records: [] });

export const DAILY_ERRORS = {
  notDaily: 'この対局は日替わりチャレンジではありません。',
  deployment: '編成を変更した対局は日替わりチャレンジの記録対象外です。',
  difficulty: '難易度が普通ではない対局は日替わりチャレンジの記録対象外です。',
  matchMode: '人間の赤軍対CPU以外の対局は日替わりチャレンジの記録対象外です。',
  rules: '補給方式などのルールが標準と異なる対局は日替わりチャレンジの記録対象外です。',
  unfinished: '赤軍が勝利した対局だけを記録します。',
  history: '対局の履歴が不正です。',
} as const;

/** UTC calendar date of `now` (`YYYY-MM-DD`); the clock is injected so tests and e2e can fix it. */
export function dailyDateKey(now: Date): string {
  if (!Number.isFinite(now.getTime())) throw new RangeError('Invalid date');
  return now.toISOString().slice(0, 10);
}
export function isDailyDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function fnv1a(text: string): number {
  let hash = 2166136261;
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 16777619);
  return hash >>> 0;
}

function dailyTemplate(date: string): DailyD2Template {
  const day = Math.trunc(Date.parse(date) / 86400000);
  return dailyD2Templates[day % dailyD2Templates.length]!;
}

function dailyGeneration(date: string): DailyConditions['generation'] {
  if (typeof date !== 'string') return 'd1';
  if (date >= DAILY_D6_START && dailyTemplate(date) === 'ridge-pass') return 'd6';
  if (date >= DAILY_D5_START) return 'd5';
  return date >= DAILY_D2_START ? 'd2' : 'd1';
}

export function dailyConditions(date: string, generation: DailyConditions['generation'] = dailyGeneration(date)): GameResult<DailyConditions> {
  if (!isDailyDate(date)) return fail('日付が不正です。');
  const supported = generation === 'd1' || generation === 'd2' || (generation === 'd5' && date >= DAILY_D5_START) || (generation === 'd6' && date >= DAILY_D6_START);
  if (!supported) return fail('日替わりの版が不正です。');
  // Every natural generation uses the d2 dimensions and battle seed for that date.
  const hash = fnv1a(`daily-${generation === 'd1' ? 'd1' : 'd2'}:${date}`);
  const compact = date.replaceAll('-', '');
  if (generation !== 'd1') {
    const template = dailyTemplate(date);
    if (generation === 'd6' && template !== 'ridge-pass') return fail('日替わりの版が不正です。');
    const { role, form } = DAILY_D2_TEMPLATES[template];
    const size = ([16, 20, 24, 32] as const)[(hash >>> 12) % 4]!;
    const sea = form === 'ocean' ? 'ocean' : form === 'ridge' || form === 'river' ? 'none' : 'coast';
    const seed = `D2-${compact}`;
    return { ok: true, value: { generation, date, size, sea, preset: 'natural', template, role, seed, code: `${generation.toUpperCase()}-${compact}-${template}` } };
  }
  const [size, sea, preset] = DAILY_TABLE_D1[((hash ^ (hash >>> 16)) >>> 0) % DAILY_TABLE_D1.length]!;
  return { ok: true, value: { generation, date, size, sea, preset, seed: `D${compact}`, code: `D1-${compact}-v${preset === 'frontline' ? 3 : 2}` } };
}

/** The UTC rotation starts with the natural two-army challenge on December 1. */
export function dailyMultiConditions(date: string) {
  if (!isDailyDate(date) || date < DAILY_D2_START) return;
  const slot = ((Date.parse(date) - Date.parse(DAILY_D2_START)) / 86_400_000) % 3;
  if (slot === 0) return;
  const count = slot === 1 ? 3 : 4;
  const source = (['canyon', 'marsh', 'river'] as const)[fnv1a('daily-d3:' + date) % 3]!;
  const compact = date.replaceAll('-', '');
  return { generation: 'd3' as const, date, count, source, seed: Number(compact), code: `D3-${compact}-${count}-${source}` } as const;
}
/** A weekly trial with the sea-and-air opening. The date and generation fix the entire start. */
export function dailyCoastalConditions(date: string) {
  if (!isDailyDate(date) || date < DAILY_COASTAL_START) return;
  const days = (Date.parse(date) - Date.parse(DAILY_COASTAL_START)) / 86_400_000;
  if (days % 7 !== 0) return;
  const count = days % 14 === 0 ? 3 : 4;
  const compact = date.replaceAll('-', '');
  return { generation: 'd4' as const, date, count, source: 'strait' as const, seed: Number(compact), code: `D4-${compact}-${count}-strait` } as const;
}
export type DailyMultiConditions = NonNullable<ReturnType<typeof dailyMultiConditions> | ReturnType<typeof dailyCoastalConditions>>;

export function scheduledDaily(date: string): GameResult<DailyConditions | DailyMultiConditions> {
  const multi = dailyCoastalConditions(date) ?? dailyMultiConditions(date);
  return multi ? { ok: true, value: multi } : dailyConditions(date);
}

/**
 * W1 is a separate two-army series. The start of a week, seed and terrain
 * generation all derive from UTC, even if the match is resumed on a later date.
 */
export function weeklyConditions(date: string): DailyConditions | undefined {
  if (!isDailyDate(date)) return;
  const monday = new Date(date);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const start = dailyDateKey(monday);
  const generation = start >= DAILY_D6_START && dailyTemplate(start) === 'ridge-pass' ? 'd6' : start >= DAILY_D5_START ? 'd5' : 'd2';
  const day = dailyConditions(start, generation);
  if (!day.ok || day.value.generation === 'd1') return;
  const seed = 'W1-' + start.replaceAll('-', '');
  return { ...day.value, weekly: true, seed, code: seed + '-' + day.value.template };
}

export function challengeScenario(conditions: DailyConditions): GameResult<ScenarioDefinition> {
  if (!conditions.weekly) return dailyScenario(conditions.date, conditions.generation);
  const week = weeklyConditions(conditions.date);
  if (!week || week.generation === 'd1') return fail('週間チャレンジの週が不正です。');
  const made = week.generation === 'd6' ? dailyD6Scenario(week) : week.generation === 'd5' ? dailyD5Scenario(week) : dailyD2Scenario(week);
  return made.ok ? { ok: true, value: { ...made.value, id: 'weekly-' + week.code.toLowerCase() } } : made;
}

/** The canonical definition of a date, normalized exactly as a saved or loaded scenario would be. */
export function dailyScenario(date: string, generation: DailyConditions['generation'] = dailyGeneration(date)): GameResult<ScenarioDefinition> {
  const conditions = dailyConditions(date, generation);
  if (!conditions.ok) return conditions;
  if (conditions.value.generation === 'd2') return dailyD2Scenario(conditions.value);
  if (conditions.value.generation === 'd5') return dailyD5Scenario(conditions.value);
  if (conditions.value.generation === 'd6') return dailyD6Scenario(conditions.value);
  const { size, sea, seed, preset } = conditions.value;
  const generated = generateSymmetricMap({ size, sea, seed, ...(preset === 'frontline' ? { preset } : {}) });
  if (!generated.ok) return generated;
  const loaded = loadScenarioDefinitions([scenarioDefinitionToData(generated.value)]);
  return loaded.ok ? { ok: true, value: loaded.value[0]! } : loaded;
}

const idPattern = /^generated-v(2|3-frontline)-(\d+)-(none|coast|ocean)-D(\d{8})$/;
const naturalId = /^daily-(d2|d5|d6)-(\d{8})-([a-z-]+)$/;
const expandedDate = (digits: string) => `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;

/** Read the origin's generation so that saved d1 matches keep their frozen data. */
export function dailyConditionsForScenario(id: string): DailyConditions | undefined {
  const weekly = /^weekly-w1-(\d{8})-[a-z-]+$/.exec(id);
  if (weekly) {
    const week = weeklyConditions(expandedDate(weekly[1]!));
    return week && id === 'weekly-' + week.code.toLowerCase() ? week : undefined;
  }
  const natural = naturalId.exec(id);
  if (natural) {
    const generation = natural[1] as Exclude<DailyConditions['generation'], 'd1'>;
    const result = dailyConditions(expandedDate(natural[2]!), generation);
    return result.ok && result.value.generation !== 'd1' && result.value.template === natural[3] ? result.value : undefined;
  }
  const match = idPattern.exec(id);
  if (!match) return undefined;
  const conditions = dailyConditions(expandedDate(match[4]!), 'd1');
  if (!conditions.ok) return undefined;
  const { size, sea, preset } = conditions.value;
  return Number(match[2]) === size && match[3] === sea && (match[1] === '3-frontline') === (preset === 'frontline') ? conditions.value : undefined;
}
export const dailyDateOfScenarioId = (id: string): string | undefined => dailyConditionsForScenario(id)?.date;
export const isDailyScenarioId = (id: string): boolean => dailyConditionsForScenario(id) !== undefined;

/**
 * Full-data equality. An absent opening bonus and an explicit 0 are the same rule (the
 * deployment planner writes the explicit form even for the default army), so only that
 * one difference is normalized; every unit, tile, seed and objective is compared.
 */
function sameDefinition(left: ScenarioDefinition, right: ScenarioDefinition): boolean {
  const normalize = (scenario: ScenarioDefinition) => {
    const data = scenarioDefinitionToData(scenario);
    return canonicalOperationValue({ ...data, firstPlayerBonus: data.firstPlayerBonus ?? 0, secondPlayerBonus: data.secondPlayerBonus ?? 0 });
  };
  return normalize(left) === normalize(right);
}
/** True only when the definition is exactly the canonical one for its date (forces, budget, seed included). */
export function isStandardDailyDefinition(scenario: ScenarioDefinition): boolean {
  const conditions = dailyConditionsForScenario(scenario.id);
  const canonical = conditions && challengeScenario(conditions);
  return !!canonical?.ok && sameDefinition(scenario, canonical.value);
}

/**
 * The date and code of a turn-one state that is exactly the date's canonical match. The
 * embedded snapshot is compared in full, so a changed deployment is never mistaken for it.
 */
export function dailyMatchOf(initial: GameState): DailyConditions | undefined {
  const conditions = dailyConditionsForScenario(initial.scenarioId ?? '');
  if (!conditions || initial.scenarioSnapshot === undefined) return undefined;
  const canonical = challengeScenario(conditions);
  const actual = scenarioForState(initial);
  if (!canonical.ok || !actual || !sameDefinition(actual, canonical.value) || !matchesScenarioInitialState(initial, actual)) return undefined;
  return conditions;
}

/** Whether a finished match may be recorded, and the figures to record. The caller supplies the live settings. */
export function dailyVictory(
  initial: GameState,
  final: GameState,
  commands: readonly GameCommand[],
  context: DailyMatchContext,
  now: Date = new Date(),
): GameResult<{ record: DailyRecord; code: string }> {
  const date = dailyDateOfScenarioId(initial.scenarioId ?? '');
  if (date === undefined) return fail(DAILY_ERRORS.notDaily);
  if (initial.turn !== 1 || initial.activePlayer !== 'red' || initial.winner || !isGameState(initial) || !isGameState(final)) return fail(DAILY_ERRORS.history);
  const match = dailyMatchOf(initial);
  if (!match) return fail(DAILY_ERRORS.deployment);
  if (context.matchMode !== 'cpu' || (context.humanPlayer !== undefined && context.humanPlayer !== 'red')) return fail(DAILY_ERRORS.matchMode);
  if (context.difficulty !== 'normal') return fail(DAILY_ERRORS.difficulty);
  if (initial.ruleVersion === undefined || initial.ruleVersion < FINITE_SUPPLY_RULE_VERSION || initial.ruleVersion > CURRENT_RULE_VERSION) return fail(DAILY_ERRORS.rules);
  if (final.winner !== 'red') return fail(DAILY_ERRORS.unfinished);
  if (!withinReplayBudget(initial, commands.length)) return fail(DAILY_ERRORS.history);
  const outcome = replayOperationOutcome(initial, final, commands);
  if (!outcome.ok) return outcome;
  return {
    ok: true,
    value: {
      code: match.code,
      record: {
        date,
        generation: match.generation,
        ruleVersion: initial.ruleVersion,
        bestTurns: outcome.value.turns,
        bestLosses: outcome.value.losses,
        ...(match.generation !== 'd1' && match.role === 'defend'
          ? { bestRemainingHp: final.units.filter((unit) => unit.owner === 'red').reduce((hp, unit) => hp + unit.hp, 0) }
          : {}),
        updatedAt: now.toISOString(),
      },
    },
  };
}

export function parseDailyRecords(text: string, weekly = false): GameResult<DailyRecords> {
  if (new TextEncoder().encode(text).byteLength > MAX_DAILY_RECORD_BYTES) return fail('日替わりチャレンジの記録が大きすぎます。');
  const parsed = parseBoundedJson(text, MAX_DAILY_RECORD_BYTES);
  if (!parsed.ok) return parsed;
  const value = parsed.value;
  if (!isRecord(value) || !onlyKeys(value, ['schemaVersion', 'records']) || value.schemaVersion !== 1 || !Array.isArray(value.records) || value.records.length > MAX_DAILY_RECORDS)
    return fail('日替わりチャレンジの記録の形式または件数が不正です。');
  const keys = new Set<string>();
  const records: DailyRecord[] = [];
  for (const raw of value.records) {
    if (!isRecord(raw)) return fail('日替わりチャレンジの記録の項目が不正です。');
    const definition =
      isDailyDate(raw.date) && (raw.generation === 'd2' || raw.generation === 'd5' || raw.generation === 'd6') ? dailyConditions(raw.date, raw.generation) : undefined;
    const defense = definition?.ok && definition.value.generation !== 'd1' && definition.value.role === 'defend';
    if (!onlyKeys(raw, ['date', 'generation', 'ruleVersion', 'bestTurns', 'bestLosses', 'updatedAt', ...(defense ? ['bestRemainingHp'] : [])]))
      return fail('日替わりチャレンジの記録の項目が不正です。');
    if (
      !isDailyDate(raw.date) ||
      (raw.generation === 'd3' && (!dailyMultiConditions(raw.date) || raw.ruleVersion !== 14)) ||
      (raw.generation === 'd4' && (!dailyCoastalConditions(raw.date) || raw.ruleVersion !== SEA_AIR_RULE_VERSION)) ||
      ((raw.generation === 'd5' || raw.generation === 'd6') && !definition?.ok) ||
      !isDailyGeneration(raw.generation) ||
      !ruleVersions.includes(raw.ruleVersion as never) ||
      !Number.isSafeInteger(raw.bestTurns) ||
      (raw.bestTurns as number) < 1 ||
      (raw.bestTurns as number) > 1000 ||
      !Number.isSafeInteger(raw.bestLosses) ||
      (raw.bestLosses as number) < 0 ||
      (raw.bestLosses as number) > 1000 ||
      (!!defense && (!Number.isSafeInteger(raw.bestRemainingHp) || (raw.bestRemainingHp as number) < 0 || (raw.bestRemainingHp as number) > 12800)) ||
      typeof raw.updatedAt !== 'string' ||
      raw.updatedAt.length > 40 ||
      !Number.isFinite(Date.parse(raw.updatedAt))
    )
      return fail('日替わりチャレンジの記録の値が不正です。');
    if (weekly) {
      const week = weeklyConditions(raw.date);
      if (!week || raw.date !== week.date || raw.generation !== week.generation) return fail('週間記録の対象週が不正です。');
    }
    const key = `${raw.generation}/${raw.date}`;
    if (keys.has(key)) return fail('同じ日付の記録が重複しています。');
    keys.add(key);
    records.push({ ...(raw as unknown as DailyRecord) });
  }
  records.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { ok: true, value: { schemaVersion: 1, records } };
}
export function loadDailyRecords(storage: StorageLike, weekly = false): GameResult<DailyRecords> {
  try {
    const text = storage.getItem(weekly ? WEEKLY_RECORDS_KEY : DAILY_RECORDS_KEY);
    return text === null ? { ok: true, value: emptyRecords() } : parseDailyRecords(text, weekly);
  } catch {
    return fail('日替わりチャレンジの記録を読み出せませんでした。');
  }
}

export interface DailySaveResult {
  catalog: DailyRecords;
  changed: boolean;
  retained: boolean;
  newerRules?: true;
}

/** Compare scores only within the newest rules for each date and generation. */
export function saveDailyVictory(storage: StorageLike, candidate: DailyRecord, weekly = false): GameResult<DailySaveResult> {
  const checked = parseDailyRecords(JSON.stringify({ schemaVersion: 1, records: [candidate] }), weekly);
  if (!checked.ok) return checked;
  candidate = checked.value.records[0]!;
  const loaded = loadDailyRecords(storage, weekly);
  if (!loaded.ok) return loaded;
  const existing = loaded.value.records.find((record) => record.date === candidate.date && record.generation === candidate.generation);
  // A resumed match can finish after a newer version has already recorded a win.
  if (existing && existing.ruleVersion > candidate.ruleVersion) return { ok: true, value: { catalog: loaded.value, changed: false, retained: true, newerRules: true } };
  let merged = candidate;
  if (existing?.ruleVersion === candidate.ruleVersion) {
    if (candidate.bestRemainingHp !== undefined) {
      if (candidate.bestLosses > existing.bestLosses || (candidate.bestLosses === existing.bestLosses && candidate.bestRemainingHp <= existing.bestRemainingHp!)) merged = existing;
    } else {
      merged = {
        ...existing,
        bestTurns: Math.min(existing.bestTurns, candidate.bestTurns),
        bestLosses: Math.min(existing.bestLosses, candidate.bestLosses),
        updatedAt: candidate.updatedAt,
      };
    }
  }
  if (
    existing &&
    existing.ruleVersion === merged.ruleVersion &&
    existing.bestTurns === merged.bestTurns &&
    existing.bestLosses === merged.bestLosses &&
    existing.bestRemainingHp === merged.bestRemainingHp
  )
    return { ok: true, value: { catalog: loaded.value, changed: false, retained: true } };
  const next = [...loaded.value.records.filter((record) => record !== existing), merged]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, MAX_DAILY_RECORDS);
  if (!next.includes(merged)) return { ok: true, value: { catalog: loaded.value, changed: false, retained: false } };
  const text = JSON.stringify({ schemaVersion: 1, records: next });
  const validated = parseDailyRecords(text, weekly);
  if (!validated.ok) return validated;
  try {
    storage.setItem(weekly ? WEEKLY_RECORDS_KEY : DAILY_RECORDS_KEY, text);
    return { ok: true, value: { catalog: validated.value, changed: true, retained: true } };
  } catch {
    return fail('日替わりチャレンジの記録を保存できませんでした。既存記録は保持されています。');
  }
}
export function deleteDailyRecord(storage: StorageLike, date: string, generation?: DailyGeneration): GameResult<DailyRecords> {
  const loaded = loadDailyRecords(storage);
  if (!loaded.ok) return loaded;
  const remaining = loaded.value.records.filter((record) => record.date !== date || (generation !== undefined && record.generation !== generation));
  if (remaining.length === loaded.value.records.length) return fail('削除する記録がありません。');
  const catalog: DailyRecords = { schemaVersion: 1, records: remaining };
  try {
    storage.setItem(DAILY_RECORDS_KEY, JSON.stringify(catalog));
    return { ok: true, value: catalog };
  } catch {
    return fail('日替わりチャレンジの記録を削除できませんでした。');
  }
}
export function resetDailyRecords(storage: StorageLike): GameResult<DailyRecords> {
  try {
    storage.removeItem(DAILY_RECORDS_KEY);
    return { ok: true, value: emptyRecords() };
  } catch {
    return fail('日替わりチャレンジの記録を初期化できませんでした。');
  }
}

/** Optional personal target. A qualifying victory is always required. */
export function dailyGoal(value: string | null) {
  if (!value || !/^(losses:(0|[1-9]\d?)|turns:[1-9]\d?)$/.test(value)) return;
  return { losses: value.startsWith('losses:'), limit: Number(value.split(':')[1]) };
}
