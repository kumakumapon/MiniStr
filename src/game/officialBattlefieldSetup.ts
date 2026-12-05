import type { FourArmyMap } from './fourArmyEngine';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { COASTAL_AIR_SETUP, inFourArmyStartZone, REINFORCED_SETUP } from './fourArmySetup';
import { manhattanDistance, positionKey, terrainRules } from './terrain';
import type { Position, UnitKind } from './types';
import { unitStats } from './units';

function adjacent({ x, y }: Position): Position[] {
  return [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
}

/** Apply a recorded opening choice to a freshly built board. Legacy versions use their authored deployment. */
export function applyOfficialBattlefieldSetup(map: FourArmyMap): FourArmyMap {
  const { setup, board, units } = map;
  if (!setup || (setup.version !== REINFORCED_SETUP && setup.version !== COASTAL_AIR_SETUP)) return map;

  const tileAt = ({ x, y }: Position) => board.terrain[y]?.[x];
  const occupied = new Set(units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : [])));
  const passable = (p: Position, kind: UnitKind) => {
    const tile = tileAt(p);
    return tile !== undefined && Number.isFinite(terrainRules[tile.kind].movement[kind]);
  };
  for (const army of FOUR_ARMY_IDS.filter((id) => map.order.includes(id))) {
    const home = map.capitals[army];
    const zone = setup.startZones[army];
    const withinTerritory = (p: Position) => map.order.every((other) => other === army || manhattanDistance(p, home) < manhattanDistance(p, map.capitals[other]));
    const options = (kind: UnitKind) => {
      const queue = [home];
      const visited = new Set([positionKey(home)]);
      for (const p of queue)
        for (const next of adjacent(p)) {
          const key = positionKey(next);
          if (visited.has(key) || !withinTerritory(next) || manhattanDistance(next, home) > 4 || !passable(next, kind)) continue;
          visited.add(key);
          queue.push(next);
        }
      return queue.filter((p) => {
        const terrain = tileAt(p)?.kind;
        return (
          (terrain === 'plain' || terrain === 'forest') &&
          !occupied.has(positionKey(p)) &&
          adjacent(p).filter((next) => passable(next, kind) && !occupied.has(positionKey(next))).length >= 2
        );
      });
    };

    if (setup.version === COASTAL_AIR_SETUP) {
      const airport = options('tank').find((p) => tileAt(p)!.kind === 'plain');
      if (airport) board.terrain[airport.y]![airport.x] = { kind: 'airport', owner: army, capturePoints: 20 };
      continue;
    }

    for (const kind of ['infantry', 'recon'] as const) {
      const position = options(kind).find((p) => inFourArmyStartZone(p, zone));
      if (!position) continue;
      occupied.add(positionKey(position));
      const { fuel, ammo } = unitStats[kind];
      units.push({ id: `u${units.length + 1}`, owner: army, kind, position, hp: 100, fuel, ammo, hasMoved: false, hasActed: false });
    }
  }
  return map;
}
