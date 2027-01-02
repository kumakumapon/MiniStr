import { repairCost } from '../game/logistics';
import { expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import { applyGameCommand } from '../game/session';
import type { GameState, Unit } from '../game/types';
import { hasOnwardSupply, carrierOrder, carrierRecoveryOrder, withCargoManifest } from './seaAirOrders';
import { chooseCpuAction } from './rules';
import { combinedTactics } from '../game/tactics';
import { createScenarioInitialState, scenarioById } from '../game/maps';
import { peninsulaNeckId } from '../game/peninsulaNeck';
import { withTransportTrial } from '../game/transportTrial';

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

it('sails to a friendly port for aircraft repair and waits there while repairs are affordable', () => {
  const ship = placed('carrier', 'carrier', 4, 4);
  const fighter = placed('fighter', 'fighter', 4, 4, { position: undefined, embarkedIn: ship.id, hp: 60 });
  const trial = withTransportTrial({ ...state(ship, fighter), board: createBoard(8, 8, { kind: 'sea' }) }, 'carrier-repair-v1');
  trial.players.red.gold = 10000;
  trial.board.terrain[4]![2] = { kind: 'port', owner: 'red' };
  expect(carrierOrder(trial, ship, [])).toEqual({ type: 'move', unitId: ship.id, destination: { x: 2, y: 4 } });
  expect(carrierOrder(trial, { ...ship, hasMoved: true }, [])).toBeUndefined();
  const atPort = { ...ship, position: { x: 2, y: 4 } };
  expect(carrierOrder(trial, atPort, [])).toEqual({ type: 'wait', unitId: ship.id });
  expect(carrierOrder({ ...trial, repairReserve: { red: 10000, blue: 0 } }, atPort, [])).toBeUndefined();
  expect(carrierOrder({ ...trial, units: [ship, { ...fighter, logistics: { priority: false, resource: 'ammo', repair: false } }] }, atPort, [])).toBeUndefined();
  expect(carrierOrder({ ...trial, units: [ship, { ...fighter, hp: 95 }] }, atPort, [])).toBeUndefined();
});

it('extends the launch radius only for supplied, repaired aircraft at an owned port', () => {
  const ship = placed('ship', 'carrier', 0, 4);
  const jet = placed('jet', 'fighter', 0, 4, { position: undefined, embarkedIn: 'ship', hp: 90 });
  const game = recoveryTrial(ship, jet);
  game.board = createBoard(20, 8, { kind: 'sea' });
  game.board.terrain[4]![0] = { kind: 'port', owner: 'red' };
  const far = [{ x: 14, y: 4 }];
  expect(carrierOrder(game, ship, far)).toBeUndefined();
  expect(carrierOrder(game, ship, far, undefined, true)).toMatchObject({ type: 'deployCargo' });
  game.units.push({ ...jet, id: 'damaged', hp: 50 });
  expect(carrierOrder(game, ship, far, undefined, true)?.type).toBe('wait');
  expect(carrierOrder(game, ship, far, undefined, true, true)).toMatchObject({ type: 'deployCargo', deployments: [{ unitId: 'jet' }] });
  expect(carrierOrder(game, ship, [], undefined, true, true)?.type).toBe('wait');
  jet.fuel = 2;
  expect(carrierOrder(game, ship, far, undefined, true)?.type).not.toBe('deployCargo');
});
function recoveryTrial(...units: Unit[]) {
  const game = withTransportTrial({ ...state(...units), board: createBoard(8, 8, { kind: 'sea' }) }, 'carrier-repair-v1');
  game.board.terrain[4]![0] = { kind: 'port', owner: 'red' };
  game.players.red.gold = 10000;
  return game;
}

it('flies back before boarding, even with fuel and ammunition left', () => {
  const ship = placed('ship', 'carrier', 4, 4);
  const fighter = placed('fighter', 'fighter', 1, 4, { hp: 70 });
  const game = recoveryTrial(ship, fighter, placed('enemy', 'destroyer', 5, 5, { owner: 'blue' }));
  const approach = chooseCpuAction(game);
  expect(approach).toEqual({ type: 'move', unitId: fighter.id, destination: { x: 3, y: 4 } });
  const moved = applyGameCommand(game, approach);
  if (!moved.ok) throw Error(moved.error);
  const board = chooseCpuAction(moved.value);
  expect(board).toEqual({ type: 'embarkCargo', transportId: ship.id, unitIds: [fighter.id] });
  expect(applyGameCommand(moved.value, board).ok).toBe(true);
  expect(carrierRecoveryOrder(game, fighter)).toBeUndefined();
  expect(carrierRecoveryOrder({ ...game, transportTrial: undefined }, ship)).toBeUndefined();
  expect(carrierRecoveryOrder(game, ship, new Set([ship.id]))).toBeUndefined();
  expect(carrierRecoveryOrder({ ...game, repairReserve: { red: 10000, blue: 0 } }, ship)).toBeUndefined();
  expect(carrierRecoveryOrder(game, { ...ship, hasActed: true })).toBeUndefined();
  expect(carrierRecoveryOrder(game, { ...ship, hasMoved: true })).toBeUndefined();
  expect(carrierRecoveryOrder(game, { ...ship, fuel: 3 })).toBeUndefined();
  game.board.terrain[4]![0] = { kind: 'port', owner: 'blue' };
  expect(carrierRecoveryOrder({ ...game }, ship)).toBeUndefined();
});

it('takes two damaged aircraft, skipping spent planes, occupied helicopters and serviced or healthy aircraft', () => {
  const ship = placed('ship', 'carrier', 4, 4);
  const fighter = placed('fighter', 'fighter', 3, 4, { hp: 75 });
  const bomber = placed('bomber', 'bomber', 4, 3, { hp: 55 });
  const lift = placed('lift', 'transportHelicopter', 5, 4, { hp: 40 });
  const foot = placed('foot', 'infantry', 0, 0, { position: undefined, embarkedIn: lift.id });
  const trial = recoveryTrial(ship, fighter, bomber, lift, foot);
  expect(carrierRecoveryOrder(trial, ship)).toEqual({ type: 'embarkCargo', transportId: ship.id, unitIds: [bomber.id, fighter.id] });
  expect(carrierRecoveryOrder(trial, ship, undefined, true, 1)).toBeUndefined();
  expect(carrierRecoveryOrder(trial, ship, undefined, true, 3)).toMatchObject({ type: 'embarkCargo', unitIds: [fighter.id] });
  fighter.hasActed = true;
  trial.board.terrain[3]![4] = { kind: 'airport', owner: 'red' };
  expect(carrierRecoveryOrder(trial, ship)).toBeUndefined();
  trial.board.terrain[3]![4] = { kind: 'sea' };
  bomber.hp = 90;
  expect(carrierRecoveryOrder(trial, ship)).toBeUndefined();
  fighter.hasActed = false;
  fighter.hasMoved = true;
  fighter.position = { x: 1, y: 1 };
  expect(carrierRecoveryOrder(trial, ship)).toBeUndefined();
  const cargo = { position: undefined, embarkedIn: ship.id, hp: 100 };
  expect(carrierRecoveryOrder(recoveryTrial(ship, fighter, { ...bomber, ...cargo }, { ...lift, ...cargo }), ship)).toBeUndefined();
});

it('keeps a damaged aircraft aboard on a multi-turn return and releases the deck when the repair threshold is met', () => {
  const ship = placed('ship', 'carrier', 7, 4);
  const fighter = placed('fighter', 'fighter', 0, 0, { position: undefined, embarkedIn: ship.id, hp: 75 });
  const trial = recoveryTrial(ship, fighter);
  const wait = { type: 'wait', unitId: ship.id };
  const sail = carrierRecoveryOrder(trial, ship)!;
  expect(sail).toEqual({ type: 'move', unitId: ship.id, destination: { x: 2, y: 4 } });
  const moved = applyGameCommand(trial, sail);
  if (!moved.ok) throw Error(moved.error);
  expect(carrierRecoveryOrder(moved.value, moved.value.units[0]!)).toEqual(wait);
  ship.position = { x: 0, y: 4 };
  expect(carrierRecoveryOrder(trial, ship)).toEqual(wait);
  fighter.hp = 95;
  expect(carrierRecoveryOrder(trial, ship)).toBeUndefined();
  expect(carrierOrder(trial, ship, [{ x: 4, y: 4 }])).toMatchObject({ type: 'deployCargo' });
  fighter.hp = 75;
  ship.position = { x: 7, y: 4 };
  for (const y of [3, 4, 5]) trial.units.push(placed('block' + y, 'landingShip', y === 4 ? 6 : 7, y, { owner: 'blue' }));
  expect(carrierRecoveryOrder(trial, ship)).toBeUndefined();
});

it('sails a loaded landing ship around woodland to deploy on the legal beach', () => {
  const ship = placed('ship', 'landingShip', 2, 3);
  const foot = placed('foot', 'infantry', 2, 3, { position: undefined, embarkedIn: ship.id });
  const enemy = placed('enemy', 'tank', 6, 3, { owner: 'blue' });
  const initial = state(ship, foot, enemy);
  for (const row of initial.board.terrain) {
    row[2] = { kind: 'sea' };
    row[3] = { kind: 'forest' };
  }
  initial.board.terrain[1]![3] = { kind: 'plain' };
  initial.board.terrain[3]![7] = { kind: 'capital', owner: 'blue', capturePoints: 20 };
  const trial = withTransportTrial(initial, 'coastal-beaches-v1');
  const move = chooseCpuAction(trial, 'normal');
  expect(move).toEqual({ type: 'move', unitId: ship.id, destination: { x: 2, y: 1 } });
  const moved = applyGameCommand(trial, move);
  if (!moved.ok) throw Error(moved.error);
  const ready = { ...moved.value, units: moved.value.units.map((u) => ({ ...u, hasMoved: false })) };
  const deploy = chooseCpuAction(ready, 'normal');
  expect(deploy).toMatchObject({ type: 'deployCargo', transportId: ship.id, deployments: [{ unitId: foot.id, destination: { x: 3, y: 1 } }] });
  expect(applyGameCommand(ready, deploy).ok).toBe(true);
  const stranded = { ...trial, units: [ship, { ...foot, embarkedIn: undefined, position: { x: 1, y: 2 } }, enemy] };
  stranded.board = { ...trial.board, terrain: trial.board.terrain.map((row, y) => row.map((tile, x) => (x === 1 && y !== 1 ? { kind: 'forest' } : tile))) };
  const pickup = chooseCpuAction(stranded, 'normal');
  expect(pickup).toEqual({ type: 'move', unitId: ship.id, destination: { x: 2, y: 1 } });
});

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

it('launches blue aircraft to distinct original-board cells after planning on the rotated board', () => {
  const board = state(
    placed('carrier', 'carrier', 4, 4, { owner: 'blue' }),
    placed('fighter', 'fighter', 3, 4, { embarkedIn: 'carrier', position: undefined, owner: 'blue' }),
    placed('helicopter', 'transportHelicopter', 5, 4, { embarkedIn: 'carrier', position: undefined, owner: 'blue' }),
    placed('target', 'infantry', 7, 7, { hasActed: true }),
  );
  board.activePlayer = 'blue';
  board.board.terrain[4]![4] = { kind: 'sea' };
  board.board.terrain[7]![7] = { kind: 'capital', owner: 'red' };
  const order = chooseCpuAction(board);
  expect(order).toMatchObject({ type: 'deployCargo', deployments: [{ unitId: 'fighter' }, { unitId: 'helicopter' }] });
  expect(applyGameCommand(board, order).ok).toBe(true);
});

it.each([3999, 4000])('considers a transport helicopter for an isolated infantry army with %i gold', (gold) => {
  const board = state(placed('infantry', 'infantry', 1, 1, { hasActed: true }), placed('target', 'infantry', 7, 7, { owner: 'blue' }));
  board.board.terrain[3] = board.board.terrain[3]!.map(() => ({ kind: 'sea' }));
  board.board.terrain[7]![7] = { kind: 'capital', owner: 'blue' };
  board.board.terrain[1]![2] = { kind: 'airport', owner: 'red' };
  board.players.red.gold = gold;
  const order = chooseCpuAction(board);
  if (gold === 4000) {
    expect(order).toEqual({ type: 'produce', kind: 'transportHelicopter', factory: { x: 2, y: 1 } });
    expect(applyGameCommand(board, order).ok).toBe(true);
  } else expect(order).toEqual({ type: 'endTurn' });
});

it('chooses specialist production in response to visible planes, surface ships and its own aviation', () => {
  const scout = placed('scout', 'recon', 3, 3, { hasActed: true });
  const enemyPlane = placed('enemyPlane', 'fighter', 4, 3, { owner: 'blue' });
  const enemyBomber = placed('enemyBomber', 'bomber', 3, 4, { owner: 'blue' });
  const enemyShip = placed('enemyShip', 'destroyer', 5, 3, { owner: 'blue' });
  const plane = placed('plane', 'fighter', 1, 2, { hasActed: true });
  const helicopter = placed('helicopter', 'transportHelicopter', 2, 1, { hasActed: true });
  const aa = state(scout, enemyPlane, enemyBomber);
  aa.board.terrain[1]![1] = { kind: 'factory', owner: 'red' };
  aa.players.red.gold = 12000;
  expect(chooseCpuAction(aa)).toMatchObject({ type: 'produce', kind: 'longRangeAntiAir' });
  const naval = state(scout, enemyShip);
  naval.board.terrain[3]![5] = { kind: 'sea' };
  naval.board.terrain[1]![1] = { kind: 'port', owner: 'red' };
  naval.players.red.gold = 18000;
  naval.tactics = { options: combinedTactics, weatherSeed: 373, revealed: { red: [], blue: [] } };
  expect(chooseCpuAction(naval)).toMatchObject({ type: 'produce', kind: 'submarine' });
  expect(chooseCpuAction({ ...naval, units: [scout, enemyPlane, plane, helicopter] })).toMatchObject({ type: 'produce', kind: 'carrier' });
});

it('fills the second slot before leaving the peninsula when one passenger is already aboard', () => {
  const setup = createScenarioInitialState(scenarioById(peninsulaNeckId)!);
  const ship = setup.units.find((unit) => unit.kind === 'landingShip')!;
  const [first, second] = setup.units.filter((unit) => unit.owner === 'red' && unit.kind === 'infantry');
  setup.ruleVersion = 15;
  setup.units = setup.units.map((unit) => {
    if (unit.id === first!.id) return { ...unit, position: undefined, embarkedIn: ship.id };
    if (unit.id === second!.id) return { ...unit, position: { x: 4, y: 3 } };
    return { ...unit, hasActed: unit.id !== ship.id };
  });
  const order = chooseCpuAction(setup);
  expect(order).toEqual({ type: 'embarkCargo', transportId: ship.id, unitIds: [second!.id] });
  expect(applyGameCommand(setup, order).ok).toBe(true);
  expect(chooseCpuAction({ ...setup, ruleVersion: 14 })).toMatchObject({ type: 'move', unitId: ship.id });
});

it('budgets full repair steps up to 90 HP for new pickups without spending the same funds twice', () => {
  const ship = placed('ship', 'carrier', 4, 4);
  const first = placed('first', 'fighter', 3, 4, { hp: 71 });
  const second = placed('second', 'fighter', 4, 3, { hp: 79 });
  const game = recoveryTrial(ship, first, second);
  const step = repairCost('fighter', 10, game.ruleVersion);
  game.players.red.gold = step * 4;
  const pick = (reserve: number) => carrierRecoveryOrder({ ...game, repairReserve: { red: reserve, blue: 0 } }, ship, undefined, true);
  expect(pick(0)).toMatchObject({ type: 'embarkCargo', unitIds: [first.id, second.id] });
  expect(pick(step)).toMatchObject({ type: 'embarkCargo', unitIds: [first.id] });
  expect(pick(step * 2 + 1)).toBeUndefined();
  expect(carrierRecoveryOrder({ ...game, repairReserve: { red: step * 3, blue: 0 } }, ship)).toMatchObject({ type: 'embarkCargo', unitIds: [first.id, second.id] });
});

it('prefers an unoccupied supplied step toward the objective, never an unreachable depot or a detour', () => {
  const beach = { x: 2, y: 4 };
  const game = state();
  game.board.terrain[4]![3] = { kind: 'city', owner: 'red' };
  const route = new Map([['3,4', 1]]);
  expect(hasOnwardSupply(game, 'infantry', beach, 2, route)).toBe(true);
  expect(hasOnwardSupply(game, 'infantry', beach, 2, route, new Set(['3,4']))).toBe(false);
  expect(hasOnwardSupply(game, 'infantry', beach, 2, route, new Set())).toBe(true);
  expect(hasOnwardSupply(game, 'infantry', beach, 1, route)).toBe(false);
  expect(hasOnwardSupply(game, 'infantry', beach, 2, new Map())).toBe(false);
  route.set('2,4', 2);
  const earlier = { x: 1, y: 4 };
  expect(hasOnwardSupply(game, 'infantry', earlier, 3, route, undefined, true)).toBe(true);
  expect(hasOnwardSupply(game, 'infantry', earlier, 3, route, new Set(['2,4']), true)).toBe(false);
  expect(hasOnwardSupply(game, 'infantry', earlier, 3, route)).toBe(false);
  game.board.terrain[4]![3] = { kind: 'city', owner: 'blue' };
  expect(hasOnwardSupply(game, 'infantry', beach, 2, route)).toBe(false);
});

it('does not order a damaged aircraft into a blocked carrier approach', () => {
  const ship = placed('ship', 'carrier', 4, 4);
  const jet = placed('jet', 'fighter', 1, 4, { hp: 70 });
  const game = recoveryTrial(ship, jet, placed('n', 'destroyer', 4, 3), placed('s', 'destroyer', 4, 5), placed('w', 'destroyer', 3, 4), placed('e', 'destroyer', 5, 4));
  expect(carrierRecoveryOrder(game, ship, undefined, true, 8)).toBeUndefined();
});
