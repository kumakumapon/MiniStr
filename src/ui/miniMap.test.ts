import { expect, it, vi } from 'vitest';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { createFourArmyState, observeFourArmy } from '../game/fourArmyEngine';
import { FOUR_ARMY_IDS } from '../game/fourArmyFoundation';
import { createBoard, createGameState } from '../game/state';
import { SEA_AIR_RULE_VERSION, SEA_AIR_UNLIMITED_RULE_VERSION, type GameResult, type Unit } from '../game/types';
import { classicMiniMap, multiMiniMap, pointAt, supplySource, supplyWarning } from './miniMap';
import { classicReports } from './turnReportClassic';
import { fourArmyReadyUnits } from './fourArmyUiModel';

const report = { round: 1, partial: false, items: [] };
const soldier = (x: number, owner: Unit['owner'] = 'red'): Unit => ({ id: String(x), kind: 'infantry', owner, position: { x, y: 0 }, hp: 100, hasMoved: false, hasActed: false });
function value<T>(result: GameResult<T>) {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

it('marks only current captures, available attacks and observed threats without drawing on enemy secrets', () => {
  const state = createGameState(createBoard(10, 2));
  state.board.terrain[0]![0] = { kind: 'city', owner: 'blue', capturePoints: 10 };
  state.board.terrain[0]![8] = { kind: 'capital', owner: 'blue', capturePoints: 20 };
  state.units = [soldier(0), soldier(1, 'blue'), { ...soldier(2), hasActed: true }];
  const original = structuredClone(state);
  const board = classicMiniMap(state, 'red').read(report);
  expect(board.cells[0]).toMatchObject({ capturing: true, ready: true, danger: true, site: 'hostile' });
  expect(board.cells[1]).toMatchObject({ unit: 'enemy', target: true });
  expect(board.cells[2]).toMatchObject({ unit: 'self', ready: false });
  expect(board.cells[8]).toMatchObject({ fog: true, capturing: false });
  expect(state).toEqual(original);
  const changed = structuredClone(state);
  changed.units[1]!.ammo = 0;
  changed.units[1]!.fuel = 0;
  changed.units[1]!.hasActed = true;
  changed.units.push({ ...soldier(8, 'blue'), kind: 'tank' });
  changed.board.terrain[0]![8]!.capturePoints = 3;
  expect(classicMiniMap(changed, 'red').read(report)).toEqual(board);
  changed.units[0]!.hasActed = true;
  expect(classicMiniMap(changed, 'red').read(report).cells[1]?.target).toBe(false);
});

it('separates reported losses and ownership changes from current units, and drops future markers on rewind', () => {
  const history = classicReports();
  const before = createGameState(createBoard(10, 2));
  before.activePlayer = 'blue';
  before.units = [soldier(1)];
  before.board.terrain[0]![9] = { kind: 'city', owner: 'red' };
  history.reset(before);
  const battle = structuredClone(before);
  battle.units = [];
  battle.board.terrain[0]![9]!.owner = 'blue';
  history.advance(before, battle);
  const after = { ...battle, activePlayer: 'red' as const, turn: 2 };
  history.advance(battle, after);
  const result = classicMiniMap(after, 'red').read(history.get('red', true));
  expect(result.cells[1]?.damage).toBe(true);
  expect(result.cells[1]?.unit).toBeUndefined();
  expect(result.cells[9]?.changed).toBe(true);
  history.rewind(before);
  const prior = classicMiniMap(before, 'red').read(history.get('red', false));
  expect(prior.cells.some((c) => c.ready || c.damage || c.changed || c.target)).toBe(false);
});

for (const count of [2, 3, 4])
  it('reuses the ' + count + '-army observation and excludes allied orders', () => {
    const participants = FOUR_ARMY_IDS.slice(0, count);
    const map = value(createExpandedBattleMap({ participants, ...(count === 4 ? { teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' } } : {}) }));
    const state = value(createFourArmyState(map));
    const o = value(observeFourArmy(state, 'army1'));
    const before = structuredClone(o);
    const danger = vi.fn(() => new Set(['2,3']));
    const source = multiMiniMap(o, danger, fourArmyPlanningView(o));
    expect(danger).not.toHaveBeenCalled();
    const board = source.read(report);
    expect(danger).toHaveBeenCalledTimes(1);
    expect(board.cells.filter((c) => c.ready)).toHaveLength(fourArmyReadyUnits(o).length);
    expect(board.cells.filter((c) => c.danger)).toEqual([expect.objectContaining({ x: 2, y: 3 })]);
    if (count === 4) {
      expect(board.cells.some((c) => c.unit === 'ally')).toBe(true);
      expect(board.cells.some((c) => c.unit === 'ally' && c.ready)).toBe(false);
      const friendly = board.cells.filter((c) => c.site === 'friendly');
      expect(friendly.some((c) => !!c.service)).toBe(true);
      expect(friendly.some((c) => !c.service)).toBe(true);
      for (const c of friendly) expect(!!c.service).toBe(o.board.terrain[c.y]![c.x]!.owner === o.viewer);
      const army = structuredClone(o);
      for (const u of army.units.filter((u) => u.owner === 'army2')) {
        u.fuel = 0;
        u.ammo = 0;
      }
      expect(multiMiniMap(army, danger, fourArmyPlanningView(army)).read(report)).toEqual(board);
    }
    expect(o).toEqual(before);
  });

it('converts edge taps on rectangular boards to valid tiles', () => {
  expect(pointAt({ width: 32, height: 12 }, 1.1, -0.2)).toEqual({ x: 31, y: 0 });
  expect(pointAt({ width: 32, height: 12 }, 0.5, 0.98)).toEqual({ x: 16, y: 11 });
});

it('locates current supply sources for ground, air and sea and respects stock and rules', () => {
  const state = createGameState(createBoard(9, 1));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.board.terrain[0]!.splice(
    0,
    5,
    { kind: 'city', owner: 'red' },
    { kind: 'port', owner: 'red' },
    { kind: 'airport', owner: 'red' },
    { kind: 'supplyDepot', owner: 'red' },
    { kind: 'factory', owner: 'blue' },
  );
  state.units = [
    { ...soldier(5), kind: 'apc', supplyStock: 0 },
    { ...soldier(6), kind: 'apc', supplyStock: 7 },
    { ...soldier(7), kind: 'carrier' },
    { ...soldier(8, 'blue'), kind: 'apc' },
  ];
  const get = () => classicMiniMap(state, 'red').read(report).cells;
  const cells = get();
  expect(cells.map((c) => c.service).slice(0, 5)).toEqual(['ground', 'sea', 'air', 'depot', undefined]);
  expect(cells.map(supplySource)).toEqual([true, true, true, true, false, false, true, true, false]);
  expect(cells.filter(supplyWarning).map((c) => c.x)).toEqual([5]);
  expect(cells[6]).toMatchObject({ mobile: 'apc', stock: 7 });
  expect(cells[7]).toMatchObject({ mobile: 'carrier', stock: 300 });
  state.ruleVersion = SEA_AIR_UNLIMITED_RULE_VERSION;
  expect(get().filter(supplyWarning)).toHaveLength(0);
  expect(get()[5]?.stock).toBeUndefined();
  state.ruleVersion = undefined;
  expect(get()[0]?.service).toBe('all');
  expect(get()[3]?.service).toBeUndefined();
});

it('marks fuel and each actual weapon below one third, including own cargo at its carrier', () => {
  const state = createGameState(createBoard(5, 1));
  state.ruleVersion = SEA_AIR_RULE_VERSION;
  state.units = [
    { ...soldier(0), kind: 'tank', fuel: 0, ammo: 2, secondaryAmmo: 1 },
    { ...soldier(1), fuel: 33, ammo: 3 },
    { ...soldier(2), kind: 'landingShip', ammo: 0 },
    { ...soldier(3), kind: 'carrier' },
    { ...soldier(4), kind: 'fighter', fuel: 1, ammo: 0, position: undefined, embarkedIn: '3' },
  ];
  const { cells } = classicMiniMap(state, 'red').read(report);
  expect(cells.map(supplyWarning)).toEqual([true, false, false, true, false]);
  expect(cells[0]?.shortages).toEqual([{ aboard: false, fuel: 0, secondary: 1 }]);
  expect(cells[3]?.shortages).toEqual([{ aboard: true, fuel: 1, primary: 0 }]);
});

it('estimates a front only around known properties or units and ignores hidden enemies', () => {
  const state = createGameState(createBoard(12, 1));
  state.board.terrain[0]![4] = { kind: 'capital', owner: 'blue' };
  state.board.terrain[0]![8] = { kind: 'factory' };
  state.units = [soldier(0)];
  const before = classicMiniMap(state, 'red').read(report);
  expect(before.cells.map((c) => c.influence).slice(0, 8)).toEqual(['friendly', 'friendly', 'contested', 'hostile', 'hostile', 'hostile', 'hostile', 'hostile']);
  expect(before.cells[8]?.influence).toBeUndefined();
  state.units.push(soldier(10, 'blue'));
  expect(classicMiniMap(state, 'red').read(report)).toEqual(before);
  state.units.push(soldier(1, 'blue'));
  expect(classicMiniMap(state, 'red').read(report).cells[0]?.influence).toBe('contested');
});
