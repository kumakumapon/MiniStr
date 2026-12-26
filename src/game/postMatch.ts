import { isPropertyTerrainKind } from './facilities';
import type { PlayerState, Position, TerrainKind, Unit, UnitKind } from './types';

export interface KindStats {
  kind: UnitKind;
  /** All distinct units fielded, including the opening roster and later arrivals. */
  deployed: number;
  kills: number;
  losses: number;
  captures: number;
}

export interface ArmyStats<A extends string = string> {
  army: A;
  kills: number;
  losses: number;
  /** Full replacement cost, including cargo lost with a transport. */
  lossCost: number;
  captures: number;
  /** Sum of income actually received, excluding opening grants and starting funds. */
  income: number;
  byKind: KindStats[];
}

export interface ArmyStrength<A extends string = string> {
  army: A;
  gold: number;
  /** Income actually paid during this round so far. */
  income: number;
  units: number;
  sites: number;
  /** HP-weighted unit value in funds, including embarked units. */
  value: number;
}
export interface StrengthSample<A extends string = string> {
  round: number;
  index: number;
  armies: ArmyStrength<A>[];
}

export interface PostMatchHighlight<A extends string = string> {
  /** 1-based command index. Replay from index - 1 to show this event. */
  index: number;
  round: number;
  type: 'battle' | 'capture' | 'turning';
  army: A;
  kind?: UnitKind;
  target?: A;
  position?: Position;
  damage: number;
  kills: number;
  /** Largest change in the strength gap between two armies, in funds. */
  swing: number;
}
export interface PostMatchAward<A extends string = string> {
  type: 'kills' | 'captures' | 'survival';
  army: A;
  id: string;
  kind: UnitKind;
  /** Counts for kills/captures, inclusive rounds for survival. */
  value: number;
}
export interface PostMatch<A extends string = string> {
  armies: ArmyStats<A>[];
  trend: StrengthSample<A>[];
  highlights: PostMatchHighlight<A>[];
  awards: PostMatchAward<A>[];
}

type FieldUnit<A> = Pick<Unit, 'id' | 'kind' | 'position' | 'hp' | 'embarkedIn'> & { owner: A };
export interface MatchState<A extends string> {
  units: readonly FieldUnit<A>[];
  players: Record<A, PlayerState>;
  board: { terrain: readonly (readonly { owner?: A; kind: TerrainKind }[])[] };
}

/** Shared by post-match reports and full-map CPU observation. */
export function strengthRows<A extends string>(state: MatchState<A>, armyIds: readonly A[], cost: (kind: UnitKind) => number, paid: ReadonlyMap<A, number>): ArmyStrength<A>[] {
  const rows = new Map<A, ArmyStrength<A>>();
  for (const army of armyIds) rows.set(army, { army, gold: state.players[army].gold, income: paid.get(army) ?? 0, units: 0, sites: 0, value: 0 });
  for (const unit of state.units) {
    const row = rows.get(unit.owner)!;
    row.units++;
    row.value += (cost(unit.kind) * unit.hp) / 100;
  }
  for (const row of state.board.terrain) for (const site of row) if (site.owner && isPropertyTerrainKind(site.kind)) rows.get(site.owner)!.sites++;
  return [...rows.values()];
}

interface Adapter<A extends string, S> {
  round(state: S): number;
  active(state: S): A | undefined;
  cost(kind: UnitKind): number;
  /** Other armies that received upkeep but were eliminated in the same transition. */
  extraIncome?(before: S, after: S): readonly A[];
}
interface Command {
  type: string;
  unitId?: string;
  targetId?: string;
  factory?: Position;
  kind?: UnitKind;
}
interface Battle {
  attacker: { unitId?: string; hpAfter?: number };
  defender: { unitId?: string; hpAfter?: number; position?: Position };
}

type Service<A> = Pick<FieldUnit<A>, 'id' | 'kind' | 'owner'> & { firstRound: number; kills: number; captures: number };
const MAX_SAMPLES = 256;

/**
 * Derived full-information data for results / omniscient replay only. Feed one validated transition
 * per command. No state history is retained and no counters are written into a match or its save.
 */
export function postMatch<A extends string, S extends MatchState<A>>(initial: S, armyIds: readonly A[], adapter: Adapter<A, S>) {
  const armies = new Map<A, ArmyStats<A>>();
  const active = new Map<string, Service<A>>();
  const awards = new Map<PostMatchAward['type'], PostMatchAward<A>>();
  const paid = new Map<A, number>();
  const trend: StrengthSample<A>[] = [];
  const battles: PostMatchHighlight<A>[] = [];
  const captures: PostMatchHighlight<A>[] = [];
  const turns: PostMatchHighlight<A>[] = [];
  const openingRound = adapter.round(initial);
  let last = initial;
  let index = 0;
  let stride = 1;
  for (const army of armyIds) armies.set(army, { army, kills: 0, losses: 0, lossCost: 0, captures: 0, income: 0, byKind: [] });

  function byKind(unit: Service<A>) {
    const kinds = armies.get(unit.owner)!.byKind;
    let stats = kinds.find((s) => s.kind === unit.kind);
    if (!stats) {
      stats = { kind: unit.kind, deployed: 0, kills: 0, losses: 0, captures: 0 };
      kinds.push(stats);
    }
    return stats;
  }
  function enter({ id, kind, owner }: FieldUnit<A>, firstRound: number) {
    const unit = { id, kind, owner, firstRound, kills: 0, captures: 0 };
    active.set(id, unit);
    byKind(unit).deployed++;
  }
  function credit(unit: Service<A>, type: 'kills' | 'captures') {
    armies.get(unit.owner)![type]++;
    byKind(unit)[type]++;
    unit[type]++;
    if (unit[type] > (awards.get(type)?.value ?? 0)) awards.set(type, { type, army: unit.owner, id: unit.id, kind: unit.kind, value: unit[type] });
  }
  function pay(state: S, army: A) {
    const amount = state.players[army].income;
    armies.get(army)!.income += amount;
    paid.set(army, (paid.get(army) ?? 0) + amount);
  }
  function sample(state: S): StrengthSample<A> {
    return { round: adapter.round(state), index, armies: strengthRows(state, armyIds, adapter.cost, paid) };
  }
  for (const unit of initial.units) enter(unit, openingRound);
  const first = adapter.active(initial);
  if (first !== undefined) pay(initial, first);
  trend.push(sample(initial));

  // Keep the opening and the final point, thinning the middle evenly for long recordings.
  function closeRound(state: S) {
    if ((adapter.round(state) - openingRound) % stride === 0 && trend.at(-1)?.index !== index) trend.push(sample(state));
    if (trend.length >= MAX_SAMPLES) {
      const keep = trend.filter((_, i) => i === 0 || i % 2 === 1);
      trend.splice(0, trend.length, ...keep);
      stride *= 2;
    }
    paid.clear();
  }

  function advance(before: S, command: Command, after: S, combat?: Battle) {
    const round = adapter.round(before);
    const nextRound = adapter.round(after);
    if (round !== nextRound) closeRound(before);
    index++;
    last = after;
    const actor = adapter.active(after);
    if (actor !== undefined && (actor !== adapter.active(before) || round !== nextRound)) pay(after, actor);
    for (const army of adapter.extraIncome?.(before, after) ?? []) if (army !== actor) pay(after, army);

    if (!combat && command.type !== 'attack' && command.type !== 'capture' && command.type !== 'endTurn' && command.type !== 'resume' && before.units.length === after.units.length)
      return;

    const remaining = new Map(after.units.map((u) => [u.id, u]));
    const delta = new Map(armyIds.map((army) => [army, 0]));
    for (const u of before.units) delta.set(u.owner, delta.get(u.owner)! - adapter.cost(u.kind) * u.hp);
    for (const u of after.units) delta.set(u.owner, delta.get(u.owner)! + adapter.cost(u.kind) * u.hp);
    const swing = (Math.max(...delta.values()) - Math.min(...delta.values())) / 100;
    const point = { index, round, swing, kills: 0, damage: 0 };
    const attackerId = combat?.attacker.unitId ?? command.unitId;
    const defenderId = combat?.defender.unitId ?? command.targetId;
    const actorUnit = before.units.find((u) => u.id === attackerId);
    const target = before.units.find((u) => u.id === defenderId);
    let event: PostMatchHighlight<A> | undefined;

    if ((command.type === 'attack' || combat) && actorUnit && target) {
      // Only the two combatants can score a kill. A destroyed carrier's cargo still counts
      // towards replacement costs, but it is not a deployed opponent (same rule as scoring).
      const attackHP = combat?.attacker.hpAfter ?? remaining.get(actorUnit.id)?.hp ?? 0;
      const defenseHP = combat?.defender.hpAfter ?? remaining.get(target.id)?.hp ?? 0;
      if (defenseHP === 0) credit(active.get(actorUnit.id)!, 'kills');
      if (attackHP === 0) credit(active.get(target.id)!, 'kills');
      const damage = actorUnit.hp - attackHP + target.hp - defenseHP;
      const kills = Number(defenseHP === 0) + Number(attackHP === 0);
      event = {
        ...point,
        type: 'battle',
        army: actorUnit.owner,
        kind: actorUnit.kind,
        target: target.owner,
        position: combat?.defender.position ?? target.position,
        damage,
        kills,
      };
      battles.push(event);
      battles.sort((a, b) => b.kills - a.kills || b.damage - a.damage || b.swing - a.swing);
      if (battles.length > 8) battles.pop();
    }
    if (command.type === 'capture' && actorUnit?.position) {
      const { x, y } = actorUnit.position;
      const old = before.board.terrain[y]![x]!;
      if (old.owner !== actorUnit.owner && after.board.terrain[y]![x]!.owner === actorUnit.owner) {
        credit(active.get(actorUnit.id)!, 'captures');
        event = { ...point, type: 'capture', army: actorUnit.owner, kind: actorUnit.kind, target: old.owner, position: actorUnit.position };
        if (old.kind === 'capital') captures.unshift(event);
        else captures.push(event);
        if (captures.length > 6) captures.pop();
      }
    }
    // Intentional withdrawals and merges change the roster, but are not losses or tactical reversals.
    const withdrawn = command.type === 'merge' || command.type === 'evacuate';
    if (!withdrawn && swing > 0) {
      // Production, repairs, arrivals and fuel losses have no attacking army or enemy target.
      const changed = armyIds.reduce((a, b) => (Math.abs(delta.get(b)!) > Math.abs(delta.get(a)!) ? b : a));
      turns.push({ ...(event ?? { ...point, army: changed, kind: command.kind, position: command.factory }), type: 'turning' });
      turns.sort((a, b) => b.swing - a.swing);
      if (turns.length > 3) turns.pop();
    }

    for (const [id, unit] of active)
      if (!remaining.has(id)) {
        if (!withdrawn) {
          const stats = armies.get(unit.owner)!;
          stats.losses++;
          stats.lossCost += adapter.cost(unit.kind);
          byKind(unit).losses++;
        }
        const value = round - unit.firstRound + 1;
        if (value > (awards.get('survival')?.value ?? 0)) awards.set('survival', { type: 'survival', army: unit.owner, id, kind: unit.kind, value });
        active.delete(id);
      }
    for (const unit of after.units) if (!active.has(unit.id)) enter(unit, nextRound);
  }

  function snapshot(): PostMatch<A> {
    const points = [...trend];
    if (points.at(-1)?.index !== index) points.push(sample(last));
    let survival = awards.get('survival');
    for (const unit of active.values()) {
      const value = adapter.round(last) - unit.firstRound + 1;
      if (!survival || value > survival.value || (value === survival.value && !active.has(survival.id))) {
        survival = { type: 'survival', army: unit.owner, id: unit.id, kind: unit.kind, value };
      }
    }
    const winners = [awards.get('kills'), awards.get('captures'), survival].filter((a) => a !== undefined);
    return structuredClone({
      armies: [...armies.values()],
      trend: points,
      highlights: [...battles, ...captures, ...turns].sort((a, b) => a.index - b.index),
      awards: winners,
    });
  }
  return { advance, snapshot };
}
