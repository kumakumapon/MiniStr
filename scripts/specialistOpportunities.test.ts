import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import type { GameResult } from '../src/game/types';
import { specialistOpportunity } from './specialistOpportunities';

function take<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
it('distinguishes owning an airport, affording a unit and being able to order it on an actual turn', () => {
  const map = take(
    createExpandedBattleMap({
      sourceMapId: 'strait-revised',
      layoutVersion: latestExpandedBattleLayout('strait-revised', 4),
      setupVersion: 2,
      rules: { version: 2, tactics: true },
      seed: 37801,
    }),
  );
  let s = take(createFourArmyState(map));
  const west = take(observeFourArmy(s, 'army1'));
  expect(specialistOpportunity(west, 'transportHelicopter')).toMatchObject({ facility: false, funded: false, legal: false });
  while (s.round.order[s.round.index] !== 'army3') s = take(applyFourArmyCommand(s, { type: 'endTurn', actor: s.round.order[s.round.index]! }));
  const island = take(observeFourArmy(s, 'army3'));
  expect(specialistOpportunity(island, 'transportHelicopter')).toMatchObject({ facility: true, funded: true, legal: true, role: false });
  expect(specialistOpportunity({ ...island, player: { ...island.player, gold: 0 } }, 'transportHelicopter')).toMatchObject({ facility: true, funded: false, legal: false });
  expect(specialistOpportunity({ ...island, visible: [] }, 'transportHelicopter').legal).toBe(false);
  const cmd = specialistOpportunity(island, 'transportHelicopter').purchase!;
  expect(applyFourArmyCommand(s, cmd).ok).toBe(true);
});
