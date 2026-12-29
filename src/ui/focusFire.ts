import { forecastCombat, type CombatForecast } from '../game/combat';
import { captureProperty, moveUnit, movementCosts } from '../game/commands';
import { visibleEnemies } from '../game/fog';
import { manhattanDistance, samePosition } from '../game/terrain';
import { isDeployedUnit, type GameState, type DeployedUnit, type Position } from '../game/types';
import { unitStats } from '../game/units';
import { hasUsableWeapon, weaponsForUnit } from '../game/weapons';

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

// Merge branches with equal HP before the next shot. Zero HP is terminal.
// Keep ranks and enemy ammunition at their observed projection throughout.
function evaluate(state: GameState, enemy: DeployedUnit, attacks: Attack[]): FirePlan {
  let survivors = new Map([[enemy.hp, 1]]);
  let chance = 0,
    counter = 0;
  const order: Position[] = [];
  for (const { unit, forecast } of attacks) {
    if (!survivors.size) break;
    order.push(unit.position);
    const last = order.length === attacks.length;
    const next = new Map<number, number>();
    let maximum = 0;
    let lethal = true;
    for (const [hp, weight] of survivors) {
      const result = hp === enemy.hp ? { ok: true as const, value: forecast } : forecastCombat(state, unit, { ...enemy, hp });
      if (!result.ok) {
        lethal = false;
        continue;
      }
      if (result.value.outgoing.min < hp) lethal = false;
      const { outgoing, damageToDefender, incoming } = result.value;
      maximum = Math.max(maximum, incoming.max);
      chance += weight * knockoutChance(damageToDefender, hp);
      if (last) continue;
      for (let damage = outgoing.min; damage <= Math.min(outgoing.max, hp - 1); damage++) {
        const probability = knockoutChance(damageToDefender, damage) - knockoutChance(damageToDefender, damage + 1);
        if (probability > 0) next.set(hp - damage, (next.get(hp - damage) ?? 0) + weight * probability);
      }
    }
    counter += Math.min(unit.hp, maximum);
    // Exact certainty should not display as >99.9% due to accumulation error.
    if (lethal) {
      chance = 1;
      break;
    }
    survivors = next;
  }
  return { enemy: enemy.position, order, chance: Math.min(1, chance), counter };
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

export interface TeamFirePlan extends FirePlan {
  origins: Position[];
  advance?: { from: Position; capture: boolean };
}
type ComparePath = Parameters<typeof moveUnit>[3];
type Approach = Attack & { state: GameState; from: Position };

// Prefer an existing firing position. Otherwise take the cheapest legal
// approach, respecting other units' final positions, terrain, fuel and ZOC.
function approach(state: GameState, unit: DeployedUnit, enemy: DeployedUnit, compare: ComparePath): Approach | undefined {
  const shot = forecastCombat(state, unit, enemy);
  if (shot.ok && shot.value.outgoing.max > 0) return { unit, from: unit.position, forecast: shot.value, state };
  if (unit.hasMoved || !hasUsableWeapon(state, unit, true)) return;
  const direct = weaponsForUnit(unit.kind, state).filter((w) => !w.indirect);
  const distance = manhattanDistance(unit.position, enemy.position);
  if (!direct.some((w) => w.range[1] + unitStats[unit.kind].movement >= distance)) return;
  for (const [key, cost] of [...movementCosts(state, unit.id)].sort((a, b) => a[1] - b[1])) {
    if (!cost) continue;
    const [x, y] = key.split(',').map(Number);
    const to = { x: x!, y: y! };
    const range = manhattanDistance(to, enemy.position);
    if (!direct.some((w) => w.range[0] <= range && w.range[1] >= range)) continue;
    const moved = moveUnit(state, unit.id, to, compare);
    if (!moved.ok) continue;
    const arrived = moved.value.units.find((u) => u.id === unit.id);
    if (!arrived || !isDeployedUnit(arrived) || arrived.hasActed || !samePosition(to, arrived.position)) continue;
    const attack = forecastCombat(moved.value, arrived, enemy);
    if (attack.ok && attack.value.outgoing.max > 0 && visibleEnemies(moved.value, unit.owner).some((u) => u.id === enemy.id))
      return { unit: arrived, from: unit.position, forecast: attack.value, state: moved.value };
  }
}

function advanceAfter(state: GameState, own: ReadonlySet<string>, enemy: DeployedUnit, shots: Attack[], compare: ComparePath) {
  const cleared = { ...state, units: state.units.filter((u) => u.id !== enemy.id && u.embarkedIn !== enemy.id) };
  let candidate: TeamFirePlan['advance'];
  for (const unit of cleared.units) {
    if (!own.has(unit.id) || !isDeployedUnit(unit) || unit.hasActed || unit.hasMoved || shots.some((s) => s.unit.id === unit.id)) continue;
    if (manhattanDistance(unit.position, enemy.position) > unitStats[unit.kind].movement) continue;
    const moved = moveUnit(cleared, unit.id, enemy.position, compare);
    if (!moved.ok || !moved.value.units.some((u) => u.id === unit.id && isDeployedUnit(u) && samePosition(u.position, enemy.position))) continue;
    if (captureProperty(moved.value, unit.id).ok) return { from: unit.position, capture: true };
    candidate ??= { from: unit.position, capture: false };
  }
  return candidate;
}

// Called only for the selected threat on an observed projection. Enumerate
// at most six orders and recompute approaches after each projected move.
export function teamFire(state: GameState, own: ReadonlySet<string>, enemy: DeployedUnit, compare?: ComparePath): TeamFirePlan[] {
  if (!visibleEnemies(state, state.activePlayer).some((u) => u.id === enemy.id)) return [];
  const candidates: Approach[] = [];
  for (const unit of state.units) {
    if (!isDeployedUnit(unit) || !own.has(unit.id) || unit.owner !== state.activePlayer || unit.hasActed || !hasUsableWeapon(state, unit)) continue;
    const step = approach(state, unit, enemy, compare);
    if (step) candidates.push(step);
  }
  const plans: TeamFirePlan[] = [];
  function explore(board: GameState, remaining: Approach[], steps: Approach[], hp: number) {
    let extended = false;
    for (const candidate of remaining) {
      if (hp <= 0) break;
      const original = state.units.find((u) => u.id === candidate.unit.id);
      if (!original || !isDeployedUnit(original)) continue;
      const step = board === state ? candidate : approach(board, original, enemy, compare);
      if (!step) continue;
      extended = true;
      explore(
        step.state,
        remaining.filter((s) => s !== candidate),
        [...steps, step],
        hp - step.forecast.outgoing.min,
      );
    }
    if (extended || !steps.length) return;
    const plan = evaluate(board, enemy, steps);
    const used = steps.slice(0, plan.order.length);
    const advance = plan.chance > 0 ? advanceAfter(used[used.length - 1]!.state, own, enemy, used, compare) : undefined;
    plans.push({ ...plan, origins: used.map((s) => s.from), advance });
  }
  explore(state, candidates.sort(strongest).slice(0, 3), [], enemy.hp);
  return plans.sort(safest);
}
