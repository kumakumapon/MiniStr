import { afterEach, expect, it, vi } from 'vitest';
import { createGameState, createBoard } from '../game/state';
import { classicForecast } from './moveForecastClassic';
import { TurnAssist } from './turnAssist';

const mount = () => {
  document.body.innerHTML =
    '<main><div id="viewport"><div id="board"><button data-x="0" data-y="0"></button><button data-x="1" data-y="0"></button></div></div><div id="classic-assist"></div></main>';
  const root = document.querySelector('main')!;
  const viewport = root.querySelector<HTMLElement>('#viewport')!;
  const board = root.querySelector<HTMLElement>('#board')!;
  const p = { x: 0, y: 0 },
    q = { x: 1, y: 0 };
  const inspect = vi.fn(() => ({
    current: 1,
    currentDamage: { min: 12, max: 14 },
    damage: { min: 20, max: 24 },
    enemies: [
      { text: '<shot>', range: [p, q], damage: { min: 20, max: 24 } },
      { text: 'bar', range: [p], damage: { min: 7, max: 7 } },
    ],
    actions: ['Wait'],
  }));
  const view = {
    root,
    viewport,
    board,
    en: false,
    label: '赤軍',
    key: {},
    auto: true,
    storage: { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() },
    report: { round: 3, partial: false, items: [{ text: '危険', position: q, important: true }, ...['損傷', '注意', '収入'].map((text) => ({ text, important: false }))] },
    preview: { moves: [p, q], inspect, commit: vi.fn() },
    zoom: { value: 3, restore: vi.fn() },
  };
  const assist = new TurnAssist('classic');
  const action = (name: string) => root.querySelector<HTMLButtonElement>(`[data-assist="${name}"]`)!;
  assist.update(view);
  return { root, viewport, board, p, q, inspect, view, assist, action };
};
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('shows three reports, expands the rest, locates only known places and returns without selecting or moving', () => {
  const { root, viewport, view, assist, action } = mount();
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  expect(root.textContent).not.toContain('収入');
  expect(action('expand').textContent).toContain('1');
  action('expand').click();
  expect(root.textContent).toContain('収入');
  expect(action('jump-1')).toBeNull();
  viewport.scrollLeft = 42;
  action('jump-0').click();
  expect(root.querySelector('.assist-focus')?.getAttribute('data-x')).toBe('1');
  viewport.scrollLeft = 7;
  view.zoom.value = 5;
  action('back').click();
  expect(view.zoom.restore).toHaveBeenCalledWith(3);
  expect(scroll).toHaveBeenCalled();
  expect(viewport.scrollLeft).toBe(42);
  expect(document.activeElement).toBe(action('jump-0'));
  expect(view.preview.commit).not.toHaveBeenCalled();
  assist.update({ ...view, locked: true });
  expect(action('jump-0')).toBeNull();
  expect(action('preview')).toBeNull();
  assist.clear();
  expect(root.textContent).toBe('');
});
it('reuses candidate estimates, highlights one enemy, changes view safely and blocks stale or read-only commits', () => {
  const { root, board, view, assist, action, p, q, inspect } = mount();
  action('preview').click();
  expect(assist.intercept({ x: 2, y: 0 })).toBe(false);
  expect(assist.intercept(p)).toBe(true);
  expect(root.textContent).toContain('複数（2部隊）');
  expect(root.querySelector('shot')).toBeNull();
  expect(root.querySelector('.assist-loss')?.textContent).toContain('12–14 → 20–24 HP');
  expect(action('range-0').textContent).toContain('被害 20–24 HP');
  expect(action('range-1').textContent).toContain('被害 7 HP');
  action('range-0').click();
  expect(board.querySelectorAll('.assist-range')).toHaveLength(2);
  const stale = action('commit');
  assist.intercept(q);
  expect(board.querySelectorAll('.assist-range')).toHaveLength(0);
  assist.intercept(p);
  expect(inspect).toHaveBeenCalledTimes(2);
  assist.update({ ...view, auto: false, key: {}, readonly: true, en: true });
  expect(root.textContent).not.toContain('危険');
  (board.firstElementChild as HTMLElement).click();
  expect(action('commit')).toBeNull();
  expect(root.textContent).toContain('Read only');
  expect(root.textContent).toContain('2 threats');
  expect(root.querySelector('.assist-loss')?.textContent).toContain('HP loss from strongest hit');
  expect(action('range-1').textContent).toContain('Loss 7 HP');
  stale.click();
  expect(view.preview.commit).not.toHaveBeenCalled();
  assist.clear();
  expect(root.querySelector('.assist-focus')).toBeNull();
});
it('honors manual reports, preview as default and Escape, and displays an unknown result separately from zero', () => {
  const { view, assist, root, action, p } = mount();
  action('settings').click();
  action('policy').value = 'manual';
  action('policy').dispatchEvent(new Event('change', { bubbles: true }));
  action('confirm').click();
  expect(view.storage.setItem).toHaveBeenLastCalledWith('ministr.turnAssist', 'manual/yes');
  assist.update({ ...view, key: {}, preview: { ...view.preview, inspect: () => undefined } });
  assist.intercept(p);
  expect(root.textContent).toContain('判定不可');
  expect(root.textContent).not.toContain('確認できる脅威なし');
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(assist.isPreviewing).toBe(false);
  expect(view.preview.commit).not.toHaveBeenCalled();
  expect(assist.cancel()).toBe(false);
});

it('isolates planning controls from real orders and clears the layer for handoffs or read-only turns', () => {
  const { view, board, assist, action, root } = mount();
  const match = {};
  const planning = { match, army: 'red', width: 2, height: 1, snapshot: vi.fn() };
  const choose = (tool: string) => root.querySelector<HTMLButtonElement>('[data-plan="' + tool + '"]')!.click();
  const commit = vi.fn();
  board.addEventListener('click', commit);
  const [a, b] = Array.from(board.querySelectorAll('button'));
  const submit = document.createElement('button');
  submit.onclick = commit;
  root.append(submit);
  assist.update({ ...view, planning });
  action('plan').click();
  a!.click();
  expect(board.querySelectorAll('.plan-pin')).toHaveLength(1);
  choose('route');
  a!.click();
  b!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(board.querySelectorAll('.plan-route text')).toHaveLength(2);
  choose('hide');
  expect(board.querySelector('.plan-layer')).toBeNull();
  choose('hide');
  expect(board.querySelectorAll('.plan-route')).toHaveLength(1);
  submit.click();
  expect(commit).not.toHaveBeenCalled();
  expect(planning.snapshot).not.toHaveBeenCalled();
  expect(view.storage.setItem).not.toHaveBeenCalled();
  assist.update({ ...view, planning });
  expect(assist.isPlanning).toBe(true);
  action('close').click();
  expect(assist.isPlanning).toBe(false);
  expect(board.querySelectorAll('.plan-pin')).toHaveLength(1);
  b!.click();
  expect(commit).toHaveBeenCalledTimes(1);
  assist.update({ ...view, planning: { ...planning, army: 'blue' } });
  expect(board.querySelector('.plan-layer')).toBeNull();
  assist.update({ ...view, planning, readonly: true });
  expect(action('plan')).toBeNull();
  expect(board.querySelector('.plan-layer')).toBeNull();
  assist.clear();
  assist.update({ ...view, planning });
  expect(board.querySelectorAll('.plan-pin')).toHaveLength(1);
  assist.update({ ...view, planning: { ...planning, match: {} } });
  expect(board.querySelector('.plan-layer')).toBeNull();
  assist.clear();
});

it('simulates a selected threat on demand without committing the selected move', () => {
  const { view, action, assist, root, p, q } = mount();
  const state = createGameState(createBoard(5, 2));
  state.units = [
    { id: 'r', owner: 'red', position: p, kind: 'tank', hp: 100, hasActed: false, hasMoved: false },
    { id: 'b', owner: 'blue', position: { x: 2, y: 0 }, kind: 'tank', hp: 100, hasActed: false, hasMoved: false },
  ];
  assist.update({ ...view, key: {}, preview: { ...view.preview, inspect: (dest) => classicForecast(state, 'red', 'r', dest, false) } });
  action('preview').click();
  assist.intercept(q);
  expect(action('salvo-0').getAttribute('aria-expanded')).toBe('false');
  action('salvo-0').click();
  expect(root.textContent).toContain('目標 (3, 1)');
  expect(root.textContent).toContain('最大3部隊');
  expect(root.textContent).toContain('弾薬消費と昇進');
  expect(root.textContent).toContain('移動コスト計0');
  action('salvo-0').click();
  expect(root.textContent).not.toContain('最大3部隊');
  expect(view.preview.commit).not.toHaveBeenCalled();
  assist.clear();
});

it('reorders, hides and resets secondary actions without hiding preferences', () => {
  const { view, action } = mount();
  action('settings').click();
  action('layout-up-commander').click();
  action('layout-toggle-compare').click();
  expect(view.storage.setItem).toHaveBeenLastCalledWith('ministr.assistLayout.wide', '0/commander/plan/organizer/-compare/groups');
  action('layout-production').click();
  expect(view.storage.setItem).toHaveBeenLastCalledWith('ministr.assistLayout.wide', '0/organizer/compare/groups/plan/-commander');
  action('layout-reset').click();
  expect(view.storage.setItem).toHaveBeenLastCalledWith('ministr.assistLayout.wide', '0/plan/commander/organizer/compare/groups');
  expect(action('settings')).not.toBeNull();
});
