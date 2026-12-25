import { reachablePositions } from './commands';
import { visibleEnemies, observedEnemy } from './fog';
import { isDeployedUnit, type GameState, type PlayerId, type Position, type Unit, type UnitKind } from './types';
import { unitCategory, unitStats } from './units';
import { weaponsForUnit } from './weapons';

export interface ThreatPreview { movement: Set<string>; attack: Set<string> }
const key = (x: number, y: number) => `${x},${y}`;

/**
 * Freeze the viewer's contacts before projecting any movement. Never let
 * arrival vision, unseen blockers, cargo or private magazines change a hint.
 */
export function knownThreatBoard(state: GameState, viewer: PlayerId): GameState {
  const contacts = new Set(visibleEnemies(state, viewer).map(unit => unit.id));
  return { ...state, units: state.units.filter(unit => unit.owner === viewer || contacts.has(unit.id)).map(unit => unit.owner === viewer ? unit : observedEnemy(unit)) };
}

/** Current action flags belong to the previous enemy turn. */
export function enemyThreatPreview(state: GameState, unitId: string, viewer: PlayerId, targetKind?: UnitKind): ThreatPreview {
  const known = knownThreatBoard(state, viewer);
  const unit = known.units.find(candidate => candidate.id === unitId);
  if (!unit || !isDeployedUnit(unit) || unit.owner === viewer || unitStats[unit.kind].attack <= 0)
    return { movement: new Set(), attack: new Set() };

  return potentialThreat(known, unit, () => reachablePositions(known, unit.id), targetKind);
}

/** Attack geometry for an already observed unit. Callers supply only known occupancy. */
export function potentialThreat(
  state: GameState,
  unit: Unit & { position: Position },
  reachable: () => readonly Position[],
  targetKind?: UnitKind,
  submerged = false,
): ThreatPreview {
  const movement = new Set<string>();
  const attack = new Set<string>();
  const weapons = weaponsForUnit(unit.kind, state).filter(weapon => !targetKind || weapon.effectiveness[unitCategory[targetKind]] > 0);
  const destinations = weapons.some(weapon => !weapon.indirect) ? reachable() : [];
  for (const weapon of weapons) {
    // A submerged target surfaces on entering a port.
    const surfaceOnly = submerged && weapon.kind !== 'depthCharge' && weapon.kind !== 'torpedo';
    const origins = [unit.position];
    if (!weapon.indirect) for (const position of destinations) {
      movement.add(key(position.x, position.y));
      origins.push(position);
    }
    const [minimumRange, maximumRange] = weapon.range;
    for (const origin of origins) for (let y = Math.max(0, origin.y - maximumRange); y <= Math.min(state.board.height - 1, origin.y + maximumRange); y += 1) {
      for (let x = Math.max(0, origin.x - maximumRange); x <= Math.min(state.board.width - 1, origin.x + maximumRange); x += 1) {
        const distance = Math.abs(x - origin.x) + Math.abs(y - origin.y);
        if (distance >= minimumRange && distance <= maximumRange && (!surfaceOnly || state.board.terrain[y]![x]!.kind === 'port')) attack.add(key(x, y));
      }
    }
  }
  return { movement, attack };
}

/** Every mobile weapon can fire from an adjacent tile. Once the origin
 * is clear, entering the mover's new ZOC already puts it in direct range.
 * Indirect fire never uses a path. This lets one pass cover all candidates. */
export function vacateOrigin(state: GameState, movingUnitId?: string): GameState {
  return movingUnitId ? { ...state, units: state.units.filter(unit => unit.id !== movingUnitId) } : state;
}

export function visibleEnemyThreats(state: GameState, viewer: PlayerId, targetKind?: UnitKind, submerged = false, movingUnitId?: string): Set<string> {
  const danger = new Set<string>();
  const known = vacateOrigin(knownThreatBoard(state, viewer), movingUnitId);
  for (const enemy of known.units) {
    if (!isDeployedUnit(enemy) || enemy.owner === viewer) continue;
    const threat = potentialThreat(known, enemy, () => reachablePositions(known, enemy.id), targetKind, submerged);
    for (const position of threat.attack) danger.add(position);
  }
  return danger;
}
