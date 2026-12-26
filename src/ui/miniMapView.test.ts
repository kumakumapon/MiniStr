import { expect, it, vi } from 'vitest';
import type { MiniBoard } from './miniMap';
import { MiniMapView } from './miniMapView';

it('updates the overview on a perspective change and clears the old cursor and filters at handoff', () => {
  const host = document.createElement('div');
  const view = new MiniMapView();
  const read = vi.fn((): MiniBoard => ({
    width: 2,
    height: 1,
    cells: [
      { x: 0, y: 0, ground: 'capital', site: 'friendly', unit: 'self', fog: false, danger: false, ready: true },
      { x: 1, y: 0, ground: 'forest', unit: 'enemy', fog: false, danger: true, damage: true, target: true, changed: true },
    ],
  }));
  const v = {
    root: host,
    board: document.createElement('div'),
    viewport: document.createElement('div'),
    en: true,
    source: { read, key: {}, viewer: 'red' },
    report: { round: 1, partial: false, items: [] },
  };
  const mount = () => {
    host.innerHTML = view.render(v);
    view.mount(host);
  };
  mount();
  expect(read).not.toHaveBeenCalled();
  view.open = true;
  mount();
  const surface = host.querySelector<HTMLButtonElement>('.mini-surface')!;
  surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
  surface.click();
  expect(host.querySelector('output')!.textContent).toContain('Visible enemy range');
  const toggle = host.querySelector<HTMLButtonElement>('[data-mini-layer="danger"]')!;
  toggle.click();
  expect(host.querySelector('output')!.textContent).not.toContain('Visible enemy range');
  expect(host.querySelector('[data-mini-group="danger"]')!.getAttribute('visibility')).toBe('hidden');
  mount();
  expect(read).toHaveBeenCalledTimes(1);
  read.mockReturnValue({ width: 1, height: 1, cells: [{ x: 0, y: 0, ground: 'sea', fog: true, danger: false }] });
  v.source = { ...v.source, viewer: 'blue' };
  mount();
  expect(read).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.mini-enemy')).toBeNull();
  expect(host.querySelector('.mini-cursor')!.getAttribute('visibility')).toBe('hidden');
  view.clear();
  mount();
  expect(host.children).toHaveLength(0);
  view.open = true;
  mount();
  expect(host.querySelector('[data-mini-layer="danger"]')!.getAttribute('aria-pressed')).toBe('true');
  view.clear();
});
