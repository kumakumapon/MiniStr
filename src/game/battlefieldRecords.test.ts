import { describe, expect, it } from 'vitest';
import { exportBackup, previewBackup, restoreBackup } from './backup';
import { previewBackupAsync } from './backupValidation';
import { unitKinds } from './units';
import {
  earnedMedals,
  medalProgress,
  personalRoster,
  saveBattlefieldVictory,
  BATTLEFIELD_RECORDS_KEY as key,
  loadBattlefieldRecords,
  parseBattlefieldRecords,
  recordClassicVictory,
} from './battlefieldRecords';
import { endTurn } from './commands';
import { dailyMultiConditions } from './dailyChallenge';
import { dailyMultiMap } from './dailyMultiBattle';
import { createExpandedBattleMap } from './expandedBattleMap';
import { fourArmyControllers } from './fourArmyControl';
import { createFourArmyState, type FourArmyCommand, type FourArmyMap } from './fourArmyEngine';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { createScenarioInitialState, scenarioById } from './maps';
import { recordMultiVictory } from './multiBattlefieldRecords';
import { valueOf } from './operations.fixture';
import type { GameCommand, StorageLike } from './session';

function store(): StorageLike {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    key: (i) => [...entries.keys()][i] ?? null,
    getItem: (k) => entries.get(k) ?? null,
    setItem: (k, v) => {
      entries.set(k, v);
    },
    removeItem: (k) => {
      entries.delete(k);
    },
  };
}

function classic(): Parameters<typeof recordClassicVictory>[1] {
  const initial = createScenarioInitialState(scenarioById('frontier-defense')!);
  let final = initial;
  const commands: GameCommand[] = [];
  while (!final.winner && commands.length < 40) {
    commands.push({ type: 'endTurn' });
    final = endTurn(final);
  }
  expect(final.winner).toBe('red');
  return { initial, final, commands, mode: 'cpu', human: 'red', replay: false, research: false, campaign: false };
}

function multi(map: FourArmyMap): Parameters<typeof recordMultiVictory>[1] {
  const state = valueOf(createFourArmyState(map));
  state.outcome = { type: 'victory', winner: 'army1' };
  const controllers = fourArmyControllers(['army1']);
  const commands: FourArmyCommand[] = [{ actor: 'army1', type: 'endTurn' }];
  return { map, state, commands, controllers, history: { initial: controllers, events: [] }, replay: false };
}

describe('personal battlefield victories', () => {
  it('counts a live win once, preserves the legal result, and counts a new identical rematch', () => {
    const storage = store();
    const won = classic(),
      before = structuredClone(won);
    const result = valueOf(recordClassicVictory(storage, won));
    expect(result.record).toMatchObject({ mapId: 'frontier-defense', wins: 1, bestRound: 5, bestGrade: 'S', achievements: ['swift', 'lossless', 'strong'] });
    expect(valueOf(recordClassicVictory(storage, won)).changed).toBe(false);
    expect(won).toEqual(before);
    expect(valueOf(recordClassicVictory(storage, structuredClone(won))).record?.wins).toBe(2);
  });
  it('keeps achievements across games but awards the best single-game grade, including a human on blue', () => {
    const storage = store();
    const game = classic();
    game.human = 'blue';
    game.final.winner = 'blue';
    game.final.activePlayer = 'red';
    game.final.turn = 21;
    const blue = game.final.units.filter((u) => u.owner === 'blue');
    const first = valueOf(recordClassicVictory(storage, game));
    expect(first.record).toMatchObject({ bestGrade: 'A', bestRound: 20, achievements: ['lossless', 'strong'] });
    const rematch = structuredClone(game);
    rematch.final.turn = 5;
    rematch.final.units = blue.slice(1).map((u) => ({ ...u, hp: 10 }));
    expect(valueOf(recordClassicVictory(storage, rematch)).record).toMatchObject({ bestGrade: 'A', bestRound: 4, wins: 2, achievements: ['swift', 'lossless', 'strong'] });
  });
  it('distinguishes production losses from mergers, evacuation, transport and enemy production', () => {
    const game = classic();
    const hero = game.initial.units.filter((u) => u.owner === 'red');
    const [a, b, c] = hero;
    expect(hero.length).toBeGreaterThanOrEqual(3);
    game.final = { ...game.final, units: hero.slice(2).map((u) => (u === c ? { ...u, position: undefined, embarkedIn: 'carrier' } : u)), evacuatedUnits: [a!] };
    const produce = { type: 'produce', factory: { x: 0, y: 0 }, kind: 'infantry' } as const;
    game.commands = [{ type: 'merge', unitId: b!.id, targetId: c!.id }, { type: 'endTurn' }, produce];
    expect(valueOf(recordClassicVictory(store(), game)).record?.achievements).toContain('lossless');
    game.commands = [produce, ...game.commands];
    expect(valueOf(recordClassicVictory(store(), game)).record?.achievements).not.toContain('lossless');
  });
  it('excludes non-personal, replayed, untracked and unfinished games', () => {
    const storage = store();
    const g = classic();
    for (const patch of [
      { research: true },
      { replay: true },
      { campaign: true },
      { mode: 'spectate' as const },
      { mode: 'hotseat' as const },
      { human: 'blue' as const },
      { commands: [] },
      { final: { ...g.final, winner: undefined } },
    ]) {
      expect(valueOf(recordClassicVictory(storage, { ...g, ...patch })).changed).toBe(false);
    }
    for (const id of ['generated-v1-16-none-ABC', 'training', 'custom-user', 'daily-test']) {
      expect(valueOf(recordClassicVictory(storage, { ...g, initial: { ...g.initial, scenarioId: id }, final: { ...g.final, scenarioId: id } })).changed).toBe(false);
    }
    expect(storage.length).toBe(0);
  });
  it('separates the same battlefield by army count and uses the actual decision round', () => {
    const storage = store();
    for (const n of [2, 3, 4]) {
      const game = multi(valueOf(createExpandedBattleMap({ participants: FOUR_ARMY_IDS.slice(0, n) })));
      game.state.decision = { round: 20 };
      game.state.round.round = 21;
      expect(valueOf(recordMultiVictory(storage, game)).record).toMatchObject({ mapId: 'compact', format: n, wins: 1, bestRound: 20 });
      expect(valueOf(recordMultiVictory(storage, game)).changed).toBe(false);
    }
    expect(valueOf(loadBattlefieldRecords(storage)).records).toHaveLength(3);
  });
  it('recognizes a human team win but excludes eliminated observers, replay, controller changes, daily and practice variants', () => {
    const storage = store();
    const game = multi(valueOf(createExpandedBattleMap({ teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' } })));
    game.state.outcome = { type: 'victory', winner: 'army2' };
    const changed = structuredClone(game);
    changed.history.events.push({ army: 'army1', at: 0, from: 'cpu', to: 'human' });
    const out = structuredClone(game);
    out.state.alive = ['army2'];
    const day = dailyMultiConditions('2026-12-02')!;
    for (const excluded of [
      changed,
      out,
      { ...game, replay: true },
      { ...game, controllers: fourArmyControllers() },
      { ...game, controllers: fourArmyControllers(['army1', 'army2']) },
      multi(valueOf(dailyMultiMap(day))),
      multi(valueOf(dailyMultiMap(day, {}))),
    ]) {
      expect(valueOf(recordMultiVictory(storage, excluded)).changed).toBe(false);
    }
    expect(storage.length).toBe(0);
    expect(valueOf(recordMultiVictory(storage, game)).record).toMatchObject({ format: 4, wins: 1 });
  });
});

describe('battlefield record storage and backup validation', () => {
  it('round trips local records, including through a backup, and remains compatible with an older backup', () => {
    const source = store(),
      target = store();
    valueOf(recordClassicVictory(source, classic()));
    const text = valueOf(exportBackup(source));
    valueOf(restoreBackup(target, valueOf(previewBackup(target, text))));
    expect(valueOf(loadBattlefieldRecords(target))).toEqual(valueOf(loadBattlefieldRecords(source)));
    valueOf(restoreBackup(target, valueOf(exportBackup(store()))));
    expect(valueOf(loadBattlefieldRecords(target)).records).toEqual([]);
  });
  it('rejects unknown formats, invalid totals, inconsistent grades, duplicate rows and unknown fields before restoring', () => {
    const storage = store();
    const row = valueOf(recordClassicVictory(storage, classic())).record!;
    const original = storage.getItem(key);
    const pack = (records: unknown[]) => JSON.stringify({ schemaVersion: 1, records });
    const invalid = [
      { mapId: 'unlisted' },
      { format: 2 },
      { wins: 0 },
      { wins: 1.2 },
      { bestRound: -1 },
      { bestRound: 16 },
      { bestGrade: 'A' },
      { bestGrade: 'X' },
      { achievements: ['swift', 'swift'] },
      { achievements: ['other'] },
      { extra: 1 },
    ];
    for (const raw of ['{}', 'x'.repeat(64001), pack([row, row]), ...invalid.map((p) => pack([{ ...row, ...p }]))]) {
      expect(parseBattlefieldRecords(raw).ok).toBe(false);
      const backup = JSON.stringify({ schemaVersion: 1, entries: [[key, raw]] });
      expect(restoreBackup(storage, backup).ok).toBe(false);
      expect(storage.getItem(key)).toBe(original);
    }
  });
  it('does not overwrite corrupt data or mark a failed storage write as successful', () => {
    const storage = store();
    const game = classic();
    storage.setItem(key, 'invalid');
    expect(recordClassicVictory(storage, game).ok).toBe(false);
    expect(storage.getItem(key)).toBe('invalid');
    storage.removeItem(key);
    const set = storage.setItem;
    storage.setItem = () => {
      throw Error('quota');
    };
    expect(recordClassicVictory(storage, game).ok).toBe(false);
    storage.setItem = set;
    expect(valueOf(recordClassicVictory(storage, game)).record?.wins).toBe(1);
  });
});

describe('personal medals', () => {
  it('grants each medal once and combines army counts, orders and production across wins', () => {
    const storage = store();
    const game = classic();
    const actor = game.initial.units.find((u) => u.owner === 'red')!;
    game.commands = [{ type: 'wait', unitId: actor.id }, { type: 'endTurn' }, { type: 'produce', kind: 'carrier', factory: { x: 0, y: 0 } }];
    const first = valueOf(recordClassicVictory(storage, game));
    expect(first.newMedals).toEqual(['first', 'lossless', 'excellent']);
    expect(valueOf(loadBattlefieldRecords(storage)).usedKinds).toEqual([actor.kind]);
    expect(valueOf(recordClassicVictory(storage, structuredClone(game))).newMedals).toEqual([]);
    const army = (count: number) => multi(valueOf(createExpandedBattleMap({ participants: FOUR_ARMY_IDS.slice(0, count) })));
    const second = army(2);
    const unit = second.map.units.find((u) => u.owner === 'army1')!;
    second.commands = [
      { type: 'wait', actor: 'army1', unitId: unit.id },
      { type: 'produce', actor: 'army2', kind: 'bomber', factory: { x: 1, y: 1 } },
    ];
    expect(valueOf(recordMultiVictory(storage, second)).newMedals).toEqual([]);
    const progress = medalProgress(valueOf(loadBattlefieldRecords(storage)));
    expect(progress.formats).toEqual([1, 3]);
    expect(valueOf(loadBattlefieldRecords(storage)).usedKinds).toEqual(unitKinds.filter((kind) => kind === unit.kind || kind === actor.kind));
    const third = army(3);
    third.commands = [{ type: 'produce', actor: 'army1', kind: 'carrier', factory: { x: 0, y: 0 } }];
    expect(valueOf(recordMultiVictory(storage, third)).newMedals).toEqual([]);
    expect(valueOf(loadBattlefieldRecords(storage)).usedKinds).toContain('carrier');
    expect(valueOf(recordMultiVictory(storage, army(4))).newMedals).toEqual(['veteran', 'formats']);
    expect(valueOf(saveBattlefieldVictory(storage, {}, 'compact', 4, 20, 1, [{ hp: 40 }], new Set(unitKinds))).newMedals).toEqual(['allKinds']);
    const final = medalProgress(valueOf(loadBattlefieldRecords(storage)));
    expect(earnedMedals(final)).toHaveLength(6);
    expect(final.veteran).toEqual([5, 5]);
  });

  it('tracks a transport and its own cargo without crediting inactive units, enemy targets or an unissued order', () => {
    const roster = personalRoster(
      [
        { owner: 'red', id: 'ship', kind: 'landingShip' },
        { owner: 'red', id: 'foot', kind: 'infantry' },
        { owner: 'red', id: 't', kind: 'tank' },
        { owner: 'red', id: 'unused', kind: 'fighter' },
        { owner: 'blue', id: 'foe', kind: 'destroyer' },
      ],
      'red',
    );
    roster.order({ type: 'embarkCargo', transportId: 'ship', unitIds: ['foot'] });
    roster.order({ type: 'deployCargo', transportId: 'ship', deployments: [{ unitId: 't', destination: { x: 1, y: 1 } }] });
    roster.order({ type: 'attack', unitId: 't', targetId: 'foe' });
    expect(roster.usedKinds).toEqual(new Set(['landingShip', 'infantry', 'tank']));
  });

  it('reads legacy marks without inventing historical unit orders and validates updated records on both backup paths', async () => {
    const source = store(),
      restored = store();
    const row = valueOf(recordClassicVictory(store(), classic())).record;
    const legacy = JSON.stringify({ schemaVersion: 1, records: [row] });
    source.setItem(key, legacy);
    const old = valueOf(loadBattlefieldRecords(source));
    expect(earnedMedals(medalProgress(old))).toEqual(['first', 'lossless', 'excellent']);
    expect(old.usedKinds).toEqual([]);
    expect(source.getItem(key)).toBe(legacy);
    const game = classic();
    game.commands = [{ type: 'produce', kind: 'rocket', factory: { x: 0, y: 0 } }];
    expect(valueOf(recordClassicVictory(source, game)).newMedals).toEqual([]);
    const text = valueOf(exportBackup(source));
    const preview = await previewBackupAsync(restored, text);
    valueOf(restoreBackup(restored, valueOf(preview!)));
    const safe = restored.getItem(key);
    expect(valueOf(loadBattlefieldRecords(restored))).toMatchObject({ schemaVersion: 2, usedKinds: ['rocket'] });
    for (const patch of [
      { usedKinds: ['tank', 'tank'] },
      { usedKinds: ['unknown'] },
      { usedKinds: null },
      { usedKinds: ['tank'], records: [] },
      { usedKinds: unitKinds.concat('tank') },
      { medals: ['first'] },
      { schemaVersion: 1 },
    ]) {
      source.setItem(key, JSON.stringify({ ...JSON.parse(safe!), ...patch }));
      const modified = valueOf(exportBackup(source));
      expect((await previewBackupAsync(restored, modified))?.ok).toBe(false);
      expect(restoreBackup(restored, modified).ok).toBe(false);
      expect(restored.getItem(key)).toBe(safe);
    }
  });
});
