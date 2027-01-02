import { damageRange, forecastCombat, type CombatForecast } from '../game/combat';
import { captureProperty, moveUnit, movementCosts, propertyCaptureProgress } from '../game/commands';
import { experienceAfterCombat } from '../game/experience';
import { visibleEnemies } from '../game/fog';
import { revealContact } from '../game/tactics';
import { manhattanDistance, samePosition } from '../game/terrain';
import { isDeployedUnit, usesModernRules, type GameState, type DeployedUnit, type Position } from '../game/types';
import { unitStats } from '../game/units';
import { consumeWeaponAmmo, hasUsableWeapon, weaponsForUnit } from '../game/weapons';

export interface FirePlan {
  enemy: Position;
  order: Position[];
  chance: number;
  counter: number;
}

// Integrate the rounded ±10% roll used by applyDamageVariance, without
// consulting the game's private RNG. Rolls are modelled as independent.
export function knockoutChance(base: number, hp: number) {
  if (hp <= 0) return 1;
  if (!base) return 0;
  return Math.max(0, Math.min(1, (11 * base - 10 * hp + 5) / (2 * base)));
}
type Attack = { unit: DeployedUnit; forecast: CombatForecast };
type Survivor = { defender: DeployedUnit; weight: number; loss: number };
type Volley = { survivors: Survivor[]; chance: number; counter: number };
const initial = (defender: DeployedUnit): Volley => ({ survivors: [{ defender, weight: 1, loss: 0 }], chance: 0, counter: 0 });

// A surviving defender spends the selected magazine. In sequential combat the
// reply scales with post-roll HP. Simultaneous fire uses the starting HP.
function reply(state: GameState, defender: DeployedUnit, unit: DeployedUnit, shot: CombatForecast) {
  const slot = shot.counterWeapon;
  if (slot === undefined) return { defender, base: 0 };
  const counter = shot.simultaneous ? undefined : forecastCombat(state, { ...defender, hasMoved: false }, unit, slot);
  if (counter && !counter.ok) return { defender, base: 0 };
  const { ammo, secondaryAmmo } = consumeWeaponAmmo(defender, slot);
  return {
    defender: { ...defender, ammo, secondaryAmmo },
    base: counter ? counter.value.damageToDefender : shot.damageToAttacker,
  };
}

// Only the defender can fire again. Merge rolls with the same remaining HP,
// experience and ammunition. Carry the worst attainable total loss for each
// branch separately so a fatal counter cannot also earn a nonfatal promotion.
function fire(state: GameState, volley: Volley, { unit }: Attack, last: boolean): Volley {
  const next = new Map<string, Survivor>();
  let { chance, counter } = volley;
  let certain = true;
  for (const { defender, weight, loss } of volley.survivors) {
    const result = forecastCombat(state, unit, defender);
    if (!result.ok) {
      certain = false;
      continue;
    }
    const shot = result.value;
    const { outgoing, damageToDefender, incoming } = shot;
    counter = Math.max(counter, loss + Math.min(unit.hp, incoming.max));
    if (outgoing.min >= defender.hp) {
      chance += weight;
      continue;
    }
    certain = false;
    chance += weight * knockoutChance(damageToDefender, defender.hp);
    if (last) continue;
    for (let damage = outgoing.min; damage <= Math.min(outgoing.max, defender.hp - 1); damage++) {
      const probability = weight * (knockoutChance(damageToDefender, damage) - knockoutChance(damageToDefender, damage + 1));
      if (!probability) continue;
      const { defender: survivor, base } = reply(state, { ...defender, hp: defender.hp - damage }, unit, shot);
      const fatal = knockoutChance(base, unit.hp);
      const save = (destroyed: boolean, chance: number, received: number) => {
        if (!chance) return;
        const experience = usesModernRules(state) ? experienceAfterCombat(survivor, base, destroyed) : survivor.experience;
        const key = [survivor.hp, experience, survivor.ammo, survivor.secondaryAmmo].join('/');
        const existing = next.get(key);
        if (existing) {
          existing.weight += probability * chance;
          existing.loss = Math.max(existing.loss, loss + received);
        } else next.set(key, { defender: { ...survivor, experience }, weight: probability * chance, loss: loss + received });
      };
      save(false, 1 - fatal, Math.min(unit.hp - 1, damageRange(base).max));
      save(true, fatal, unit.hp);
    }
  }
  return { survivors: [...next.values()], chance: certain ? 1 : Math.min(1, chance), counter };
}

function evaluate(state: GameState, enemy: DeployedUnit, attacks: Attack[]): FirePlan {
  let volley = initial(enemy);
  const order: Position[] = [];
  for (const shot of attacks) {
    order.push(shot.unit.position);
    volley = fire(state, volley, shot, order.length === attacks.length);
    if (!volley.survivors.length) break;
  }
  return { enemy: enemy.position, order, chance: volley.chance, counter: volley.counter };
}
const strongest = (a: Attack, b: Attack) => b.forecast.damageToDefender - a.forecast.damageToDefender || a.forecast.incoming.max - b.forecast.incoming.max;
const safest = (a: FirePlan, b: FirePlan) => Math.round((b.chance - a.chance) * 1e9) || a.counter - b.counter || a.order.length - b.order.length;

export function focusFire(state: GameState, shooters: DeployedUnit[], enemy: DeployedUnit): FirePlan[] {
  const attacks: Attack[] = [];
  for (const unit of shooters) {
    const shot = forecastCombat(state, unit, enemy);
    if (shot.ok && shot.value.outgoing.max > 0) attacks.push({ unit, forecast: shot.value });
  }
  const [a, b] = attacks.sort(strongest);
  if (!a) return [];
  if (!b || a.forecast.outgoing.min >= enemy.hp) return [evaluate(state, enemy, [a])];
  return [evaluate(state, enemy, [a, b]), evaluate(state, enemy, [b, a])].sort(safest);
}

export interface ReinforcementStep {
  approaching: number;
  shots: number;
  repair: number;
  refilled: boolean;
  loss: number;
  hp: number;
  third?: ReinforcementStep;
}
interface FollowUp {
  threats: number;
  loss: number;
  supply: boolean;
  turns: { hp: number; remaining?: number }[];
  nextTurn?: ReinforcementStep;
  noReinforcements?: ReinforcementStep;
  captureTurns?: number;
}
type Assess = (state: GameState, unit: DeployedUnit, remaining?: number) => FollowUp;
export interface TeamFirePlan extends FirePlan {
  origins: Position[];
  cost: number;
  advances: { from: Position; cost: number; remaining?: number; outlook?: FollowUp }[];
}
type ComparePath = Parameters<typeof moveUnit>[3];
type Approach = Attack & { state: GameState; from: Position; cost: number };

// Bound the search to three legal firing tiles per shooter and prefix. Keep
// alternatives even if a shot from the current tile is already possible.
function approaches(state: GameState, unit: DeployedUnit, enemy: DeployedUnit, compare: ComparePath): Approach[] {
  const options: Approach[] = [];
  const shot = forecastCombat(state, unit, enemy);
  if (shot.ok && shot.value.outgoing.max > 0) options.push({ unit, from: unit.position, forecast: shot.value, state, cost: 0 });
  if (unit.hasMoved || !hasUsableWeapon(state, unit, true)) return options;
  const direct = weaponsForUnit(unit.kind, state).filter((w) => !w.indirect);
  const distance = manhattanDistance(unit.position, enemy.position);
  if (!direct.some((w) => w.range[1] + unitStats[unit.kind].movement >= distance)) return options;
  // Rank prospective tiles before invoking the more expensive path and
  // sight checks. Only verified moves ever enter the search tree.
  for (const [key, cost] of movementCosts(state, unit.id)) {
    if (!cost) continue;
    const [x, y] = key.split(',').map(Number);
    const to = { x: x!, y: y! };
    const range = manhattanDistance(to, enemy.position);
    if (!direct.some((w) => w.range[0] <= range && w.range[1] >= range)) continue;
    const surface = unit.submerged && state.board.terrain[to.y]![to.x]!.kind === 'port';
    const projected = { ...unit, position: to, hasMoved: true, ...(surface ? { submerged: false } : {}) };
    const trial = forecastCombat(state, projected, enemy);
    if (trial.ok && trial.value.outgoing.max > 0) options.push({ unit: projected, from: unit.position, forecast: trial.value, state, cost });
  }
  const verified: Approach[] = [];
  for (const option of options.sort((a, b) => strongest(a, b) || a.cost - b.cost)) {
    if (verified.length === 3) break;
    if (!option.cost) {
      verified.push(option);
      continue;
    }
    const to = option.unit.position;
    const moved = moveUnit(state, unit.id, to, compare);
    if (!moved.ok) continue;
    const arrived = moved.value.units.find((u) => u.id === unit.id);
    if (!arrived || !isDeployedUnit(arrived) || arrived.hasActed || !samePosition(to, arrived.position)) continue;
    const attack = forecastCombat(moved.value, arrived, enemy);
    if (attack.ok && attack.value.outgoing.max > 0 && visibleEnemies(moved.value, unit.owner).some((u) => u.id === enemy.id))
      verified.push({ ...option, unit: arrived, forecast: attack.value, state: moved.value });
  }
  return verified;
}

function advanceAfter(state: GameState, own: ReadonlySet<string>, enemy: DeployedUnit, shots: Attack[], compare: ComparePath, assess?: Assess) {
  const cleared = { ...state, units: state.units.filter((u) => u.id !== enemy.id && u.embarkedIn !== enemy.id) };
  const options: TeamFirePlan['advances'] = [];
  for (const unit of cleared.units) {
    if (!own.has(unit.id) || !isDeployedUnit(unit) || unit.hasActed || unit.hasMoved || shots.some((s) => s.unit.id === unit.id)) continue;
    if (manhattanDistance(unit.position, enemy.position) > unitStats[unit.kind].movement) continue;
    const moved = moveUnit(cleared, unit.id, enemy.position, compare);
    if (!moved.ok) continue;
    const arrived = moved.value.units.find((u) => u.id === unit.id);
    if (!arrived || !isDeployedUnit(arrived) || !samePosition(arrived.position, enemy.position)) continue;
    const cost = movementCosts(cleared, unit.id).get(enemy.position.x + ',' + enemy.position.y);
    if (cost === undefined) continue;
    // A destroyed unit releases any partial capture at this property.
    const remaining = captureProperty(moved.value, unit.id).ok ? Math.max(0, propertyCaptureProgress({}, unit).remaining) : undefined;

    options.push({ from: unit.position, cost, remaining, ...(assess ? { outlook: assess(moved.value, arrived, remaining) } : {}) });
  }
  return options.sort((a, b) => (a.remaining ?? Infinity) - (b.remaining ?? Infinity) || a.cost - b.cost).slice(0, 3);
}

// Compare at most 6 orders × 3³ firing-tile choices on demand. The shared
// prefixes reuse the same roll distribution and projected movement.
export function teamFire(state: GameState, own: ReadonlySet<string>, enemy: DeployedUnit, compare?: ComparePath, assess?: Assess): TeamFirePlan[] {
  if (!visibleEnemies(state, state.activePlayer).some((u) => u.id === enemy.id)) return [];
  const candidates: { unit: DeployedUnit; options: Approach[] }[] = [];
  for (const unit of state.units) {
    if (!isDeployedUnit(unit) || !own.has(unit.id) || unit.owner !== state.activePlayer || unit.hasActed || !hasUsableWeapon(state, unit)) continue;
    const options = approaches(state, unit, enemy, compare);
    if (options.length) candidates.push({ unit, options });
  }
  const best = new Map<string, { plan: FirePlan; steps: Approach[]; cost: number }>();
  function explore(board: GameState, remaining: typeof candidates, steps: Approach[], volley: Volley) {
    let extended = false;
    for (const candidate of remaining) {
      if (!volley.survivors.length) break;
      const choices = board === state ? candidate.options : approaches(board, candidate.unit, enemy, compare);
      for (const step of choices) {
        extended = true;
        explore(
          revealContact(step.state, state.activePlayer, enemy.id),
          remaining.filter((s) => s !== candidate),
          [...steps, step],
          fire(step.state, volley, step, remaining.length === 1),
        );
      }
    }
    if (extended || !steps.length) return;
    const key = JSON.stringify(steps.map((s) => s.unit.id));
    const plan = { enemy: enemy.position, order: steps.map((s) => s.unit.position), chance: volley.chance, counter: volley.counter };
    const cost = steps.reduce((sum, s) => sum + s.cost, 0);
    const old = best.get(key);
    if (!old || (safest(plan, old.plan) || cost - old.cost) < 0) best.set(key, { plan, steps, cost });
  }
  explore(state, candidates.sort((a, b) => strongest(a.options[0]!, b.options[0]!)).slice(0, 3), [], initial(enemy));
  // A different route may let the next shooter fire. Discard a blocked prefix
  // unless it already guarantees a KO, in which case stop at that prefix.
  const paths = [...best.values()];
  const prefix = (short: Approach[], long: Approach[]) => short.length < long.length && short.every((s, i) => s.unit.id === long[i]!.unit.id);
  return paths
    .filter(({ plan, steps }) => !paths.some((other) => (other.plan.chance === 1 && prefix(other.steps, steps)) || (plan.chance < 1 && prefix(steps, other.steps))))
    .map(({ plan, steps, cost }) => ({
      ...plan,
      cost,
      origins: steps.map((s) => s.from),
      advances: plan.chance > 0 ? advanceAfter(steps[steps.length - 1]!.state, own, enemy, steps, compare, assess) : [],
    }))
    .sort(safest);
}
