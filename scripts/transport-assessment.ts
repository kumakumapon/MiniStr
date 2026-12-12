import type { FourArmyMap, FourArmyUnit } from '../src/game/fourArmyEngine';
import { unitStats } from '../src/game/units';
import { weaponsForUnit } from '../src/game/weapons';

export type TransportFixture = 'airlift' | 'deck' | 'deck-ready' | 'convoy';

/** Mirrored openings on the two-player strait. No CPU orders are scripted. */
export function prepareTransportFixture(map: FourArmyMap, fixture: TransportFixture) {
  for (const owner of ['army1', 'army2'] as const) {
    const north = owner === 'army1';
    const ship = map.units.find((unit) => unit.owner === owner && unit.kind === 'landingShip')!;
    const port = ship.position!;
    const makeUnit = (kind: FourArmyUnit['kind'], id: string, position?: FourArmyUnit['position']): FourArmyUnit => {
      const { fuel, ammo } = unitStats[kind];
      const secondary = weaponsForUnit(kind, { ruleVersion: 15 })[1];
      return { owner, kind, id, hp: 100, fuel, ammo, ...(position ? { position } : {}), ...(secondary ? { secondaryAmmo: secondary.ammo } : {}), hasMoved: false, hasActed: false };
    };
    if (fixture === 'airlift') {
      const x = north ? 3 : 13;
      map.units.push(makeUnit('transportHelicopter', 'lift-' + owner, { x, y: north ? 4 : 10 }), makeUnit('infantry', 'foot-' + owner, { x, y: north ? 5 : 9 }));
    } else if (fixture === 'deck' || fixture === 'deck-ready') {
      const cargo = map.units.find((unit) => unit.embarkedIn === ship.id)!;
      Object.assign(ship, makeUnit('carrier', ship.id, port));
      Object.assign(cargo, makeUnit('fighter', cargo.id), { hp: fixture === 'deck' ? 65 : 100 });
    } else {
      // One more row puts each escort in the shipping lane, just outside its port.
      const zone = map.setup!.startZones[owner];
      zone.height++;
      if (!north) zone.y--;
      map.units.push(makeUnit('destroyer', 'escort-' + owner, { x: port.x, y: 7 }));
    }
  }
}

// Use only shared fields so classic and multiplayer trials count the same events.
type TransportUnit = Pick<FourArmyUnit, 'id' | 'kind' | 'position' | 'embarkedIn' | 'hp'>;
export function transportEvents() {
  const counts = { fullLifts: 0, airlanded: 0, returned: 0, repairs: 0, repairedHp: 0, launched: 0, relaunched: 0, exposed: 0, damaged: 0, damageHp: 0 };
  const repaired = new Set<string>();
  // Include the first player's upkeep, which runs during state creation.
  function compare(before: ReadonlyMap<string, TransportUnit>, next: { units: readonly TransportUnit[] }) {
    for (const old of before.values()) {
      if (old.position && old.hp < 100) {
        const ship = next.units.find((u) => u.id === old.id)?.embarkedIn;
        if (ship && before.get(ship)?.kind === 'carrier') counts.returned++;
      }
      if (!old.embarkedIn && old.kind !== 'transportHelicopter') continue;
      if (old.kind === 'transportHelicopter') {
        if (next.units.filter((u) => u.embarkedIn === old.id).length === 2 && [...before.values()].filter((u) => u.embarkedIn === old.id).length < 2) counts.fullLifts++;
      }
      if (!old.embarkedIn) continue;
      const carrier = before.get(old.embarkedIn)!;
      const current = next.units.find((u) => u.id === old.id);
      const parent = next.units.find((u) => u.id === carrier.id);
      if (current?.position && carrier.kind === 'transportHelicopter') counts.airlanded++;
      if (carrier.kind === 'carrier' && current) {
        if (current.position) {
          counts.launched++;
          if (repaired.delete(current.id)) counts.relaunched++;
        }
        if (current.embarkedIn && current.hp > old.hp) {
          repaired.add(current.id);
          counts.repairs++;
          counts.repairedHp += current.hp - old.hp;
        }
      }
      // A lost transport takes its cargo with it even without the damage trial.
      if (parent && parent.hp < carrier.hp) {
        counts.exposed++;
        const loss = old.hp - (current?.hp ?? 0);
        if (loss > 0) {
          counts.damaged++;
          counts.damageHp += loss;
        }
      }
    }
  }
  return { compare, counts };
}
