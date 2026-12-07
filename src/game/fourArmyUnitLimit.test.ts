import { expect, it } from 'vitest';
import { defaultFourArmyCpuSettings, isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { fourArmyPlanningView, isFourArmyObservation } from '../ai/fourArmyObservation';
import { fourArmyProductionOptions } from '../ui/fourArmyUiModel';
import { fourArmyHumanChoices } from '../ui/fourArmyHuman';
import { reachablePositions } from './commands';
import { createExpandedBattleMap, latestExpandedBattleLayout } from './expandedBattleMap';
import { fourArmyArchiveRuleset, parseFourArmyArchive, serializeFourArmyArchive } from './fourArmyArchive';
import { fourArmyControllers } from './fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyMap } from './fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience } from './fourArmyExperience';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { createFourArmyMap32, createLatestFourArmyMap32 } from './fourArmyMap32';
import { FourArmyReplay } from '../ui/fourArmyReplay';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import { fourArmyUnitLimit } from './smallBattle';
import { manhattanDistance, positionKey, samePosition } from './terrain';
import { inFourArmyStartZone, latestFourArmySetup, OUTPOST_DUEL_CAPACITY_SETUP } from './fourArmySetup';
import { isPropertyTerrainKind } from './facilities';
import type { GameResult } from './types';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

it.each([
  { sourceMapId: 'skirmish', count: 3, limit: 12 },
  { sourceMapId: 'strait-revised', count: 4, limit: 12 },
  { sourceMapId: 'outpost-assault', count: 4, limit: 12 },
  { sourceMapId: 'frontier', count: 3, limit: 24 },
  { sourceMapId: 'wide-homelands', count: 4, limit: 24 },
] as const)('uses setup 2 with up to $limit at $sourceMapId/$count, preserving the deployment', ({ sourceMapId, count, limit }) => {
  const options = { sourceMapId, participants: FOUR_ARMY_IDS.slice(0, count) };
  const old = value(createExpandedBattleMap(options));
  const map = value(createExpandedBattleMap({ ...options, setupVersion: 2 }));
  expect(map.setup).toEqual({ version: 2, unitLimitPerArmy: limit, startZones: old.setup!.startZones });
  expect({ ...map, setup: old.setup }).toEqual(old);
  const state = value(createFourArmyState(map));
  const observation = value(observeFourArmy(state, 'army1'));
  expect(observation).toMatchObject({ setupVersion: 2, unitLimitPerArmy: limit });
  expect(isFourArmyObservation(observation)).toBe(true);
  expect(isFourArmyObservation({ ...observation, unitLimitPerArmy: limit + 1 })).toBe(false);
  expect(isFourArmyObservation({ ...observation, setupVersion: 4 })).toBe(false);
  if (sourceMapId !== 'skirmish' && sourceMapId !== 'frontier') expect(isFourArmyObservation({ ...observation, setupVersion: 3 })).toBe(false);
  expect(isFourArmyObservation({ ...value(observeFourArmy(value(createFourArmyState(old)), 'army1')), setupVersion: 2 })).toBe(false);
});

function openSave(map: FourArmyMap, commands: FourArmyCommand[] = []) {
  let state = value(createFourArmyState(map));
  let experience = initialFourArmyExperience(state, 0);
  for (const [index, command] of commands.entries()) {
    const next = value(applyFourArmyCommand(state, command));
    experience = advanceFourArmyExperience(experience, state, command, next, index + 1);
    state = next;
  }
  const controllers = fourArmyControllers();
  const save: FourArmySpectatorSave = {
    format: 'ministr-four-army-configurable',
    schemaVersion: map.match?.version === 4 ? 8 : map.match?.version === 3 ? 7 : 6,
    cpuVersion: FOUR_ARMY_LATEST_CPU_VERSION,
    name: 'Production at the recorded limit',
    savedAt: '2026-11-29T00:00:00.000Z',
    settings: defaultFourArmyCpuSettings(),
    controllers,
    controlHistory: { initial: controllers, events: [] },
    experience: fourArmyExperienceManifest(experience),
    view: 'all',
    speed: 1,
    archive: { format: 'ministr-four-army-save', schemaVersion: state.engineVersion, ruleset: fourArmyArchiveRuleset(state.engineVersion), payload: { map, state, commands } },
  };
  return value(parseFourArmySpectatorSave(value(serializeFourArmySpectatorSave(save))));
}

it.each([
  ['skirmish', 3, 'recon', 6, 16],
  ['skirmish', 4, 'recon', 6, 16],
  ['frontier', 3, 'apc', 10, 28],
  ['frontier', 4, 'apc', 10, 28],
] as const)('restores both variants of %s with %i armies through saves and replay', async (sourceMapId, count, vehicle, startingUnits, limit) => {
  const participants = FOUR_ARMY_IDS.slice(-count);
  const order = [participants.at(-1)!, ...participants.slice(0, -1)];
  const options = { sourceMapId, participants, order, layoutVersion: latestExpandedBattleLayout(sourceMapId, count), seed: 37201 };
  const historical = value(createExpandedBattleMap({ ...options, setupVersion: 2 }));
  const map = value(createExpandedBattleMap({ ...options, setupVersion: latestFourArmySetup(sourceMapId, count) }));
  const version = sourceMapId === 'frontier' && count === 4 ? 4 : 5;
  expect(map.setup).toEqual({ ...historical.setup, version, unitLimitPerArmy: limit });
  expect(map.board).toEqual(historical.board);
  expect(map.players).toEqual(historical.players);
  expect(map.units.slice(0, historical.units.length)).toEqual(historical.units);
  const added = map.units.slice(historical.units.length);
  expect(added).toHaveLength(count * 2);
  expect(new Set(map.units.map((u) => positionKey(u.position!))).size).toBe(map.units.length);
  for (const army of participants) {
    const own = added.filter((u) => u.owner === army);
    expect(own.map((u) => u.kind)).toEqual([vehicle, 'infantry']);
    expect(own.every((u) => inFourArmyStartZone(u.position!, map.setup!.startZones[army]) && !isPropertyTerrainKind(map.board.terrain[u.position!.y]![u.position!.x]!.kind))).toBe(
      true,
    );
    expect(map.units.filter((u) => u.owner === army)).toHaveLength(startingUnits);
  }
  const commands = order.map((actor) => ({ type: 'endTurn', actor }) as const);
  const previous = value(createExpandedBattleMap({ ...options, setupVersion: 3 }));
  expect(previous.units).toEqual(map.units);
  expect(previous.setup!.unitLimitPerArmy).toBe(sourceMapId === 'frontier' ? 24 : 12);
  for (const opening of [historical, previous, map]) {
    const { archive } = openSave(opening, commands);
    expect(archive.payload.map).toEqual(opening);
    expect(await new FourArmyReplay(archive.payload.map, archive.payload.commands).seek(commands.length)).toEqual(archive.payload.state);
    expect(value(createFourArmyState(archive.payload.map))).toEqual(value(createFourArmyState(opening)));
    const view = value(observeFourArmy(value(createFourArmyState(opening)), order[0]!));
    expect(view.setupVersion).toBe(opening.setup!.version);
    expect(view.unitLimitPerArmy).toBe(opening.setup!.unitLimitPerArmy);
    expect(isFourArmyObservation(view)).toBe(true);
  }
});

it('restricts reinforcement setups to the two adopted maps with three or four armies', () => {
  expect(createExpandedBattleMap({ sourceMapId: 'frontier', participants: FOUR_ARMY_IDS.slice(0, 3), setupVersion: 4 }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'wide-homelands', setupVersion: 4 }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'skirmish', setupVersion: 4 }).ok).toBe(false);
  expect(latestFourArmySetup('skirmish', 2)).toBe(1);
  expect(latestFourArmySetup('frontier', 2)).toBe(1);
  expect(latestFourArmySetup('strait', 4)).toBe(2);
  expect(createExpandedBattleMap({ sourceMapId: 'strait', setupVersion: 3 }).ok).toBe(false);
  expect(createExpandedBattleMap({ participants: ['army2', 'army4'], setupVersion: 3 }).ok).toBe(false);
});

it.each([3, 4] as const)('offers movement, production and APC boarding through human choices on the reinforced %i-army opening', (count) => {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const map = value(createExpandedBattleMap({ sourceMapId: 'frontier', participants, setupVersion: 3, layoutVersion: latestExpandedBattleLayout('frontier', count) }));
  let state = value(createFourArmyState(map));
  const actor = participants[0]!;
  const added = map.units.slice(-2 * participants.length).filter((unit) => unit.owner === actor);
  const carrier = added.find((unit) => unit.kind === 'apc')!;
  const infantry = added.find((unit) => unit.kind === 'infantry')!;
  const observe = () => value(observeFourArmy(state, actor));
  const factory = state.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'factory' && tile.owner === actor ? [{ x, y }] : [])))[0]!;
  const produce = fourArmyProductionOptions(observe(), factory).find((option) => option.kind === 'infantry');
  expect(produce?.reason).toBeUndefined();
  state = value(applyFourArmyCommand(state, { actor, type: 'produce', factory, kind: 'infantry' }));
  if (manhattanDistance(infantry.position!, carrier.position!) !== 1) {
    const move = fourArmyHumanChoices(observe(), infantry.position!).find(
      (choice) => choice.action === 'move' && choice.target && manhattanDistance(choice.target, carrier.position!) === 1,
    );
    expect(move).toBeDefined();
    state = value(applyFourArmyCommand(state, move!.command));
  }
  const position = state.units.find((unit) => unit.id === infantry.id)!.position!;
  const embark = fourArmyHumanChoices(observe(), position).find((choice) => choice.action === 'embark' && choice.target && samePosition(choice.target, carrier.position!));
  expect(embark).toBeDefined();
  state = value(applyFourArmyCommand(state, embark!.command));
  expect(state.units.find((unit) => unit.id === infantry.id)).toMatchObject({ embarkedIn: carrier.id });
  expect(state.units.filter((unit) => unit.owner === actor)).toHaveLength(11);
});

it.each(['strait', 'frontier', 'wide'] as const)('keeps both terrains of %s playable from their recorded saves and replays', async (source) => {
  const rules = { version: 1, tactics: true } as const;
  const maps =
    source === 'wide'
      ? [value(createFourArmyMap32(42, undefined, 1, rules, 2)), value(createLatestFourArmyMap32(42, undefined, rules, 2))]
      : ([2, latestExpandedBattleLayout(source, 4)] as const).map((layoutVersion) =>
          value(createExpandedBattleMap({ sourceMapId: source, layoutVersion, seed: 42, setupVersion: 2, rules })),
        );
  const commands = FOUR_ARMY_IDS.map((actor) => ({ type: 'endTurn', actor }) as const);
  for (const map of maps) {
    const { archive } = openSave(map, commands);
    expect(archive.payload.map).toEqual(map);
    expect(await new FourArmyReplay(archive.payload.map, archive.payload.commands).seek(commands.length)).toEqual(archive.payload.state);
    expect(value(createFourArmyState(archive.payload.map)).board).toEqual(map.board);
  }
});

function fillRoster(map: FourArmyMap, actor: FourArmyId, limit: number) {
  let state = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  const orders = state.board.terrain.flatMap((row, y) =>
    row.flatMap((tile, x) => (tile.kind === 'factory' && tile.owner === actor ? [{ actor, type: 'produce', kind: 'infantry', factory: { x, y } } as const] : [])),
  );
  const order = orders[0]!;
  const apply = (command: FourArmyCommand) => {
    state = value(applyFourArmyCommand(state, command));
    commands.push(command);
  };
  const nextOwnTurn = () => {
    do apply({ type: 'endTurn', actor: state.round.order[state.round.index]! });
    while (state.round.order[state.round.index] !== actor);
  };
  while (true) {
    const occupant = state.units.find((unit) => unit.position && samePosition(unit.position, order.factory));
    if (occupant) {
      const view = fourArmyPlanningView(value(observeFourArmy(state, actor)));
      const destination = reachablePositions(view, occupant.id)
        .filter((p) => !orders.some(({ factory }) => samePosition(p, factory)))
        .sort((a, b) => Math.abs(b.x - order.factory.x) + Math.abs(b.y - order.factory.y) - (Math.abs(a.x - order.factory.x) + Math.abs(a.y - order.factory.y)))[0]!;
      apply({ type: 'move', actor, unitId: occupant.id, destination });
    }
    if (state.units.filter((u) => u.owner === actor).length === limit) break;
    const observation = value(observeFourArmy(state, actor));
    expect(isObservedFourArmyCommand(observation, order)).toBe(true);
    apply(order);
    nextOwnTurn();
  }
  return { state, commands, order };
}

it.each([
  [1, 8],
  [OUTPOST_DUEL_CAPACITY_SETUP, 12],
] as const)('keeps an Outpost duel at its recorded setup %i and applies its %i-unit limit after replay and restart', async (setupVersion, limit) => {
  const options = { sourceMapId: 'outpost', participants: FOUR_ARMY_IDS.slice(0, 2), seed: 40111, rules: { version: 2, tactics: true } } as const;
  const standard = value(createExpandedBattleMap(options));
  const map = value(createExpandedBattleMap({ ...options, setupVersion }));
  expect({ ...map, setup: standard.setup }).toEqual(standard);
  expect(map.setup).toMatchObject({ version: setupVersion, unitLimitPerArmy: limit });
  const { state, order, commands } = fillRoster(map, 'army1', limit);
  expect(state.units.filter((unit) => unit.owner === order.actor)).toHaveLength(limit);
  const observation = value(observeFourArmy(state, order.actor));
  expect(isObservedFourArmyCommand(observation, order)).toBe(false);
  expect(fourArmyProductionOptions(observation, order.factory).find((option) => option.kind === order.kind)?.reason).toBe('limit');
  const full = structuredClone(state);
  expect(applyFourArmyCommand(state, order).ok).toBe(false);
  expect(state).toEqual(full);

  const restored = openSave(map, commands).archive.payload;
  expect(restored.map).toEqual(map);
  expect(restored.state).toEqual(state);
  expect(await new FourArmyReplay(restored.map, restored.commands).seek(commands.length)).toEqual(state);
  expect(value(createFourArmyState(restored.map))).toEqual(value(createFourArmyState(map)));
  if (setupVersion === OUTPOST_DUEL_CAPACITY_SETUP) expect(isFourArmyObservation({ ...observation, unitLimitPerArmy: 16 })).toBe(false);
});

it('allows the 12-unit duel setup only on the compact Outpost with two armies and its recorded ceiling', () => {
  const participants = FOUR_ARMY_IDS.slice(0, 2);
  expect(latestFourArmySetup('outpost', 2)).toBe(1);
  for (const sourceMapId of ['skirmish', 'strait', 'frontier'] as const)
    expect(createExpandedBattleMap({ sourceMapId, participants, setupVersion: OUTPOST_DUEL_CAPACITY_SETUP }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'outpost', participants: FOUR_ARMY_IDS.slice(0, 3), setupVersion: OUTPOST_DUEL_CAPACITY_SETUP }).ok).toBe(false);
  const map = value(createExpandedBattleMap({ sourceMapId: 'outpost', participants, setupVersion: OUTPOST_DUEL_CAPACITY_SETUP }));
  expect(createFourArmyState({ ...map, setup: { ...map.setup!, unitLimitPerArmy: 8 } }).ok).toBe(false);
});

it('produces a 12th unit on a compact naval battlefield with cargo in the roster, then stops at its limit', async () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'strait', setupVersion: 2 }));
  const { state, commands, order } = fillRoster(map, 'army1', 12);
  const observation = value(observeFourArmy(state, 'army1'));
  expect(observation.units.filter((u) => u.owner === 'army1')).toHaveLength(12);
  expect(observation.units.some((u) => u.owner === 'army1' && u.embarkedIn)).toBe(true);
  expect(fourArmyProductionOptions(observation, order.factory).every((option) => option.reason === 'limit')).toBe(true);
  expect(isObservedFourArmyCommand(observation, order)).toBe(false);
  const frozen = structuredClone(state);
  expect(applyFourArmyCommand(state, order).ok).toBe(false);
  expect(state).toEqual(frozen);

  const saved = openSave(map, commands);
  expect(saved.archive.payload.state).toEqual(state);
  const replay = new FourArmyReplay(saved.archive.payload.map, saved.archive.payload.commands);
  expect(await replay.seek(commands.length)).toEqual(state);
  expect(value(createFourArmyState(saved.archive.payload.map)).setup?.unitLimitPerArmy).toBe(12);
});

it('keeps the encirclement limits tied to roles after armies swap sites', () => {
  const siteArmies = ['army3', 'army1', 'army2', 'army4'] as const;
  const map = value(createExpandedBattleMap({ sourceMapId: 'encirclement', siteArmies, setupVersion: 2, ending: 'unlimited' }));
  expect(map.setup?.unitLimitPerArmy).toBe(15);
  expect(siteArmies.map((army) => fourArmyUnitLimit(map.match, 15, army, map.setup!.version))).toEqual([15, 9, 9, 9]);
  const { state, commands, order } = fillRoster(map, 'army1', 9);
  expect(isObservedFourArmyCommand(value(observeFourArmy(state, 'army1')), order)).toBe(false);
  expect(applyFourArmyCommand(state, order).ok).toBe(false);
  expect(openSave(map, commands).archive.payload.state).toEqual(state);
  expect(value(parseFourArmyArchive(value(serializeFourArmyArchive(map, commands, state)))).payload.state).toEqual(state);
});

it('produces and restores the 24th unit on the classic wide map', () => {
  const map = value(createFourArmyMap32(42, undefined, 1, undefined, 2));
  const { state, commands, order } = fillRoster(map, 'army1', 24);
  const observation = value(observeFourArmy(state, 'army1'));
  expect(observation.units.filter((u) => u.owner === 'army1')).toHaveLength(24);
  expect(isObservedFourArmyCommand(observation, order)).toBe(false);
  expect(applyFourArmyCommand(state, order).ok).toBe(false);
  expect(openSave(map, commands).archive.payload.state).toEqual(state);
});

it('restores the classic 32×32 map with either capacity and accepts the expanded setup on reserved arrivals', () => {
  for (const version of [1, 2] as const) {
    const map = value(createFourArmyMap32(42, undefined, 1, undefined, version));
    const save = openSave(map);
    expect(save.archive.payload.state.setup).toMatchObject({ version, unitLimitPerArmy: version === 2 ? 24 : 16 });
  }
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'delayed-power',
      setupVersion: 2,
      reservations: [{ army: 'army4', round: 2 }],
    }),
  );
  const turns = FOUR_ARMY_IDS.slice(0, 3).map((actor) => ({ type: 'endTurn', actor }) as const);
  const restored = openSave(map, turns).archive.payload;
  expect(restored.map.setup?.unitLimitPerArmy).toBe(12);
  expect(restored.state.mobilization?.arrived.army4).toBe(2);
  const invalid = { ...map, setup: { ...map.setup!, unitLimitPerArmy: 16 } };
  expect(createFourArmyState(invalid).ok).toBe(false);
});

it('rejects setup 2 on two-army play and on malformed states or archive starting conditions', () => {
  const participants = FOUR_ARMY_IDS.slice(0, 2);
  expect(value(createExpandedBattleMap({ participants })).setup?.unitLimitPerArmy).toBe(8);
  expect(createExpandedBattleMap({ participants, setupVersion: 2 }).ok).toBe(false);
  for (const version of [3, 4] as const) expect(createFourArmyMap32(42, undefined, 1, undefined, version).ok).toBe(false);
  const map = value(createExpandedBattleMap({ setupVersion: 2 }));
  const old = value(createExpandedBattleMap({}));
  const state = value(createFourArmyState(old));
  expect(createFourArmyState({ ...map, setup: { version: 3, unitLimitPerArmy: 12, startZones: map.setup!.startZones } }).ok).toBe(false);
  const forged = JSON.parse(value(serializeFourArmyArchive(old, [], state)));
  forged.payload.map.setup = map.setup;
  expect(parseFourArmyArchive(JSON.stringify(forged)).ok).toBe(false);
});

it.each([
  [3, 28],
  [4, 24],
] as const)('rejects a frontier archive that pairs setup %i with limit %i', (version, limit) => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'frontier', setupVersion: version }));
  const encoded = value(serializeFourArmyArchive(map, [], value(createFourArmyState(map))));
  const tampered = JSON.parse(encoded);
  tampered.payload.map.setup.unitLimitPerArmy = limit;
  expect(parseFourArmyArchive(JSON.stringify(tampered)).ok).toBe(false);
});

it('allows the 28th unit and rejects the next purchase in both the engine and the human production menu', () => {
  const map = value(
    createExpandedBattleMap({ sourceMapId: 'frontier', setupVersion: 4, rules: { version: 2, tactics: true }, layoutVersion: latestExpandedBattleLayout('frontier', 4) }),
  );
  const opening = value(createFourArmyState(map));
  const actor = 'army1';
  const initial = opening.units.filter((unit) => unit.owner === actor);
  const infantry = initial.find((unit) => unit.kind === 'infantry')!;
  const occupied = new Set(opening.units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : [])));
  const plain = opening.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'plain' && !occupied.has(positionKey({ x, y })) ? [{ x, y }] : [])));
  const extra = plain.slice(0, 27 - initial.length);
  let state = { ...opening, units: [...opening.units, ...extra.map((position, index) => ({ ...infantry, id: `reserve-${index}`, position }))] };
  const site = (kind: 'factory' | 'airport') =>
    opening.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === kind && tile.owner === actor ? [{ x, y }] : [])))[0]!;
  const order = { type: 'produce', actor, kind: 'infantry', factory: site('factory') } as const;
  const airlift = { type: 'produce', actor, kind: 'transportHelicopter', factory: site('airport') } as const;
  const before = value(observeFourArmy(state, actor));
  expect(isObservedFourArmyCommand(before, order)).toBe(true);
  expect(isObservedFourArmyCommand(before, airlift)).toBe(true);
  expect(fourArmyProductionOptions(before, order.factory).find((option) => option.kind === 'infantry')).toMatchObject({ reason: undefined });
  state = value(applyFourArmyCommand(state, airlift));
  const full = value(observeFourArmy(state, actor));
  expect(full.units.filter((unit) => unit.owner === actor)).toHaveLength(28);
  expect(isObservedFourArmyCommand(full, order)).toBe(false);
  expect(applyFourArmyCommand(state, order).ok).toBe(false);
  expect(fourArmyProductionOptions(full, order.factory).every((option) => option.reason === 'limit')).toBe(true);
  expect(isFourArmyObservation({ ...full, unitLimitPerArmy: 24 })).toBe(false);
  expect(isFourArmyObservation({ ...full, setupVersion: 3 })).toBe(false);
});

it.each([3, 4] as const)('settles the standard %i-army match only after its final army turn and saves the exact deadline', async (count) => {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const limit = count === 3 ? 30 : 32;
  const map = value(createExpandedBattleMap({ participants, ending: 'standard', setupVersion: 5 }));
  let state = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  const first = new Map<FourArmyId, number>();
  while (state.outcome.type === 'ongoing') {
    const actor = state.round.order[state.round.index]!;
    if (state.round.index === 0) first.set(actor, (first.get(actor) ?? 0) + 1);
    const order = { actor, type: 'endTurn' } as const;
    commands.push(order);
    state = value(applyFourArmyCommand(state, order));
    if (commands.length < count * limit) expect(state.outcome.type).toBe('ongoing');
  }
  expect(commands).toHaveLength(count * limit);
  expect([...first.values()]).toEqual(participants.map(() => limit / count));
  expect(state.decision).toEqual({ round: limit });
  expect(state.round.round).toBe(limit + 1);
  expect(applyFourArmyCommand(state, { actor: state.round.order[0], type: 'endTurn' }).ok).toBe(false);
  expect(isFourArmyObservation(value(observeFourArmy(state, participants[0]!)))).toBe(true);
  const { archive } = openSave(map, commands);
  expect(archive.payload.map.match?.roundLimit).toBe(limit);
  expect(await new FourArmyReplay(archive.payload.map, archive.payload.commands).seek(commands.length)).toEqual(state);
  expect(createFourArmyState({ ...map, match: { ...map.match, roundLimit: limit + 1 } }).ok).toBe(false);
});

it('preserves defense, hold and delayed arrival rules and keeps standard off two-army play', () => {
  expect(createExpandedBattleMap({ participants: FOUR_ARMY_IDS.slice(0, 2), ending: 'standard' }).ok).toBe(false);
  for (const sourceMapId of ['outpost-assault', 'canal-crossroads', 'tundra'] as const) expect(createExpandedBattleMap({ sourceMapId, ending: 'standard' }).ok).toBe(false);
  for (const sourceMapId of ['outpost-assault', 'canal-crossroads', 'delayed-power'] as const) {
    expect(createExpandedBattleMap({ sourceMapId, ending: 'extended' }).ok).toBe(false);
  }
  for (const sourceMapId of ['frontier', 'strait'] as const) expect(value(createExpandedBattleMap({ sourceMapId, ending: 'extended' })).match?.roundLimit).toBe(48);
  expect(value(createExpandedBattleMap({ sourceMapId: 'outpost-assault' })).match?.roundLimit).toBe(20);
  expect(value(createExpandedBattleMap({ sourceMapId: 'canal-crossroads' })).match?.roundLimit).toBeUndefined();
  expect(value(createExpandedBattleMap({ sourceMapId: 'delayed-power' })).match).toMatchObject({ version: 3, ending: 'short', roundLimit: 20 });
});

it.each([
  ['delayed-power', 'short', 20],
  ['delayed-power', 'standard', 32],
  ['ocean-alliance', 'extended', 48],
] as const)('round-trips and replays %s with %s ending at round %i', async (sourceMapId, ending, roundLimit) => {
  const map = value(createExpandedBattleMap({ sourceMapId, ending, setupVersion: 2, rules: { version: 2, tactics: true } }));
  const commands: FourArmyCommand[] = [];
  let state = value(createFourArmyState(map));
  while (state.outcome.type === 'ongoing' && state.round.round <= roundLimit) {
    const actor = state.round.order[state.round.index]!;
    const command = { type: 'endTurn', actor } as const;
    const next = value(applyFourArmyCommand(state, command));
    if (state.round.round < roundLimit || state.round.order.slice(state.round.index + 1).some((army) => state.alive.includes(army))) {
      expect(next.decision).toBeUndefined();
      expect(next.outcome.type).toBe('ongoing');
    }
    commands.push(command);
    state = next;
  }
  expect(state.decision).toEqual({ round: roundLimit });
  expect(state.round.round).toBe(roundLimit + 1);
  if (sourceMapId === 'delayed-power') expect(state.arrivedAt).toBe(8);
  const { archive } = openSave(map, commands);
  expect(archive.payload.map.match).toMatchObject({ ending, roundLimit });
  expect(archive.payload.state).toEqual(state);
  expect(await new FourArmyReplay(archive.payload.map, archive.payload.commands).seek(commands.length)).toEqual(state);
  expect(value(createFourArmyState(archive.payload.map)).match?.roundLimit).toBe(roundLimit);
  expect(createFourArmyState({ ...map, match: { ...map.match, roundLimit: roundLimit + 1 } }).ok).toBe(false);
});

it('counts carried infantry across the 127-to-128 candidate production boundary', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'frontier', setupVersion: 6, rules: { version: 2, tactics: true } }));
  const start = value(createFourArmyState(map));
  const occupied = new Set(start.units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : [])));
  const space = start.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'plain' && !occupied.has(positionKey({ x, y })) ? [{ x, y }] : [])));
  const actor = 'army1';
  const apc = start.units.find((unit) => unit.owner === actor && unit.kind === 'apc')!;
  const extras = FOUR_ARMY_IDS.flatMap((owner) => {
    const infantry = start.units.find((unit) => unit.owner === owner && unit.kind === 'infantry')!;
    return Array.from({ length: owner === actor ? 21 : 22 }, (_, index) => ({
      ...infantry,
      id: `extra-${owner}-${index}`,
      ...(owner === actor && index === 0 ? { position: undefined, embarkedIn: apc.id } : { position: space.shift()! }),
    }));
  });
  const fullArmy = { ...start, units: [...start.units, ...extras] };
  const facility = (kind: 'factory' | 'airport') =>
    start.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === kind && tile.owner === actor ? [{ x, y }] : [])))[0]!;
  const order = { type: 'produce', actor, kind: 'transportHelicopter', factory: facility('airport') } as const;
  expect(fullArmy.units).toHaveLength(127);
  expect(isObservedFourArmyCommand(value(observeFourArmy(fullArmy, actor)), order)).toBe(true);
  const produced = value(applyFourArmyCommand(fullArmy, order));
  expect(produced.units).toHaveLength(128);
  const view = value(observeFourArmy(produced, actor));
  const overflow = { type: 'produce', actor, kind: 'infantry', factory: facility('factory') } as const;
  expect(view.units.filter((unit) => unit.owner === actor)).toHaveLength(32);
  expect(view.units.some((unit) => unit.embarkedIn === apc.id)).toBe(true);
  expect(isObservedFourArmyCommand(view, overflow)).toBe(false);
  expect(applyFourArmyCommand(produced, overflow).ok).toBe(false);
  expect(fourArmyProductionOptions(view, overflow.factory).every((option) => option.reason === 'limit')).toBe(true);
});
