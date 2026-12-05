import { bridgeBanks } from '../game/bridges';
import { forecastCombat } from '../game/combat';
import type { FourArmyObservation, FourArmyUnit } from '../game/fourArmyEngine';
import { isGroundUnit } from '../game/logistics';
import { alliedArmies, isExpandedBattle, smallBattlePositionRank } from '../game/smallBattle';
import { manhattanDistance, positionKey, samePosition, terrainAt, unitMovementCost } from '../game/terrain';
import type { DeployedUnit, GameState, Position, Unit } from '../game/types';
import { unitCategory, unitStats } from '../game/units';
import { weaponAmmo, weaponsForUnit } from '../game/weapons';
import { crossingDistances } from './crossing';

const claimRadius = 8;
const neighbours = ({ x, y }: Position): Position[] => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];
const troopTransport = (unit: FourArmyUnit) => unit.kind === 'landingShip' || unit.kind === 'transportHelicopter';

/** A bridge, a one-tile land passage, or a port being approached by a loaded ally. */
export function fourArmyChokePoint(view: GameState, position: Position, navalApproach: boolean): boolean {
  if (navalApproach && terrainAt(view.board, position)?.kind === 'port') return true;
  if (view.bridges?.some((bridge) => samePosition(bridge.position, position) || bridgeBanks(view.board, bridge.position).some((bank) => samePosition(bank, position)))) return true;
  if (!Number.isFinite(unitMovementCost(view, position, 'tank'))) return false;
  const [west, east, north, south] = neighbours(position).map((p) => Number.isFinite(unitMovementCost(view, p, 'tank')));
  return !!((west && east && !north && !south) || (north && south && !west && !east));
}

interface Claim {
  army: FourArmyUnit['owner'];
  position: Position;
  cost: number;
  eta: number;
  priority: number;
}

/** Infer roles from public terrain and deployed allied units. Routes ignore hidden occupancy. */
export function fourArmyAlliancePlan(o: FourArmyObservation, view: GameState, properties: readonly Position[], enemies: readonly DeployedUnit[]) {
  if (!isExpandedBattle(o.match) || o.match.allianceRules === undefined) return;
  const allies = o.alive.filter((army) => army !== o.viewer && alliedArmies(o.match, o.viewer, army));
  if (!allies.length) return;
  const friendly = o.units.filter((unit) => unit.owner === o.viewer || allies.includes(unit.owner)),
    alliedUnits = friendly.filter((unit): unit is FourArmyUnit & { position: Position } => unit.owner !== o.viewer && unit.position !== undefined),
    convoys = alliedUnits.filter((unit) => troopTransport(unit) && friendly.some((cargo) => cargo.embarkedIn === unit.id)),
    unitsById = new Map(view.units.map((unit) => [unit.id, unit]));
  const choices = new Map<string, Claim[]>();
  const claims = new Map<string, Claim>();
  const compare = (a: Claim, b: Claim) => a.priority - b.priority || a.eta - b.eta || a.cost - b.cost;
  for (const unit of friendly) {
    if (!unit.position || unit.hp < 45 || !unitStats[unit.kind].capturePower) continue;
    const origin = unit.position;
    const rank = (p: Position) => smallBattlePositionRank(view.board, o.capitals[unit.owner], p, o.alive.length === 3);
    const nearby = properties
      .filter((p) => manhattanDistance(origin, p) <= claimRadius)
      .sort((a, b) => manhattanDistance(origin, a) - manhattanDistance(origin, b) || rank(a) - rank(b))
      .slice(0, 4);
    const options = nearby.flatMap((position): Claim[] => {
      const cost = crossingDistances(view, unit.kind, [position], claimRadius).get(positionKey(origin));
      if (cost === undefined || cost > (unit.fuel ?? unitStats[unit.kind].fuel)) return [];
      const priority = cost === 0 ? 0 : terrainAt(view.board, position)?.kind === 'capital' && cost <= 5 ? 1 : 2;
      return [{ army: unit.owner, position, cost, eta: cost / unitStats[unit.kind].movement, priority }];
    });
    options.sort((a, b) => compare(a, b) || rank(a.position) - rank(b.position));
    const first = options[0];
    if (!first) continue;
    choices.set(unit.id, options);
    const key = positionKey(first.position),
      previous = claims.get(key);
    if (!previous || compare(first, previous) < 0 || (compare(first, previous) === 0 && o.round.order.indexOf(first.army) < o.round.order.indexOf(previous.army)))
      claims.set(key, first);
  }

  const hazards = new Map<string, number>();
  for (const enemy of enemies) {
    const ready = { ...enemy, hasMoved: false };
    const towardHome = (army: FourArmyUnit['owner']) =>
      isGroundUnit(enemy.kind) &&
      (unitStats[enemy.kind].capturePower > 0 || weaponsForUnit(enemy.kind, view).some((_, slot) => weaponAmmo(enemy, slot as 0 | 1) > 0)) &&
      manhattanDistance(enemy.position, o.capitals[army]) <= 3;
    const threatensConvoy = convoys.some((convoy) => {
      if (manhattanDistance(enemy.position, convoy.position) > 6) return false;
      const forecast = forecastCombat(view, ready, unitsById.get(convoy.id)!);
      return forecast.ok && forecast.value.damageToDefender > 0;
    });
    const guardsCapital = [...claims.values()].some(
      (claim) => claim.army !== o.viewer && claim.cost <= 5 && terrainAt(view.board, claim.position)?.kind === 'capital' && manhattanDistance(enemy.position, claim.position) <= 2,
    );
    if (towardHome(o.viewer)) hazards.set(enemy.id, 850);
    else if (allies.some(towardHome)) hazards.set(enemy.id, 430);
    else if (threatensConvoy || guardsCapital) hazards.set(enemy.id, 320);
  }

  const occupiedLane = (u: Unit, p: Position): boolean =>
    unitCategory[u.kind] !== 'air' &&
    ((alliedUnits.some((ally) => isGroundUnit(ally.kind) && manhattanDistance(ally.position, p) <= 2) && fourArmyChokePoint(view, p, false)) ||
      (terrainAt(view.board, p)?.kind === 'port' && convoys.some((convoy) => manhattanDistance(convoy.position, p) <= 3)));

  return {
    friends: alliedUnits.map((unit) => unitsById.get(unit.id)!),
    attackBonus: (target: Unit) => hazards.get(target.id) ?? 0,
    captureTargets(u: Unit, targets: readonly Position[]): Position[] | undefined {
      const options = choices.get(u.id);
      const first = options?.find(({ position }) => targets.some((target) => samePosition(position, target)));
      const owner = first && claims.get(positionKey(first.position))?.army;
      if (!first || !owner || owner === o.viewer) return;
      const alternative = options?.find(({ position }) => {
        const claim = claims.get(positionKey(position));
        return !samePosition(position, first.position) && (claim === undefined || claim.army === o.viewer);
      });
      if (alternative) return [alternative.position];
      // A nearby ally takes the objective; stage on a free flank while it is still in reach.
      const flank = neighbours(first.position).filter(
        (p) => Number.isFinite(unitMovementCost(view, p, u.kind)) && !claims.has(positionKey(p)) && !view.units.some((unit) => unit.position && samePosition(unit.position, p)),
      );
      return flank.length ? flank : undefined;
    },
    occupiedLane,
    blocksCapture(p: Position): boolean {
      const claim = claims.get(positionKey(p));
      return claim !== undefined && claim.army !== o.viewer;
    },
    supportMove(u: Unit, origin: Position, destination: Position): number {
      let value = 0;
      for (const enemy of enemies) {
        const bonus = hazards.get(enemy.id);
        if (!bonus) continue;
        const before = manhattanDistance(origin, enemy.position),
          after = manhattanDistance(destination, enemy.position);
        if (before > 7 || after >= before) continue;
        const canFight = weaponsForUnit(u.kind, view).some((weapon, slot) => weapon.effectiveness[unitCategory[enemy.kind]] > 0 && weaponAmmo(u, slot as 0 | 1) > 0);
        if (canFight) value = Math.max(value, Math.min(3, before - after) * (bonus / 12));
      }
      return value;
    },
  };
}
