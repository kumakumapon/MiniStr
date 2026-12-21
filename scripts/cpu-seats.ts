import { isDeepStrictEqual } from 'node:util';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';

export function rotateOrder<T>(participants: readonly T[], reverse: boolean, offset: number) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= participants.length) throw Error('Invalid turn offset');
  const direction = reverse ? [...participants].reverse() : participants;
  return [...direction.slice(offset), ...direction.slice(0, offset)];
}

type Match = { setup: Record<string, unknown>; result: string; winner: unknown };
// Match the actual starting position to the initial ordinal of its owner.
// A missing cell cannot be treated as a zero win rate.
export function seatResults(rows: Match[]) {
  const matrix = FOUR_ARMY_IDS.map(() => FOUR_ARMY_IDS.map(() => ({ games: 0, wins: 0, naturalWins: 0 })));
  const seen = new Set<string>();
  const winsByArmy = FOUR_ARMY_IDS.map(() => 0);
  let base;
  let natural = 0;
  for (const { setup, result, winner } of rows) {
    const { seed, order, siteArmies, ...settings } = setup;
    if (
      settings.multi !== 'four-homelands' ||
      !Number.isSafeInteger(seed) ||
      !Array.isArray(order) ||
      !Array.isArray(siteArmies) ||
      ![order, siteArmies].every((a) => a.length === 4 && FOUR_ARMY_IDS.every((id) => a.includes(id))) ||
      !order.includes(winner) ||
      !['victory', 'deadline'].includes(result)
    )
      throw Error('Expected completed four-homelands game');
    if (base && !isDeepStrictEqual(base, settings)) throw Error('Mixed trial conditions');
    base = settings;
    const key = JSON.stringify([seed, order, siteArmies]);
    if (seen.has(key)) throw Error('Duplicate seat condition');
    seen.add(key);
    if (result === 'victory') natural++;
    for (const [site, army] of siteArmies.entries()) {
      const cell = matrix[site]![order.indexOf(army)]!;
      cell.games++;
      if (army === winner) {
        cell.wins++;
        if (result === 'victory') cell.naturalWins++;
        winsByArmy[FOUR_ARMY_IDS.indexOf(army)]!++;
      }
    }
  }
  return { games: rows.length, natural, winsByArmy, matrix };
}

// List the army at each physical site before rotating the initial turn order.
export function labelSites<T>(participants: readonly T[], labels: string) {
  if (labels.length !== participants.length || new Set(labels).size !== participants.length || ![...labels].every((c) => /^[1-4]$/.test(c) && Number(c) <= participants.length))
    throw Error('Invalid site permutation');
  return [...labels].map((c) => participants[Number(c) - 1]!);
}
