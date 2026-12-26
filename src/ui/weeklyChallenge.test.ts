import { expect, it } from 'vitest';
import { DAILY_GOAL_KEY } from '../game/dailyChallenge';
import { dailyGoalSummary, renderDailyResult } from './dailyChallenge';

it('checks loss and speed goals on this game’s actual result and ignores invalid preferences', () => {
  let setting: string | null = null;
  const storage = { getItem: (key: string) => (key === DAILY_GOAL_KEY ? setting : null), setItem: () => {}, removeItem: () => {} };
  const win = { bestLosses: 3, bestTurns: 16 };
  expect(dailyGoalSummary(storage, win)).toBe('');
  setting = 'losses:3';
  expect(dailyGoalSummary(storage, win)).toContain('✓ 達成');
  setting = 'losses:0';
  expect(dailyGoalSummary(storage, win)).toContain('未達成');
  setting = 'turns:16';
  expect(dailyGoalSummary(storage, win)).toContain('✓ 達成');
  setting = 'turns:15';
  expect(dailyGoalSummary(storage, win)).toContain('未達成');
  setting = '<script>';
  expect(dailyGoalSummary(storage, win)).toBe('');
});

it('keeps a weekly win separate from the daily goal, including the result heading and status', () => {
  const html = renderDailyResult({ code: 'W1-20261228-coastal-landing', goal: '任意の目標', copyNotice: '', notice: '日替わりチャレンジの最良記録を更新しました。' });
  expect(html).not.toMatch(/日替わり|任意の目標/);
  expect(html).toContain('週間チャレンジの最良記録を更新しました。');
});
