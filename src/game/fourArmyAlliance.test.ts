import { expect, it } from 'vitest';
import { defaultFourArmyCpuSettings, isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION, type FourArmyCpuVersion } from '../ai/fourArmyCpuVersion';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { renderFourArmyResult } from '../ui/fourArmyExperienceView';
import { fourArmyHumanChoices } from '../ui/fourArmyHuman';
import { FourArmyReplay } from '../ui/fourArmyReplay';
import { bridgeBanks } from './bridges';
import { createExpandedBattleMap, latestExpandedBattleLayout, type ExpandedBattleOptions } from './expandedBattleMap';
import { fourArmyArchiveRuleset } from './fourArmyArchive';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyState } from './fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { serializeFourArmySpectatorSave, verifyFourArmySpectatorSave } from './fourArmySpectatorSave';
import { battleWinners, isSmallBattle } from './smallBattle';
import { samePosition } from './terrain';
import type { GameResult } from './types';

const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
const teams = { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' } as const;
const participants = FOUR_ARMY_IDS.slice(0, 3);
const make = (options: ExpandedBattleOptions = {}) => value(createExpandedBattleMap({ allianceRules: 1, teams, ...options }));
const endTurn = (s: FourArmyState) => ({ actor: s.round.order[s.round.index]!, type: 'endTurn' }) as const;

it.each(['canyon', 'marsh', 'river'] as const)('separates the assigned army and team from authored %s positions', (sourceMapId) => {
  const siteArmies = ['army2', 'army3', 'army1'] as const;
  const options = { sourceMapId, siteArmies, participants, order: ['army3', 'army2', 'army1'] as const };
  const previous = value(createExpandedBattleMap(options));
  const map = make(options);
  expect(map.match).toMatchObject({ siteArmies, teams: { army1: 'army1', army2: 'army2', army3: 'army1' }, allianceRules: 1, sharedVision: true });
  expect(map.capitals).toEqual(previous.capitals);
  expect(map.units).toEqual(previous.units);
  expect(createExpandedBattleMap({ ...options, teams }).ok).toBe(false);
});

it('accepts distinct teams and rejects one team, unsupported scenarios and invalid metadata', () => {
  expect(createExpandedBattleMap({ allianceRules: 1, teams: { army2: 'army1', army3: 'army1', army4: 'army1' } }).ok).toBe(false);
  expect(createExpandedBattleMap({ allianceRules: 1, participants }).ok).toBe(true);
  expect(createExpandedBattleMap({ allianceRules: 1, participants: FOUR_ARMY_IDS.slice(0, 2) }).ok).toBe(false);
  expect(createExpandedBattleMap({ allianceRules: 1, sourceMapId: 'encirclement' }).ok).toBe(false);
  const map = make({ participants: FOUR_ARMY_IDS.slice(1), teams: { army2: 'army1', army3: 'army2', army4: 'army1' } });
  expect(isSmallBattle(map.match)).toBe(true);
  expect(isSmallBattle({ ...map.match, allianceRules: 2 })).toBe(false);
  expect(isSmallBattle({ ...map.match, sharedVision: false })).toBe(false);
});

it('keeps allied units, production and capture under army-level control', () => {
  const state = value(createFourArmyState(make()));
  const infantry = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'infantry')!;
  const allied = state.units.find((unit) => unit.owner === 'army3' && unit.kind === 'infantry')!;
  infantry.position = { ...state.capitals.army3 };
  allied.position = { x: infantry.position.x, y: infantry.position.y - 1 };
  const observation = value(observeFourArmy(state, 'army1'));
  const choices = fourArmyHumanChoices(observation, infantry.position);
  expect(choices.some(({ action }) => action === 'capture' || action.startsWith('attack'))).toBe(false);
  for (const action of [
    { type: 'attack', unitId: infantry.id, targetId: allied.id },
    { type: 'capture', unitId: infantry.id },
    { type: 'wait', unitId: allied.id },
    { type: 'produce', factory: state.capitals.army3, kind: 'infantry' },
  ] as const) {
    const command = { ...action, actor: 'army1' } as const;
    expect(isObservedFourArmyCommand(observation, command)).toBe(false);
    expect(applyFourArmyCommand(state, command).ok).toBe(false);
  }
});

it('protects friendly bridges in the new rules while retaining legal destruction in old records', () => {
  const options = { sourceMapId: 'strait', layoutVersion: latestExpandedBattleLayout('strait', 4), rules: { version: 2, tactics: false } } as const;
  for (const allianceRules of [undefined, 1] as const) {
    const state = value(createFourArmyState(make({ ...options, allianceRules })));
    const destination = state.bridges![0]!.position;
    const selected = bridgeBanks(fourArmyPlanningView(value(observeFourArmy(state, 'army1'))).board, destination)[0]!;
    const engineer = state.units.find((unit) => unit.owner === 'army1' && unit.kind === 'engineer')!;
    engineer.position = selected;
    const command = { actor: 'army1', type: 'destroyBridge', unitId: engineer.id, destination } as const;
    for (const owner of ['army1', 'army3', 'army2'] as const) {
      state.bridges = [{ owner, position: destination }];
      const allowed = !allianceRules || owner === 'army2';
      const observation = value(observeFourArmy(state, 'army1'));
      expect(fourArmyHumanChoices(observation, selected).some((choice) => choice.action === 'destroyBridge')).toBe(allowed);
      expect(applyFourArmyCommand(state, command).ok).toBe(allowed);
    }
  }
});

it('continues after an ally is eliminated and awards that army the surviving team’s victory', () => {
  const state = value(createFourArmyState(make({ order: ['army2', 'army1', 'army3', 'army4'] })));
  function capture(s: FourArmyState, owner: 'army1' | 'army2', target: 'army2' | 'army3' | 'army4') {
    const unit = s.units.find((unit) => unit.owner === owner && unit.kind === 'infantry' && !unit.hasActed)!;
    const capital = s.capitals[target];
    expect(s.units.some((u) => u.position && samePosition(u.position, capital))).toBe(false);
    unit.position = capital;
    s.board.terrain[capital.y]![capital.x]!.capturePoints = 1;
    return value(applyFourArmyCommand(s, { actor: owner, type: 'capture', unitId: unit.id }));
  }
  const afterAlly = capture(state, 'army2', 'army3');
  expect(afterAlly.alive).toEqual(['army1', 'army2', 'army4']);
  expect(afterAlly.outcome.type).toBe('ongoing');
  const afterFirstEnemy = capture(value(applyFourArmyCommand(afterAlly, endTurn(afterAlly))), 'army1', 'army2');
  const ended = capture(afterFirstEnemy, 'army1', 'army4');
  expect(battleWinners(ended)).toEqual(['army1', 'army3']);
  expect(ended.decision).toBeUndefined();
  expect(renderFourArmyResult(ended, fourArmyControllers(['army3']), 4, false, false)).toContain('脱落・同盟勝利');
});

it.each([
  { teams, winner: [] },
  { teams: { ...teams, army2: 'army1' as const }, winner: ['army1', 'army2', 'army3'] },
])('keeps the team result and deadline through a complete save, replay and identical opening', async ({ teams, winner }) => {
  const map = make({ teams, ending: 'short' });
  let state = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  let experience = initialFourArmyExperience(state, 0);
  while (state.outcome.type === 'ongoing') {
    const command = endTurn(state);
    const next = value(applyFourArmyCommand(state, command));
    commands.push(command);
    experience = advanceFourArmyExperience(experience, state, command, next, commands.length);
    state = next;
  }
  expect(state.decision).toEqual({ round: 20 });
  expect(state.outcome.type).toBe(winner.length ? 'victory' : 'draw');
  expect(battleWinners(state)).toEqual(winner);
  const controllers = fourArmyControllers(['army1']);
  const encoded = (cpuVersion: FourArmyCpuVersion) =>
    value(
      serializeFourArmySpectatorSave({
        format: 'ministr-four-army-configurable',
        schemaVersion: 6,
        cpuVersion,
        savedAt: '2026-12-05T00:00:00.000Z',
        name: 'Alliance at the round limit',
        view: 'army1',
        speed: 1,
        settings: defaultFourArmyCpuSettings(),
        controllers,
        controlHistory: { initial: controllers, events: [] },
        experience: fourArmyExperienceManifest(experience),
        archive: { format: 'ministr-four-army-save', schemaVersion: state.engineVersion, ruleset: fourArmyArchiveRuleset(state.engineVersion), payload: { map, state, commands } },
      }),
    );
  const verification = verifyFourArmySpectatorSave(encoded(FOUR_ARMY_LATEST_CPU_VERSION));
  let read = verification.next();
  while (!read.done) read = verification.next();
  const { save } = value(read.value);
  expect(save.cpuVersion).toBe(FOUR_ARMY_LATEST_CPU_VERSION);
  expect(save.archive.payload.map).toEqual(map);
  expect(await new FourArmyReplay(save.archive.payload.map, commands).seek(commands.length)).toEqual(state);
  expect(value(createFourArmyState(save.archive.payload.map))).toEqual(value(createFourArmyState(map)));
});
