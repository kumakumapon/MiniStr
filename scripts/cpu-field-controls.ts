import type { FourArmyMap } from '../src/game/fourArmyEngine';

export const controls = ['swap', 'funds', 'facilities', 'coast'];

// Each arm modifies just one input to the original layout. Fail closed if
// a later layout changes the experimental sites.
export function controlMap(map: FourArmyMap, mode: string) {
  if (!controls.includes(mode) || map.match?.sourceMapId !== 'four-homelands' || map.match.layoutVersion !== 28) throw Error('Expected four-homelands layout 28');
  const result = structuredClone(map);
  const terrain = result.board.terrain;
  if (mode === 'swap') {
    const tank = result.units.find((u) => u.owner === 'army1' && u.kind === 'tank');
    const mech = result.units.find((u) => u.owner === 'army2' && u.kind === 'mech');
    if (!tank || !mech) throw Error('Missing exchange units');
    result.units = result.units.map((u) => {
      const replacement = u === tank ? mech : u === mech ? tank : undefined;
      return replacement ? { ...replacement, owner: u.owner, id: u.id, position: u.position } : u;
    });
  } else if (mode === 'funds') {
    const mean = result.order.reduce((v, id) => v + result.players[id].gold, 0) / result.order.length;
    for (const id of result.order) result.players[id].gold = mean;
  } else if (mode === 'facilities') {
    const city = terrain[2]![13]!,
      factory = terrain[4]![12]!;
    if (city.kind !== 'city' || factory.kind !== 'factory' || city.owner !== 'army2' || factory.owner !== 'army2') throw Error('Unexpected facilities');
    terrain[2]![13] = factory;
    terrain[4]![12] = city;
  } else {
    for (const x of [11, 12]) {
      if (terrain[9]![x]!.kind !== 'sea' || result.bridges?.some((b) => b.position.x === x && b.position.y === 9)) throw Error('Unexpected coastline');
      terrain[9]![x] = { kind: 'plain' };
    }
  }
  return result;
}
