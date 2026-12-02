import { expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import { applyGameCommand } from '../game/session';
import type { GameState, Unit } from '../game/types';
import { carrierOrder, withCargoManifest } from './seaAirOrders';

const placed = (id: string, kind: Unit['kind'], x: number, y: number, extra: Partial<Unit> = {}): Unit => ({
  id,
  kind,
  owner: 'red',
  hp: 100,
  position: { x, y },
  hasMoved: false,
  hasActed: false,
  ...extra,
});
const state = (...units: Unit[]): GameState => ({ ...createGameState(createBoard(8, 8)), ruleVersion: 15, units });

it('keeps older orders and adds only eligible passengers or separate disembarkation cells', () => {
  const ship = placed('ship', 'landingShip', 4, 4);
  const foot = placed('foot', 'infantry', 3, 4);
  const tank = placed('tank', 'heavyTank', 5, 4);
  const board = state(ship, foot, tank);
  board.board.terrain[4]![4] = { kind: 'sea' };
  const original = { type: 'embark', unitId: foot.id, transportId: ship.id } as const;
  expect(withCargoManifest({ ...board, ruleVersion: 14 }, original)).toBe(original);
  expect(withCargoManifest(board, { ...original, transportId: 'missing' })).toMatchObject({ type: 'embark' });
  expect(withCargoManifest(board, { type: 'endTurn' })).toEqual({ type: 'endTurn' });
  expect(withCargoManifest(board, original, new Set([foot.id]))).toMatchObject({ unitIds: [foot.id] });
  const load = withCargoManifest(board, original);
  expect(load).toMatchObject({ unitIds: [foot.id, tank.id] });
  const loaded = applyGameCommand(board, load);
  if (!loaded.ok) throw Error(loaded.error);
  const ready = { ...loaded.value, units: loaded.value.units.map((u) => ({ ...u, hasMoved: false, hasActed: false })) };
  const disembark = { type: 'disembark', transportId: ship.id, destination: { x: 3, y: 4 } } as const;
  expect(withCargoManifest(ready, disembark)).toEqual({
    type: 'deployCargo',
    transportId: ship.id,
    deployments: [
      { unitId: foot.id, destination: { x: 3, y: 4 } },
      { unitId: tank.id, destination: { x: 5, y: 4 } },
    ],
  });
  expect(withCargoManifest(ready, { ...disembark, destination: { x: 0, y: 0 } })).toMatchObject({ type: 'disembark' });
});

it('loads aircraft that need supplies, avoids exporting empty or spent orders, and launches both when ready', () => {
  const ship = placed('ship', 'carrier', 4, 4);
  const fighter = placed('fighter', 'fighter', 3, 4, { ammo: 0, secondaryAmmo: 0 });
  const helicopter = placed('helicopter', 'transportHelicopter', 5, 4, { fuel: 3 });
  const depot = state(ship, fighter, helicopter);
  depot.board.terrain[4]![4] = { kind: 'port', owner: 'red' };
  const target = [{ x: 7, y: 7 }];
  expect(carrierOrder(depot, fighter, target)).toBeUndefined();
  expect(carrierOrder(depot, { ...ship, hasActed: true }, target)).toBeUndefined();
  expect(carrierOrder(depot, ship, target, new Set([fighter.id]))).toMatchObject({ unitIds: [fighter.id] });
  expect(carrierOrder(depot, ship, target)).toMatchObject({ unitIds: [fighter.id, helicopter.id] });
  const aboard = state(ship, { ...fighter, position: undefined, embarkedIn: ship.id, ammo: 6 }, { ...helicopter, position: undefined, embarkedIn: ship.id, fuel: 60 });
  expect(carrierOrder(aboard, ship, [])).toBeUndefined();
  expect(carrierOrder(aboard, ship, target)).toMatchObject({ type: 'deployCargo', deployments: [{ unitId: fighter.id }, { unitId: helicopter.id }] });
});

it('seeks an owned port when a loaded carrier cannot rearm and declines a new load when dry at sea', () => {
  const ship = placed('ship', 'carrier', 4, 4, { supplyStock: 0 });
  const fighter = placed('fighter', 'fighter', 3, 4, { position: undefined, embarkedIn: ship.id, ammo: 0, secondaryAmmo: 0 });
  const board = { ...state(ship, fighter), board: createBoard(8, 8, { kind: 'sea' }) };
  board.board.terrain[4]![2] = { kind: 'port', owner: 'red' };
  expect(carrierOrder(board, ship, [])).toEqual({ type: 'move', unitId: ship.id, destination: { x: 2, y: 4 } });
  expect(carrierOrder({ ...board, ruleVersion: 16 }, ship, [])).toBeUndefined();
  const dry = { ...board, units: [ship, { ...fighter, embarkedIn: undefined, position: { x: 3, y: 4 } }] };
  expect(carrierOrder(dry, ship, [])).toBeUndefined();
});
