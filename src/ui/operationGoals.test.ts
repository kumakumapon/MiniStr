import { expect, it } from 'vitest';
import { OperationGoals } from './operationGoals';

it('keeps progress private and preserves completed state when editing a goal and its optional tile', () => {
  const goals = new OperationGoals();
  const other = new OperationGoals();
  expect(goals.progress).toBe('');
  goals.choose('goal-new');
  goals.input('  北岸を確保  ');
  goals.choose('goal-save');
  goals.tap({ x: 3, y: 2 });
  goals.input('Hold the bridge');
  expect(goals.render(true)).toContain('Tile (4, 3)');
  goals.choose('goal-save');
  expect(goals.progress).toBe('0/2');
  goals.choose('goal-toggle-1');
  goals.open();
  expect(goals.progress).toBe('1/2');
  expect(goals.target).toBeUndefined();
  goals.choose('goal-show-1');
  expect(goals.target).toEqual({ x: 3, y: 2 });
  goals.choose('goal-edit-1');
  goals.input('Uncommitted');
  goals.choose('goal-clear');
  expect(goals.target).toBeUndefined();
  goals.choose('goal-cancel');
  expect(goals.render(true)).toContain('Hold the bridge');
  goals.choose('goal-edit-1');
  goals.input('Secure the bridge');
  goals.tap({ x: 7, y: 4 });
  goals.choose('goal-save');
  expect(goals.render(false)).toContain('Secure the bridge');
  expect(goals.target).toEqual({ x: 7, y: 4 });
  expect(goals.progress).toBe('1/2');
  goals.choose('goal-toggle-1');
  expect(goals.progress).toBe('0/2');
  expect(other.progress).toBe('');
  expect(other.render(false)).not.toContain('北岸');
});

it('rejects blank and oversized titles, escapes both views and requires confirmation before deleting', () => {
  const goals = new OperationGoals();
  goals.input('ignored');
  goals.choose('goal-edit-20');
  goals.choose('goal-new');
  for (const title of ['  ', 'x'.repeat(61)]) {
    goals.input(title);
    goals.choose('goal-save');
    expect(goals.render(false)).toContain('role="alert"');
    expect(goals.progress).toBe('');
  }
  goals.input('<img onerror="x">');
  goals.tap({ x: 0, y: 1 });
  expect(goals.render(true)).toContain('&lt;img onerror=&quot;x&quot;&gt;');
  goals.choose('goal-save');
  goals.choose('goal-confirm-0');
  expect(goals.render(true)).not.toContain('<img');
  goals.choose('goal-delete-0');
  expect(goals.render(false)).toContain('削除しますか？');
  goals.choose('goal-cancel');
  goals.choose('goal-confirm-0');
  expect(goals.progress).toBe('0/1');
  goals.choose('goal-delete-0');
  goals.choose('goal-confirm-0');
  expect(goals.progress).toBe('');
  expect(goals.target).toBeUndefined();
});
