import { dailyCoastalConditions, dailyMultiConditions, type DailyMultiConditions, type DailyRecord } from './dailyChallenge';
import { createExpandedBattleMap } from './expandedBattleMap';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import type { FourArmyCommand, FourArmyMap, FourArmyState } from './fourArmyEngine';
import { COASTAL_AIR_SETUP, inFourArmyStartZone } from './fourArmySetup';
import { naturalRandom } from './naturalTerrain';
import { canonicalOperationValue } from './operationRecords';
import { SEA_AIR_RULE_VERSION, type GameResult } from './types';

export const DAILY_MULTI_CPU = 'four-army-cpu-v10';
export const dailyMultiCpu = (day: DailyMultiConditions) => (day.generation === 'd4' ? ('four-army-cpu-v14' as const) : DAILY_MULTI_CPU);

/** Keep the roads, crossings, objectives and deployment areas of layout 5 passable. */
export function dailyMultiMap(day: DailyMultiConditions): GameResult<FourArmyMap> {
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
    ...(coastal ? {} : { siteArmies }),
    seed: day.seed,
    ending: 'short',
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
  return made;
}

/** Recognise verified save snapshots, including after midnight and on rematch. */
export function dailyMultiOrigin(map: FourArmyMap): DailyMultiConditions | undefined {
  const date = String(map.seed).replace(/^(20\d\d)(\d\d)(\d\d)$/, '$1-$2-$3');
  const day = map.setup?.version === COASTAL_AIR_SETUP ? dailyCoastalConditions(date) : dailyMultiConditions(date);
  if (!day || map.match?.sourceMapId !== day.source || !Array.isArray(map.order) || map.order.length !== day.count) return;
  const expected = dailyMultiMap(day);
  return expected.ok && canonicalOperationValue(expected.value) === canonicalOperationValue(map) ? day : undefined;
}

/** Commands are supplied by the live session, or by the archive verifier on resume. */
export function dailyMultiRecord(day: DailyMultiConditions, map: FourArmyMap, final: FourArmyState, commands: readonly FourArmyCommand[], now: Date): DailyRecord | undefined {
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
