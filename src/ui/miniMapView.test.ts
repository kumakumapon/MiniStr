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

it('cycles shortage and contested coordinates, describes both types and clears them on opt out', () => {
  const host = document.createElement('div');
  const view = new MiniMapView();
  const read = (): MiniBoard => ({
    width: 2,
    height: 1,
    cells: [
      {
        x: 0,
        y: 0,
        ground: 'factory',
        site: 'friendly',
        unit: 'self',
        fog: false,
        danger: false,
        service: 'ground',
        mobile: 'apc',
        stock: 3,
        shortages: [{ aboard: true, fuel: 2, primary: 0, secondary: 1 }],
        influence: 'friendly',
      },
      { x: 1, y: 0, ground: 'forest', fog: false, danger: true, mobile: 'carrier', stock: 0, influence: 'contested' },
    ],
  });
  const v = {
    root: host,
    board: document.createElement('div'),
    viewport: document.createElement('div'),
    en: true,
    source: { read, key: {}, viewer: 'red' },
    report: { round: 1, partial: false, items: [] },
  };
  view.open = true;
  host.innerHTML = view.render(v);
  view.mount(host);
  const output = host.querySelector('output')!;
  const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
  const supply = button('[data-mini-layer=supply]');
  const front = button('[data-mini-layer=front]');
  expect(supply.getAttribute('aria-pressed')).toBe('false');
  expect(host.querySelectorAll('.mini-warning')).toHaveLength(2);
  supply.click();
  front.click();
  button('[data-mini-next=supply]').click();
  for (const term of ['Fuel only', 'Cargo', 'Low fuel 2', 'Low ammo 0', 'Low secondary ammo 1', 'Friendly influence']) expect(output.textContent).toContain(term);
  button('[data-mini-next=front]').click();
  expect(output.textContent).toContain('Contested');
  expect(output.textContent).toContain('Stock 0');
  supply.click();
  expect(output.textContent).not.toContain('Stock');
  front.click();
  expect(output.textContent).not.toContain('Contested');
  view.clear();
});
