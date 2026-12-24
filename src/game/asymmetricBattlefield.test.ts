import { describe, it, expect } from 'vitest';
import { createExpandedBattleMap } from './expandedBattleMap';
import { createFourArmyState, applyFourArmyCommand, type FourArmyCommand, isFourArmyState, observeFourArmy } from './fourArmyEngine';
import { parseFourArmyArchive, serializeFourArmyArchive } from './fourArmyArchive';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { fourArmyControllers } from './fourArmyControl';
import { initialFourArmyExperience, advanceFourArmyExperience, fourArmyExperienceManifest } from './fourArmyExperience';
import { encodeFourArmySpectatorSave, serializeFourArmySpectatorSave, parseFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { FourArmyReplay } from '../ui/fourArmyReplay';
import { terrainRules } from './terrain';
import { battleWinners, isSmallBattle } from './smallBattle';
import { PASS_ACCESS_LAYOUT_VERSION, BALANCED_PASS_LAYOUT_VERSION, PASS_APPROACH_LAYOUT_VERSION, RIDGE_AND_WETLAND_LAYOUT_VERSION } from './asymmetricBattlefield';
import type { GameResult, Position } from './types';
const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};
describe.each(['canyon', 'marsh'] as const)('%s authored starting sites', (sourceMapId) => {
  it.each([3, 4])('keeps %i distinct sites, two exits and accessible objectives for every start', (count) => {
    const participants = FOUR_ARMY_IDS.slice(4 - count),
      siteArmies = [...participants].reverse(),
      order = [...participants.slice(1), participants[0]!];
    const map = value(createExpandedBattleMap({ sourceMapId, participants, siteArmies, order }));
    const normal = value(createExpandedBattleMap({ sourceMapId, participants }));
    expect(map.order).toEqual(order);
    expect(map.match).toMatchObject({
      layoutVersion: count === 4 ? PASS_ACCESS_LAYOUT_VERSION : PASS_APPROACH_LAYOUT_VERSION,
      siteArmies,
      initialOrder: order,
    });
    expect(Object.keys(map.players).sort()).toEqual(participants);
    expect(map.units).toHaveLength(count * 4 + 1 + Number(sourceMapId === 'marsh' && count === 4));
    const targets = map.board.terrain.flatMap((r, y) => r.flatMap((tile, x) => (['capital', 'city', 'factory'].includes(tile.kind) ? [{ x, y }] : [])));
    const neighbors = (p: Position) => [
      { x: p.x + 1, y: p.y },
      { x: p.x - 1, y: p.y },
      { x: p.x, y: p.y + 1 },
      { x: p.x, y: p.y - 1 },
    ];
    for (const [i, a] of siteArmies.entries()) {
      const home = map.capitals[a];
      expect(home).toEqual(normal.capitals[participants[i]!]);
      const gold = i === 0 ? 11000 : sourceMapId === 'marsh' && count === 4 ? [11000, 7000, 6000, 9000][i] : 6000;
      expect(map.players[a].gold).toBe(gold);
      expect(map.units.filter((u) => u.owner === a).map((u) => u.kind)).toEqual([
        'infantry',
        'infantry',
        'recon',
        'tank',
        ...(i === 0 || (sourceMapId === 'marsh' && i === 3) ? ['infantry'] : []),
      ]);
      expect(
        map.board.terrain
          .flat()
          .filter((tile) => tile.owner === a)
          .map((t) => t.kind)
          .sort(),
      ).toEqual(['capital', 'city', 'factory']);
      for (const kind of ['infantry', 'tank'] as const) {
        const passable = (p: Position) => {
          const t = map.board.terrain[p.y]?.[p.x];
          return t && Number.isFinite(terrainRules[t.kind].movement[kind]);
        };
        const exits = neighbors(home).filter(passable);
        expect(exits.length).toBeGreaterThan(1);
        // Each possible single blocked first step still leaves routes to every objective.
        for (const blocked of exits) {
          const key = (p: Position) => p.x + ',' + p.y;
          const seen = new Set([key(blocked), key(home)]),
            queue = [home];
          for (let i = 0; i < queue.length; i++)
            for (const p of neighbors(queue[i]!))
              if (!seen.has(key(p)) && passable(p)) {
                seen.add(key(p));
                queue.push(p);
              }
          expect(targets.every((t) => seen.has(key(t)))).toBe(true);
        }
      }
    }
  });
  const layouts = [4, 5, RIDGE_AND_WETLAND_LAYOUT_VERSION, BALANCED_PASS_LAYOUT_VERSION, PASS_APPROACH_LAYOUT_VERSION] as const;
  it.each(layouts)('layout %i preserves save, replay and rematch and rejects tampering', async (layoutVersion) => {
    const participants = ['army1', 'army3', 'army4'] as const,
      siteArmies = ['army4', 'army1', 'army3'] as const,
      order = ['army3', 'army4', 'army1'] as const;
    const map = value(createExpandedBattleMap({ sourceMapId, participants, siteArmies, order, layoutVersion, seed: 33 }));
    const initial = value(createFourArmyState(map));
    let state = initial,
      experience = initialFourArmyExperience(initial, 0);
    const commands: FourArmyCommand[] = [];
    while (state.outcome.type === 'ongoing') {
      const c: FourArmyCommand = { type: 'endTurn', actor: state.round.order[state.round.index]! };
      const after = value(applyFourArmyCommand(state, c));
      commands.push(c);
      experience = advanceFourArmyExperience(experience, state, c, after, commands.length);
      state = after;
    }
    const controllers = fourArmyControllers(['army4']);
    const save: FourArmySpectatorSave = {
      format: 'ministr-four-army-configurable',
      schemaVersion: 6,
      cpuVersion: 'four-army-cpu-v7',
      name: 'Sites',
      savedAt: '2026-11-27T00:00:00.000Z',
      settings: defaultFourArmyCpuSettings(),
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(experience),
      view: 'army4',
      speed: 1,
      archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, state, commands } },
    };
    const file = value(serializeFourArmySpectatorSave(save)),
      loaded = value(parseFourArmySpectatorSave(file)).archive.payload;
    expect(loaded.state).toEqual(state);
    expect(value(createFourArmyState(loaded.map))).toEqual(initial);
    const replay = new FourArmyReplay(loaded.map, loaded.commands);
    expect(await replay.seek(commands.length)).toEqual(state);
    expect(await replay.seek(0)).toEqual(initial);
    for (const change of ['sites', 'terrain'] as const) {
      const altered = structuredClone(save);
      const m = altered.archive.payload.map;
      if (change === 'sites' && m.match?.version === 2) m.match.siteArmies = [...participants];
      else m.board.terrain[0]![0] = { kind: 'forest' };
      expect(parseFourArmySpectatorSave(value(encodeFourArmySpectatorSave(altered))).ok).toBe(false);
    }
    for (const patch of [
      { siteArmies: undefined },
      { siteArmies: order.slice(1) },
      { siteArmies: ['army4', 'army4', 'army3'] },
      { layoutVersion: 6 },
      { siteArmies: ['army1', 'army2', 'army3'] },
    ])
      expect(isSmallBattle({ ...map.match, ...patch })).toBe(false);
  });
});

it.each(['canyon', 'marsh'] as const)('%s keeps both flanks at least eleven steps from the north in three-army games', (sourceMapId) => {
  const participants = FOUR_ARMY_IDS.slice(0, 3);
  const previous = value(createExpandedBattleMap({ sourceMapId, participants, layoutVersion: 22 }));
  const current = value(createExpandedBattleMap({ sourceMapId, participants }));
  expect(previous.capitals.army1).toEqual({ x: sourceMapId === 'canyon' ? 6 : 8, y: 2 });
  expect(current.capitals.army1).toEqual({ x: 8, y: 2 });
  for (const army of ['army2', 'army3'] as const) {
    expect(current.capitals[army]).toEqual({ ...previous.capitals[army], y: sourceMapId === 'canyon' ? 8 : 9 });
  }
  for (const kind of ['factory', 'city']) {
    expect(current.board.terrain.flat().filter((t) => t.kind === kind)).toHaveLength(
      previous.board.terrain.flat().filter((t) => t.kind === kind).length + Number(kind === 'city' && sourceMapId === 'marsh') * 2,
    );
  }
  const distances = ({ capitals }: typeof current) => [capitals.army2, capitals.army3].map((p) => Math.abs(p.x - capitals.army1.x) + Math.abs(p.y - capitals.army1.y));
  expect(distances(current)).toEqual(sourceMapId === 'canyon' ? [11, 12] : [12, 13]);
  expect(current.board.terrain[11]![sourceMapId === 'canyon' ? 10 : 9]).toMatchObject({ kind: 'city' });
  expect(current.players).toEqual(previous.players);
});

it('exchanges only the two neutral properties in the three-army pass and retains the four-army canyon', () => {
  const sourceMapId = 'canyon';
  const participants = FOUR_ARMY_IDS.slice(0, 3);
  for (const layoutVersion of [22, 29] as const) {
    const { board } = value(createExpandedBattleMap({ sourceMapId, participants, layoutVersion }));
    expect([3, 7].map((y) => board.terrain[y]![10]!.kind)).toEqual(layoutVersion === 22 ? ['city', 'factory'] : ['factory', 'city']);
  }
  expect(createExpandedBattleMap({ sourceMapId, layoutVersion: 29 }).ok).toBe(false);
  expect(value(createExpandedBattleMap({ sourceMapId, layoutVersion: 22 })).capitals.army3).toEqual({ x: 14, y: 8 });
});

it('layout 29 only adds the southern factory to the four-army wetland', () => {
  const previous = value(createExpandedBattleMap({ sourceMapId: 'marsh', layoutVersion: 22 }));
  const current = value(createExpandedBattleMap({ sourceMapId: 'marsh', layoutVersion: 29 }));
  expect(previous.board.terrain[10]![9]!.kind).toBe('plain');
  previous.board.terrain[10]![9] = { kind: 'factory', capturePoints: 20 };
  expect(current.board).toEqual(previous.board);
  expect(current.units).toEqual(previous.units);
  expect(current.players).toEqual(previous.players);
});

it('adds one neutral city to the northern ring without moving the wetland factories or armies', () => {
  const previous = value(createExpandedBattleMap({ sourceMapId: 'marsh', layoutVersion: 29 }));
  const current = value(createExpandedBattleMap({ sourceMapId: 'marsh', layoutVersion: 30 }));
  const terrain = previous.board.terrain;
  expect(terrain[2]![9]!.kind).toBe('road');
  terrain[2]![9] = { kind: 'city', capturePoints: 20 };
  expect(current.board).toEqual(previous.board);
  expect(current.players).toEqual(previous.players);
  expect(current.units).toEqual(previous.units);
});

it('separates the eastern and southern canyon starts without changing either army', () => {
  const previous = value(createExpandedBattleMap({ sourceMapId: 'canyon', layoutVersion: 22 }));
  const current = value(createExpandedBattleMap({ sourceMapId: 'canyon', layoutVersion: 30 }));
  expect(previous.capitals.army4).toEqual({ x: 10, y: 11 });
  expect(current.capitals).toEqual({ ...previous.capitals, army1: { x: 7, y: 2 }, army3: { x: 15, y: 7 }, army4: { x: 10, y: 12 } });
  expect(current.players).toEqual(previous.players);
  const roster = (map: typeof current) => map.units.map((u) => [u.owner, u.kind]);
  expect(roster(current)).toEqual(roster(previous));
});

it.each([
  ['canyon', 3, 3, 10, 11],
  ['marsh', 3, 10, 9, 7],
] as const)('relocates a neutral factory on %s for %i armies', (sourceMapId, count, y, oldX, newX) => {
  const participants = FOUR_ARMY_IDS.slice(0, count);
  const old = value(createExpandedBattleMap({ sourceMapId, participants, layoutVersion: 29 }));
  const current = value(createExpandedBattleMap({ sourceMapId, participants, layoutVersion: 30 }));
  const factories = (map: typeof old) => map.board.terrain.flat().filter((t) => t.kind === 'factory' && !t.owner);
  expect(factories(current)).toHaveLength(factories(old).length);
  expect(old.board.terrain[y]![oldX]).toEqual({ kind: 'factory', capturePoints: 20 });
  expect(current.board.terrain[y]![oldX]!.kind).not.toBe('factory');
  expect(current.board.terrain[y]![newX]).toEqual({ kind: 'factory', capturePoints: 20 });
  expect(current.players).toEqual(old.players);
  expect(current.units).toEqual(old.units);
});

it.each([3, 4])('keeps the ridge and its three crossings in the %i-army canyon', (count) => {
  const { board } = value(createExpandedBattleMap({ sourceMapId: 'canyon', participants: FOUR_ARMY_IDS.slice(0, count) }));
  expect(board.terrain.flat().filter((tile) => tile.kind === 'mountain').length).toBeGreaterThanOrEqual(30);
  const openings = board.terrain.flatMap((row, y) => (row.slice(8, 10).every((tile) => Number.isFinite(terrainRules[tile.kind].movement.tank)) ? [y] : []));
  expect(openings).toEqual([2, 3, 6, 7, 10]);
  expect(board.terrain[7]!.slice(8, 10).every((tile) => tile.kind === 'road')).toBe(true);
});

it.each([3, 4])('keeps a wetland, a causeway and dry perimeter routes in the %i-army marsh', (count) => {
  const { board } = value(createExpandedBattleMap({ sourceMapId: 'marsh', participants: FOUR_ARMY_IDS.slice(0, count) }));
  const marsh = board.terrain.flat().filter((tile) => tile.kind === 'swamp').length;
  expect(marsh).toBeGreaterThanOrEqual(50);
  expect(marsh).toBeLessThanOrEqual(70);
  const crossings = board.terrain.flatMap((row, y) => (y >= 3 && y <= 10 && row.slice(5, 13).every((tile) => tile.kind !== 'swamp') ? [y] : []));
  expect(crossings).toEqual([7]);
  for (const y of [2, 11]) expect(board.terrain[y]!.slice(4, 14).every((tile) => tile.kind !== 'swamp')).toBe(true);
});
it('keeps original presets strict and the authored layouts open only to 3 or 4 independent armies', () => {
  expect(createExpandedBattleMap({ sourceMapId: 'canyon', participants: ['army2', 'army4'] }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'marsh', teams: { army1: 'army2' } }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'skirmish', siteArmies: FOUR_ARMY_IDS }).ok).toBe(false);
  expect(createExpandedBattleMap({ sourceMapId: 'outpost', layoutVersion: 4 }).ok).toBe(false);
});

const defense = { sourceMapId: 'tundra', participants: ['army1', 'army3', 'army4'], siteArmies: ['army4', 'army1', 'army3'], order: ['army3', 'army4', 'army1'] } as const;
it('awards the northern defender the deadline with a surviving headquarters and unit', () => {
  const map = value(createExpandedBattleMap(defense));
  expect(map.match).toMatchObject({ roundLimit: 15, teams: { army4: 'army4', army3: 'army1', army1: 'army1' }, sharedVision: true });
  let s = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  for (let turn = 0; turn < 45; turn++) {
    expect(s.outcome.type).toBe('ongoing');
    const command: FourArmyCommand = { type: 'endTurn', actor: s.round.order[s.round.index]! };
    s = value(applyFourArmyCommand(s, command));
    commands.push(command);
  }
  expect(value(parseFourArmyArchive(value(serializeFourArmyArchive(map, commands, s)))).payload.state).toEqual(s);
  expect(s.decision).toEqual({ round: 15 });
  expect(battleWinners(s)).toEqual(['army4']);
  expect(isFourArmyState(s)).toBe(true);
  expect(isFourArmyState({ ...s, outcome: { type: 'victory', winner: 'army1' } })).toBe(false);
});
it('ends immediately when the northern headquarters falls to either allied attacker', () => {
  const map = value(createExpandedBattleMap(defense));
  let s = value(createFourArmyState(map));
  const home = s.capitals.army4;
  const u = s.units.find((u) => u.owner === 'army3' && u.kind === 'infantry')!;
  u.position = { ...home };
  s.board.terrain[home.y]![home.x]!.capturePoints = 1;
  s = value(applyFourArmyCommand(s, { type: 'capture', actor: 'army3', unitId: u.id }));
  expect(battleWinners(s)).toEqual(['army1', 'army3']);
  expect(s.decision).toBeUndefined();
  expect(isFourArmyState(s)).toBe(true);
});
it('refuses other roles, deadlines, old layouts or unsupported army counts in defense', () => {
  for (const options of [
    { ending: 'unlimited' } as const,
    { layoutVersion: 4 } as const,
    { teams: { army4: 'army1' } as const },
    { sharedVision: false },
    { participants: FOUR_ARMY_IDS, siteArmies: FOUR_ARMY_IDS, order: FOUR_ARMY_IDS },
  ])
    expect(createExpandedBattleMap({ ...defense, ...options }).ok).toBe(false);
});
it.each([3, 4])('connects both river banks at three public bridges for %i armies', (count) => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'river', participants: FOUR_ARMY_IDS.slice(0, count) }));
  expect(map.bridges).toHaveLength(3);
  expect(map.board.terrain[6]!.every((t) => t.kind === 'sea')).toBe(true);
  for (const { position: p } of map.bridges!) for (const y of [p.y - 1, p.y + 1]) expect(Number.isFinite(terrainRules[map.board.terrain[y]![p.x]!.kind].movement.tank)).toBe(true);
});

it('ties the central power’s forces, economy, and cities to its permanent site across saves, replay, and rematch', async () => {
  const siteArmies = ['army3', 'army4', 'army2', 'army1'] as const;
  const order = ['army4', 'army1', 'army2', 'army3'] as const;
  const options = { sourceMapId: 'crown', participants: FOUR_ARMY_IDS, siteArmies, order, seed: 311 } as const;
  const map = value(createExpandedBattleMap(options));
  expect(map.match).toMatchObject({ layoutVersion: 6, siteArmies, initialOrder: order, sharedVision: false });
  for (const [i, army] of siteArmies.entries()) {
    expect(map.players[army].gold).toBe(i === 0 ? 8000 : 6000);
    const owned = map.board.terrain.flat().filter((tile) => tile.owner === army);
    expect(owned.filter((tile) => tile.kind === 'city')).toHaveLength(i === 0 ? 5 : 1);
    expect(owned.filter((tile) => tile.kind === 'factory')).toHaveLength(1);
    expect(map.units.filter((unit) => unit.owner === army).map((unit) => unit.kind)).toEqual(
      i === 0 ? ['infantry', 'infantry', 'rocket', 'tank', 'heavyTank', 'mech', 'tank'] : ['infantry', 'infantry', 'recon', 'tank'],
    );
  }
  const initial = value(createFourArmyState(map));
  let state = initial,
    experience = initialFourArmyExperience(initial, 0);
  const commands: FourArmyCommand[] = [];
  while (state.outcome.type === 'ongoing') {
    const command: FourArmyCommand = { type: 'endTurn', actor: state.round.order[state.round.index]! };
    const after = value(applyFourArmyCommand(state, command));
    commands.push(command);
    experience = advanceFourArmyExperience(experience, state, command, after, commands.length);
    state = after;
  }
  const controllers = fourArmyControllers(['army3']);
  const save: FourArmySpectatorSave = {
    format: 'ministr-four-army-configurable',
    schemaVersion: 6,
    cpuVersion: 'four-army-cpu-v7',
    name: 'Crown',
    savedAt: '2026-11-28T00:00:00.000Z',
    settings: defaultFourArmyCpuSettings(),
    controllers,
    controlHistory: { initial: controllers, events: [] },
    experience: fourArmyExperienceManifest(experience),
    view: 'army3',
    speed: 1,
    archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, state, commands } },
  };
  const saved = value(parseFourArmySpectatorSave(value(serializeFourArmySpectatorSave(save)))).archive.payload;
  expect(saved.state).toEqual(state);
  const replay = new FourArmyReplay(saved.map, saved.commands);
  expect(await replay.seek(commands.length)).toEqual(state);
  expect(await replay.seek(0)).toEqual(initial);
  expect(value(createFourArmyState(saved.map))).toEqual(initial);
  expect(value(createExpandedBattleMap({ ...options, siteArmies: [...siteArmies].reverse() })).players.army1.gold).toBe(map.players.army3.gold);
  for (const field of ['gold', 'unit', 'city'] as const) {
    const changed = structuredClone(save);
    const altered = changed.archive.payload.map;
    if (field === 'gold') altered.players.army3.gold++;
    if (field === 'unit') altered.units.find((u) => u.owner === 'army3')!.hp = 99;
    if (field === 'city') altered.board.terrain.flat().find((t) => t.owner === 'army3' && t.kind === 'city')!.owner = 'army2';
    expect(parseFourArmySpectatorSave(value(encodeFourArmySpectatorSave(changed))).ok).toBe(false);
    const counterfeit = value(createFourArmyState(altered));
    expect(serializeFourArmyArchive(altered, [], counterfeit).ok).toBe(false);
  }
  for (const patch of [
    { layoutVersion: 5 },
    { layoutVersion: 7 },
    { siteArmies: undefined },
    { siteArmies: siteArmies.slice(1) },
    { siteArmies: ['army3', 'army4', 'army2', 'army2'] },
    { sharedVision: true },
    { initiative: 'fixed' },
  ]) {
    expect(isSmallBattle({ ...map.match, ...patch })).toBe(false);
  }
  expect(createExpandedBattleMap({ sourceMapId: 'crown', participants: FOUR_ARMY_IDS.slice(0, 3) }).ok).toBe(false);
});

it('keeps crown CPU choices independent of an unseen enemy and its treasury', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'crown' }));
  const state = value(createFourArmyState(map));
  const observation = value(observeFourArmy(state, 'army1'));
  const hidden = state.units.find((unit) => unit.owner !== 'army1' && !observation.units.some((visible) => visible.id === unit.id))!;
  expect(hidden).toBeDefined();
  const changed = structuredClone(state);
  changed.players[hidden.owner].gold += 8000;
  changed.units.find((unit) => unit.id === hidden.id)!.hp = 20;
  const other = value(observeFourArmy(changed, 'army1'));
  const options = defaultFourArmyCpuSettings().army1;
  expect(other).toEqual(observation);
  expect(chooseFourArmyCpuCommand(other, options, 'four-army-cpu-v7')).toEqual(chooseFourArmyCpuCommand(observation, options, 'four-army-cpu-v7'));
});

it.each([3, 4])('keeps the outpost attack and defense teams tied to sites in %i-army saves and at the deadline', (count) => {
  const siteArmies = count === 3 ? (['army3', 'army1', 'army2'] as const) : (['army3', 'army4', 'army2', 'army1'] as const);
  const order = [...siteArmies].reverse();
  const options = { sourceMapId: 'outpost-assault', participants: FOUR_ARMY_IDS.slice(0, count), siteArmies, order, seed: 341, rules: { version: 1, tactics: true } } as const;
  const map = value(createExpandedBattleMap(options));
  const defenders = count === 3 ? ['army3'] : ['army1', 'army3'];
  expect(map.match).toMatchObject({ roundLimit: 20, siteArmies, initialOrder: order, sharedVision: true });
  if (count === 3) expect(map.board.terrain[11]![11]).toEqual({ kind: 'city', capturePoints: 20 });
  let state = value(createFourArmyState(map));
  const commands: FourArmyCommand[] = [];
  for (let turn = 0; turn < count * 20; turn++) {
    expect(state.outcome.type).toBe('ongoing');
    const command: FourArmyCommand = { type: 'endTurn', actor: state.round.order[state.round.index]! };
    state = value(applyFourArmyCommand(state, command));
    commands.push(command);
  }
  expect(state.decision).toEqual({ round: 20 });
  expect(battleWinners(state)).toEqual(defenders);
  expect(value(parseFourArmyArchive(value(serializeFourArmyArchive(map, commands, state)))).payload).toEqual({ map, commands, state });
  expect(value(createExpandedBattleMap(options))).toEqual(map);
  expect(createExpandedBattleMap({ ...options, ending: 'unlimited' }).ok).toBe(false);
  expect(createExpandedBattleMap({ ...options, reservations: [] }).ok).toBe(false);
});

it('allows the remaining outpost defender to win and removes the army that lost its headquarters', () => {
  const map = value(createExpandedBattleMap({ sourceMapId: 'outpost-assault', order: ['army2', 'army1', 'army3', 'army4'] }));
  let state = value(createFourArmyState(map));
  const position = state.capitals.army1;
  const unit = state.units.find((u) => u.owner === 'army2' && u.kind === 'infantry')!;
  Object.assign(unit, { position });
  state.board.terrain[position.y]![position.x]!.capturePoints = 1;
  state = value(applyFourArmyCommand(state, { type: 'capture', actor: 'army2', unitId: unit.id }));
  expect(state.alive).toEqual(['army2', 'army3', 'army4']);
  while (state.outcome.type === 'ongoing') state = value(applyFourArmyCommand(state, { type: 'endTurn', actor: state.round.order[state.round.index]! }));
  expect(state.outcome).toEqual({ type: 'victory', winner: 'army4' });
  expect(state.decision).toEqual({ round: 20 });
});

it('starts the revised river and wide boards with the expected crossing and capacity contracts', () => {
  const river = value(createExpandedBattleMap({ sourceMapId: 'border-river' }));
  expect(river.bridges?.map((bridge) => bridge.position)).toEqual([{ x: 8, y: 6 }]);
  expect(river.board.terrain[3]![9]!.kind).toBe('road');
  expect(river.board.terrain[10]![11]!.kind).toBe('road');
  expect(createExpandedBattleMap({ sourceMapId: 'border-river', participants: FOUR_ARMY_IDS.slice(0, 3) }).ok).toBe(false);
  const strait = value(createExpandedBattleMap({ sourceMapId: 'strait-revised', participants: FOUR_ARMY_IDS.slice(0, 3) }));
  expect(strait.board.terrain[9]![3]).toEqual({ kind: 'city', capturePoints: 20 });
  expect(strait.bridges).toHaveLength(1);
  expect(createFourArmyState(strait).ok).toBe(true);
  const wide = value(createExpandedBattleMap({ sourceMapId: 'wide-homelands' }));
  expect(wide.board).toMatchObject({ width: 32, height: 32 });
  expect(wide.setup?.unitLimitPerArmy).toBe(16);
  expect(wide.match?.ending).toBe('unlimited');
  expect(createFourArmyState(wide).ok).toBe(true);
});

it.each(['canyon', 'marsh'] as const)('keeps the revised four-army %s approach tied to the site across saves', (sourceMapId) => {
  const siteArmies = [...FOUR_ARMY_IDS].reverse();
  const options = { sourceMapId, siteArmies };
  const previous = value(createExpandedBattleMap({ ...options, layoutVersion: 30 }));
  const current = value(createExpandedBattleMap(options));
  expect(current.match?.layoutVersion).toBe(31);
  if (sourceMapId === 'canyon') {
    const flank = previous.units.find((u) => u.owner === siteArmies[2] && u.kind === 'infantry' && u.position?.y === 6)!;
    expect(flank.position).toEqual({ x: 14, y: 6 });
    flank.position = { x: 13, y: 6 };
    const row = previous.board.terrain[5]!;
    expect(row[5]).toEqual({ kind: 'city', capturePoints: 20 });
    [row[4], row[5]] = [row[5]!, row[4]!];
  } else {
    const west = previous.players[siteArmies[1]!];
    expect(west.gold).toBe(6000);
    west.gold = 7000;
  }
  expect(current.units).toEqual(previous.units);
  expect(current.board).toEqual(previous.board);
  expect(current.players).toEqual(previous.players);
  const state = value(createFourArmyState(current));
  expect(value(parseFourArmyArchive(value(serializeFourArmyArchive(current, [], state)))).payload.map).toEqual(current);
});
