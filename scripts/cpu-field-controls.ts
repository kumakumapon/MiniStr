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

export const threeControls = ['mirror', 'south', 'formation'];
export function threeArmyControl(map: FourArmyMap, mode: string) {
  const m = map.match;
  if (!threeControls.includes(mode) || !map.setup || m?.layoutVersion !== 22 || m.participants.length !== 3 || !m.siteArmies || !['canyon', 'marsh'].includes(m.sourceMapId))
    throw Error('Expected three-army layout 22');
  const copy = structuredClone(map);
  const site = m.siteArmies[2]!;
  if (mode === 'mirror') {
    const flip = (p: { x: number }) => {
      p.x = map.board.width - 1 - p.x;
    };
    for (const row of copy.board.terrain) row.reverse();
    for (const id of m.participants) {
      flip(copy.capitals[id]);
      const z = copy.setup!.startZones[id];
      z.x = copy.board.width - z.width - z.x;
    }
    for (const u of copy.units) if (u.position) flip(u.position);
    for (const b of copy.bridges ?? []) flip(b.position);
  } else if (mode === 'south') {
    const { x, y } = copy.capitals[site],
      north = copy.board.terrain[y - 1]!,
      south = copy.board.terrain[y + 1]!;
    if (north[x]?.kind !== 'factory' || north[x].owner !== site || south[x]?.kind !== 'plain') throw Error('Unexpected factory location');
    [north[x], south[x]] = [south[x]!, north[x]!];
  } else {
    const tank = copy.units.find((u) => u.owner === site && u.kind === 'tank'),
      scout = copy.units.find((u) => u.owner === site && u.kind === 'recon');
    if (!tank?.position || !scout?.position) throw Error('Missing frontline');
    [tank.position, scout.position] = [scout.position, tank.position];
  }
  return copy;
}
