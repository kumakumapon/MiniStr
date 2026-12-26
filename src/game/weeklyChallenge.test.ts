import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../ai/rules';
import { exportBackup, previewBackup, restoreBackup } from './backup';
import {
  DAILY_GOAL_KEY,
  DAILY_RECORDS_KEY,
  WEEKLY_RECORDS_KEY,
  challengeScenario,
  dailyConditionsForScenario,
  dailyGoal,
  dailyMatchOf,
  dailyScenario,
  dailyVictory,
  isStandardDailyDefinition,
  loadDailyRecords,
  parseDailyRecords,
  saveDailyVictory,
  weeklyConditions,
} from './dailyChallenge';
import { createScenarioInitialState } from './maps';
import { applyGameCommand, loadGame, MANUAL_SAVE_KEY, saveGame, type GameCommand, type StorageLike } from './session';
import { CURRENT_RULE_VERSION, type GameResult } from './types';

const must = <T>(r: GameResult<T>) => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
function memory(): StorageLike {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
  };
}
const date = '2026-12-28';
const week = weeklyConditions(date)!;
const map = must(challengeScenario(week));
const record = { date, generation: week.generation, ruleVersion: CURRENT_RULE_VERSION, bestTurns: 8, bestLosses: 1, updatedAt: date + 'T06:14:49Z' };

describe('weekly battlefield W1', () => {
  it('has one UTC Monday opening across a year boundary and keeps the original daily opening distinct', () => {
    expect(weeklyConditions('2027-01-03')).toEqual(week);
    expect(weeklyConditions('2027-01-04')?.date).toBe('2027-01-04');
    expect(weeklyConditions('2026-12-27')?.date).toBe('2026-12-21');
    expect(weeklyConditions('2027-02-31')).toBeUndefined();
    expect(week.code).toEqual('W1-20261228-coastal-landing');
    expect(map.id).toBe('weekly-w1-20261228-coastal-landing');
    expect(must(dailyScenario(date)).battleSeed).not.toBe(map.battleSeed);
    expect(dailyConditionsForScenario(map.id)).toEqual(week);
    expect(dailyConditionsForScenario(map.id.replace('1228', '1229'))).toBeUndefined();
    expect(dailyConditionsForScenario(map.id + '-other')).toBeUndefined();
    expect(isStandardDailyDefinition({ ...map, startingGold: map.startingGold + 1 })).toBe(false);
  });
  it('recognizes a resumed official game and verifies history before recording against the original week', () => {
    const initial = createScenarioInitialState(map);
    let state = initial;
    const commands: GameCommand[] = [];
    while (!state.winner && !state.draw && commands.length < 100) {
      const command = chooseCpuAction(state, state.activePlayer === 'red' ? 'hard' : 'easy');
      state = must(applyGameCommand(state, command));
      commands.push(command);
    }
    expect(state.winner).toBe('red');
    const storage = memory();
    must(saveGame(storage, MANUAL_SAVE_KEY, { mapId: map.id, difficulty: 'normal', initialState: initial, commands, gameState: state }));
    const resumed = must(loadGame(storage)!);
    expect(dailyMatchOf(resumed.initialState)).toEqual(week);
    const context = { difficulty: 'normal', matchMode: 'cpu' } as const;
    expect(dailyVictory(initial, state, commands.slice(0, -1), context).ok).toBe(false);
    const victory = must(dailyVictory(resumed.initialState, resumed.gameState, resumed.commands, context, new Date('2027-01-06')));
    expect(victory.code).toBe(week.code);
    expect(victory.record.date).toBe(date);
    must(saveDailyVictory(storage, victory.record, week.weekly));
    expect(storage.getItem(DAILY_RECORDS_KEY)).toBeNull();
    expect(must(loadDailyRecords(storage, true)).records).toEqual([victory.record]);
  });
  it('keeps daily and weekly high scores isolated and validates both records and goals on backup restore', () => {
    const storage = memory();
    must(saveDailyVictory(storage, record, true));
    must(saveDailyVictory(storage, { ...record, bestLosses: 3, bestTurns: 5 }, true));
    must(saveDailyVictory(storage, { ...record, bestTurns: 30 }));
    storage.setItem(DAILY_GOAL_KEY, 'turns:22');
    const copy = memory();
    must(restoreBackup(copy, must(exportBackup(storage))));
    expect(must(loadDailyRecords(copy, true)).records[0]).toMatchObject({ bestLosses: 1, bestTurns: 5 });
    expect(must(loadDailyRecords(copy)).records[0]?.bestTurns).toBe(30);
    expect(copy.getItem(DAILY_GOAL_KEY)).toBe('turns:22');
    storage.setItem(DAILY_GOAL_KEY, 'turns:0');
    expect(previewBackup(copy, must(exportBackup(storage))).ok).toBe(false);
    storage.removeItem(DAILY_GOAL_KEY);
    for (const bad of [{ date: '2026-12-29' }, { generation: 'd2' }, { bestLosses: -1 }]) {
      const forged = JSON.stringify({ schemaVersion: 1, records: [{ ...record, ...bad }] });
      expect(parseDailyRecords(forged, true).ok).toBe(false);
      storage.setItem(WEEKLY_RECORDS_KEY, forged);
      expect(previewBackup(copy, must(exportBackup(storage))).ok).toBe(false);
      expect(saveDailyVictory(storage, record, true).ok).toBe(false);
      expect(storage.getItem(WEEKLY_RECORDS_KEY)).toBe(forged);
    }
  });
  it('restricts optional daily goals to valid limits', () => {
    expect(dailyGoal('losses:0')).toEqual({ losses: true, limit: 0 });
    expect(dailyGoal('turns:99')).toEqual({ losses: false, limit: 99 });
    for (const invalid of ['losses:-1', 'turns:0', 'losses:100', 'losses:1.5', 'turns:1test', null, '']) expect(dailyGoal(invalid)).toBeUndefined();
  });
});
