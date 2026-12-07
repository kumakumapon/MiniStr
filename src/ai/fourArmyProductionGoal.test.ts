import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { force, valueOf } from '../game/operations.fixture';
import { chooseFourArmyCpuCommand } from './fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from './fourArmyCpuVersion';

it.each([3, 4] as const)('still offers normal production when the %i-army limit increases from twelve to sixteen', (count) => {
  const sourceMapId = 'outpost';
  const map = valueOf(createExpandedBattleMap({ sourceMapId, participants: FOUR_ARMY_IDS.slice(0, count), layoutVersion: latestExpandedBattleLayout(sourceMapId, count) }));
  const template = valueOf(createFourArmyState(map));
  const red = template.units.filter((unit) => unit.owner === 'army1');
  const occupied = new Set(template.units.map(({ position }) => `${position?.x},${position?.y}`));
  const recruits = template.board.terrain.flatMap((row, y) =>
    row.flatMap((tile, x) => (tile.kind === 'plain' && !occupied.has(`${x},${y}`) ? [{ ...force(`reserve-${x}-${y}`, 'infantry', x, y), owner: 'army1' as const }] : [])),
  );
  const stateWith = (limit: number, units: number) => ({
    ...template,
    setup: { ...template.setup!, unitLimitPerArmy: limit },
    units: [...template.units.filter((unit) => unit.owner !== 'army1'), ...[...red, ...recruits].slice(0, units).map((unit) => ({ ...unit, hasMoved: true, hasActed: true }))],
    players: { ...template.players, army1: { ...template.players.army1, gold: 50_000 } },
  });
  const options = { difficulty: 'normal', policy: 'balanced' } as const;
  const plan = (state: ReturnType<typeof stateWith>) => chooseFourArmyCpuCommand(valueOf(observeFourArmy(state, 'army1')), options, FOUR_ARMY_LATEST_CPU_VERSION);
  const compact = stateWith(12, 11),
    reinforced = stateWith(16, 11);
  const normal = plan(compact);
  expect(normal).toMatchObject({ type: 'produce' });
  expect(plan(reinforced)).toEqual(normal);
  expect(chooseFourArmyCpuCommand(valueOf(observeFourArmy(reinforced, 'army1')), options, 'four-army-cpu-v15')).toMatchObject({ type: 'endTurn' });
  expect(valueOf(applyFourArmyCommand(reinforced, normal!)).units.filter((unit) => unit.owner === 'army1')).toHaveLength(12);

  const aboveGoal = stateWith(16, 12);
  expect(plan(aboveGoal)).toMatchObject({ type: 'endTurn' });
  const hard = chooseFourArmyCpuCommand(valueOf(observeFourArmy(aboveGoal, 'army1')), { ...options, difficulty: 'hard' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(hard).toMatchObject({ type: 'produce' });
  expect(valueOf(applyFourArmyCommand(aboveGoal, hard!)).units.filter((unit) => unit.owner === 'army1')).toHaveLength(13);
});
