import { describe, expect, it } from 'vitest';
import { defaultFourArmyCpuSettings, isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import { createExpandedBattleMap } from './expandedBattleMap';
import { fourArmyArchiveRuleset } from './fourArmyArchive';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyState } from './fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import type { GameResult } from './types';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

const endTurn = (state: FourArmyState): FourArmyCommand => ({ type: 'endTurn', actor: state.round.order[state.round.index]! });
const endRound = (state: FourArmyState) => {
  const limit = state.round.round + 1;
  while (state.round.round < limit && state.outcome.type === 'ongoing') state = value(applyFourArmyCommand(state, endTurn(state)));
  return state;
};

describe('editable reservation rules', () => {
  it('admits two armies in one boundary, keeps docked cargo paired, and opens no view beforehand', () => {
    const map = value(
      createExpandedBattleMap({
        sourceMapId: 'ocean-alliance',
        order: ['army3', 'army4', 'army1', 'army2'],
        reservations: [
          { army: 'army2', round: 2 },
          { army: 'army4', round: 2 },
        ],
      }),
    );
    expect(map.match?.version).toBe(4);
    const initial = value(createFourArmyState(map));
    expect(initial.alive).toEqual(['army1', 'army3']);
    expect(initial.round.order).toEqual(['army3', 'army1', 'army4', 'army2']);
    expect(value(observeFourArmy(initial, 'army2'))).toMatchObject({ visible: [], units: [], player: { gold: 0, income: 0 } });
    const arrived = endRound(initial);
    expect(arrived.mobilization?.arrived).toEqual({ army4: 2, army2: 2 });
    expect(arrived.round.order).toEqual(['army4', 'army1', 'army2', 'army3']);
    expect(arrived.players.army2.gold).toBe(map.players.army2.gold);
    expect(arrived.players.army4.gold).toBeGreaterThan(map.players.army4.gold);
    for (const unit of arrived.units.filter((u) => u.owner === 'army2' && u.embarkedIn)) {
      expect(arrived.units.find((u) => u.id === unit.embarkedIn)).toMatchObject({ owner: 'army2', kind: 'landingShip' });
    }
    expect(arrived.units.some((u) => u.owner === 'army2' && u.embarkedIn)).toBe(true);
    expect(new Set(arrived.units.map((u) => u.id)).size).toBe(arrived.units.length);
    expect(endRound(arrived).mobilization?.arrived).toEqual({ army4: 2, army2: 2 });
  });

  it('rejects an allied opening, duplicate choices, and scheduling in a legacy battlefield', () => {
    expect(
      createExpandedBattleMap({
        sourceMapId: 'ocean-alliance',
        reservations: [
          { army: 'army3', round: 4 },
          { army: 'army4', round: 4 },
        ],
      }).ok,
    ).toBe(false);
    expect(
      createExpandedBattleMap({
        sourceMapId: 'four-homelands',
        reservations: [
          { army: 'army4', round: 2 },
          { army: 'army4', round: 3 },
        ],
      }).ok,
    ).toBe(false);
    expect(createExpandedBattleMap({ sourceMapId: 'four-homelands', reservations: [{ army: 'army4', round: 21 }] }).ok).toBe(false);
    expect(createExpandedBattleMap({ sourceMapId: 'skirmish', reservations: [] }).ok).toBe(false);
    const two = value(
      createExpandedBattleMap({
        sourceMapId: 'delayed-power',
        participants: ['army2', 'army4'],
        siteArmies: ['army1', 'army4', 'army2', 'army3'],
        reservations: [],
      }),
    );
    const initial = value(createFourArmyState(two));
    expect(initial.alive).toEqual(['army2', 'army4']);
    expect(Object.keys(initial.capitals).sort()).toEqual(['army2', 'army4']);
    expect(initial.board.terrain.flat().filter((tile) => tile.kind === 'capital')).toHaveLength(2);
  });

  it('postpones occupied areas, allows cancellation from the waiting army, and gives natural endings precedence', () => {
    const map = value(createExpandedBattleMap({ sourceMapId: 'delayed-power', reservations: [{ army: 'army4', round: 2 }] }));
    const initial = value(createFourArmyState(map));
    const blocker = initial.units.find((u) => u.owner === 'army1' && u.position)!;
    const home = blocker.position!;
    blocker.position = map.capitals.army4;
    const two = endRound(initial);
    expect(two.mobilization?.arrived).toEqual({});
    two.units.find((u) => u.id === blocker.id)!.position = home;
    expect(endRound(two).mobilization?.arrived).toEqual({ army4: 3 });
    const cancel = { actor: 'army4', type: 'cancelReservation' } as const;
    const cancelled = value(applyFourArmyCommand(two, cancel));
    expect(applyFourArmyCommand(cancelled, cancel).ok).toBe(false);
    expect(endRound(cancelled).alive).not.toContain('army4');
    expect(endRound(cancelled).mobilization?.cancelled).toEqual(['army4']);

    const opening = value(
      createFourArmyState(
        value(
          createExpandedBattleMap({
            sourceMapId: 'four-homelands',
            reservations: [
              { army: 'army3', round: 2 },
              { army: 'army4', round: 2 },
            ],
          }),
        ),
      ),
    );
    const surrender = (state: FourArmyState) => value(applyFourArmyCommand(state, { type: 'surrender', actor: state.round.order[state.round.index]! }));
    const one = surrender(opening);
    expect(one.alive).toEqual(opening.alive);
    expect(isObservedFourArmyCommand(value(observeFourArmy(opening, 'army1')), { actor: 'army1', type: 'surrender' })).toBe(false);
    const twoSurrenders = surrender(value(applyFourArmyCommand(one, endTurn(one))));
    const final = value(applyFourArmyCommand(twoSurrenders, endTurn(twoSurrenders)));
    expect(final.outcome).toEqual({ type: 'draw' });
    expect(final.mobilization?.arrived).toEqual({});
    expect(final.eliminations.map((e) => e.reason)).toEqual(['surrender', 'surrender']);
    expect(final.board.terrain.flat().every((tile) => !tile.owner)).toBe(true);
    expect(applyFourArmyCommand(final, cancel).ok).toBe(false);
  });

  it.each(['four-army-cpu-v9', 'four-army-cpu-v10'] as const)('round-trips the %s log and rejects altered progress or CPU requests masquerading as human', (cpuVersion) => {
    const map = value(createExpandedBattleMap({ sourceMapId: 'canal-crossroads', layoutVersion: 13, reservations: [{ army: 'army4', round: 2 }] }));
    const initial = value(createFourArmyState(map));
    let state = initial,
      experience = initialFourArmyExperience(initial, 0);
    const commands: FourArmyCommand[] = [
      { type: 'cancelReservation', actor: 'army4' },
      { type: 'surrender', actor: 'army1' },
    ];
    commands.forEach((command, index) => {
      const next = value(applyFourArmyCommand(state, command));
      experience = advanceFourArmyExperience(experience, state, command, next, index + 1);
      state = next;
    });
    const controllers = fourArmyControllers(['army1', 'army4']);
    const save: FourArmySpectatorSave = {
      format: 'ministr-four-army-configurable',
      schemaVersion: 8,
      cpuVersion,
      name: 'Reservations',
      savedAt: '2026-11-28T00:00:00.000Z',
      settings: defaultFourArmyCpuSettings(),
      view: 'army1',
      speed: 1,
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(experience),
      archive: { format: 'ministr-four-army-save', schemaVersion: 7, ruleset: fourArmyArchiveRuleset(7), payload: { map, commands, state } },
    };
    const encoded = value(serializeFourArmySpectatorSave(save));
    expect(JSON.parse(encoded).archive.payload.commands.encoding).toBe('four-army-log-v4');
    const decoded = value(parseFourArmySpectatorSave(encoded));
    expect(decoded.cpuVersion).toBe(cpuVersion);
    expect(decoded.archive.payload).toEqual(save.archive.payload);
    const tampered = JSON.parse(encoded);
    tampered.archive.payload.state.mobilization.surrender = [];
    expect(parseFourArmySpectatorSave(JSON.stringify(tampered)).ok).toBe(false);
    const forged = { ...save, controllers: fourArmyControllers(['army1']), controlHistory: { initial: fourArmyControllers(['army1']), events: [] } };
    expect(serializeFourArmySpectatorSave(forged).ok).toBe(false);
  });

  it('settles the last opponent surrender before a scheduled short-match decision', () => {
    const map = value(createExpandedBattleMap({ sourceMapId: 'four-homelands', participants: ['army2', 'army4'], reservations: [], ending: 'short' }));
    let state = value(createFourArmyState(map));
    while (state.round.round < 20) state = endRound(state);
    state = value(applyFourArmyCommand(state, endTurn(state)));
    state = value(applyFourArmyCommand(state, { type: 'surrender', actor: 'army4' }));
    state = value(applyFourArmyCommand(state, endTurn(state)));
    expect(state.outcome).toEqual({ type: 'victory', winner: 'army2' });
    expect(state.decision).toBeUndefined();
    expect(state.eliminations).toEqual([{ army: 'army4', round: 21, reason: 'surrender' }]);
  });
});
