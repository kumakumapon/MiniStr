import { describe, expect, it } from 'vitest';
import { recordClassicVictory } from './battlefieldRecords';
import { createExpandedBattleMap } from './expandedBattleMap';
import { fourArmyControllers } from './fourArmyControl';
import { createFourArmyState } from './fourArmyEngine';
import { createScenarioInitialState, scenarioById } from './maps';
import { recordMultiVictory } from './multiBattlefieldRecords';
import { valueOf } from './operations.fixture';
import { loadPlayerStats, overall, parsePlayerStats, PLAYER_STATS_KEY, recordPlayerResult } from './playerStats';
import type { StorageLike } from './session';
import { renderPlayerStats } from '../ui/playerStatsView';

function store(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

describe('personal results', () => {
  it('counts each terminal result once, including losses and draws, and only the human orders', () => {
    const storage = store();
    const initial = createScenarioInitialState(scenarioById('frontier-defense')!);
    const game: Parameters<typeof recordClassicVictory>[1] = {
      initial,
      final: { ...initial, winner: 'red' },
      mode: 'cpu',
      human: 'blue',
      replay: false,
      campaign: false,
      research: false,
      play: { seconds: 90 },
      commands: [
        { type: 'produce', kind: 'tank', factory: { x: 0, y: 1 } },
        { type: 'endTurn' },
        { type: 'produce', kind: 'infantry', factory: { x: 0, y: 1 } },
        { type: 'produce', kind: 'infantry', factory: { x: 1, y: 1 } },
      ],
    };
    for (const patch of [
      { research: true },
      { campaign: true },
      { replay: true },
      { mode: 'hotseat' as const },
      { mode: 'spectate' as const },
      { commands: [] },
      { final: initial },
    ])
      recordClassicVictory(storage, { ...game, ...patch });
    expect(storage.getItem(PLAYER_STATS_KEY)).toBeNull();
    recordClassicVictory(storage, game);
    recordClassicVictory(storage, game);
    recordClassicVictory(storage, { ...game, final: { ...initial, draw: true }, play: {} });
    recordClassicVictory(storage, { ...game, final: { ...initial, winner: 'blue' }, play: { seconds: 100 } });
    const stats = valueOf(loadPlayerStats(storage));
    expect(overall(stats)).toEqual({ wins: 1, losses: 1, draws: 1, timed: 2, seconds: 190 });
    expect(stats.recent?.map((row) => row[2])).toEqual(['losses', 'draws', 'wins']);
    expect(stats.kinds).toEqual({ infantry: { games: 3, wins: 1 } });
    const jp = renderPlayerStats(storage, false);
    expect(jp).toContain('33.3%');
    expect(jp).toContain('1分35秒');
    expect(jp).toContain('歩兵');
    const en = renderPlayerStats(storage, true);
    expect(en).toContain('1m 35s');
    expect(en).toContain('Infantry');
  });

  it('counts the team result even after elimination but excludes non-personal play and controller changes', () => {
    const storage = store();
    const map = valueOf(createExpandedBattleMap({ teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' } }));
    const state = valueOf(createFourArmyState(map));
    const controllers = fourArmyControllers(['army1']);
    const game: Parameters<typeof recordMultiVictory>[1] = {
      map,
      state,
      controllers,
      history: { initial: controllers, events: [] },
      replay: false,
      play: {},
      commands: [{ type: 'endTurn', actor: 'army1' }],
    };
    recordMultiVictory(storage, game);
    state.outcome = { type: 'victory', winner: 'army2' };
    state.alive = ['army2'];
    recordMultiVictory(storage, { ...game, replay: true });
    recordMultiVictory(storage, { ...game, controllers: fourArmyControllers(['army1', 'army2']) });
    recordMultiVictory(storage, { ...game, history: { initial: controllers, events: [{ at: 0, army: 'army2', from: 'cpu', to: 'human' }] } });
    expect(storage.getItem(PLAYER_STATS_KEY)).toBeNull();
    expect(valueOf(recordMultiVictory(storage, game)).changed).toBe(false);
    recordMultiVictory(storage, game);
    recordMultiVictory(storage, { ...game, state: { ...state, outcome: { type: 'draw' } } });
    recordMultiVictory(storage, { ...game, state: { ...state, outcome: { type: 'victory', winner: 'army3' } } });
    expect(valueOf(loadPlayerStats(storage)).formats[4]).toEqual({ wins: 1, losses: 1, draws: 1, timed: 0, seconds: 0 });
  });

  it('rejects invalid totals, keys, oversized data and impossible unit counts without overwriting data', () => {
    const storage = store();
    valueOf(recordPlayerResult(storage, {}, 3, 'wins', new Set(['infantry'])));
    const s = valueOf(loadPlayerStats(storage));
    expect(parsePlayerStats(' '.repeat(512001) + JSON.stringify(s)).ok).toBe(false);
    for (const patch of [
      { schemaVersion: 2 },
      { other: true },
      { formats: null },
      { formats: { ...s.formats, 4: null } },
      { kinds: [] },
      { kinds: { unknown: { wins: 1, games: 1 } } },
      { kinds: { infantry: { games: 2, wins: 1 } } },
      { kinds: { infantry: null } },
    ]) {
      expect(parsePlayerStats(JSON.stringify({ ...s, ...patch })).ok).toBe(false);
    }
    for (const patch of [{ draws: -1 }, { timed: 2 }, { seconds: 1 }, { wins: 1.5 }, { wins: Number.MAX_SAFE_INTEGER + 1 }, { other: 0 }]) {
      expect(parsePlayerStats(JSON.stringify({ ...s, formats: { ...s.formats, 3: { ...s.formats[3], ...patch } } })).ok).toBe(false);
    }
    storage.setItem(PLAYER_STATS_KEY, 'broken');
    expect(recordPlayerResult(storage, {}, 4, 'losses', new Set()).ok).toBe(false);
    expect(storage.getItem(PLAYER_STATS_KEY)).toBe('broken');
    expect(renderPlayerStats(storage, true)).toContain('Cannot read player statistics');
    expect(
      recordPlayerResult(
        {
          ...store(),
          setItem() {
            throw Error('quota');
          },
        },
        {},
        3,
        'wins',
        new Set(),
      ).ok,
    ).toBe(false);
  });
});
it('keeps the latest hundred rounds per field and rejects invalid history', () => {
  const storage = store();
  for (let round = 1; round <= 102; round++) valueOf(recordPlayerResult(storage, {}, 3, 'wins', new Set(), undefined, { id: 'compact', round }));
  const stats = valueOf(loadPlayerStats(storage));
  expect(stats.recent?.length).toBe(100);
  expect(stats.recent?.[0]?.[3]).toBe(3);
  expect(parsePlayerStats(JSON.stringify({ ...stats, recent: [['compact', 3, 'wins', -1]] })).ok).toBe(false);
});
