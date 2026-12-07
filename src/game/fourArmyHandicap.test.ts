import { expect, it } from 'vitest';
import { defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { armyCountOptions, multiplayerMaps } from '../ui/matchVariants';
import { FourArmyReplay } from '../ui/fourArmyReplay';
import { dailyCoastalConditions, dailyMultiConditions } from './dailyChallenge';
import { dailyMultiMap, dailyMultiOrigin, dailyMultiRecord } from './dailyMultiBattle';
import { createExpandedBattleMap, latestExpandedBattleLayout, type ExpandedBattleOptions } from './expandedBattleMap';
import { fourArmyArchiveRuleset } from './fourArmyArchive';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand, type FourArmyMap, type FourArmyState } from './fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { applyFourArmyHandicap, fourArmyOpeningResources, fourArmyTeamGroups, type FourArmyHandicap } from './fourArmyHandicap';
import { COASTAL_AIR_SETUP, FOUR_ARMY_UNIT_CEILING, inFourArmyStartZone, latestFourArmySetup, REINFORCED_SETUP } from './fourArmySetup';
import { encodeFourArmySpectatorSave, parseFourArmySpectatorSave } from './fourArmySpectatorSave';
import { valueOf } from './operations.fixture';
import { fourArmyDeadlineScores, fourArmyUnitLimit, supportsOpenBattle, type ExpandedBattle } from './smallBattle';
import { positionKey } from './terrain';

const rules = { version: 2, tactics: true } as const;
const auto = { version: 1, mode: 'auto' } as const;
const solo = { army1: 'army1', army2: 'army2', army3: 'army2', army4: 'army2' } as const;
const soloOutpost = { sourceMapId: 'outpost', ending: 'short', setupVersion: 2, teams: solo, allianceRules: 1, rules } as const;
const manual = (team: FourArmyId, gold: number, units: number, version: 1 | 2 = 1): FourArmyHandicap => ({ version, mode: 'manual', teams: { [team]: { gold, units } } });

function opening(config: ExpandedBattleOptions) {
  return valueOf(createExpandedBattleMap(config));
}

function waitUntil(map: FourArmyMap, round: number) {
  let state = valueOf(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  while (state.round.round < round && state.outcome.type === 'ongoing') {
    const command = { type: 'endTurn', actor: state.round.order[state.round.index]! } as const;
    state = valueOf(applyFourArmyCommand(state, command));
    commands.push(command);
  }
  return { state, commands };
}

function encoded(map: FourArmyMap, state: FourArmyState, commands: FourArmyCommand[] = []) {
  const controllers = fourArmyControllers(['army1']);
  let replayed = valueOf(createFourArmyState(map));
  let experience = initialFourArmyExperience(replayed, 0);
  commands.forEach((command, index) => {
    const next = valueOf(applyFourArmyCommand(replayed, command));
    experience = advanceFourArmyExperience(experience, replayed, command, next, index + 1);
    replayed = next;
  });
  return valueOf(
    encodeFourArmySpectatorSave({
      format: 'ministr-four-army-configurable',
      schemaVersion: state.engineVersion === 7 ? 8 : 6,
      archive: { format: 'ministr-four-army-save', schemaVersion: state.engineVersion, ruleset: fourArmyArchiveRuleset(state.engineVersion), payload: { map, state, commands } },
      name: 'Handicap test',
      savedAt: '2026-12-06T00:00:00.000Z',
      view: 'army1',
      speed: 1,
      cpuVersion: 'four-army-cpu-v14',
      settings: defaultFourArmyCpuSettings(),
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(experience),
    }),
  );
}

it('validates every uneven assignment on all 29 official three- and four-army openings', () => {
  let checked = 0;
  for (const map of multiplayerMaps) {
    const sourceMapId = map === 'compact' ? 'skirmish' : map;
    for (const count of armyCountOptions(map).filter((n) => n >= 3)) {
      const participants = FOUR_ARMY_IDS.slice(0, count);
      const groups = participants.flatMap((army, i) => [
        participants.filter((other) => other !== army),
        ...(count === 4 ? participants.slice(i + 1).map((other) => [army, other]) : []),
      ]);
      for (const majority of groups) {
        const teams = Object.fromEntries(participants.map((army) => [army, majority.includes(army) ? majority[0]! : army]));
        const options = {
          sourceMapId,
          participants,
          teams,
          allianceRules: 1,
          ending: 'short',
          rules,
          variant: supportsOpenBattle(sourceMapId) ? 'open' : undefined,
          layoutVersion: latestExpandedBattleLayout(sourceMapId, count),
          setupVersion: latestFourArmySetup(sourceMapId, count),
        } as const;
        const base = opening(options);
        const mapWithSupport = opening({ ...options, handicap: auto, deadlineScoring: 'gains' });
        const state = valueOf(createFourArmyState(mapWithSupport));
        const first = state.round.order[state.round.index];
        expect(mapWithSupport.board).toEqual(base.board);
        expect(mapWithSupport.units.slice(0, base.units.length)).toEqual(base.units);
        expect(mapWithSupport.units.length).toBeLessThanOrEqual(FOUR_ARMY_UNIT_CEILING);
        const match = mapWithSupport.match as ExpandedBattle;
        for (const { members } of fourArmyTeamGroups(match)) {
          const difference = majority.length - members.length;
          const added = mapWithSupport.units.slice(base.units.length).filter((unit) => members.includes(unit.owner));
          expect(added.length).toBeLessThanOrEqual(difference * 2);
          expect(added.every((unit) => unit.position && inFourArmyStartZone(unit.position, mapWithSupport.setup!.startZones[unit.owner]))).toBe(true);
          for (const army of members) {
            const resources = fourArmyOpeningResources(mapWithSupport, army);
            expect(resources.units.length).toBeLessThanOrEqual(fourArmyUnitLimit(match, mapWithSupport.setup!.unitLimitPerArmy, army, mapWithSupport.setup!.version));
            expect(resources.gold - base.players[army].gold).toBeLessThanOrEqual(difference * 3000);
            expect(state.players[army].gold).toBe(resources.gold + (army === first ? resources.income : 0));
            expect(state.deadlineBaseline?.[army]).toEqual({ properties: resources.properties, hp: resources.units.reduce((total, unit) => total + unit.hp, 0) });
            const deployment = ({ id, kind, position, embarkedIn }: FourArmyMap['units'][number]) => ({ id, kind, position, embarkedIn });
            expect(state.units.filter((unit) => unit.owner === army).map(deployment)).toEqual(resources.units.map(deployment));
          }
        }
        checked++;
      }
    }
  }
  expect(checked).toBe(220);
}, 25_000);

it('allocates both one-army teams separately and keeps automatic budgets independent of turn order and base setup', () => {
  const teams = { ...solo, army4: 'army4' } as const;
  const sourceMapId = 'outpost';
  const base = opening({ ...soloOutpost, sourceMapId, teams, setupVersion: REINFORCED_SETUP });
  const supported = opening({ ...soloOutpost, teams, handicap: auto, setupVersion: REINFORCED_SETUP });
  const reverse = opening({ ...soloOutpost, teams, handicap: auto, setupVersion: REINFORCED_SETUP, order: [...FOUR_ARMY_IDS].reverse() });
  expect(supported.units).toEqual(reverse.units);
  for (const army of ['army1', 'army4'] as const) {
    const before = fourArmyOpeningResources(base, army);
    const after = fourArmyOpeningResources(supported, army);
    expect(after.units.length).toBe(before.units.length + 2);
    expect(after.gold).toBe(before.gold + 3000);
    expect(after.value - before.value).toBeLessThanOrEqual(6000);
  }
  expect(supported.players.army2.gold).toBe(base.players.army2.gold);
});

it('adjusts the starting roster on all 29 official three- and four-army settings', () => {
  let checked = 0;
  for (const map of multiplayerMaps) {
    const sourceMapId = map === 'compact' ? 'skirmish' : map;
    for (const count of armyCountOptions(map).filter((n) => n >= 3)) {
      const participants = FOUR_ARMY_IDS.slice(0, count);
      const teams: Partial<Record<FourArmyId, FourArmyId>> = { army1: 'army1', army2: 'army2', army3: count === 4 ? 'army1' : 'army2' };
      if (count === 4) teams.army4 = 'army2';
      const options = {
        sourceMapId,
        participants,
        teams,
        allianceRules: 1,
        ending: 'short',
        rules,
        layoutVersion: latestExpandedBattleLayout(sourceMapId, count),
        setupVersion: latestFourArmySetup(sourceMapId, count),
        variant: supportsOpenBattle(sourceMapId) ? 'open' : undefined,
      } as const;
      const base = opening(options);
      const adjusted = opening({ ...options, handicap: { version: 2, mode: 'manual', teams: { army1: { gold: 2000, units: -128 }, army2: { gold: 0, units: 2 } } } });
      expect(adjusted.board).toEqual(base.board);
      expect(new Set(adjusted.units.map((unit) => unit.id)).size).toBe(adjusted.units.length);
      expect(adjusted.units.length).toBeLessThanOrEqual(FOUR_ARMY_UNIT_CEILING);
      const state = valueOf(createFourArmyState(adjusted));
      for (const army of participants) {
        const units = state.units.filter((unit) => unit.owner === army);
        const openingUnits = base.units.filter((unit) => unit.owner === army);
        expect(units.length).toBeLessThanOrEqual(fourArmyUnitLimit(adjusted.match, adjusted.setup!.unitLimitPerArmy, army, adjusted.setup!.version));
        if (teams[army] === 'army1') {
          expect(units.some((unit) => unit.kind === 'infantry' || unit.kind === 'engineer')).toBe(true);
          expect(units.length).toBeLessThan(openingUnits.length);
          expect(adjusted.players[army].gold).toBe(base.players[army].gold + (count === 3 ? 2000 : 1000));
        } else {
          expect(units.length).toBeGreaterThanOrEqual(openingUnits.length);
        }
      }
      checked++;
    }
  }
  expect(checked).toBe(29);
});

it('keeps loaded transports and persists manual changes separately from old grants', async () => {
  const options = { ...soloOutpost, sourceMapId: 'strait', layoutVersion: latestExpandedBattleLayout('strait', 4), setupVersion: COASTAL_AIR_SETUP } as const;
  const before = opening(options);
  const after = opening({ ...options, handicap: manual('army1', 100, -128, 2), deadlineScoring: 'gains' });
  const kept = after.units.filter((unit) => unit.owner === 'army1');
  expect(kept.length).toBeLessThan(before.units.filter((unit) => unit.owner === 'army1').length);
  const lift = before.units.find((unit) => unit.owner === 'army1' && unit.kind === 'landingShip');
  expect(lift).toBeDefined();
  expect(kept).toContainEqual(lift);
  for (const cargo of before.units.filter((unit) => unit.embarkedIn)) {
    expect(after.units).toContainEqual(cargo);
    expect(after.units.some((unit) => unit.id === cargo.embarkedIn)).toBe(true);
  }
  const { state, commands } = waitUntil(after, 3);
  expect(state.deadlineBaseline?.army1.hp).toBe(kept.reduce((hp, unit) => hp + unit.hp, 0));
  const saved = valueOf(parseFourArmySpectatorSave(encoded(after, state, commands))).archive.payload;
  expect(saved.map).toEqual(after);
  expect(await new FourArmyReplay(saved.map, saved.commands).seek(commands.length)).toEqual(state);
  expect(valueOf(createFourArmyState(saved.map))).toEqual(valueOf(createFourArmyState(after)));
  expect(createExpandedBattleMap({ ...options, handicap: manual('army1', 0, -1) }).ok).toBe(false);
  expect(createExpandedBattleMap({ ...options, handicap: manual('army1', 0, -129, 2) }).ok).toBe(false);
  expect(createExpandedBattleMap({ ...options, teams: undefined, allianceRules: undefined, handicap: manual('army1', 0, -1, 2) }).ok).toBe(false);
});

it('preserves funding on a narrow coast and applies requested units only up to the army limit', () => {
  const options = {
    ...soloOutpost,
    sourceMapId: 'strait',
    layoutVersion: latestExpandedBattleLayout('strait', 3),
    participants: FOUR_ARMY_IDS.slice(0, 3),
    teams: { army1: 'army1', army2: 'army2', army3: 'army2' },
  } as const;
  const coast = opening(options);
  const funded = opening({ ...options, handicap: auto });
  expect(funded.units).toEqual(coast.units);
  expect(funded.players.army1.gold).toBe(coast.players.army1.gold + 3000);
  const air = opening({ ...options, setupVersion: COASTAL_AIR_SETUP, handicap: auto });
  expect(air.board.terrain.flat().filter((tile) => tile.kind === 'airport' && tile.owner)).toHaveLength(3);

  const map = opening({ ...soloOutpost, setupVersion: 1 });
  map.setup!.unitLimitPerArmy = 5;
  (map.match as ExpandedBattle).handicap = manual('army1', 750, 20);
  const supported = applyFourArmyHandicap(map);
  expect(supported.units.filter((unit) => unit.owner === 'army1')).toHaveLength(5);
  expect(supported.players.army1.gold).toBe(6750);
  expect(new Set(supported.units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : []))).size).toBe(supported.units.length);
});

it('keeps the authored advantage and defense while allowing a manual grant', () => {
  const options = { sourceMapId: 'encirclement', setupVersion: 2, rules } as const;
  const base = opening(options);
  const automatic = opening({ ...options, handicap: auto });
  expect(automatic.players).toEqual(base.players);
  expect(automatic.units).toEqual(base.units);
  expect(opening({ ...options, handicap: manual('army1', 2000, 0) }).players.army1.gold).toBe(18000);
  const defense = opening({ sourceMapId: 'tundra', participants: FOUR_ARMY_IDS.slice(0, 3), setupVersion: 2, handicap: auto });
  expect(waitUntil(defense, 16).state.outcome).toEqual({ type: 'victory', winner: 'army1' });
  expect(createExpandedBattleMap({ sourceMapId: 'tundra', participants: FOUR_ARMY_IDS.slice(0, 3), deadlineScoring: 'gains' }).ok).toBe(false);
  expect(createExpandedBattleMap({ ...soloOutpost, teams: { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' }, handicap: auto }).ok).toBe(false);
  expect(createExpandedBattleMap({ ...soloOutpost, handicap: manual('army4', 1, 2) }).ok).toBe(false);
});

it('counts the reserve grant and its scoring baseline only after a single arrival', () => {
  const map = opening({
    sourceMapId: 'sandwiched-alliance',
    setupVersion: 2,
    rules,
    ending: 'short',
    deadlineScoring: 'gains',
    reservations: [{ army: 'army4', round: 3 }],
    handicap: manual('army4', 4250, 2),
  });
  const initial = valueOf(createFourArmyState(map));
  expect(initial.players.army4.gold).toBe(0);
  expect(initial.units.some((unit) => unit.owner === 'army4')).toBe(false);
  expect(fourArmyDeadlineScores(initial).some((row) => row.army === 'army4')).toBe(false);
  const { state: joined, commands } = waitUntil(map, 3);
  expect(joined.mobilization?.arrived.army4).toBe(3);
  expect(joined.units.filter((unit) => unit.owner === 'army4').length).toBe(map.units.filter((unit) => unit.owner === 'army4').length);
  const receipt = joined.round.order[joined.round.index] === 'army4' ? fourArmyOpeningResources(map, 'army4').income : 0;
  expect(joined.players.army4.gold).toBe(map.players.army4.gold + receipt);
  expect(fourArmyDeadlineScores(joined)).toContainEqual({ army: 'army4', properties: 0, hp: 0 });
  expect(valueOf(parseFourArmySpectatorSave(encoded(map, joined, commands))).archive.payload.state).toEqual(joined);
  const cancelled = valueOf(applyFourArmyCommand(initial, { actor: 'army4', type: 'cancelReservation' }));
  expect(cancelled.mobilization?.cancelled).toEqual(['army4']);
  expect(cancelled.players.army4.gold).toBe(0);
  expect(fourArmyDeadlineScores(cancelled).some((row) => row.army === 'army4')).toBe(false);
  expect(waitUntil(map, 21).state.outcome.type).toBe('draw');
});

it('replays a scored match and keeps losses in the baseline after an allied army is eliminated', async () => {
  const regular = opening({ ...soloOutpost, handicap: auto });
  const scored = opening({ ...soloOutpost, handicap: auto, deadlineScoring: 'gains' });
  const { state, commands } = waitUntil(scored, 21);
  expect(waitUntil(regular, 21).state.outcome).toEqual({ type: 'victory', winner: 'army2' });
  expect(state.outcome.type).toBe('draw');
  const reopened = valueOf(parseFourArmySpectatorSave(encoded(scored, state, commands)));
  expect(reopened.archive.payload.map).toEqual(scored);
  expect(await new FourArmyReplay(reopened.archive.payload.map, reopened.archive.payload.commands).seek(commands.length)).toEqual(state);
  expect(valueOf(createFourArmyState(reopened.archive.payload.map))).toEqual(valueOf(createFourArmyState(scored)));
  const loss = structuredClone(state);
  loss.alive = loss.alive.filter((army) => army !== 'army3');
  const baseline = loss.deadlineBaseline!.army3;
  expect(fourArmyDeadlineScores(loss)).toContainEqual({ army: 'army2', properties: -baseline.properties, hp: -baseline.hp });
  const falsified = structuredClone(reopened.archive.payload.map);
  falsified.players.army1.gold++;
  expect(parseFourArmySpectatorSave(encoded(falsified, state, commands)).ok).toBe(false);
});

it.each([dailyMultiConditions('2026-12-05')!, dailyCoastalConditions('2026-12-14')!])('restores practice terrain without awarding daily results for $generation', (day) => {
  const original = valueOf(dailyMultiMap(day));
  const teams: Partial<Record<FourArmyId, FourArmyId>> = { army1: 'army1', army2: 'army2', army3: 'army2' };
  if (day.count === 4) teams.army4 = 'army2';
  const practice = valueOf(dailyMultiMap(day, { teams, allianceRules: 1, handicap: auto, deadlineScoring: 'gains' }));
  expect(practice.board).toEqual(original.board);
  expect(dailyMultiOrigin(original)?.code).toBe(day.code);
  expect(dailyMultiOrigin(practice)).toBeUndefined();
  const initial = valueOf(createFourArmyState(practice));
  expect(valueOf(parseFourArmySpectatorSave(encoded(practice, initial))).archive.payload.map).toEqual(practice);
  expect(dailyMultiRecord(day, practice, { ...initial, outcome: { type: 'victory', winner: 'army1' } }, [], new Date())).toBeUndefined();
});
