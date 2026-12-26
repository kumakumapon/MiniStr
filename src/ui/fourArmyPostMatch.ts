import { createFourArmyState, replayFourArmyCommands, type FourArmyCommand, type FourArmyMap, type FourArmyState } from '../game/fourArmyEngine';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { fourArmyRuleVersion } from '../game/fourArmyRules';
import { postMatch, type PostMatch } from '../game/postMatch';
import { fourArmyParticipants } from '../game/smallBattle';
import { unitCost } from '../game/units';

/** Rebuild on request from the authoritative command list, not the last 128 observed events. */
export async function fourArmyPostMatch(
  map: FourArmyMap,
  commands: readonly FourArmyCommand[],
  signal: AbortSignal,
  progress: (processed: number) => void,
): Promise<PostMatch<FourArmyId> | undefined> {
  if (signal.aborted) return;
  const initial = createFourArmyState(map);
  if (!initial.ok) return;
  const stats = postMatch<FourArmyId, FourArmyState>(initial.value, fourArmyParticipants(map), {
    round: (state) => state.decision?.round ?? state.round.round,
    active: (state) => (state.outcome.type === 'ongoing' && !state.paused && state.round.phase === 'active' ? state.round.order[state.round.index] : undefined),
    cost: (kind) => unitCost(kind, fourArmyRuleVersion(map.rules)),
    // A fuel death can skip an entire turn inside one transition. Its income
    // was still credited, unlike surrender or combat elimination.
    extraIncome: (before, after) =>
      after.eliminations
        .slice(before.eliminations.length)
        .filter(({ army, reason }) => reason !== 'surrender' && after.players[army].gold > before.players[army].gold)
        .map(({ army }) => army),
  });
  const replay = replayFourArmyCommands(initial.value, commands, stats.advance);
  let processed = 0;
  let start = performance.now();
  let next = replay.next();
  while (!next.done) {
    processed++;
    if (performance.now() - start >= 12) {
      progress(processed);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (signal.aborted) return;
      start = performance.now();
    }
    next = replay.next();
  }
  // Losing a single army is not the end of a match.
  if (!next.value.ok || next.value.value.outcome.type === 'ongoing') return;
  return stats.snapshot();
}
