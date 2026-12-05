import { expect, it } from 'vitest';
import { isFourArmyObservation } from '../ai/fourArmyObservation';
import { chooseFourArmyCpuCommand, isObservedFourArmyCommand } from '../ai/fourArmyCpu';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { fourArmyBoardCells } from '../ui/fourArmyBattleView';
import { fourArmyDisplay } from '../ui/fourArmyBoard';
import { fourArmyBattleIsVisible } from '../ui/fourArmyBattleScene';
import { createExpandedBattleMap, latestExpandedBattleLayout } from './expandedBattleMap';
import {
  applyFourArmyCommand,
  applyFourArmyCommandWithCombat,
  createFourArmyState,
  isFourArmyState,
  observeFourArmy,
  type FourArmyCommand,
  type FourArmyUnit,
} from './fourArmyEngine';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { packFourArmyCommands, unpackFourArmyCommands } from './fourArmyCommandLog';
import { parseFourArmyArchive, serializeFourArmyArchive } from './fourArmyArchive';
import { unitStats } from './units';
import type { GameResult } from './types';

const value = <T>(result: GameResult<T>) => {
  if (!result.ok) throw Error(result.error);
  return result.value;
};

function flotilla(count: 3 | 4, shared = false, allianceRules?: 1) {
  const teams = shared ? ({ army1: 'army1', army3: 'army1' } as const) : undefined;
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      setupVersion: 2,
      seed: 373,
      participants: FOUR_ARMY_IDS.slice(0, count),
      layoutVersion: latestExpandedBattleLayout('strait', count),
      ...(teams ? { teams } : {}),
      allianceRules,
      rules: { version: 2, tactics: true },
    }),
  );
  const state = value(createFourArmyState(map));
  for (let y = 4; y <= 10; y += 1) for (let x = 4; x <= 12; x += 1) state.board.terrain[y]![x] = { kind: 'sea' };
  state.bridges = [];
  const unit = (id: string, owner: FourArmyUnit['owner'], kind: FourArmyUnit['kind'], x: number, y: number): FourArmyUnit => {
    const { fuel, ammo } = unitStats[kind];
    return { id, owner, kind, position: { x, y }, hp: 100, fuel, ammo, hasMoved: false, hasActed: false };
  };
  state.units = [
    unit('escort', 'army1', 'destroyer', 6, 6),
    { ...unit('sub', 'army2', 'submarine', 8, 6), submerged: true, diveTurns: 0 },
    unit('plane', 'army3', 'fighter', 9, 7),
    ...(count === 4 ? [unit('bomber', 'army4', 'bomber', 8, 9)] : []),
  ];
  return state;
}

it('does not give opposing armies or their CPU a submerged contact detected by somebody else', () => {
  const state = flotilla(3);
  expect(isFourArmyState(state)).toBe(true);
  const escort = value(observeFourArmy(state, 'army1'));
  const third = value(observeFourArmy(state, 'army3'));
  expect(escort.units.find((unit) => unit.id === 'sub')).toMatchObject({ submerged: true, position: { x: 8, y: 6 } });
  expect(escort.units.find((unit) => unit.id === 'sub')?.diveTurns).toBeUndefined();
  expect(third.visible).toContainEqual({ x: 8, y: 6 });
  expect(third.units.map((unit) => unit.id)).not.toContain('sub');
  expect(third.extensions?.revealed).toEqual([]);
  expect(isFourArmyObservation(escort)).toBe(true);
  expect(isFourArmyObservation(third)).toBe(true);
  const command = { actor: 'army1', type: 'attack', unitId: 'escort', targetId: 'sub', weaponSlot: 1 } as const;
  expect(isObservedFourArmyCommand(escort, command)).toBe(true);
  const combat = applyFourArmyCommandWithCombat(state, command);
  expect(combat.ok).toBe(true);
  const after = value(combat);
  expect(fourArmyBattleIsVisible(combat.combat!, state, after, 'army1')).toBe(true);
  expect(fourArmyBattleIsVisible(combat.combat!, state, after, 'army3')).toBe(false);
  const position = { x: 8, y: 6 };
  const cells = (viewer: 'army1' | 'army3' | 'all') => fourArmyBoardCells(fourArmyDisplay(state, viewer), position, undefined, []).join('');
  expect(cells('army1')).toContain('unit-submarine army2 unit-submerged');
  expect(cells('army3')).not.toContain('unit-submarine');
  expect(cells('all')).toContain('unit-submarine army2 unit-submerged');
  const thirdTurn = value(applyFourArmyCommand(value(applyFourArmyCommand(state, { type: 'endTurn', actor: 'army1' })), { type: 'endTurn', actor: 'army2' }));
  const cpu = chooseFourArmyCpuCommand(value(observeFourArmy(thirdTurn, 'army3')), { difficulty: 'hard', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(cpu).not.toMatchObject({ targetId: 'sub' });
});

it('keeps the CPU observation valid when combat reveals a ship beyond optical sight', () => {
  const state = flotilla(3);
  state.units.find((unit) => unit.id === 'plane')!.position = { x: 16, y: 14 };
  state.extensions!.revealed!.army3 = ['escort'];
  const view = value(observeFourArmy(state, 'army3'));
  expect(view.visible).toContainEqual({ x: 6, y: 6 });
  expect(view.extensions?.revealed).toEqual(['escort']);
  expect(view.units.map((unit) => unit.id)).not.toContain('sub');
  expect(isFourArmyObservation(view)).toBe(true);
});

it.each([undefined, 1] as const)('shares sonar among allies and hides the next dive outside detection (allianceRules %s)', (allianceRules) => {
  let state = flotilla(4, true, allianceRules);
  expect(value(observeFourArmy(state, 'army3')).extensions?.revealed).toContain('sub');
  expect(value(observeFourArmy(state, 'army4')).extensions?.revealed).not.toContain('sub');
  state = value(applyFourArmyCommand(state, { type: 'endTurn', actor: 'army1' }));
  state.units = state.units.map((unit) => (unit.id === 'sub' ? { ...unit, submerged: false, diveTurns: 0, position: { x: 11, y: 6 } } : unit));
  state.extensions!.revealed!.army1 = ['sub'];
  state = value(applyFourArmyCommand(state, { type: 'dive', actor: 'army2', unitId: 'sub' }));
  expect(state.units.find((unit) => unit.id === 'sub')).toMatchObject({ submerged: true, diveTurns: 0 });
  for (const army of ['army1', 'army3', 'army4'] as const) expect(value(observeFourArmy(state, army)).units.map((unit) => unit.id)).not.toContain('sub');
  for (let turn = 0; turn < 13; turn += 1) state = value(applyFourArmyCommand(state, { type: 'endTurn', actor: state.round.order[state.round.index]! }));
  expect(state.units.find((unit) => unit.id === 'sub')).toMatchObject({ submerged: false, diveTurns: 0 });
});

it('saves both transport layouts and round-trips the new compressed cargo and dive commands', () => {
  const map = value(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      setupVersion: 2,
      seed: 373,
      rules: { version: 2, tactics: true },
    }),
  );
  const initial = value(createFourArmyState(map));
  const ship = initial.units.find((unit) => unit.owner === 'army1' && unit.kind === 'landingShip')!;
  const cargo = initial.units.find((unit) => unit.embarkedIn === ship.id)!;
  const observation = value(observeFourArmy(initial, 'army1'));
  const destination = [
    { x: ship.position!.x - 1, y: ship.position!.y },
    { x: ship.position!.x + 1, y: ship.position!.y },
    { x: ship.position!.x, y: ship.position!.y - 1 },
    { x: ship.position!.x, y: ship.position!.y + 1 },
  ].find((destination) => isObservedFourArmyCommand(observation, { type: 'deployCargo', actor: 'army1', transportId: ship.id, deployments: [{ unitId: cargo.id, destination }] }))!;
  const command: FourArmyCommand = { type: 'deployCargo', actor: 'army1', transportId: ship.id, deployments: [{ unitId: cargo.id, destination }] };
  const next = value(applyFourArmyCommand(initial, command));
  const serialized = value(serializeFourArmyArchive(map, [command], next));
  expect(value(parseFourArmyArchive(serialized)).payload.state).toEqual(next);
  const packed = packFourArmyCommands([
    command,
    { type: 'dive', actor: 'army2', unitId: 'sub' },
    { type: 'embarkCargo', actor: 'army1', transportId: ship.id, unitIds: ['a', 'b'] },
  ]);
  expect(packed.encoding).toBe('four-army-log-v5');
  expect(value(unpackFourArmyCommands(packed))).toHaveLength(3);
  expect(unpackFourArmyCommands({ ...packed, encoding: 'four-army-log-v4' }).ok).toBe(false);
});

it('uses an already loaded landing ship’s second slot for stranded infantry', () => {
  const state = flotilla(4);
  state.board.terrain = state.board.terrain.map((row) => row.map(() => ({ kind: 'sea' })));
  for (const owner of FOUR_ARMY_IDS) {
    const { x, y } = state.capitals[owner];
    state.board.terrain[y]![x] = { kind: 'capital', owner };
  }
  state.board.terrain[8]![4] = { kind: 'plain' };
  const unit = (id: string, kind: FourArmyUnit['kind']): FourArmyUnit => ({ id, kind, owner: 'army1', hp: 100, hasMoved: false, hasActed: false });
  state.units = [
    { ...unit('ship', 'landingShip'), position: { x: 5, y: 8 } },
    { ...unit('engineer', 'engineer'), embarkedIn: 'ship' },
    { ...unit('infantry', 'infantry'), position: { x: 4, y: 8 } },
    ...FOUR_ARMY_IDS.slice(1).map((owner) => ({ ...unit(owner, 'infantry'), owner, position: state.capitals[owner] })),
  ];
  const observation = value(observeFourArmy(state, 'army1'));
  const order = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toEqual({ type: 'embarkCargo', actor: 'army1', transportId: 'ship', unitIds: ['infantry'] });
  expect(isObservedFourArmyCommand(observation, order)).toBe(true);
  expect(isObservedFourArmyCommand(observation, { ...order, unitIds: ['army2'] })).toBe(false);
  expect(value(applyFourArmyCommand(state, order!)).units.filter((candidate) => candidate.embarkedIn === 'ship')).toHaveLength(2);
});

it('validates both carrier launch slots and rejects a passenger outside the viewer’s army', () => {
  const state = flotilla(3);
  const carrier: FourArmyUnit = { ...state.units[0]!, id: 'carrier', kind: 'carrier', position: { x: 9, y: 6 }, ammo: 6 };
  const fighter: FourArmyUnit = { id: 'fighter', kind: 'fighter', owner: 'army1', hp: 100, hasMoved: false, hasActed: false, embarkedIn: 'carrier' };
  const helicopter = { ...fighter, id: 'helicopter', kind: 'transportHelicopter' as const };
  state.units = [carrier, fighter, helicopter, { ...state.units[1]!, position: { x: 4, y: 4 } }, { ...state.units[2]!, position: { x: 12, y: 6 } }];
  state.extensions!.recon.army1.remaining = 0;
  const observed = value(observeFourArmy(state, 'army1'));
  const order = chooseFourArmyCpuCommand(observed, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toMatchObject({ type: 'deployCargo', transportId: 'carrier', deployments: [{ unitId: 'fighter' }, { unitId: 'helicopter' }] });
  if (order?.type !== 'deployCargo') throw Error('Expected carrier launch');
  expect(isObservedFourArmyCommand(observed, order)).toBe(true);
  const { destination } = order.deployments[0]!;
  expect(isObservedFourArmyCommand(observed, { ...order, deployments: [{ unitId: 'plane', destination }] })).toBe(false);
  const launched = value(applyFourArmyCommand(state, order));
  expect(launched.units.find((unit) => unit.id === 'fighter')?.position).toEqual(destination);
  expect(launched.units.find((unit) => unit.id === 'helicopter')?.position).not.toEqual(destination);
});

it('chooses to dive near a known surface ship without accepting forged sonar observations', () => {
  const state = flotilla(3);
  const submarine = { ...state.units[1]!, owner: 'army1' as const, position: { x: 8, y: 6 }, submerged: false };
  const enemy = { ...state.units[0]!, owner: 'army2' as const, position: { x: 12, y: 6 } };
  state.units = [submarine, enemy, { ...state.units[2]!, position: { x: 13, y: 9 } }];
  state.extensions!.revealed!.army1 = [enemy.id];
  const observation = value(observeFourArmy(state, 'army1'));
  for (const revealed of [undefined, [enemy.id, enemy.id], ['unobserved'], Array.from({ length: 129 }, (_, n) => 'unit-' + n)]) {
    expect(isFourArmyObservation({ ...observation, extensions: { ...observation.extensions, revealed } })).toBe(false);
  }
  const order = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toEqual({ type: 'dive', actor: 'army1', unitId: 'sub' });
  expect(value(applyFourArmyCommand(state, order!)).units[0]?.submerged).toBe(true);
});

it('chooses long-range anti-air in response to two confirmed enemy aircraft', () => {
  const state = flotilla(4);
  state.units[0] = { ...state.units[0]!, kind: 'recon', position: { x: 8, y: 8 }, fuel: 60, ammo: 6, hasActed: true };
  state.board.terrain[8]![8] = { kind: 'plain' };
  state.board.terrain[8]![9] = { kind: 'factory', owner: 'army1' };
  state.players.army1.gold = 12000;
  const observation = value(observeFourArmy(state, 'army1'));
  const order = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toEqual({ type: 'produce', kind: 'longRangeAntiAir', actor: 'army1', factory: { x: 9, y: 8 } });
  expect(applyFourArmyCommand(state, order!).ok).toBe(true);
});

it('chooses a carrier when its army has two aircraft and an available port', () => {
  const state = flotilla(3);
  const { x, y } = state.units[0]!.position!;
  state.board.terrain[y]![x + 1] = { kind: 'port', owner: 'army1' };
  state.units[0] = { ...state.units[0]!, kind: 'fighter', fuel: unitStats.fighter.fuel, ammo: unitStats.fighter.ammo, hasActed: true };
  state.units[1] = { id: 'guard', kind: 'infantry', owner: 'army2', hp: 100, hasMoved: false, hasActed: false, position: state.capitals.army2 };
  state.units.push({ ...state.units[0]!, id: 'second-plane', position: { x, y: y + 1 } });
  state.players.army1.gold = 18000;
  const observation = value(observeFourArmy(state, 'army1'));
  const order = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toEqual({ type: 'produce', kind: 'carrier', actor: 'army1', factory: { x: x + 1, y } });
  expect(applyFourArmyCommand(state, order!).ok).toBe(true);
});

it.each([true, false])('only chooses to produce a submarine with submarine tactics enabled (%s)', (tactics) => {
  const state = flotilla(3);
  const { x, y } = state.units[0]!.position!;
  state.rules!.tactics = tactics;
  state.board.terrain[y]![x + 1] = { kind: 'port', owner: 'army1' };
  state.units[0]!.hasActed = true;
  state.units[1] = { ...state.units[0]!, id: 'enemy-ship', owner: 'army2', hasActed: false, position: { x: x + 3, y } };
  state.players.army1.gold = 13000;
  const observation = value(observeFourArmy(state, 'army1'));
  const order = chooseFourArmyCpuCommand(observation, { difficulty: 'normal', policy: 'balanced' }, FOUR_ARMY_LATEST_CPU_VERSION);
  expect(order).toEqual({ type: 'produce', kind: tactics ? 'submarine' : 'destroyer', actor: 'army1', factory: { x: x + 1, y } });
  expect(applyFourArmyCommand(state, order!).ok).toBe(true);
});
