import { focusFire, teamFire, type ReinforcementStep, type TeamFirePlan, type FirePlan } from './focusFire';
import { forecastCombat, selectCombatWeapon, type DamageRange } from '../game/combat';
import { captureProperty, movementCosts, pathFromMovementCosts, mergeUnits, moveUnit, reachablePositions } from '../game/commands';
import { experienceAfterCombat } from '../game/experience';
import { canEvacuateUnit } from '../game/evacuation';
import { tacticalEnabled } from '../game/tactics';
import { visibleEnemies, visiblePositions } from '../game/fog';
import { applyModernUpkeep, fixedSupplyAvailable, isGroundUnit, resupplyAvailable } from '../game/logistics';
import { stockCanSupply, supplyStock, SUPPLY_CAPACITY } from '../game/supplyStock';
import { unitAt } from '../game/state';
import { manhattanDistance, unitMovementCost, positionKey, samePosition } from '../game/terrain';
import { potentialThreat } from '../game/threat';
import { transportLoadingOrders, transportUnloadingOrders } from '../game/transportOrders';
import { isDeployedUnit, isGameOver, usesFiniteSupplyRules, usesModernRules, type DeployedUnit, type GameState, type Position } from '../game/types';
import { isSupplyUnit, unitStats, type WeaponSlot } from '../game/units';
import { consumeWeaponAmmo, hasUsableWeapon, weaponsForUnit } from '../game/weapons';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

export interface MoveForecast {
  current: number;
  firePlans?: FirePlan[];
  cover?: { shooter: Position; enemy: Position; ownShot: boolean; counter: number; remaining: number; loss?: DamageRange }[];
  routeRisk?: { blind: number; example?: number };
  blocked?: number;
  currentBlocked?: number;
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

// The extra pathfinding is requested explicitly. Cache only while this
// immutable preview is alive and never serialize the projection with it.
const simulations = new WeakMap<MoveForecast, (index: number) => TeamFirePlan[]>();
export function simulateAttack(forecast: MoveForecast, index: number) {
  return simulations.get(forecast)?.(index);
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
  visible?: Set<string>;
  compare?: (a: Position, b: Position) => number;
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
function strongestShot(state: GameState, enemy: DeployedUnit, target: DeployedUnit, origins: Position[], reserved?: Set<string>) {
  const view = target.submerged && state.tactics ? { ...state, tactics: { ...state.tactics, revealed: { ...state.tactics.revealed, [enemy.owner]: [target.id] } } } : state;
  let best: { slot: WeaponSlot; damage: DamageRange; moved: boolean; attacker: DeployedUnit; counter: DamageRange } | undefined;
  const distances = new Set<number>();
  const weapons = weaponsForUnit(enemy.kind, state);
  for (const origin of [enemy.position, ...origins]) {
    if (reserved?.has(positionKey(origin))) continue;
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
    if (!best || damage.max > best.damage.max) best = { slot: shot.value.attackWeapon, damage, moved, attacker, counter: shot.value.incoming };
  }
  if (!best) return;
  const { min, max } = best.damage;
  const { attacker, counter } = best;
  return {
    id: enemy.id,
    slot: best.slot,
    position: attacker.position,
    origin: positionKey(attacker.position),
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

function threats(board: ForecastBoard, state: GameState, target: DeployedUnit, en: boolean, contacts?: ReadonlySet<string>) {
  const shots: { enemy: DeployedUnit; origins: Position[]; shot: NonNullable<ReturnType<typeof strongestShot>> }[] = [];
  const opponent = board.opponents(state);
  const targets: DeployedUnit[] = [];
  const threats: MoveForecast['enemies'] = [];
  const key = positionKey(target.position);
  for (const enemy of state.units) {
    if ((contacts && !contacts.has(enemy.id)) || enemy.owner === target.owner || !isDeployedUnit(enemy)) continue;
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
    shots.push({ enemy, origins, shot });
    targets.push(enemy);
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
  // Allocate each firing tile once. Try another origin when competing for the same tile.
  const used = new Set<string>();
  const volley: (typeof shots)[number]['shot'][] = [];
  shots.sort((a, b) => b.shot.damage.max - a.shot.damage.max || a.enemy.id.localeCompare(b.enemy.id));
  for (const { shot, enemy, origins } of shots) {
    const chosen = used.has(shot.origin) ? strongestShot(state, enemy, target, origins, used) : shot;
    if (!chosen) continue;
    used.add(chosen.origin);
    volley.push(chosen);
  }
  const total = (order: typeof volley, bound: 'min' | 'max') => {
    let remaining = target.hp;
    for (const shot of order) {
      if (!remaining) break;
      remaining = Math.max(0, remaining - shot.hit(remaining, bound));
    }
    return target.hp - remaining;
  };
  const reverse = [...volley].reverse();
  const sequence =
    volley.length > 1 ? { min: Math.min(total(volley, 'min'), total(reverse, 'min')), max: Math.max(total(volley, 'max'), total(reverse, 'max')) } : volley[0]?.damage;
  return { enemies: threats, targets, sequence, volley, blocked: shots.length - volley.length };
}

// Only the selected legal shots consume a round. Enemy magazines start
// from the public projection. Never consult the live, private roster.
function afterVolley(state: GameState, reply: ReturnType<typeof threats>) {
  const fired = new Map(reply.volley.map((s) => [s.id, s]));
  return {
    ...state,
    units: state.units.map((u) => {
      const shot = fired.get(u.id);
      return shot ? { ...consumeWeaponAmmo(u, shot.slot), position: shot.position } : u;
    }),
  };
}

// Alternate second and third turns. Only contacts already on the projected board may
// close in. Reserve each destination and bound the extra movement searches.
function reinforcedReply(
  board: ForecastBoard,
  projected: GameState,
  upkeep: GameState,
  unit: DeployedUnit,
  reply: ReturnType<typeof threats>,
  remaining: number | undefined,
  en: boolean,
  contacts?: ReadonlySet<string>,
  third = false,
): ReinforcementStep | undefined {
  const hp = unit.hp - (reply.sequence?.max ?? 0);
  if (hp <= 0 || remaining === 0 || !usesModernRules(upkeep)) return;
  const start = { ...upkeep, units: upkeep.units.map((u) => (u.id === unit.id ? { ...unit, hp } : u)) };
  const updated = applyModernUpkeep(start, unit.owner);
  const serviced = updated.units.find((u) => u.id === unit.id);
  if (!serviced || !isDeployedUnit(serviced)) return;
  const dist = (p: Position) => manhattanDistance(p, unit.position);
  const spent = afterVolley(projected, reply);
  const candidates = contacts
    ? []
    : spent.units
        .filter(isDeployedUnit)
        .filter(
          (u) =>
            u.owner !== unit.owner &&
            !reply.targets.some((t) => t.id === u.id) &&
            hasUsableWeapon(spent, u, false) &&
            weaponsForUnit(u.kind, projected).some((w) => dist(u.position) <= 2 * unitStats[u.kind].movement + w.range[1]),
        )
        .sort((a, b) => dist(a.position) - dist(b.position))
        .slice(0, 3);
  let future = { ...spent, units: spent.units.map((u) => (u.id === unit.id ? serviced : u)) };
  let approaching = 0;
  for (const enemy of candidates) {
    const { view } = board.opponents(future)(enemy);
    const p = reachablePositions(view, enemy.id)
      .filter((p) => dist(p) < dist(enemy.position) && !unitAt(future, p))
      .sort((a, b) => dist(a) - dist(b))[0];
    if (!p) continue;
    approaching++;
    future = { ...future, units: future.units.map((u) => (u.id === enemy.id ? { ...u, position: p } : u)) };
  }
  const secured = remaining !== undefined && remaining <= (unitStats[unit.kind].capturePower * serviced.hp) / 100;
  const response = secured ? undefined : threats(board, future, serviced, en, contacts);
  const loss = response?.sequence?.max ?? 0;
  const left = remaining === undefined ? undefined : remaining - (unitStats[unit.kind].capturePower * serviced.hp) / 100;
  const follow = !third && response ? reinforcedReply(board, future, updated, serviced, response, left, en, contacts, true) : undefined;
  return {
    approaching,
    shots: response?.volley.length ?? 0,
    ...(follow ? { third: follow } : {}),
    repair: serviced.hp - hp,
    refilled: (serviced.fuel ?? 0) > (unit.fuel ?? unitStats[unit.kind].fuel) || (serviced.ammo ?? 0) > (unit.ammo ?? unitStats[unit.kind].ammo),
    loss,
    hp: Math.max(0, serviced.hp - loss),
  };
}
// One optional attack per scenario, using our actual magazines. Always
// reopen the vacated tile for enemy pathfinding. No hidden contacts, RNG
// or automatic allied fire. The shooter may itself take a counterattack.
function coveringShots(board: ForecastBoard, state: GameState, target: DeployedUnit, en: boolean, contacts: Set<string>) {
  const firePlans: FirePlan[] = [];
  const options: NonNullable<MoveForecast['cover']> = [];
  const shooters = state.units
    .filter(isDeployedUnit)
    .filter((u) => board.own.has(u.id) && !u.hasActed && hasUsableWeapon(state, u))
    .sort((a, b) => Number(b.id === target.id) - Number(a.id === target.id));
  for (const enemy of visibleEnemies(state, target.owner).filter(isDeployedUnit)) {
    if (!contacts.has(enemy.id)) continue;
    firePlans.push(...focusFire(state, shooters, enemy));
    for (const shooter of shooters) {
      const shot = forecastCombat(state, shooter, enemy);
      if (!shot.ok || shot.value.outgoing.min < enemy.hp) continue;
      const counter = Math.min(shooter.hp, shot.value.incoming.max);
      if (counter >= shooter.hp) continue;
      const ownShot = shooter.id === target.id;
      const { ammo, secondaryAmmo } = consumeWeaponAmmo(shooter, shot.value.attackWeapon);
      const survivor = {
        ...shooter,
        ammo,
        secondaryAmmo,
        hp: shooter.hp - counter,
        ...(usesModernRules(state) ? { experience: experienceAfterCombat(shooter, shot.value.outgoing.min, true) } : {}),
      };
      const projected = { ...state, units: state.units.filter((u) => u.id !== enemy.id).map((u) => (u.id === shooter.id ? survivor : u)) };
      const follow = threats(board, projected, ownShot ? survivor : target, en);
      options.push({ shooter: shooter.position, enemy: enemy.position, ownShot, counter, remaining: follow.enemies.length, loss: follow.sequence });
      break;
    }
  }
  return { cover: options, firePlans };
}

// Only an unseen collision can trigger a reaction. Model a hypothetical tank,
// never the actual unit or its reserved weapon. A collision stops the move.
function routeExposure(board: ForecastBoard, unit: DeployedUnit, destination: Position) {
  const { state } = board;
  if (!tacticalEnabled(state, 'ambush')) return;
  const seen = board.visible ?? new Set(visiblePositions(state, unit.owner).map(positionKey));
  const route = pathFromMovementCosts(state, unit, destination, movementCosts(state, unit.id), board.compare);
  if (!route) return;
  let blind = 0,
    example = 0;
  for (const [i, position] of route.entries()) {
    if (!i || seen.has(positionKey(position))) continue;
    blind++;
    if (!Number.isFinite(unitMovementCost(state, position, 'tank'))) continue;
    const attacker: DeployedUnit = { kind: 'tank', owner: unit.owner === 'red' ? 'blue' : 'red', position, id: 'preview-contact', hp: 100, hasActed: false, hasMoved: false };
    const shot = forecastCombat(state, attacker, { ...unit, position: route[i - 1]! }, undefined, true);
    if (shot.ok) example = Math.max(example, Math.min(unit.hp, shot.value.outgoing.max));
  }
  return blind ? { blind, example: example || undefined } : undefined;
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
  let current: Pick<MoveForecast, 'current' | 'currentDamage' | 'currentSequence' | 'currentBlocked'> | undefined;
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
      const moved = moveUnit(state, unitId, destination, board.compare);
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
      current = { current: here.enemies.length, currentBlocked: here.blocked, currentSequence: here.sequence, currentDamage: strongestLoss(here.enemies) };
    }
    const { enemies, sequence, blocked, targets } = threats(board, after, target, en);
    const forecast = {
      ...current,
      enemies,
      sequence,
      blocked,
      ...(!transport && enemies.length ? coveringShots(board, after, target, en, new Set(targets.map((u) => u.id))) : {}),
      routeRisk: transport ? undefined : routeExposure(board, selected, destination),
      damage: strongestLoss(enemies),
      actions,
      ...(transport ? { aboard: true } : {}),
    };
    if (!transport && targets.length) {
      const plans = new Map<number, TeamFirePlan[]>();
      simulations.set(forecast, (index) => {
        const enemy = targets[index];
        if (!enemy) return [];
        if (!plans.has(index))
          plans.set(
            index,
            teamFire(after, own, enemy, board.compare, (projected, unit, remaining) => {
              // Keep the original contact list. Project repeated pressure, not hidden orders.
              const reply = threats(board, projected, unit, en);
              const loss = reply.sequence?.max ?? 0;
              const turns: { hp: number; remaining?: number }[] = [];
              let hp = unit.hp;
              let pressure = projected;
              const contacts = new Set(reply.targets.map((t) => t.id));
              for (let turn = 0; turn < 3; turn++) {
                if (turn && remaining !== undefined) remaining = Math.max(0, remaining - (unitStats[unit.kind].capturePower * hp) / 100);
                if (remaining !== 0) {
                  const wave = turn === 0 ? reply : threats(board, pressure, { ...unit, hp }, en, contacts);
                  hp = Math.max(0, hp - (wave.sequence?.max ?? 0));
                  if (hp && turn < 2) pressure = afterVolley(pressure, wave);
                }
                turns.push({ hp, remaining });
                if (!hp || remaining === 0) break;
              }
              const upkeep = board.upkeep ? { ...projected, board: board.upkeep.board, units: projected.units.filter((u) => own.has(u.id)) } : projected;
              return {
                noReinforcements: reinforcedReply(board, projected, upkeep, unit, reply, turns[0]?.remaining, en, contacts),
                nextTurn: reinforcedReply(board, projected, upkeep, unit, reply, turns[0]?.remaining, en),
                threats: reply.enemies.length,
                loss,
                supply: canRefill(upkeep, unit),
                turns,
                captureTurns: remaining === 0 ? turns.length : undefined,
              };
            }),
          );
        return plans.get(index)!;
      });
    }
    cache.set(key, forecast);
    return forecast;
  };
}
