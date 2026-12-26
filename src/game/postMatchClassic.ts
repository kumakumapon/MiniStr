import { postMatch } from './postMatch';
import type { GameCommand } from './session';
import type { GameState, PlayerId } from './types';
import { unitCost } from './units';

function classicStats(initial: GameState) {
  return postMatch<PlayerId, GameState>(initial, ['red', 'blue'], {
    active: (state) => state.activePlayer,
    round: (state) => state.turn,
    cost: (kind) => unitCost(kind, initial.ruleVersion),
  });
}

/** BattleHistory observer. Rewinding or branching starts over with only the retained prefix. */
export function classicPostMatch(initial: GameState) {
  let stats = classicStats(initial);
  function reset(state: GameState) {
    stats = classicStats(state);
  }
  function advance(before: GameState, after: GameState, command: GameCommand) {
    const event = command.type === 'move' ? after.tactics?.lastCombat : undefined;
    const ambush = event?.ambush ? { attacker: { unitId: event.attackerId }, defender: { unitId: event.defenderId, position: event.defenderPosition } } : undefined;
    stats.advance(before, command, after, ambush);
  }
  return { reset, advance, snapshot: () => stats.snapshot() };
}
