import { afterEach, expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import type { Unit } from '../game/types';
import { setLocale } from './locale';
import { readSeaAirCargo, readTransportCargo, renderSeaAirCargo } from './seaAirCargo';

const base = { ...createGameState(createBoard(5, 5)), ruleVersion: 15 as const };
const carrier: Unit = { id: 'carrier', owner: 'red', kind: 'carrier', position: { x: 2, y: 2 }, hp: 100, hasMoved: false, hasActed: false, supplyStock: 125 };
const fighter: Unit = { id: 'fighter', owner: 'red', kind: 'fighter', position: { x: 2, y: 1 }, hp: 80, fuel: 20, ammo: 1, hasMoved: false, hasActed: false };
const helicopter: Unit = { ...fighter, id: 'helicopter', kind: 'transportHelicopter', position: { x: 2, y: 3 } };

afterEach(() => {
  setLocale('ja');
  document.body.innerHTML = '';
});

it('renders the visible cargo capacity and reads selected unit IDs in a load order', () => {
  setLocale('en');
  const state = { ...base, units: [carrier, fighter, helicopter] };
  document.body.innerHTML = renderSeaAirCargo(state, carrier, true, new Set([fighter.id]));
  expect(document.body.textContent).toContain('Cargo 0/2');
  expect(document.body.textContent).toContain('Stock 125 / 300');
  const form = document.querySelector<HTMLFormElement>('[data-cargo-action="embarkCargo"]')!;
  expect(readSeaAirCargo(form)).toBeUndefined();
  const choices = form.querySelectorAll('input');
  expect(choices).toHaveLength(1);
  choices[0]!.checked = true;
  expect(readSeaAirCargo(form)).toEqual({ type: 'embarkCargo', transportId: 'carrier', unitIds: ['fighter'] });
  expect(renderSeaAirCargo({ ...state, ruleVersion: 14 }, carrier, true)).toBe('');
});

it('renders each aircraft with separate supplies and sends only the selected launch', () => {
  const state = {
    ...base,
    units: [carrier, ...[fighter, helicopter].map((unit) => ({ ...unit, position: undefined, embarkedIn: carrier.id }))],
  };
  document.body.innerHTML = renderSeaAirCargo(state, carrier, true);
  expect(document.body.textContent).toContain('搭載 2/2');
  expect(document.body.textContent).toContain('HP 80');
  expect(document.body.textContent).toContain('燃料 20/60');
  const form = document.querySelector<HTMLFormElement>('[data-cargo-action="deployCargo"]')!;
  form.querySelector<HTMLSelectElement>('select[name="helicopter"]')!.value = '3,2';
  expect(readSeaAirCargo(form)).toEqual({ type: 'deployCargo', transportId: 'carrier', deployments: [{ unitId: 'helicopter', destination: { x: 3, y: 2 } }] });
  expect(renderSeaAirCargo(state, carrier, false)).not.toContain('<select');
  expect(renderSeaAirCargo(state, carrier, false)).not.toContain('data-cargo-open="embarkCargo"');
  expect(renderSeaAirCargo({ ...state, ruleVersion: 16 }, carrier, false)).not.toContain('物資');
  delete form.dataset.transportId;
  expect(readSeaAirCargo(form)).toBeUndefined();
});

it('uses the same loading sheet for a one-slot APC and exposes a board action to unload', () => {
  const apc: Unit = { ...carrier, kind: 'apc' };
  const infantry: Unit = { ...fighter, kind: 'infantry' };
  const state = { ...base, units: [apc, infantry] };
  document.body.innerHTML = renderSeaAirCargo(state, apc, true, undefined, 'classic', true);
  const form = document.querySelector<HTMLFormElement>('[data-cargo-action="embarkCargo"]')!;
  form.querySelector<HTMLInputElement>('input')!.checked = true;
  expect(readTransportCargo(form)).toEqual({ type: 'embark', transportId: apc.id, unitId: infantry.id });
  const loaded = { ...state, units: [apc, { ...infantry, position: undefined, embarkedIn: apc.id }] };
  document.body.innerHTML = renderSeaAirCargo(loaded, apc, true, undefined, 'classic', true);
  expect(document.querySelector('[data-cargo-board-unload]')?.textContent).toBe('降車');
  expect(document.querySelector('[data-cargo-action="deployCargo"] select')).toBeNull();
});
