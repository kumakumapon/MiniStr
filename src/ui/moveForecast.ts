import { forecastCombat, selectCombatWeapon, type DamageRange } from '../game/combat';
import { captureProperty, mergeUnits, moveUnit, reachablePositions } from '../game/commands';
import { canEvacuateUnit } from '../game/evacuation';
import { visibleEnemies } from '../game/fog';
import { fixedSupplyAvailable, isGroundUnit, resupplyAvailable } from '../game/logistics';
import { stockCanSupply, supplyStock, SUPPLY_CAPACITY } from '../game/supplyStock';
import { unitAt } from '../game/state';
import { manhattanDistance, positionKey, samePosition } from '../game/terrain';
import { potentialThreat } from '../game/threat';
import { transportLoadingOrders, transportUnloadingOrders } from '../game/transportOrders';
import { isDeployedUnit, isGameOver, usesFiniteSupplyRules, type DeployedUnit, type GameState, type Position } from '../game/types';
import { isSupplyUnit, unitStats } from '../game/units';
import { hasUsableWeapon, weaponsForUnit } from '../game/weapons';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

export interface MoveForecast {
  current: number;
  /** HP loss from the strongest single attack by a currently observed enemy. */
  currentSequence?: DamageRange;
  sequence?: DamageRange;
  currentDamage?: DamageRange;
  damage?: DamageRange;
  enemies: { text: string; range: Position[]; counter?: DamageRange; damage: DamageRange }[];
  actions: string[];
  /** The passenger leaves the board. Destination threats refer to the transport. */
  aboard?: boolean;
}

export interface Opportunities {
  attack: number;
  capture: number;
  supply: number;
  produce: number;
}

interface ForecastBoard {
  /** Already observed, with the acting army and allies on the same side. */
  state: GameState;
  own: ReadonlySet<string>;
  upkeep?: GameState;
  opponents: (state: GameState) => (enemy: DeployedUnit) => { view: GameState; army: string };
}

// Count a resupply only when something can be replenished. APCs can
// refill their own stock on a depot, but never from another vehicle.
function canRefill(state: GameState, unit: DeployedUnit): boolean {
  const needed = stockCanSupply(state, SUPPLY_CAPACITY, unit);
  if (!usesFiniteSupplyRules(state)) return needed && resupplyAvailable(state, unit.position, unit.kind, unit.owner, unit.id);
  if (fixedSupplyAvailable(state, unit.position, unit.kind, unit.owner)) return needed || supplyStock(unit) < SUPPLY_CAPACITY;
  return (
    needed &&
    isGroundUnit(unit.kind) &&
    state.units.some((source) => {
      if (source.owner !== unit.owner || source.id === unit.id || !isDeployedUnit(source) || !isSupplyUnit(source.kind) || manhattanDistance(source.position, unit.position) !== 1)
        return false;
      return fixedSupplyAvailable(state, source.position, source.kind, source.owner) || stockCanSupply(state, supplyStock(source), unit);
    })
  );
}

function actionsAt(state: GameState, unit: DeployedUnit, targets: readonly DeployedUnit[], upkeep: GameState) {
  return {
    attack: hasUsableWeapon(state, unit) && targets.some((target) => selectCombatWeapon(state, unit, target).ok),
    capture: captureProperty(state, unit.id).ok,
    supply: canRefill(upkeep, unit),
  };
}

/** Count immediately available orders by unit. Supply is automatic at upkeep. */
export function countOpportunities(state: GameState, own: ReadonlySet<string>, produce: number, upkeep = state): Opportunities {
  const result = { attack: 0, capture: 0, supply: 0, produce };
  const targets = visibleEnemies(state, state.activePlayer).filter(isDeployedUnit);
  for (const unit of state.units) {
    if (!own.has(unit.id) || !isDeployedUnit(unit) || unit.hasActed) continue;
    const actions = actionsAt(state, unit, targets, upkeep);
    if (actions.attack) result.attack++;
    if (actions.capture) result.capture++;
    if (actions.supply) result.supply++;
  }
  return result;
}

function arrivalActions(state: GameState, own: ReadonlySet<string>, unit: DeployedUnit, en: boolean, upkeep: GameState): string[] {
  if (unit.hasActed) return [en ? 'Deployment step ends action' : '追加移動で行動終了'];
  const actions = actionsAt(state, unit, visibleEnemies(state, unit.owner).filter(isDeployedUnit), upkeep);
  const labels: string[] = [];
  if (actions.attack) labels.push(en ? 'Attack' : '攻撃');
  if (actions.capture) labels.push(en ? 'Capture' : '占領');
  if (canEvacuateUnit(state, unit.id)) labels.push(en ? 'Evacuate' : '離脱');
  if (state.units.some((other) => other.id !== unit.id && own.has(other.id) && other.kind === unit.kind && mergeUnits(state, unit.id, other.id).ok))
    labels.push(en ? 'Merge' : '合流');
  if (transportLoadingOrders(state, unit, { ownUnitIds: own }).length) labels.push(en ? 'Embark' : '搭載');
  if (state.units.some((cargo) => cargo.embarkedIn === unit.id && transportUnloadingOrders(state, unit, cargo).length))
    labels.push(unit.kind === 'carrier' ? (en ? 'Launch' : '発艦') : unit.kind === 'landingShip' ? (en ? 'Land' : '上陸') : en ? 'Unload' : '降車');
  labels.push(en ? 'Wait' : '待機');
  if (actions.supply) labels.push(en ? 'Resupply next turn' : '次手番に補給可能');
  return labels;
}

/**
 * The combat forecast is deterministic. For incoming damage, firing squares
 * at the same distance are equivalent once we separate moving and stationary
 * fire. Enemy routes use their own coalition view, while cover belongs to the
 * target in the viewer's projection. A submerged unit is assumed detectable
 * to a weapon that can hit it, regardless of the opponent's private sonar log.
 */
function strongestShot(state: GameState, enemy: DeployedUnit, target: DeployedUnit, origins: Position[]) {
  const view = target.submerged && state.tactics ? { ...state, tactics: { ...state.tactics, revealed: { ...state.tactics.revealed, [enemy.owner]: [target.id] } } } : state;
  let best: { damage: DamageRange; moved: boolean; attacker: DeployedUnit; counter: DamageRange } | undefined;
  const distances = new Set<number>();
  const weapons = weaponsForUnit(enemy.kind, state);
  for (const origin of [enemy.position, ...origins]) {
    const moved = !samePosition(origin, enemy.position);
    if (moved) {
      const distance = manhattanDistance(origin, target.position);
      if (distances.has(distance) || !weapons.some((w) => !w.indirect && distance >= w.range[0] && distance <= w.range[1])) continue;
      distances.add(distance);
    }
    const attacker = { ...enemy, position: origin, hasMoved: moved };
    const shot = forecastCombat(view, attacker, target);
    if (!shot.ok) continue;
    const damage = shot.value.outgoing;
    if (!best || damage.max > best.damage.max) best = { damage, moved, attacker, counter: shot.value.incoming };
  }
  if (!best) return;
  const { min, max } = best.damage;
  const { attacker, counter } = best;
  return {
    hit: (hp: number, bound: 'min' | 'max') => {
      if (hp <= 0) return 0;
      const result = forecastCombat(view, attacker, { ...target, hp });
      return result.ok ? result.value.outgoing[bound] : 0;
    },
    counter: { min: Math.min(enemy.hp, counter.min), max: Math.min(enemy.hp, counter.max) },
    moved: best.moved,
    damage: { min: Math.min(target.hp, min), max: Math.min(target.hp, max) },
  };
}

function strongestLoss(enemies: MoveForecast['enemies']) {
  let worst: DamageRange | undefined;
  for (const { damage } of enemies) {
    if (!worst || damage.max > worst.max || (damage.max === worst.max && damage.min > worst.min)) worst = damage;
  }
  return worst;
}

function threats(board: ForecastBoard, state: GameState, target: DeployedUnit, en: boolean) {
  const sequence = { min: 0, max: 0 };
  const opponent = board.opponents(state);
  const threats: MoveForecast['enemies'] = [];
  const key = positionKey(target.position);
  for (const enemy of state.units) {
    if (enemy.owner === target.owner || !isDeployedUnit(enemy)) continue;
    const distance = manhattanDistance(enemy.position, target.position);
    // Skip distant contacts without pathfinding. This is only an upper bound.
    if (!weaponsForUnit(enemy.kind, state).some((weapon) => distance <= weapon.range[1] + (weapon.indirect ? 0 : unitStats[enemy.kind].movement))) continue;
    const { view, army } = opponent(enemy);
    let origins: Position[] = [];
    const { attack } = potentialThreat(view, enemy, () => (origins = reachablePositions(view, enemy.id)), target.kind, target.submerged);
    if (!attack.has(key)) continue;
    const shot = strongestShot(state, enemy, target, origins);
    if (!shot) continue;
    const name = (en ? englishUnitNames : japaneseUnitNames)[enemy.kind];
    const method = en ? (shot.moved ? 'after moving' : 'from here') : shot.moved ? '移動後に攻撃' : '現在位置から攻撃';
    for (const bound of ['min', 'max'] as const) {
      const hp = target.hp - sequence[bound];
      sequence[bound] += Math.min(hp, shot.hit(hp, bound));
    }
    threats.push({
      counter: shot.counter,
      damage: shot.damage,
      text: `${army} ${name} (${enemy.position.x + 1}, ${enemy.position.y + 1}) · ${method}`,
      range: [...attack].map((cell) => {
        const [x, y] = cell.split(',').map(Number);
        return { x: x!, y: y! };
      }),
    });
  }
  return { enemies: threats, sequence: threats.length ? sequence : undefined };
}

/**
 * Memoize only the selected unit's candidates on this immutable observation.
 * The threat count and loss at the origin are shared. Each candidate has its
 * own occupancy, so a vacated square can open a route for an enemy.
 */
export function forecastCandidates(board: ForecastBoard, unitId: string, en: boolean) {
  const { state, own } = board;
  const selected = state.units.find((unit) => unit.id === unitId);
  const cache = new Map<string, MoveForecast>();
  let current: Pick<MoveForecast, 'current' | 'currentDamage' | 'currentSequence'> | undefined;
  return (destination: Position): MoveForecast | undefined => {
    if (!selected || !own.has(unitId) || !isDeployedUnit(selected) || isGameOver(state) || samePosition(selected.position, destination)) return;
    const key = positionKey(destination);
    if (cache.has(key)) return cache.get(key);
    const transport = unitAt(state, destination);
    let after: GameState;
    let actions: string[];
    if (transport) {
      const loading = transportLoadingOrders(state, selected, { ownUnitIds: own }).some(({ command }) => command.transportId === transport.id);
      if (!loading) return;
      // Only board occupancy matters here. The passenger no longer exerts ZOC.
      after = { ...state, units: state.units.filter((unit) => unit.id !== unitId) };
      actions = [en ? 'Embark' : '搭載'];
    } else {
      const moved = moveUnit(state, unitId, destination);
      if (!moved.ok) return;
      after = moved.value;
      const arrived = after.units.find((unit) => unit.id === unitId);
      if (!arrived || !isDeployedUnit(arrived) || !samePosition(arrived.position, destination)) return;
      actions = arrivalActions(after, own, arrived, en, board.upkeep ?? after);
    }
    const target = unitAt(after, destination);
    if (!target || !isDeployedUnit(target)) return;
    if (!current) {
      const here = threats(board, state, selected, en);
      current = { current: here.enemies.length, currentSequence: here.sequence, currentDamage: strongestLoss(here.enemies) };
    }
    const { enemies, sequence } = threats(board, after, target, en);
    const forecast = { ...current, enemies, sequence, damage: strongestLoss(enemies), actions, ...(transport ? { aboard: true } : {}) };
    cache.set(key, forecast);
    return forecast;
  };
}
