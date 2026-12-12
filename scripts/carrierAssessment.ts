import type { FourArmyState, FourArmyUnit } from '../src/game/fourArmyEngine';
import { fourArmyRuleVersion } from '../src/game/fourArmyRules';
import { repairCost } from '../src/game/logistics';
import { unitCategory } from '../src/game/units';
import { transportEvents } from './transport-assessment';

function docked(s: FourArmyState, ship: FourArmyUnit) {
  const p = ship.position;
  const tile = p && s.board.terrain[p.y]?.[p.x];
  return tile?.kind === 'port' && tile.owner === ship.owner;
}

export function carrierAssessment() {
  const events = transportEvents();
  const counts = {
    built: 0,
    lost: 0,
    aircraftLost: 0,
    lostAboard: 0,
    lostBeforePort: 0,
    damagedTurns: 0,
    noFreePort: 0,
    noPort: 0,
    dockedTurns: 0,
    cargoDockedTurns: 0,
    repairGold: 0,
  };
  // Each return is tracked until the aircraft reaches a friendly port or leaves the deck.
  const inTransit = new Set<string>();
  function startTurn(state: FourArmyState) {
    const actor = state.round.order[state.round.index]!;
    for (const ship of state.units) {
      if (ship.owner !== actor || ship.kind !== 'carrier') continue;
      const damaged = state.units.some((u) => u.embarkedIn === ship.id && u.hp < 100);
      if (docked(state, ship)) {
        counts.dockedTurns++;
        if (damaged) counts.cargoDockedTurns++;
      }
      if (!damaged) continue;
      counts.damagedTurns++;
      const ports = state.board.terrain.flatMap((row, y) => row.flatMap((t, x) => (t.kind === 'port' && t.owner === actor ? [{ x, y }] : [])));
      if (!ports.length) counts.noPort++;
      else if (ports.every((p) => state.units.some((u) => u.id !== ship.id && u.position?.x === p.x && u.position.y === p.y))) counts.noFreePort++;
    }
  }
  function compare(before: FourArmyState, after: FourArmyState) {
    const previous = new Map(before.units.map((u) => [u.id, u]));
    events.compare(previous, after);
    const current = new Map(after.units.map((u) => [u.id, u]));
    for (const u of after.units) {
      const old = previous.get(u.id);
      if (!old && u.kind === 'carrier') counts.built++;
      if (!old || unitCategory[u.kind] !== 'air') continue;
      const ship = u.embarkedIn && current.get(u.embarkedIn);
      if (!ship || ship.kind !== 'carrier') {
        inTransit.delete(u.id);
        continue;
      }
      if (old.position && old.hp < 100) inTransit.add(u.id);
      if (docked(after, ship)) inTransit.delete(u.id);
      if (old.embarkedIn === ship.id && u.hp > old.hp) counts.repairGold += repairCost(u.kind, u.hp - old.hp, fourArmyRuleVersion(after.rules));
    }
    for (const old of before.units) {
      if (current.has(old.id)) continue;
      if (old.kind === 'carrier') counts.lost++;
      if (unitCategory[old.kind] !== 'air') continue;
      counts.aircraftLost++;
      if (old.embarkedIn && previous.get(old.embarkedIn)?.kind === 'carrier') counts.lostAboard++;
      if (inTransit.delete(old.id)) counts.lostBeforePort++;
    }
  }
  function report() {
    const { returned, repairs, repairedHp, launched, relaunched } = events.counts;
    return { ...counts, returned, repairs, repairedHp, launched, relaunched };
  }
  return { startTurn, compare, report };
}
