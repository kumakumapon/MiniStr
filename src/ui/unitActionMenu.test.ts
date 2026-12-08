import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from './locale';
import { captureActionCopy, captureResultCopy, placeUnitMenu, UnitActionMenu, unitCargoActions, unitHudActions, unitTransportActions, type UnitMenuModel } from './unitActionMenu';

const position = { x: 0, y: 0 };
const focus = vi.fn();
let menu: UnitActionMenu;
let root: HTMLElement;
const button = (action: string) => root.querySelector<HTMLButtonElement>(`[data-unit-order="${action}"]`)!;
const popup = () => root.querySelector<HTMLElement>('#unit-action-menu');
const tile = (n: number) => root.querySelector<HTMLButtonElement>(`[data-x="${n}"]`)!;
const key = (target: HTMLElement, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const model = (): UnitMenuModel => ({
  id: 'ready',
  position,
  name: 'Infantry <unit>',
  wait: vi.fn(),
  capture: { ...captureActionCopy('Town', 16, 6), run: vi.fn() },
  targets: [
    {
      position: { x: 1, y: 0 },
      label: 'Enemy infantry',
      weapons: [
        { weapon: 'Cannon', damage: { min: 20, max: 26 }, counter: { min: 0, max: 4 }, run: vi.fn() },
        { weapon: 'Machine gun', damage: { min: 10, max: 10 }, run: vi.fn() },
      ],
    },
  ],
  other: [{ label: 'Merge', run: vi.fn() }],
});
const open = (value = model()) => {
  menu.open(value.id);
  menu.update(value);
  return value;
};

beforeEach(() => {
  setLocale('en');
  document.body.innerHTML =
    '<main><div class="viewport"><button class="tile" data-x="0" data-y="0"></button><button class="tile" data-x="1" data-y="0"></button><button class="tile" data-x="2" data-y="0"></button></div><button id="undo">Undo</button><p id="elsewhere">Other content</p></main>';
  root = document.querySelector('main')!;
  focus.mockClear();
  menu = new UnitActionMenu(root, '.viewport', focus);
});

afterEach(() => {
  menu.close();
  setLocale('ja');
});

describe('post-move action menu', () => {
  it('focuses the menu, exposes all primary orders and consumes a dismissing tile click', () => {
    const value = open();
    expect(document.activeElement).toBe(button('target'));
    expect(popup()?.textContent).toContain('Infantry <unit>');
    expect(popup()?.querySelector('unit')).toBeNull();
    expect(button('capture').textContent).toBe('Capture');
    expect(button('wait').textContent).toBe('Wait');
    expect(popup()?.textContent).toContain('Capture points 16 → 6');
    const boardCommand = vi.fn();
    tile(1).addEventListener('click', boardCommand);
    tile(1).click();
    expect(boardCommand).not.toHaveBeenCalled();
    expect(value.wait).not.toHaveBeenCalled();
    expect(popup()).toBeNull();
    expect(focus).toHaveBeenCalledWith(position);
    tile(1).click();
    expect(boardCommand).toHaveBeenCalledOnce();
  });

  it('routes only the confirmed weapon and returns from a preview to targeting and the menu', () => {
    const value = open();
    const [primary, secondary] = value.targets[0]!.weapons;
    button('target').click();
    expect(document.activeElement).toBe(tile(1));
    expect(tile(1).classList.contains('unit-menu-target')).toBe(true);
    tile(2).click();
    expect(popup()?.dataset.stage).toBe('target');
    key(tile(1), 'Enter');
    expect(popup()?.textContent).toContain('20–26');
    expect(popup()?.textContent).toContain('0–4');
    key(button('confirm'), 'Escape');
    expect(popup()?.dataset.stage).toBe('target');
    key(tile(1), 'Escape');
    expect(popup()?.dataset.stage).toBe('actions');
    expect(tile(1).classList.contains('unit-menu-target')).toBe(false);
    expect(primary!.run).not.toHaveBeenCalled();
    expect(secondary!.run).not.toHaveBeenCalled();
    button('target').click();
    key(tile(1), ' ');
    const select = root.querySelector<HTMLSelectElement>('#unit-menu-weapon')!;
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(popup()?.textContent).toContain('None');
    button('confirm').click();
    expect(primary!.run).not.toHaveBeenCalled();
    expect(secondary!.run).toHaveBeenCalledOnce();
    expect(popup()).toBeNull();
  });

  it('keeps wait available after a scene and clears a stale menu without using any order', () => {
    const ready = { ...model(), targets: [], capture: undefined, other: [] };
    menu.open(ready.id);
    menu.update(ready, true);
    expect(popup()).toBeNull();
    menu.update(ready);
    expect(popup()?.textContent).toContain('This unit can wait');
    expect(popup()?.textContent).toContain('Wait ends this unit’s action.');
    menu.suspend();
    expect(popup()).toBeNull();
    menu.update(ready);
    button('wait').click();
    expect(ready.wait).toHaveBeenCalledOnce();
    open();
    menu.update({ ...ready, id: 'another' });
    expect(popup()).toBeNull();
  });

  it('uses the existing HUD controls and transports, while leaving explicit outside controls usable', () => {
    const value = open();
    const undo = root.querySelector<HTMLButtonElement>('#undo')!;
    const explicit = vi.fn();
    undo.addEventListener('click', explicit);
    undo.click();
    expect(explicit).toHaveBeenCalledOnce();
    expect(popup()).toBeNull();
    expect(focus).not.toHaveBeenCalled();
    open(value);
    button('other-0').click();
    expect(value.other[0]!.run).toHaveBeenCalledOnce();
    open(value);
    button('capture').click();
    expect(value.capture!.run).toHaveBeenCalledOnce();
    expect(captureResultCopy('Town', false, 6.4)).toContain('6.4 points');
    expect(captureResultCopy('Town', true, 0)).toBe('Town captured.');

    root.insertAdjacentHTML(
      'beforeend',
      '<section class="hud-panel"><button data-hud-page="units">Units</button><section data-hud-section="units"><button class="embark">Board</button><button class="disembark">Unload</button><button data-cargo-open="deployCargo">Launch</button></section></section>',
    );
    const opts = unitTransportActions(root);
    expect(opts.map(({ label }) => label)).toEqual(['Embark', 'Disembark']);
    opts[0]!.run();
    const existing = root.querySelector<HTMLButtonElement>('.embark')!;
    expect(document.activeElement).toBe(existing);
    opts[1]!.run();
    expect(document.activeElement).toBe(root.querySelector('.disembark'));
    const delegation = vi.fn();
    existing.onclick = delegation;
    unitHudActions(root, '.embark')[0]!.run();
    expect(delegation).toHaveBeenCalledOnce();

    const launch = vi.fn();
    root.querySelector<HTMLButtonElement>('[data-cargo-open]')!.onclick = launch;
    open({ ...value, cargo: unitCargoActions(root) });
    expect(button('cargo-0').closest('.unit-menu-primary')).not.toBeNull();
    button('cargo-0').click();
    expect(launch).toHaveBeenCalledOnce();
  });
});

it('chooses a side or a vertical opening at the board edges and fits small visible areas', () => {
  const board = { left: 100, top: 50, right: 900, bottom: 580 };
  const rect = (left: number, top: number) => ({ left, top, right: left + 32, bottom: top + 32 });
  const size = { width: 290, height: 230 };
  expect(placeUnitMenu(rect(110, 60), board, size, 1280, 800)).toEqual({ x: 150, y: 60 });
  expect(placeUnitMenu(rect(860, 550), board, size, 1280, 800)).toEqual({ x: 562, y: 342 });
  const narrow = { left: 25, top: 50, right: 335, bottom: 510 };
  expect(placeUnitMenu(rect(155, 60), narrow, size, 360, 560)).toEqual({ x: 33, y: 100 });
  expect(placeUnitMenu(rect(155, 465), narrow, size, 360, 560)).toEqual({ x: 33, y: 227 });
});
