import { describe, expect, it } from 'vitest';
import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { fourArmyAlliancePlan } from '../ai/fourArmyAlliance';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { createExpandedBattleMap, latestExpandedBattleLayout } from './expandedBattleMap';
import { fourArmyArchiveRuleset } from './fourArmyArchive';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyMap } from './fourArmyEngine';
import { fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { createLatestFourArmyMap32 } from './fourArmyMap32';
import { COASTAL_AIR_SETUP, inFourArmyStartZone, latestFourArmySetup, REINFORCED_SETUP, supportsBattlefieldReinforcements } from './fourArmySetup';
import { encodeFourArmySpectatorSave, parseFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import { valueOf as gameResult } from './operations.fixture';
import { defendingFourArmy, isSmallBattle, type ExpandedBattle } from './smallBattle';

const rules = { version: 2, tactics: true } as const;
const teams = { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' } as const;
const mapsWithMissions = ['tundra', 'encirclement', 'ocean-alliance', 'sandwiched-alliance', 'outpost-assault', 'canal-crossroads', 'delayed-power', 'wide'] as const;
const reinforcedOpenings = (['outpost', 'canyon', 'marsh', 'river', 'strait', 'wide', 'wide-homelands'] as const).flatMap((source) =>
  (source === 'wide' || source === 'wide-homelands' ? [4] : [3, 4]).map((count) => [source, count] as const),
);

function save(map: FourArmyMap): FourArmySpectatorSave {
  const state = gameResult(createFourArmyState(map));
  const controllers = fourArmyControllers(['army1']);
  return {
    format: 'ministr-four-army-configurable',
    schemaVersion: state.engineVersion === 7 ? 8 : 6,
    cpuVersion: 'four-army-cpu-v14',
    name: 'Official trial',
    savedAt: '2026-12-05T12:00:00.000Z',
    settings: defaultFourArmyCpuSettings(),
    controllers,
    controlHistory: { initial: controllers, events: [] },
    experience: fourArmyExperienceManifest(initialFourArmyExperience(state, 0)),
    view: 'army1',
    speed: 1,
    archive: { format: 'ministr-four-army-save', schemaVersion: state.engineVersion, ruleset: fourArmyArchiveRuleset(state.engineVersion), payload: { map, state, commands: [] } },
  };
}

describe('expanded official openings', () => {
  it.each(mapsWithMissions)('makes an open %s battle on exactly the same starting terrain', (sourceMapId) => {
    const participants = FOUR_ARMY_IDS.slice(0, sourceMapId === 'tundra' ? 3 : 4);
    const layoutVersion = latestExpandedBattleLayout(sourceMapId, participants.length);
    const setupVersion = latestFourArmySetup(sourceMapId, participants.length);
    const base = { sourceMapId, participants, layoutVersion, setupVersion, rules, seed: 39511 } as const;
    const mission = gameResult(sourceMapId === 'wide' ? createLatestFourArmyMap32(base.seed, participants, rules, setupVersion) : createExpandedBattleMap(base));
    const open = gameResult(createExpandedBattleMap({ ...base, variant: 'open', allianceRules: 1, teams, ending: 'extended' }));
    expect(open.board).toEqual(mission.board);
    expect(open.units).toEqual(mission.units);
    expect(open.capitals).toEqual(mission.capitals);
    expect(open.match).toMatchObject({ version: 2, variant: 'open', allianceRules: 1, roundLimit: 48 });
    expect(defendingFourArmy(open.match)).toBeUndefined();
    expect(gameResult(createFourArmyState(open)).alive).toEqual(participants);
    expect(open.match).not.toHaveProperty('arrival');
    expect(open.match).not.toHaveProperty('objective');
    const reopened = gameResult(parseFourArmySpectatorSave(gameResult(encodeFourArmySpectatorSave(save(open)))));
    expect(reopened.archive.payload.map).toEqual(open);
  });
  it('lets a general coastal match keep its free-for-all format through a long property decision', () => {
    const map = gameResult(createExpandedBattleMap({ sourceMapId: 'strait-revised', ending: 'extended', rules }));
    expect(map.match).toMatchObject({ roundLimit: 48 });
    let state = gameResult(createFourArmyState(map));
    for (let turn = 0; turn < 48 * 4; turn++) {
      const actor = state.round.order[state.round.index]!;
      state = gameResult(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
    }
    expect(state.decision?.round).toBe(48);
    expect(state.outcome.type).not.toBe('ongoing');
    expect(createExpandedBattleMap({ sourceMapId: 'canal-crossroads', ending: 'extended' }).ok).toBe(false);
  });
  it('preserves team assignments and allowed reserves together on an ordinary battlefield', () => {
    const options = { sourceMapId: 'four-homelands', ending: 'extended', allianceRules: 1, setupVersion: 2, rules } as const;
    const reservations = [{ army: 'army4', round: 8 }] as const;
    const map = gameResult(createExpandedBattleMap({ ...options, teams, reservations }));
    expect(gameResult(createFourArmyState(map)).alive).toEqual(FOUR_ARMY_IDS.slice(0, 3));
    expect(map.match).toMatchObject({ version: 4, teams, reservations, roundLimit: 48 });
    expect(gameResult(parseFourArmySpectatorSave(gameResult(encodeFourArmySpectatorSave(save(map))))).archive.payload.map).toEqual(map);
    expect(createExpandedBattleMap({ ...options, teams: { ...teams, army2: 'army1' }, reservations }).ok).toBe(false);
  });
  it.each(reinforcedOpenings)('adds legal reinforcements to %s for %i armies independently of turn order', (sourceMapId, count) => {
    expect(supportsBattlefieldReinforcements(sourceMapId)).toBe(true);
    const participants = FOUR_ARMY_IDS.slice(0, count);
    const layoutVersion = latestExpandedBattleLayout(sourceMapId, count);
    const base = { sourceMapId, participants, layoutVersion, variant: sourceMapId === 'wide' ? 'open' : undefined, rules, seed: 39512, ending: 'standard' } as const;
    const original = gameResult(createExpandedBattleMap({ ...base, setupVersion: latestFourArmySetup(sourceMapId, participants.length) }));
    const options = { ...base, setupVersion: REINFORCED_SETUP } as const;
    const reinforced = gameResult(createExpandedBattleMap(options));
    expect(reinforced.board).toEqual(original.board);
    expect(reinforced.units.slice(0, original.units.length)).toEqual(original.units);
    for (const army of participants) expect(reinforced.units.slice(original.units.length).filter((unit) => unit.owner === army)).toHaveLength(2);
    expect(reinforced.setup!.unitLimitPerArmy).toBe(reinforced.board.width === 32 ? 28 : 16);
    expect(reinforced.units.every((unit) => !unit.position || inFourArmyStartZone(unit.position, reinforced.setup!.startZones[unit.owner]))).toBe(true);
    expect(gameResult(createExpandedBattleMap({ ...options, order: [...participants].reverse() })).units).toEqual(reinforced.units);
  });
  it.each(['strait', 'ocean-alliance'] as const)('keeps the coast and adds legal aircraft production at %s', (sourceMapId) => {
    const base = { sourceMapId, layoutVersion: latestExpandedBattleLayout(sourceMapId, 4), rules };
    const normal = gameResult(createExpandedBattleMap({ ...base, setupVersion: 2 }));
    const map = gameResult(createExpandedBattleMap({ ...base, setupVersion: COASTAL_AIR_SETUP }));
    expect(map.units).toEqual(normal.units);
    expect(map.setup!.unitLimitPerArmy).toBe(normal.setup!.unitLimitPerArmy);
    const airfields = map.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'airport' ? [{ ...tile, x, y }] : [])));
    expect(airfields.map((tile) => tile.owner).sort()).toEqual(FOUR_ARMY_IDS);
    expect(airfields.every(({ x, y }) => normal.board.terrain[y]![x]!.kind === 'plain')).toBe(true);
    const { x, y } = airfields.find((tile) => tile.owner === 'army1')!;
    const state = gameResult(createFourArmyState(map));
    expect(gameResult(applyFourArmyCommand(state, { actor: 'army1', type: 'produce', kind: 'transportHelicopter', factory: { x, y } })).units.at(-1)?.kind).toBe(
      'transportHelicopter',
    );
    const counterfeit = structuredClone(save(map));
    counterfeit.archive.payload.map.board.terrain[y]![x]!.kind = 'factory';
    const encoded = encodeFourArmySpectatorSave(counterfeit);
    expect(encoded.ok && parseFourArmySpectatorSave(encoded.value).ok).toBe(false);
    expect(createExpandedBattleMap({ ...base, rules: undefined, setupVersion: COASTAL_AIR_SETUP }).ok).toBe(false);
  });
  it('keeps a coastal airfield with its army in reserve until its scheduled entry', () => {
    const map = gameResult(createExpandedBattleMap({ sourceMapId: 'ocean-alliance', setupVersion: COASTAL_AIR_SETUP, rules, reservations: [{ army: 'army4', round: 3 }] }));
    let state = gameResult(createFourArmyState(map));
    const hasReservedAirfield = () => state.board.terrain.flat().some((tile) => tile.kind === 'airport' && tile.owner === 'army4');
    expect(hasReservedAirfield()).toBe(false);
    expect(gameResult(parseFourArmySpectatorSave(gameResult(encodeFourArmySpectatorSave(save(map))))).archive.payload.map).toEqual(map);
    while (state.round.round < 3) state = gameResult(applyFourArmyCommand(state, { actor: state.round.order[state.round.index], type: 'endTurn' }));
    expect(hasReservedAirfield()).toBe(true);
  });
  it('coordinates the recorded fixed team without changing its mission', () => {
    const sourceMapId = 'outpost-assault';
    const options = { sourceMapId, rules, ending: 'short', setupVersion: 2 } as const;
    const base = gameResult(createExpandedBattleMap(options));
    const coordinated = gameResult(createExpandedBattleMap({ ...options, allianceRules: 2 }));
    const state = gameResult(createFourArmyState(coordinated));
    expect(defendingFourArmy(state.match)).toEqual(defendingFourArmy(base.match));
    expect(state.match).toMatchObject({ teams: (base.match as ExpandedBattle).teams, allianceRules: 2, roundLimit: 20 });
    const observed = gameResult(observeFourArmy(state, 'army1'));
    const view = fourArmyPlanningView(observed);
    expect(fourArmyAlliancePlan(observed, view, [], [])?.friends.length).toBeGreaterThan(0);
    const command = chooseFourArmyCpuCommand(observed, defaultFourArmyCpuSettings().army1, 'four-army-cpu-v14');
    expect(applyFourArmyCommand(state, command).ok).toBe(true);
    expect(isSmallBattle({ ...state.match, variant: 'open' })).toBe(false);
    expect(createExpandedBattleMap({ sourceMapId: 'border-river', allianceRules: 2 }).ok).toBe(false);
  });
});
