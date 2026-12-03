import { expect, it } from 'vitest';
import { applyGameCommand, isGameState, replayCommands, type GameCommand } from './session';
import { createBoard, createGameState } from './state';
import { unitStats } from './units';
import { combinedTactics, initialTactics } from './tactics';
import { applyModernUpkeep, repairCost } from './logistics';
import { visibleEnemies } from './fog';
import { forecastCombat } from './combat';
import { SEA_AIR_RULE_VERSION, SEA_AIR_UNLIMITED_RULE_VERSION, type GameResult, type GameState, type Unit, type UnitKind } from './types';

function must<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}
function unit(id: string, kind: UnitKind, x: number, y: number, options: Partial<Unit> = {}): Unit {
  const { fuel, ammo } = unitStats[kind];
  return { id, kind, owner: 'red', hp: 100, fuel, ammo, position: { x, y }, hasMoved: false, hasActed: false, ...options };
}
function scenario(...units: Unit[]): GameState {
  const state = createGameState(createBoard(11, 9), 373);
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.units = [...units, unit('enemy', 'infantry', 10, 8, { owner: 'blue' })];
  state.players.red.gold = 20000;
  return state;
}

it('loads heavy and infantry cargo together and replays selective unloading by exact ID', () => {
  const initial = scenario(unit('ship', 'landingShip', 2, 2), unit('foot', 'infantry', 1, 2), unit('heavy', 'heavyTank', 3, 2), unit('spare', 'artillery', 2, 1));
  initial.board.terrain[2]![2] = { kind: 'sea' };
  const load: GameCommand = { type: 'embarkCargo', transportId: 'ship', unitIds: ['foot', 'heavy'] };
  const before = structuredClone(initial);
  expect(applyGameCommand(initial, { ...load, unitIds: ['foot', 'heavy', 'spare'] }).ok).toBe(false);
  expect(applyGameCommand(initial, { ...load, unitIds: ['foot', 'foot'] }).ok).toBe(false);
  expect(applyGameCommand(initial, { ...load, unitIds: ['enemy'] }).ok).toBe(false);
  expect(initial).toEqual(before);
  const loaded = must(applyGameCommand(initial, load));
  expect(isGameState(loaded)).toBe(true);
  expect(isGameState({ ...loaded, ruleVersion: 14 })).toBe(false);
  const across: GameCommand[] = [load, { type: 'endTurn' }, { type: 'endTurn' }];
  const ready = must(replayCommands(initial, across));
  const sameCell: GameCommand = {
    type: 'deployCargo',
    transportId: 'ship',
    deployments: [
      { unitId: 'foot', destination: { x: 2, y: 3 } },
      { unitId: 'heavy', destination: { x: 2, y: 3 } },
    ],
  };
  expect(applyGameCommand(ready, sameCell).ok).toBe(false);
  expect(applyGameCommand(ready, { type: 'embarkCargo', transportId: 'ship', unitIds: ['spare'] }).ok).toBe(false);
  const unload: GameCommand = { type: 'deployCargo', transportId: 'ship', deployments: [{ unitId: 'heavy', destination: { x: 3, y: 2 } }] };
  const landed = must(applyGameCommand(ready, unload));
  expect(landed.units.find((u) => u.id === 'foot')?.embarkedIn).toBe('ship');
  expect(landed.units.find((u) => u.id === 'heavy')).toMatchObject({ position: { x: 3, y: 2 }, hasActed: true });
  expect(must(replayCommands(JSON.parse(JSON.stringify(initial)), [...across, unload]))).toEqual(landed);
  expect(applyGameCommand({ ...initial, ruleVersion: 14 }, load).ok).toBe(false);
  expect(must(applyGameCommand({ ...initial, ruleVersion: 14 }, { type: 'embark', transportId: 'ship', unitId: 'foot' })).units.find((u) => u.id === 'foot')?.embarkedIn).toBe(
    'ship',
  );
});

it('refuses occupied transport nesting and preserves both aircraft during an unknown-contact launch', () => {
  const carrier = unit('carrier', 'carrier', 2, 2);
  const fighter = unit('fighter', 'fighter', 1, 2);
  const helicopter = unit('helicopter', 'transportHelicopter', 3, 2);
  const passenger = unit('passenger', 'infantry', 0, 0, { position: undefined, embarkedIn: 'helicopter' });
  const initial = scenario(carrier, fighter, helicopter, passenger);
  expect(applyGameCommand(initial, { type: 'embarkCargo', transportId: 'carrier', unitIds: ['fighter', 'helicopter'] }).ok).toBe(false);
  initial.units = initial.units.filter((u) => u.id !== passenger.id);
  initial.board.terrain[2]![2] = initial.board.terrain[2]![3] = { kind: 'sea' };
  initial.tactics = initialTactics(combinedTactics, 373);
  const loaded = must(replayCommands(initial, [{ type: 'embarkCargo', transportId: 'carrier', unitIds: ['fighter', 'helicopter'] }, { type: 'endTurn' }, { type: 'endTurn' }]));
  loaded.units.push(unit('unknown', 'submarine', 3, 2, { owner: 'blue', submerged: true, diveTurns: 0 }));
  expect(visibleEnemies(loaded, 'red').map((u) => u.id)).not.toContain('unknown');
  const next = must(
    applyGameCommand(loaded, {
      type: 'deployCargo',
      transportId: 'carrier',
      deployments: [
        { unitId: 'fighter', destination: { x: 1, y: 2 } },
        { unitId: 'helicopter', destination: { x: 3, y: 2 } },
      ],
    }),
  );
  expect(next.units.filter((u) => u.embarkedIn === carrier.id).map((u) => u.id)).toEqual(['fighter', 'helicopter']);
  expect(next.units.find((u) => u.id === carrier.id)?.hasActed).toBe(true);
  expect(visibleEnemies(next, 'red').map((u) => u.id)).toContain('unknown');
});

it('services two aircraft by priority and stock, replenishes at port, and leaves repair to airports', () => {
  const carrier = unit('carrier', 'carrier', 2, 2, { supplyStock: 30 });
  const fighter = unit('fighter', 'fighter', 0, 0, {
    position: undefined,
    embarkedIn: carrier.id,
    hp: 75,
    ammo: 5,
    secondaryAmmo: 0,
    fuel: 59,
    logistics: { priority: true, resource: 'fuel', repair: true },
  });
  const helicopter = unit('helicopter', 'transportHelicopter', 0, 0, { position: undefined, embarkedIn: carrier.id, fuel: 10 });
  const initial = scenario(helicopter, carrier, fighter);
  initial.board.terrain[2]![2] = { kind: 'sea' };
  const limited = applyModernUpkeep(initial, 'red');
  expect(limited.units.find((u) => u.id === fighter.id)).toMatchObject({ hp: 75, fuel: 60, ammo: 6, secondaryAmmo: 1 });
  expect(limited.units.find((u) => u.id === helicopter.id)?.fuel).toBe(19);
  expect(limited.units.find((u) => u.id === carrier.id)?.supplyStock).toBe(0);
  const unlimited = applyModernUpkeep({ ...initial, ruleVersion: SEA_AIR_UNLIMITED_RULE_VERSION }, 'red');
  expect(unlimited.units.find((u) => u.id === helicopter.id)?.fuel).toBe(60);
  expect(unlimited.units.find((u) => u.id === fighter.id)).toMatchObject({ fuel: 60, hp: 75, ammo: 6, secondaryAmmo: 6 });
  initial.board.terrain[2]![2] = { kind: 'port', owner: 'red' };
  const serviced = applyModernUpkeep(limited, 'red');
  expect(serviced.units.find((u) => u.id === carrier.id)?.supplyStock).toBe(209);
  expect(serviced.units.find((u) => u.id === fighter.id)?.hp).toBe(75);
});

it('leaves launched aircraft alive when the carrier sinks and drops remaining cargo on exhaustion', () => {
  const carrier = unit('carrier', 'carrier', 4, 3, { hp: 5 });
  const artillery = unit('attacker', 'battleship', 4, 5, { owner: 'blue' });
  const initial = scenario(carrier, artillery, ...['fighter', 'bomber'].map((kind) => unit(kind, kind as UnitKind, 0, 0, { position: undefined, embarkedIn: carrier.id })));
  initial.board.terrain[3]![4] = initial.board.terrain[5]![4] = { kind: 'sea' };
  const launched = must(
    replayCommands(initial, [{ type: 'deployCargo', transportId: carrier.id, deployments: [{ unitId: 'fighter', destination: { x: 5, y: 3 } }] }, { type: 'endTurn' }]),
  );
  const sunk = must(applyGameCommand(launched, { type: 'attack', unitId: artillery.id, targetId: carrier.id }));
  expect(sunk.units.map((u) => u.id)).toEqual(['attacker', 'fighter', 'enemy']);
  const noFuel = { ...initial, activePlayer: 'blue' as const, units: initial.units.map((u) => (u.id === carrier.id ? { ...u, fuel: 1 } : u)) };
  expect(must(applyGameCommand(noFuel, { type: 'endTurn' })).units.map((u) => u.id)).toEqual(['attacker', 'enemy']);
});

it('uses versioned helicopter prices and restricts indirect anti-air to its four aircraft targets', () => {
  const initial = scenario(unit('aa', 'longRangeAntiAir', 1, 1));
  initial.board.terrain[0]![0] = { kind: 'airport', owner: 'red' };
  initial.players.red.gold = 3999;
  const produce: GameCommand = { type: 'produce', factory: { x: 0, y: 0 }, kind: 'transportHelicopter' };
  expect(applyGameCommand(initial, produce).ok).toBe(false);
  initial.players.red.gold = 4000;
  expect(must(applyGameCommand(initial, produce)).players.red.gold).toBe(0);
  expect(applyGameCommand({ ...initial, ruleVersion: 14 }, produce).ok).toBe(false);
  expect(repairCost('transportHelicopter', 20, 15)).toBe(800);
  expect(repairCost('transportHelicopter', 20, 14)).toBe(1800);
  const aa = initial.units[0]!;
  for (const kind of ['fighter', 'bomber', 'helicopter', 'transportHelicopter'] as const) {
    for (const range of [1, 2, 5, 6]) {
      const target = unit(kind, kind, 1 + range, 1, { owner: 'blue' });
      expect(forecastCombat(initial, aa, target).ok).toBe(range >= 2 && range <= 5);
      expect(forecastCombat(initial, { ...aa, hasMoved: true }, target).ok).toBe(false);
    }
  }
  for (const kind of ['tank', 'carrier', 'landingShip'] as const) expect(forecastCombat(initial, aa, unit(kind, kind, 3, 1, { owner: 'blue' })).ok).toBe(false);
});
