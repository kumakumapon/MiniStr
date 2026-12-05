import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { dailyCoastalConditions, dailyMultiConditions, scheduledDaily, parseDailyRecords } from './dailyChallenge';
import { dailyMultiCpu, dailyMultiMap, dailyMultiOrigin, dailyMultiRecord } from './dailyMultiBattle';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from './fourArmyEngine';
import { fourArmyControllers } from './fourArmyControl';
import { emptyFourArmyExperience, fourArmyExperienceManifest } from './fourArmyExperience';
import { defaultFourArmyCpuSettings } from '../ai/fourArmyCpu';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave, type FourArmySpectatorSave } from './fourArmySpectatorSave';
import type { GameResult } from './types';

function must<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

describe('UTC daily army rotation', () => {
  it('keeps two-army days and rotates across the month boundary', () => {
    expect(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2027-01-01'].map((date) => must(scheduledDaily(date)).generation)).toEqual([
      'd1',
      'd2',
      'd3',
      'd3',
      'd2',
      'd3',
    ]);
    expect(scheduledDaily('2026-02-30').ok).toBe(false);
  });
  it('preserves the opening snapshots for previously issued codes', () => {
    const hashes = ['2026-12-02', '2026-12-03', '2026-12-05'].map((date) => {
      const map = must(dailyMultiMap(dailyMultiConditions(date)!));
      return createHash('sha256').update(JSON.stringify(map)).digest('hex');
    });
    expect(hashes).toMatchInlineSnapshot(`
      [
        "dc390a758dde6cbfdf31a5b2886135f8ee6ee08fed6d38491c56f9ce13bcf36a",
        "6be9bceefe77d456a8881aee2bc6f45dc922e7bf242524fcecdb81ceb46d31d9",
        "90fb07be0577ec5f15a6507ae1b438d86b023e6b6f8ba70b053292a3682f6506",
      ]
    `);
  });

  it('generates deterministic asymmetric boards, playable by exactly the scheduled participants', () => {
    for (let offset = 0; offset < 60; offset++) {
      const day = dailyMultiConditions(new Date(Date.UTC(2026, 11, 1 + offset)).toISOString().slice(0, 10));
      if (!day) continue;
      const map = must(dailyMultiMap(day));
      const state = must(createFourArmyState(map));
      expect(state.alive).toHaveLength(day.count);
      expect(state.round.order[0]).toBe('army1');
      const terrain = map.board.terrain.map((row) => row.map((tile) => tile.kind));
      expect(terrain).not.toEqual(
        terrain
          .slice()
          .reverse()
          .map((row) => row.slice().reverse()),
      );
      expect(dailyMultiOrigin(map)).toEqual(day);
      map.players.army1.gold++;
      expect(dailyMultiOrigin(map)).toBeUndefined();
    }
  });
  it('round-trips a live command through the archive and accepts only scheduled victory records', () => {
    const day = dailyMultiConditions('2026-12-02')!;
    const map = must(dailyMultiMap(day));
    const initial = must(createFourArmyState(map));
    const command: FourArmyCommand = { actor: 'army1', type: 'endTurn' };
    const next = must(applyFourArmyCommand(initial, command));
    const controllers = fourArmyControllers(['army1']);
    const save: FourArmySpectatorSave = {
      format: 'ministr-four-army-configurable',
      schemaVersion: 6,
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(emptyFourArmyExperience()),
      cpuVersion: 'four-army-cpu-v10',
      name: day.code,
      savedAt: '2026-12-02T12:00:00.000Z',
      settings: defaultFourArmyCpuSettings(),
      view: 'army1',
      speed: 1,
      archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, commands: [command], state: next } },
    };
    expect(must(serializeFourArmySpectatorSave(save))).toContain(String(day.seed));
    const modified = structuredClone(save);
    modified.archive.payload.map.players.army1.gold++;
    expect(serializeFourArmySpectatorSave(modified).ok).toBe(false);
    expect(dailyMultiRecord(day, map, next, [command], new Date())).toBeUndefined();
    const record = dailyMultiRecord(day, map, { ...next, outcome: { type: 'victory', winner: 'army1' } }, [command], new Date())!;
    const parse = (date: string) => parseDailyRecords(JSON.stringify({ schemaVersion: 1, records: [{ ...record, date }] }));
    expect(parse(day.date).ok).toBe(true);
    expect(record.bestLosses).toBe(0);
    expect(parse('2026-12-01').ok).toBe(false);
  });

  it('reconstructs the weekly sea-and-air opening and keeps old daily codes on the same date valid', () => {
    const date = '2026-12-14';
    const day = dailyCoastalConditions(date)!;
    expect(must(scheduledDaily(date))).toEqual(day);
    expect(dailyCoastalConditions('2026-12-21')?.count).toBe(4);
    expect(dailyCoastalConditions('2026-12-13')).toBeUndefined();
    expect(dailyCoastalConditions('2026-12-15')).toBeUndefined();
    const old = dailyMultiConditions(date)!;
    expect(dailyMultiOrigin(must(dailyMultiMap(old)))).toEqual(old);
    const map = must(dailyMultiMap(day));
    expect(must(dailyMultiMap(day))).toEqual(map);
    expect(dailyMultiOrigin(map)).toEqual(day);
    expect(map.rules).toMatchObject({ version: 2, tactics: true });
    expect(map.board.terrain.flat().filter((tile) => tile.kind === 'airport' && tile.owner)).toHaveLength(day.count);
    const state = must(createFourArmyState(map));
    const controllers = fourArmyControllers(['army1']);
    const saved: FourArmySpectatorSave = {
      format: 'ministr-four-army-configurable',
      schemaVersion: 6,
      controllers,
      controlHistory: { initial: controllers, events: [] },
      experience: fourArmyExperienceManifest(emptyFourArmyExperience()),
      cpuVersion: dailyMultiCpu(day),
      name: day.code,
      savedAt: `${date}T14:00:00.000Z`,
      settings: defaultFourArmyCpuSettings(),
      view: 'army1',
      speed: 1,
      archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, commands: [], state } },
    };
    expect(must(parseFourArmySpectatorSave(must(serializeFourArmySpectatorSave(saved)))).archive.payload.map).toEqual(map);
    const record = dailyMultiRecord(day, map, { ...state, outcome: { type: 'victory', winner: 'army1' } }, [], new Date(`${date}T15:00:00Z`))!;
    const parse = (value: typeof record) => parseDailyRecords(JSON.stringify({ schemaVersion: 1, records: [value] }));
    expect(parse(record).ok).toBe(true);
    expect(parse({ ...record, date: '2026-12-15' }).ok).toBe(false);
    expect(parse({ ...record, ruleVersion: 14 }).ok).toBe(false);
  });
});
