import { describe, expect, it } from 'vitest';
import { dailyMultiConditions, scheduledDaily, parseDailyRecords } from './dailyChallenge';
import { dailyMultiMap, dailyMultiOrigin, dailyMultiRecord } from './dailyMultiBattle';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from './fourArmyEngine';
import { serializeFourArmyArchive } from './fourArmyArchive';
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
    expect(must(serializeFourArmyArchive(map, [command], next))).toContain(String(day.seed));
    expect(dailyMultiRecord(day, map, next, [command], new Date())).toBeUndefined();
    const record = dailyMultiRecord(day, map, { ...next, outcome: { type: 'victory', winner: 'army1' } }, [command], new Date())!;
    const parse = (date: string) => parseDailyRecords(JSON.stringify({ schemaVersion: 1, records: [{ ...record, date }] }));
    expect(parse(day.date).ok).toBe(true);
    expect(record.bestLosses).toBe(0);
    expect(parse('2026-12-01').ok).toBe(false);
  });
});
