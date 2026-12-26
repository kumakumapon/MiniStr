import { samePosition } from '../game/terrain';
import type { GameState, Position, TerrainKind, Unit, UnitKind } from '../game/types';
import { productionKindsForRule, type ProductionRule } from '../game/facilities';
import { unitCost } from '../game/units';
import { validCallsign } from '../game/veteranIdentity';
import { ArmyGroups } from './armyGroups';

export type RosterUnit = Pick<Unit, 'id' | 'kind' | 'position' | 'embarkedIn' | 'hp' | 'hasActed'>;
export interface ProductionSite extends Position {
  terrain: TerrainKind;
  kinds: readonly UnitKind[];
  occupied: boolean;
}
export interface BuildRequest {
  factory: Position;
  kind: UnitKind;
  due: number;
}
type Fulfilled = { request: BuildRequest; count: number; round: number };

export interface OrganizerSource {
  match: object;
  army: string;
  round: number;
  count: number;
  units: readonly RosterUnit[];
  funds: number;
  full: boolean;
  version: GameState['ruleVersion'];
  sites(): ProductionSite[];
  visit(unit: RosterUnit): void;
  produce(request: BuildRequest): void;
}

/** Accept only the current army's observation. Occupied facilities can be booked for later. */
export function productionSites(
  terrain: readonly (readonly { owner?: string; kind: TerrainKind }[])[],
  units: readonly Pick<Unit, 'position'>[],
  viewer: string,
  rule: ProductionRule,
  version: GameState['ruleVersion'],
  submarines: boolean,
): ProductionSite[] {
  const table = productionKindsForRule(rule, version);
  const sites: ProductionSite[] = [];
  terrain.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile.owner !== viewer) return;
      const kinds = table[tile.kind]?.filter((kind) => kind !== 'submarine' || submarines);
      if (kinds?.length) sites.push({ x, y, terrain: tile.kind, kinds, occupied: units.some((u) => u.position?.x === x && u.position.y === y) });
    }),
  );
  return sites;
}

export function pendingReason(source: OrganizerSource, sites: ProductionSite[], request: BuildRequest, queue: readonly BuildRequest[] = []) {
  const site = sites.find((p) => samePosition(p, request.factory));
  if (!site?.kinds.includes(request.kind)) return 'lost';
  if (request.due > source.round) return 'later';
  if (queue.some((r) => r.due < request.due && r.kind === request.kind && samePosition(r.factory, request.factory))) return 'waiting';
  if (site.occupied) return 'occupied';
  if (source.full) return 'limit';
  if (source.funds < unitCost(request.kind, source.version)) return 'funds';
  return undefined;
}

/** Private to one match and controller. No funds, commands or hidden contacts are stored here. */
export class ArmyNotes {
  readonly groups = new ArmyGroups();
  // Match-local aliases do not change a veteran's campaign callsign.
  readonly names = new Map<string, string>();
  rename(id: string, input: string, units: readonly RosterUnit[]) {
    const name = input.trim();
    if (!units.some((u) => u.id === id) || !validCallsign(name)) return 'invalid';
    if ([...this.names].some(([other, value]) => other !== id && value.toLowerCase() === name.toLowerCase())) return 'duplicate';
    this.names.set(id, name);
  }
  readonly favorites = new Set<string>();
  readonly queue: BuildRequest[] = [];
  private receipts: Fulfilled[] = [];
  book(site: ProductionSite, kind: UnitKind, round: number, delay: number) {
    if (!site.kinds.includes(kind) || !Number.isSafeInteger(delay) || delay < 1 || delay > 5) return false;
    const due = round + delay;
    if (this.queue.some((r) => samePosition(site, r.factory) && r.due === due)) return false;
    this.queue.push({ factory: { x: site.x, y: site.y }, kind, due });
    this.queue.sort((a, b) => a.due - b.due);
    return true;
  }
  produced(round: number, count: number, factory: Position, kind: UnitKind) {
    const i = this.queue.findIndex((r) => r.kind === kind && r.due <= round && samePosition(r.factory, factory));
    if (i < 0) return;
    this.receipts.push({ request: this.queue.splice(i, 1)[0]!, round, count });
  }
  sync(source: OrganizerSource) {
    this.groups.sync(source.units);
    for (const id of this.names.keys()) if (!source.units.some((u) => u.id === id)) this.names.delete(id);
    for (const id of this.favorites) if (!source.units.some((u) => u.id === id)) this.favorites.delete(id);
    // Only the current turn is undoable. Restore a consumed reminder once.
    for (const { count, request, round } of this.receipts) {
      if (round === source.round && count > source.count) this.queue.push(request);
    }
    this.receipts = this.receipts.filter((r) => r.round === source.round && r.count <= source.count);
    this.queue.sort((a, b) => a.due - b.due);
  }
}

export function deployedPosition(units: readonly RosterUnit[], unit: RosterUnit) {
  return unit.position ? unit : units.find((u) => u.id === unit.embarkedIn && u.position);
}
