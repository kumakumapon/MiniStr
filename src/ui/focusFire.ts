import { forecastCombat, type CombatForecast } from '../game/combat';
import type { GameState, DeployedUnit, Position } from '../game/types';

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
function evaluate(state: GameState, enemy: DeployedUnit, first: Attack, second?: Attack): FirePlan {
  const { outgoing, damageToDefender, incoming } = first.forecast;
  let chance = knockoutChance(damageToDefender, enemy.hp);
  let counter = 0;
  if (second) {
    for (let damage = outgoing.min; damage <= Math.min(outgoing.max, enemy.hp - 1); damage++) {
      const probability = knockoutChance(damageToDefender, damage) - knockoutChance(damageToDefender, damage + 1);
      if (probability <= 0) continue;
      const defender = { ...enemy, hp: enemy.hp - damage };
      const follow = forecastCombat(state, second.unit, defender);
      if (!follow.ok) continue;
      chance += probability * knockoutChance(follow.value.damageToDefender, defender.hp);
      counter = Math.max(counter, Math.min(second.unit.hp, follow.value.incoming.max));
    }
  }
  return {
    enemy: enemy.position,
    order: second ? [first.unit.position, second.unit.position] : [first.unit.position],
    chance: Math.min(1, chance),
    counter: counter + Math.min(first.unit.hp, incoming.max),
  };
}
export function focusFire(state: GameState, shooters: DeployedUnit[], enemy: DeployedUnit): FirePlan[] {
  const attacks: Attack[] = [];
  for (const unit of shooters) {
    const shot = forecastCombat(state, unit, enemy);
    if (shot.ok && shot.value.outgoing.max > 0) attacks.push({ unit, forecast: shot.value });
  }
  attacks.sort((a, b) => b.forecast.damageToDefender - a.forecast.damageToDefender || a.forecast.incoming.max - b.forecast.incoming.max);
  const [a, b] = attacks;
  if (!a) return [];
  if (!b || a.forecast.outgoing.min >= enemy.hp) return [evaluate(state, enemy, a)];
  return [evaluate(state, enemy, a, b), evaluate(state, enemy, b, a)].sort((a, b) => b.chance - a.chance || a.counter - b.counter);
}
