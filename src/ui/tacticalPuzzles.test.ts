import { afterEach, describe, expect, it, vi } from 'vitest';
import { openTacticalPuzzles } from './tacticalPuzzles';
import { setLocale } from './locale';

const dialog = () => document.querySelector<HTMLDialogElement>('#tactical-puzzles')!;
const action = (id: string) => dialog().querySelector<HTMLButtonElement>(`[data-action="${id}"]`)!;
const cell = (id: string) => dialog().querySelector<HTMLButtonElement>(`[data-puzzle-cell="${id}"]`)!;

describe('tactical puzzle practice', () => {
  afterEach(() => {
    document.body.replaceChildren();
    setLocale('ja');
    vi.restoreAllMocks();
    localStorage.clear();
  });
  it('shows marked choices, a reversible failed line, hints and a solved line, without writing records', () => {
    const save = vi.spyOn(Storage.prototype, 'setItem');
    const close = openTacticalPuzzles(false);
    expect(dialog().textContent).toContain('残り 2 / 2 手');
    expect(action('undo').disabled).toBe(true);
    action('hint').click();
    expect(dialog().textContent).toContain('射程');
    action('hint').click();
    cell('3,1').click();
    expect(cell('3,0').dataset.order).toBe('attack');
    cell('3,0').click();
    cell('0,0').click();
    cell('1,0').click();
    expect(dialog().textContent).toContain('手数切れ');
    action('undo').click();
    expect(dialog().textContent).toContain('残り 1 / 2 手');
    action('retry').click();
    for (const pos of ['0,0', '3,0', '3,1', '4,1']) cell(pos).click();
    expect(dialog().textContent).toContain('目標達成');
    action('next').click();
    expect(dialog().textContent).toContain('東岸');
    action('problem-2').click();
    expect(dialog().textContent).toContain('ターン終了も1手');
    expect(save).toHaveBeenCalledWith('ministr.puzzle.clear', JSON.stringify([['crossfire', 2]]));
    close();
  });
  it('guides a landing and both phases of capture, then visits the remaining unsolved puzzle', () => {
    setLocale('en');
    openTacticalPuzzles(true);
    action('problem-1').click();
    for (const pos of ['0,1', '0,0', '4,2', '4,1']) cell(pos).click();
    expect(dialog().textContent).toContain('No actions left');
    action('retry').click();
    for (const pos of ['4,2', '4,1', '0,1', '4,1']) cell(pos).click();
    expect(cell('5,1').dataset.order).toBe('deployCargo');
    cell('5,1').click();
    expect(dialog().textContent).toContain('Solved 1 / 14');
    action('next').click();
    for (const pos of ['2,3', '3,1', '1,1', '4,1']) cell(pos).click();
    action('capture').click();
    expect(dialog().textContent).toContain('Capture 10/20');
    action('turn').click();
    expect(dialog().textContent).toContain('Turn 2 / 2');
    cell('4,1').click();
    cell('4,1').click();
    expect(dialog().textContent).toContain('Solved 2 / 14');
    action('next').click();
    for (const pos of ['2,2', '2,1', '1,1', '4,1']) cell(pos).click();
    action('next').click();
    for (const pos of ['0,3', '1,2']) cell(pos).click();
    action('turn').click();
    for (const pos of ['1,1', '5,1']) cell(pos).click();
    action('next').click();
    for (const pos of ['5,3', '5,1', '0,1', '1,1', '2,1']) cell(pos).click();
    action('next').click();
    for (const p of ['0,1', '3,1']) cell(p).click();
    action('next').click();
    for (const p of ['0,1', '3,1', '0,3', '1,2']) cell(p).click();
    action('turn').click();
    for (const p of ['1,1', '5,1']) cell(p).click();
    action('next').click();
    for (const p of ['4,2', '4,1', '0,1', '4,1', '5,1']) cell(p).click();
    action('turn').click();
    for (const p of ['5,1', '5,2']) cell(p).click();
    action('capture').click();
    action('turn').click();
    cell('5,2').click();
    action('capture').click();
    action('next').click();
    for (const p of ['2,2', '2,1', '2,3', '3,1', '1,1', '4,1']) cell(p).click();
    action('capture').click();
    action('turn').click();
    cell('4,1').click();
    action('capture').click();
    action('next').click();
    cell('0,0').click();
    cell('3,0').click();
    action('turn').click();
    cell('3,0').click();
    cell('5,0').click();
    action('next').click();
    for (const p of ['0,1', '2,2', '3,3', '3,2', '1,2', '4,2']) cell(p).click();
    action('next').click();
    for (const p of ['2,3', '2,2', '5,1', '3,2', '4,2', '1,2']) cell(p).click();
    action('next').click();
    for (const p of ['0,0', '1,0', '2,0', '5,3', '4,3', '3,3']) cell(p).click();
    action('next').click();
    expect(dialog().textContent).toContain('Orders left 2 / 2');
    for (const pos of ['0,0', '3,0', '3,1', '4,1']) cell(pos).click();
    expect(action('next').textContent).toBe('Finish');
    action('next').click();
    expect(dialog()).toBeNull();
  });
  it('keeps ESC within the modal, returns focus and closes once', () => {
    setLocale('en');
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const done = vi.fn();
    const close = openTacticalPuzzles(true, done);
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    try {
      expect(dialog().textContent).toContain('Tactics puzzles');
      action('hint').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      close();
      expect(shortcut).not.toHaveBeenCalled();
      expect(done).toHaveBeenCalledTimes(1);
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(opener);
    } finally {
      window.removeEventListener('keydown', shortcut);
    }
  });
});
it('steps through a solution without solving or replacing the active attempt', () => {
  const close = openTacticalPuzzles(true);
  try {
    cell('0,0').click();
    cell('3,0').click();
    action('demo').click();
    action('pause').click();
    action('step').click();
    expect(dialog().textContent).toContain('Solution · 1/2');
    action('pause').click();
    action('step').click();
    expect(action('step').disabled).toBe(true);
    expect(localStorage.getItem('ministr.puzzle.clear')).toBeNull();
    action('return').click();
    expect(dialog().textContent).toContain('Orders left 1 / 2');
  } finally {
    close();
  }
});
