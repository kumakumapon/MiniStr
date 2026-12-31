import { noteOrder, validOrderEffects, type OrderEffects } from './battlefieldActivity';
import { BattleHistory } from './battleHistory';
import { unitKinds } from './units';
import { describe, expect, it } from 'vitest';
import { recordClassicVictory } from './battlefieldRecords';
import { createExpandedBattleMap } from './expandedBattleMap';
import { fourArmyControllers } from './fourArmyControl';
import { createFourArmyState } from './fourArmyEngine';
import { createScenarioInitialState, scenarioById } from './maps';
import { recordMultiVictory } from './multiBattlefieldRecords';
import { operation, valueOf } from './operations.fixture';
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

it('uses completed captures only and restores the classic command effects from history', () => {
  const initial = createScenarioInitialState(
    operation({
      board: {
        width: 8,
        height: 4,
        cells: [
          [0, 1, 'capital', 'blue'],
          [7, 2, 'capital', 'red'],
        ],
      },
      victoryConditions: [{ type: 'captureCapital' }],
      defeatConditions: [{ type: 'survive', untilTurn: 100 }],
    }),
  );
  const commands = [{ type: 'capture', unitId: 'r1' }, { type: 'endTurn' }, { type: 'endTurn' }, { type: 'capture', unitId: 'r1' }] as const;
  const history = new BattleHistory(initial, commands);
  expect(new BattleHistory(initial, commands.slice(0, 1)).finishedOrders()).toBeUndefined();
  const effects = history.finishedOrders();
  expect(effects).toEqual(
    new Map([
      [1, false],
      [4, true],
    ]),
  );
  expect(validOrderEffects(effects, commands)).toBe(true);
  expect(validOrderEffects(new Map([[2, true]]), commands)).toBe(false);
  expect(validOrderEffects(new Map([[1, 'tank']]), commands)).toBe(false);
});

it('accounts for captures, mergers and destroyed production by kind in classic and multiple armies', () => {
  const storage = store();
  const initial = createScenarioInitialState(scenarioById('frontier-defense')!);
  const [unit] = initial.units.filter((u) => u.owner === 'red');
  const effects: OrderEffects = new Map([
    [1, false],
    [2, true],
  ]);
  noteOrder(effects, 4, initial, { type: 'merge', unitId: unit!.id }, initial);
  const produce = { type: 'produce', kind: 'tank', factory: { x: 1, y: 0 } } as const;
  const capture = { type: 'capture', unitId: unit!.id } as const;
  const game: Parameters<typeof recordClassicVictory>[1] = {
    initial,
    final: { ...initial, winner: 'red', units: initial.units.filter((u) => u !== unit) },
    mode: 'cpu',
    human: 'red',
    replay: false,
    research: false,
    campaign: false,
    commands: [capture, capture, produce, { type: 'merge', unitId: unit!.id, targetId: 'ally' }, { type: 'endTurn' }, produce],
    play: { difficulty: 'normal', effects },
  };
  expect(recordClassicVictory(storage, game).ok).toBe(true);
  expect(valueOf(loadPlayerStats(storage)).recent?.[0]?.[7]).toEqual([1, 1, { tank: 1 }]);
  const map = valueOf(createExpandedBattleMap({}));
  const state = valueOf(createFourArmyState(map));
  const controllers = fourArmyControllers(['army1']);
  state.outcome = { type: 'victory', winner: 'army1' };
  const multi: Parameters<typeof recordMultiVictory>[1] = {
    map,
    state,
    controllers,
    history: { initial: controllers, events: [] },
    replay: false,
    commands: [
      { ...capture, actor: 'army1' },
      { ...capture, actor: 'army1' },
      { ...produce, actor: 'army2' },
      { ...produce, actor: 'army1' },
    ],
    play: { difficulty: 'hard', effects },
  };
  expect(recordMultiVictory(storage, multi).ok).toBe(true);
  const rows = valueOf(loadPlayerStats(storage)).recent!;
  expect(rows).toHaveLength(2);
  expect(rows[1]?.[7]).toEqual([1, 1, { tank: 1 }]);
});

it('validates loss totals and retains readable history when detailed rows fill the byte budget', () => {
  const storage = store();
  const stats = valueOf(loadPlayerStats(storage));
  for (const details of [true, [0, 0, {}], [0, -1, { tank: 1 }], [0, 1, { ghost: 1 }], [-1, 1, { tank: 1 }], [0, 1, { tank: 0, infantry: 1 }], [0, 0, []]]) {
    const recent = [['compact', 3, 'wins', 1, 1, 'hard', 1000, details]];
    expect(parsePlayerStats(JSON.stringify({ ...stats, recent })).ok).toBe(false);
  }
  const byKind = Object.fromEntries(unitKinds.map((k) => [k, 1]));
  const rows = [];
  let bytes = JSON.stringify({ ...stats, recent: [] }).length;
  for (let i = 0; i < 2400; i++) {
    const row = ['field' + Math.floor(i / 100), 3, 'wins', 1, unitKinds.length, 'hard', 1000, [0, 0, byKind]];
    bytes += JSON.stringify(row).length + 1;
    if (bytes > 512000) break;
    rows.push(row);
  }

  storage.setItem(PLAYER_STATS_KEY, JSON.stringify({ ...stats, recent: rows }));
  for (let i = 0; i < 3; i++)
    valueOf(recordPlayerResult(storage, {}, 3, 'wins', new Set(), undefined, { id: 'compact', round: 1, difficulty: 'normal', losses: unitKinds.length, details: [2, 3, byKind] }));
  expect(valueOf(loadPlayerStats(storage)).recent?.at(-1)?.[7]).toEqual([2, 3, byKind]);
});
