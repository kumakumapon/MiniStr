import { dailyCoastalConditions, dailyMultiConditions, type DailyMultiConditions, type DailyRecord } from './dailyChallenge';
import { createExpandedBattleMap, type ExpandedBattleOptions } from './expandedBattleMap';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { createFourArmyState, type FourArmyCommand, type FourArmyMap, type FourArmyState } from './fourArmyEngine';
import { applyFourArmyHandicap } from './fourArmyHandicap';
import { COASTAL_AIR_SETUP, inFourArmyStartZone } from './fourArmySetup';
import { naturalRandom } from './naturalTerrain';
import { canonicalOperationValue } from './operationRecords';
import { isExpandedBattle, isSmallBattle } from './smallBattle';
import { SEA_AIR_RULE_VERSION, type GameResult } from './types';

export const DAILY_MULTI_CPU = 'four-army-cpu-v10';
export const dailyMultiCpu = (day: DailyMultiConditions) => (day.generation === 'd4' ? ('four-army-cpu-v14' as const) : DAILY_MULTI_CPU);
export type DailyPracticeOptions = Pick<ExpandedBattleOptions, 'teams' | 'allianceRules' | 'handicap' | 'deadlineScoring' | 'ending' | 'siteArmies' | 'order'>;

/** Keep the roads, crossings, objectives and deployment areas of layout 5 passable. */
export function dailyMultiMap(day: DailyMultiConditions, practice?: DailyPracticeOptions): GameResult<FourArmyMap> {
  const random = naturalRandom(day.code);
  const participants = FOUR_ARMY_IDS.slice(0, day.count);
  const siteArmies = [...participants];
  for (let i = siteArmies.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [siteArmies[i], siteArmies[j]] = [siteArmies[j]!, siteArmies[i]!];
  }
  const coastal = day.generation === 'd4';
  const made = createExpandedBattleMap({
    sourceMapId: day.source,
    layoutVersion: coastal ? 21 : 5,
    setupVersion: coastal ? COASTAL_AIR_SETUP : 2,
    participants,
    ...(coastal ? {} : { siteArmies: practice?.siteArmies ?? siteArmies }),
    ...(practice ? { teams: practice.teams, allianceRules: practice.allianceRules, order: practice.order, deadlineScoring: practice.deadlineScoring } : {}),
    seed: day.seed,
    ending: practice?.ending ?? 'short',
    rules: { version: coastal ? 2 : 1, tactics: true },
  });
  if (!made.ok) return made;
  const { board, setup } = made.value;
  const zones = Object.values(setup!.startZones);
  board.terrain.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile.kind === 'plain' && !zones.some((zone) => inFourArmyStartZone({ x, y }, zone)) && random() < 0.18) tile.kind = 'forest';
    }),
  );
  if (practice && isExpandedBattle(made.value.match)) {
    const match = {
      ...made.value.match,
      dailyPractice: day.generation,
      ...(practice.handicap !== undefined ? { handicap: practice.handicap } : {}),
    };
    if (!isSmallBattle(match)) return { ok: false, error: '日替わり練習の開始条件が不正です。' };
    if (match.handicap) match.handicap = structuredClone(match.handicap);
    made.value.match = match;
    applyFourArmyHandicap(made.value);
    const checked = createFourArmyState(made.value);
    if (!checked.ok) return checked;
  }
  return made;
}

const dateFromDailySeed = (seed: number) => String(seed).replace(/^(20\d\d)(\d\d)(\d\d)$/, '$1-$2-$3');
export function dailyPracticeConditions(map: FourArmyMap): DailyMultiConditions | undefined {
  const match = map.match;
  if (!isExpandedBattle(match) || !match.dailyPractice) return;
  const date = dateFromDailySeed(map.seed);
  const day = match.dailyPractice === 'd4' ? dailyCoastalConditions(date) : dailyMultiConditions(date);
  if (day?.source === match.sourceMapId && day.count === match.participants.length) return day;
}
export function recreateDailyPractice(map: FourArmyMap): GameResult<FourArmyMap> | undefined {
  const day = dailyPracticeConditions(map);
  const match = map.match;
  if (!day || !isExpandedBattle(match)) return;
  return dailyMultiMap(day, {
    teams: match.teams,
    allianceRules: match.allianceRules,
    order: match.initialOrder,
    siteArmies: match.siteArmies,
    ending: match.ending,
    handicap: match.handicap,
    deadlineScoring: match.deadlineScoring,
  });
}

/** Recognise verified save snapshots, including after midnight and on rematch. */
export function dailyMultiOrigin(map: FourArmyMap): DailyMultiConditions | undefined {
  if (isExpandedBattle(map.match) && map.match.dailyPractice) return;
  const date = dateFromDailySeed(map.seed);
  const day = map.setup?.version === COASTAL_AIR_SETUP ? dailyCoastalConditions(date) : dailyMultiConditions(date);
  if (!day || map.match?.sourceMapId !== day.source || !Array.isArray(map.order) || map.order.length !== day.count) return;
  const expected = dailyMultiMap(day);
  return expected.ok && canonicalOperationValue(expected.value) === canonicalOperationValue(map) ? day : undefined;
}

/** Commands are supplied by the live session, or by the archive verifier on resume. */
export function dailyMultiRecord(day: DailyMultiConditions, map: FourArmyMap, final: FourArmyState, commands: readonly FourArmyCommand[], now: Date): DailyRecord | undefined {
  if (isExpandedBattle(map.match) && map.match.dailyPractice) return;
  if (final.outcome.type !== 'victory' || final.outcome.winner !== 'army1') return;
  const initial = map.units.filter((unit) => unit.owner === 'army1').length;
  const surviving = final.units.filter((unit) => unit.owner === 'army1').length;
  const produced = commands.filter((command) => command.actor === 'army1' && command.type === 'produce').length;
  const merged = commands.filter((command) => command.actor === 'army1' && command.type === 'merge').length;
  return {
    generation: day.generation,
    date: day.date,
    ruleVersion: day.generation === 'd4' ? SEA_AIR_RULE_VERSION : 14,
    bestTurns: final.decision?.round ?? final.round.round,
    bestLosses: initial + produced - merged - surviving,
    updatedAt: now.toISOString(),
  };
}
