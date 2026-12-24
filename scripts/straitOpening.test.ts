import { expect, it } from 'vitest';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from '../src/ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../src/ai/fourArmyCpuVersion';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { parseFourArmyArchive, serializeFourArmyArchive } from '../src/game/fourArmyArchive';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy } from '../src/game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import type { GameResult } from '../src/game/types';
import { inspectStraitOpening } from './straitOpening';

const value = <T>(result: GameResult<T>): T => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const base = { sourceMapId: 'strait', seed: 40111, setupVersion: 1, rules: { version: 2, tactics: true }, ending: 'short' } as const;
const settings = { difficulty: 'normal', policy: 'balanced' } as const;
it.each(['army1', 'army2'] as const)('keeps the second engineer guarding HQ when %s opens the strait duel', (first) => {
  const layoutVersion = latestExpandedBattleLayout('strait', 2);
  expect(layoutVersion).toBe(25);
  const opening = inspectStraitOpening({ seed: base.seed, first, difficulty: settings.difficulty, limit: 8, layoutVersion: 25, cpu: FOUR_ARMY_LATEST_CPU_VERSION }, 1);
  const guard = opening.guards[0];
  expect(guard).toMatchObject({ round: 1, kind: 'engineer' });
  const wait = { actor: opening.second, type: 'wait', unitId: guard!.id };
  expect(opening.decisions).toContainEqual(expect.objectContaining({ chosen: wait, legal: expect.arrayContaining([wait]), used: true }));
});

it.each([2, 3, 4])('retains layout 21 and the first recorded order on restart with %i armies', (count) => {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const order = [...participants].reverse();
  const actor = order[0]!;
  expect(latestExpandedBattleLayout('strait', count)).toBe(count === 4 ? 32 : count === 3 ? 21 : 25);
  const map = value(createExpandedBattleMap({ ...base, layoutVersion: 21, participants, order }));
  const initial = value(createFourArmyState(map));
  const cpu = count === 2 ? 'four-army-cpu-v16' : 'four-army-cpu-v22';
  const view = value(observeFourArmy(initial, actor));
  const command = chooseFourArmyCpuCommand(view, settings, cpu)!;
  const next = value(applyFourArmyCommand(initial, command));
  const { payload } = value(parseFourArmyArchive(value(serializeFourArmyArchive(map, [command], next))));
  expect(payload.state).toEqual(next);
  const restart = value(createFourArmyState(payload.map));
  expect(restart).toEqual(initial);
  const replayView = value(observeFourArmy(restart, actor));
  expect(chooseFourArmyCpuCommand(replayView, settings, count === 2 ? cpu : FOUR_ARMY_LATEST_CPU_VERSION)).toEqual(command);
});

it.each(['army1', 'army2'] as const)('accepts a manual HQ wait by either side with %s first', (first) => {
  const second = first === 'army1' ? 'army2' : 'army1';
  const map = value(createExpandedBattleMap({ ...base, layoutVersion: 25, participants: ['army1', 'army2'], order: [first, second] }));
  let state = value(createFourArmyState(map));
  for (const actor of [first, second] as const) {
    const view = value(observeFourArmy(state, actor));
    const guard = view.units.find((u) => u.owner === actor && u.kind === 'engineer')!;
    expect(guard.position).toEqual(view.capitals[actor]);
    const wait = { actor, type: 'wait', unitId: guard.id } as const;
    expect(isObservedFourArmyCommand(view, wait)).toBe(true);
    state = value(applyFourArmyCommand(state, wait));
    expect(state.units.find((u) => u.id === guard.id)?.hasActed).toBe(true);
    state = value(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
  }
});

it.each(['army1', 'army2'] as const)('protects the second crossing after the initial guard period with %s first', (first) => {
  const opening = inspectStraitOpening({ seed: base.seed, first, difficulty: settings.difficulty, limit: 8, layoutVersion: 25, cpu: FOUR_ARMY_LATEST_CPU_VERSION }, 6);
  expect(opening.guards[5]).toMatchObject({ round: 6, kind: 'engineer' });
  expect(opening.decisions).toContainEqual(expect.objectContaining({ round: 6, used: true, chosen: { actor: opening.second, type: 'wait', unitId: opening.guards[5]!.id } }));
});

it('releases a small unthreatened force after round six while preserving the recorded guard order', () => {
  const map = value(createExpandedBattleMap({ ...base, layoutVersion: 25, participants: ['army1', 'army2'], order: ['army1', 'army2'] }));
  let state = value(createFourArmyState(map));
  while (state.round.round < 7) {
    state = value(applyFourArmyCommand(state, { actor: state.round.order[state.round.index]!, type: 'endTurn' }));
  }
  const view = value(observeFourArmy(state, 'army1'));
  expect(chooseFourArmyCpuCommand(view, settings, 'four-army-cpu-v24')).toEqual({ type: 'wait', actor: 'army1', unitId: 'u4' });
  const decide = () => chooseFourArmyCpuCommand(value(observeFourArmy(state, 'army1')), settings, 'four-army-cpu-v25')!;
  for (const type of ['move', 'capture'] as const) {
    const command = decide();
    expect(command).toMatchObject({ type, unitId: 'u1' });
    state = value(applyFourArmyCommand(state, command));
  }
  const advance = decide();
  expect(advance).toMatchObject({ type: 'move', unitId: 'u4' });
  expect(applyFourArmyCommand(state, advance).ok).toBe(true);
});

it('holds the northwest engineer for the ninth round when the second crossing has reinforcements', () => {
  const map = value(createExpandedBattleMap({ ...base, seed: 40627, layoutVersion: 25, participants: ['army1', 'army2'], order: ['army1', 'army2'] }));
  let state = value(createFourArmyState(map));
  const hard = { ...settings, difficulty: 'hard' } as const;
  for (let i = 0; i < 500 && state.round.round <= 9 && state.outcome.type === 'ongoing'; i++) {
    const actor = state.round.order[state.round.index]!;
    const view = value(observeFourArmy(state, actor));
    const cmd = chooseFourArmyCpuCommand(view, hard, 'four-army-cpu-v25')!;
    if (state.round.round === 9 && actor === 'army1' && cmd.type === 'move' && cmd.unitId === 'u4') {
      expect(view.units.filter((u) => u.owner === actor).length).toBeGreaterThanOrEqual(6);
      const hold = chooseFourArmyCpuCommand(view, hard, 'four-army-cpu-v26')!;
      expect(hold).toEqual({ actor, type: 'wait', unitId: 'u4' });
      expect(applyFourArmyCommand(state, hold).ok).toBe(true);
      return;
    }
    state = value(applyFourArmyCommand(state, cmd));
  }
  throw Error('The v25 engineer never left the HQ in round nine');
}, 20000);
