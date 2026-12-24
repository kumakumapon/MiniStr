import { authoredArrival, isCanonicalArrival, fourArmyArrival, type FourArmyArrival } from './fourArmyArrival';
import { fourArmyUnentered, validFourArmyReservations, type FourArmyMobilization, type FourArmyReservation } from './fourArmyMobilization';
import type { FourArmyHoldObjective } from './fourArmyObjective';
import {
  authoredArmyCounts,
  authoredBattlefield,
  HIGHLAND_HOMELAND_LAYOUT_VERSION,
  HOMELAND_SUPPLY_LAYOUT_VERSION,
  HOMELAND_DEFENSE_LAYOUT_VERSION,
  HOMELAND_ROUTES_LAYOUT_VERSION,
  HOMELAND_PORT_LAYOUT_VERSION,
  isAuthoredFourSource,
  supportsAuthoredReservations,
  validAuthoredFourLayout,
} from './asymmetricFourSites';
import {
  isAsymmetricSource,
  isFixedFourArmySource,
  isRidgeOrWetland,
  validPassLayout,
  BALANCED_PASS_LAYOUT_VERSION,
  PASS_ACCESS_LAYOUT_VERSION,
  PASS_APPROACH_LAYOUT_VERSION,
  RIDGE_AND_WETLAND_LAYOUT_VERSION,
  siteTeam,
  type AsymmetricSource,
} from './asymmetricBattlefield';
import { FOUR_ARMY_IDS, type FourArmyId, type FourArmyOutcome } from './fourArmyFoundation';
import { unevenFourArmyTeams, validFourArmyHandicap, type FourArmyHandicap } from './fourArmyHandicap';
import { FOUR_ARMY_SETUP_LIMITS, type FourArmySetup } from './fourArmySetup';
import type { FourArmyMap, FourArmyState } from './fourArmyEngine';
import { isPropertyTerrainKind } from './facilities';
import { samePosition } from './terrain';
import type { Position } from './types';
import {
  EXPANDED_TERRAIN_LAYOUT_VERSION,
  FOUR_SITE_ACCESS_LAYOUT_VERSION,
  hasReplacementExpandedTerrain,
  isStraitDuelLayout,
  STRAIT_DUEL_LAYOUT_VERSION,
  STRAIT_SUPPLY_LAYOUT_VERSION,
} from './replacementBattlefieldTerrain';

/** Immutable contract of the authored compact variants; absent on all legacy games. */
export interface LegacySmallBattle {
  version: 1;
  sourceMapId: 'skirmish';
  layoutVersion: 1;
  participants: FourArmyId[];
  ending: 'short' | 'unlimited';
  roundLimit?: 20;
}
export interface ExpandedBattle {
  version: 2 | 3 | 4;
  arrival?: FourArmyArrival;
  reservations?: FourArmyReservation[];
  sourceMapId: 'skirmish' | 'outpost' | 'strait' | 'frontier' | 'wide' | AsymmetricSource;
  layoutVersion:
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | 18
    | 19
    | 20
    | typeof STRAIT_DUEL_LAYOUT_VERSION
    | typeof STRAIT_SUPPLY_LAYOUT_VERSION
    | typeof HOMELAND_SUPPLY_LAYOUT_VERSION
    | typeof HOMELAND_DEFENSE_LAYOUT_VERSION
    | typeof HOMELAND_ROUTES_LAYOUT_VERSION
    | typeof HOMELAND_PORT_LAYOUT_VERSION
    | typeof FOUR_SITE_ACCESS_LAYOUT_VERSION
    | typeof EXPANDED_TERRAIN_LAYOUT_VERSION
    | typeof PASS_ACCESS_LAYOUT_VERSION
    | typeof PASS_APPROACH_LAYOUT_VERSION
    | typeof BALANCED_PASS_LAYOUT_VERSION
    | typeof RIDGE_AND_WETLAND_LAYOUT_VERSION
    | typeof HIGHLAND_HOMELAND_LAYOUT_VERSION;
  /** Same battlefield and sites, with ordinary team elimination and property scoring. */
  variant?: 'open';
  objective?: FourArmyHoldObjective;
  /** Army assigned to each ordered authored site in authored layouts. */
  siteArmies?: FourArmyId[];
  participants: FourArmyId[];
  initialOrder: FourArmyId[];
  initiative: 'fixed' | 'rotating';
  ending: 'short' | 'standard' | 'extended' | 'unlimited';
  roundLimit?: 15 | 20 | 21 | 30 | 32 | 48;
  teams: Record<FourArmyId, FourArmyId>;
  sharedVision: boolean;
  /** 1 assigns free alliances. 2 adds limited coordination to the authored teams. */
  allianceRules?: 1 | 2;
  handicap?: FourArmyHandicap;
  deadlineScoring?: 'gains';
  dailyPractice?: 'd3' | 'd4';
}
export type SmallBattle = LegacySmallBattle | ExpandedBattle;
export const isExpandedBattle = (match?: SmallBattle): match is ExpandedBattle => match?.version === 2 || match?.version === 3 || match?.version === 4;
export const hasFixedAlliance = (source: unknown): boolean =>
  source === 'encirclement' || source === 'tundra' || (isAuthoredFourSource(source) && authoredBattlefield(source).teams !== undefined);
export const supportsOpenBattle = (source: unknown): boolean =>
  source === 'wide' || hasFixedAlliance(source) || (isAuthoredFourSource(source) && !!(authoredBattlefield(source).objective || authoredBattlefield(source).arrival));
export const supportsAllianceSetup = (source: unknown, open = false): boolean =>
  supportsOpenBattle(source) ? open : isAsymmetricSource(source) || ['skirmish', 'outpost', 'strait', 'frontier'].some((id) => id === source);
export function expandedBattleDimensions(source: ExpandedBattle['sourceMapId']) {
  if (isAuthoredFourSource(source)) {
    const terrain = authoredBattlefield(source).terrain;
    return { width: terrain[0]!.length, height: terrain.length };
  }
  return source === 'frontier' || source === 'wide' ? { width: 32, height: 32 } : source === 'strait' ? { width: 17, height: 15 } : { width: 18, height: 14 };
}
function defenseSite(source: unknown, layoutVersion?: number): number | undefined {
  return source === 'tundra' ? 0 : isAuthoredFourSource(source) ? authoredBattlefield(source, layoutVersion).defenseSite : undefined;
}
export const hasDefenseDeadline = (source: unknown): boolean => defenseSite(source) !== undefined;
export function expandedBattleRoundLimit(source: unknown, count: number): 15 | 20 | 21 {
  return source === 'tundra' ? 15 : count === 3 && !hasDefenseDeadline(source) ? 21 : 20;
}
export function supportsStandardEnding(source: unknown, count: number): boolean {
  if (count < 3 || hasDefenseDeadline(source)) return false;
  if (source === 'delayed-power') return count === 4;
  if (!isAuthoredFourSource(source)) return true;
  const battlefield = authoredBattlefield(source);
  return !battlefield.objective && !battlefield.arrival;
}
export function expandedBattleDeadline(source: unknown, count: number, ending: ExpandedBattle['ending'], teams = false, open = false): ExpandedBattle['roundLimit'] {
  if (ending === 'short') return open ? (count === 3 ? 21 : 20) : expandedBattleRoundLimit(source, count);
  if (ending === 'standard' && (open ? count >= 3 : supportsStandardEnding(source, count))) return count === 3 ? 30 : 32;
  if (ending === 'extended' && count >= 3 && (open || (source === 'ocean-alliance' && teams) || !supportsOpenBattle(source))) return 48;
}
export function defendingFourArmy(match?: SmallBattle): FourArmyId | undefined {
  if (!isExpandedBattle(match) || match.variant === 'open') return undefined;
  const site = defenseSite(match.sourceMapId, match.layoutVersion);
  return site === undefined ? undefined : match.siteArmies?.[site];
}
export const alliedArmies = (match: SmallBattle | undefined, a: FourArmyId, b: FourArmyId): boolean =>
  a === b || (isExpandedBattle(match) && match.participants.includes(a) && match.participants.includes(b) && match.teams[a] === match.teams[b]);
export function protectedFourArmyBridge(state: Pick<FourArmyState, 'match' | 'bridges'>, actor: FourArmyId, position: Position): boolean {
  return (
    isExpandedBattle(state.match) &&
    state.match.allianceRules !== undefined &&
    !!state.bridges?.some((bridge) => samePosition(bridge.position, position) && alliedArmies(state.match, actor, bridge.owner))
  );
}
/** The Encirclement roster shares a base limit, with lower ceilings at the three allied sites. */
export function fourArmyUnitLimit(match: SmallBattle | undefined, limit: number, army: FourArmyId, setupVersion: FourArmySetup['version'] = 1): number {
  return isExpandedBattle(match) && match.sourceMapId === 'encirclement' && match.siteArmies?.[0] !== army ? Math.min(limit, FOUR_ARMY_SETUP_LIMITS[setupVersion].alliance) : limit;
}
export const matchTeams = (match?: SmallBattle) => (isExpandedBattle(match) ? match.teams : undefined);
export function battleWinners(s: Pick<FourArmyState, 'match' | 'outcome' | 'arrivedAt' | 'mobilization'>): FourArmyId[] {
  const unentered = s.match?.version === 4 ? fourArmyUnentered(s) : [];
  return s.outcome.type === 'victory'
    ? fourArmyParticipants(s).filter((a) => !unentered.includes(a) && alliedArmies(s.match, a, s.outcome.type === 'victory' ? s.outcome.winner : a))
    : [];
}
export function battleOrder(match: ExpandedBattle, round: number, arrivedAt?: number, mobilization?: FourArmyMobilization): FourArmyId[] {
  const reserve = fourArmyArrival(match);
  const pending =
    match.version === 4
      ? match.reservations!.filter(({ army }) => (mobilization?.arrived[army] ?? Infinity) > round).map(({ army }) => army)
      : reserve && (arrivedAt === undefined || round < arrivedAt)
        ? [reserve.army]
        : [];
  const order = match.initialOrder.filter((army) => !pending.includes(army));
  const offset = match.initiative === 'rotating' ? (round - 1) % order.length : 0;
  return [...order.slice(offset), ...order.slice(0, offset), ...pending];
}
export const fourArmyParticipants = (v: { match?: SmallBattle }): readonly FourArmyId[] => v.match?.participants ?? FOUR_ARMY_IDS;
function exactHoldObjective(value: unknown, expected: FourArmyHoldObjective): boolean {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<FourArmyHoldObjective>;
  return (
    Object.keys(v).length === 3 &&
    v.type === 'hold' &&
    v.rounds === expected.rounds &&
    !!v.position &&
    typeof v.position === 'object' &&
    Object.keys(v.position).length === 2 &&
    v.position.x === expected.position.x &&
    v.position.y === expected.position.y
  );
}
export function isSmallBattle(v: unknown): v is SmallBattle {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const m = v as Record<string, unknown>,
    expected = [
      'version',
      'sourceMapId',
      'layoutVersion',
      'participants',
      'ending',
      ...(m.ending === 'short' || m.ending === 'standard' || m.ending === 'extended' ? ['roundLimit'] : []),
    ];
  if (m.version === 2 || m.version === 3 || m.version === 4) {
    const editable = m.version === 4;
    const authored = isAsymmetricSource(m.sourceMapId);
    const open = m.variant === 'open';
    if ((Object.hasOwn(m, 'variant') && (!open || m.version !== 2 || !supportsOpenBattle(m.sourceMapId))) || (m.sourceMapId === 'wide' && !open)) return false;
    const freeAlliance = m.allianceRules === 1;
    const alliance = Object.hasOwn(m, 'allianceRules');
    if (
      alliance &&
      (freeAlliance ? (m.version !== 2 && !editable) || !supportsAllianceSetup(m.sourceMapId, open) : m.allianceRules !== 2 || open || !hasFixedAlliance(m.sourceMapId))
    )
      return false;
    const battlefield = !open && isAuthoredFourSource(m.sourceMapId) ? authoredBattlefield(m.sourceMapId) : undefined;
    const objective = battlefield?.objective;
    const reserve = battlefield?.arrival;
    if (editable ? !supportsAuthoredReservations(m.sourceMapId) : (m.version === 3) !== !!reserve) return false;
    const names = [
      ...expected,
      ...(open ? ['variant'] : []),
      ...(authored ? ['siteArmies'] : []),
      ...(objective ? ['objective'] : []),
      ...(editable ? ['reservations'] : reserve ? ['arrival'] : []),
      'initialOrder',
      'initiative',
      'teams',
      'sharedVision',
      ...(alliance ? ['allianceRules'] : []),
      ...(Object.hasOwn(m, 'handicap') ? ['handicap'] : []),
      ...(Object.hasOwn(m, 'deadlineScoring') ? ['deadlineScoring'] : []),
      ...(Object.hasOwn(m, 'dailyPractice') ? ['dailyPractice'] : []),
    ];
    const ids = m.participants;
    if (
      Object.keys(m).length !== names.length ||
      !names.every((k) => Object.hasOwn(m, k)) ||
      (objective !== undefined && !exactHoldObjective(m.objective, objective)) ||
      (m.sourceMapId === 'wide'
        ? m.layoutVersion !== EXPANDED_TERRAIN_LAYOUT_VERSION || !Array.isArray(ids) || ids.length !== 4
        : isFixedFourArmySource(m.sourceMapId)
          ? (isAuthoredFourSource(m.sourceMapId) ? !validAuthoredFourLayout(m.sourceMapId, m.layoutVersion) : m.layoutVersion !== (m.sourceMapId === 'encirclement' ? 7 : 6)) ||
            !Array.isArray(ids) ||
            (!editable && (isAuthoredFourSource(m.sourceMapId) ? !authoredArmyCounts(m.sourceMapId).some((n) => n === ids.length) : ids.length !== 4)) ||
            m.initiative !== (ids.length === 2 ? 'fixed' : 'rotating') ||
            (!open && !freeAlliance && m.sharedVision !== hasFixedAlliance(m.sourceMapId))
          : authored
            ? m.layoutVersion !== 5 && !(isRidgeOrWetland(m.sourceMapId) && Array.isArray(ids) && validPassLayout(m.sourceMapId, ids.length, m.layoutVersion))
            : m.layoutVersion !== 2 &&
              !(m.layoutVersion === 3 && Array.isArray(ids) && ids.length === 3 && ['skirmish', 'outpost'].includes(String(m.sourceMapId))) &&
              !(m.layoutVersion === FOUR_SITE_ACCESS_LAYOUT_VERSION && hasReplacementExpandedTerrain(m.sourceMapId) && Array.isArray(ids) && ids.length === 4) &&
              !(m.layoutVersion === EXPANDED_TERRAIN_LAYOUT_VERSION && hasReplacementExpandedTerrain(m.sourceMapId)) &&
              !(isStraitDuelLayout(m.layoutVersion) && m.sourceMapId === 'strait' && Array.isArray(ids) && ids.length === 2)) ||
      (!authored && !['skirmish', 'outpost', 'strait', 'frontier', 'wide'].includes(String(m.sourceMapId))) ||
      !Array.isArray(ids) ||
      ids.length < 2 ||
      ids.length > 4 ||
      !ids.every((a, i) => FOUR_ARMY_IDS.includes(a) && (i === 0 || FOUR_ARMY_IDS.indexOf(a) > FOUR_ARMY_IDS.indexOf(ids[i - 1]))) ||
      !Array.isArray(m.initialOrder) ||
      m.initialOrder.length !== ids.length ||
      new Set(m.initialOrder).size !== ids.length ||
      !m.initialOrder.every((a) => ids.includes(a)) ||
      !['fixed', 'rotating'].includes(String(m.initiative)) ||
      (ids.length === 2 && m.initiative !== 'fixed') ||
      typeof m.sharedVision !== 'boolean' ||
      !m.teams ||
      typeof m.teams !== 'object' ||
      Array.isArray(m.teams) ||
      Object.keys(m.teams).length !== ids.length
    )
      return false;
    const teams = m.teams as Record<string, unknown>;
    if (
      authored &&
      ((!editable && ids.length < 3) ||
        !Array.isArray(m.siteArmies) ||
        m.siteArmies.length !== (editable ? 4 : ids.length) ||
        new Set(m.siteArmies).size !== m.siteArmies.length ||
        !m.siteArmies.every((a) => (editable ? FOUR_ARMY_IDS.includes(a) : ids.includes(a))) ||
        (!editable &&
          reserve !== undefined &&
          !isCanonicalArrival(m.arrival, authoredArrival(m.sourceMapId, m.siteArmies, typeof m.layoutVersion === 'number' ? m.layoutVersion : undefined))) ||
        (m.sourceMapId === 'tundra' && ids.length !== 3) ||
        (!open && hasDefenseDeadline(m.sourceMapId) && m.ending !== 'short') ||
        (!freeAlliance && !m.siteArmies.every((army, _, sites) => !ids.includes(army) || teams[army] === (open ? army : siteTeam(m.sourceMapId as AsymmetricSource, sites, army)))))
    )
      return false;
    const teamCount = new Set(Object.values(teams)).size;
    if (!ids.every((a) => Object.hasOwn(teams, a) && FOUR_ARMY_IDS.includes(teams[a] as FourArmyId)) || teamCount < 2) return false;
    if (alliance && (ids.length < 3 || !m.sharedVision)) return false;
    if ((m.allianceRules === 2 && teamCount === ids.length) || (open && !freeAlliance && (teamCount !== ids.length || ids.some((a) => teams[a] !== a)))) return false;
    if (teamCount < ids.length && !m.sharedVision) return false;
    if (m.ending !== 'unlimited') {
      if (m.ending !== 'short' && m.ending !== 'standard' && m.ending !== 'extended') return false;
      const deadline = expandedBattleDeadline(m.sourceMapId, ids.length, m.ending, teamCount < ids.length, open);
      if (deadline === undefined || m.roundLimit !== deadline) return false;
    }
    const match = m as unknown as ExpandedBattle;
    if (Object.hasOwn(m, 'handicap') && !validFourArmyHandicap(m.handicap, match)) return false;
    if (Object.hasOwn(m, 'deadlineScoring') && (m.deadlineScoring !== 'gains' || m.roundLimit === undefined || defendingFourArmy(match) || !unevenFourArmyTeams(match)))
      return false;
    if (Object.hasOwn(m, 'dailyPractice') && (m.version !== 2 || (m.dailyPractice !== 'd3' && m.dailyPractice !== 'd4'))) return false;
    return !editable || validFourArmyReservations(match);
  }
  return (
    Object.keys(m).length === expected.length &&
    expected.every((k) => Object.hasOwn(m, k)) &&
    m.version === 1 &&
    m.sourceMapId === 'skirmish' &&
    m.layoutVersion === 1 &&
    Array.isArray(m.participants) &&
    [3, 4].includes(m.participants.length) &&
    m.participants.every((a, i) => a === FOUR_ARMY_IDS[i]) &&
    (m.ending === 'unlimited' || (m.ending === 'short' && m.roundLimit === 20))
  );
}
/** Mirroring works for rectangles and triangular starts without square-only rotation. */
export function smallBattlePositionRank(board: { width: number; height: number }, home: Position, p: Position, triangular = false): number {
  if (triangular) {
    const left = home.x,
      right = board.width - 1 - home.x,
      top = home.y;
    const local = (v: Position) => (top <= left && top <= right ? v : left < right ? { x: board.height - 1 - v.y, y: v.x } : { x: v.y, y: board.width - 1 - v.x });
    const q = local(p),
      h = local(home);
    // Common origin and fixed-width positive keys: JSON key ordering must not favor an edge's digit count.
    return (q.y - h.y + 32) * 64 + q.x - h.x + 32;
  }
  const x = home.x >= board.width / 2 ? board.width - 1 - p.x : p.x;
  const y = home.y >= board.height / 2 ? board.height - 1 - p.y : p.y;
  return y * board.width + x;
}
export function smallBattleStandings(s: Pick<FourArmyState, 'match' | 'alive' | 'board' | 'units'>) {
  return fourArmyParticipants(s)
    .map((army) => ({
      army,
      alive: s.alive.includes(army),
      properties: s.board.terrain.flat().filter((t) => t.owner === army && isPropertyTerrainKind(t.kind)).length,
      hp: s.units.filter((u) => u.owner === army).reduce((sum, u) => sum + u.hp, 0),
    }))
    .sort((a, b) => Number(b.alive) - Number(a.alive) || b.properties - a.properties || b.hp - a.hp);
}
type DecisionState = Pick<FourArmyState, 'match' | 'alive' | 'board' | 'units' | 'arrivedAt' | 'mobilization' | 'deadlineBaseline'>;

export function fourArmyDeadlineScores(s: DecisionState) {
  const match = s.match;
  const groups = new Map<FourArmyId, { army: FourArmyId; properties: number; hp: number }>();
  for (const row of smallBattleStandings(s).filter((entry) => entry.alive)) {
    const team = isExpandedBattle(match) ? match.teams[row.army] : row.army;
    const old = groups.get(team);
    groups.set(team, { army: old?.army ?? row.army, properties: (old?.properties ?? 0) + row.properties, hp: (old?.hp ?? 0) + row.hp });
  }
  if (isExpandedBattle(match) && match.deadlineScoring === 'gains' && s.deadlineBaseline) {
    const pending = fourArmyUnentered(s);
    for (const army of match.participants) {
      if (pending.includes(army)) continue;
      const score = groups.get(match.teams[army]);
      if (!score) continue;
      score.properties -= s.deadlineBaseline[army].properties;
      score.hp -= s.deadlineBaseline[army].hp;
    }
  }
  return [...groups.values()].sort((a, b) => b.properties - a.properties || b.hp - a.hp);
}

export function smallBattleDecision(s: DecisionState): FourArmyOutcome {
  if (isExpandedBattle(s.match)) {
    const defender = defendingFourArmy(s.match);
    const survivor = defender && (s.alive.includes(defender) ? defender : s.alive.find((army) => alliedArmies(s.match, defender, army)));
    if (survivor) return { type: 'victory', winner: survivor };
  }
  const [first, second] = fourArmyDeadlineScores(s);
  return first && (!second || first.properties !== second.properties || first.hp !== second.hp) ? { type: 'victory', winner: first.army } : { type: 'draw' };
}
/** Only the active roster is materialized; FourArmyId remains the four-slot identity capacity. */
export function fourArmyRoster<T>(ids: readonly FourArmyId[], make: (id: FourArmyId, index: number) => T): Record<FourArmyId, T> {
  return Object.fromEntries(ids.map((id, i) => [id, make(id, i)])) as Record<FourArmyId, T>;
}
export function smallBattleMapShape(m: FourArmyMap): boolean {
  if (isExpandedBattle(m.match)) {
    if (!isSmallBattle(m.match)) return false;
    const { width, height } = expandedBattleDimensions(m.match.sourceMapId);
    return (
      m.pathVersion === 3 &&
      !!m.board &&
      m.board.width === width &&
      m.board.height === height &&
      m.id === `${m.match.sourceMapId}-multi-${m.match.participants.join('-')}-v${m.match.layoutVersion}`
    );
  }
  return (
    !!m.match &&
    isSmallBattle(m.match) &&
    !!m.board &&
    typeof m.board === 'object' &&
    m.board.width === 18 &&
    m.board.height === 14 &&
    m.id === `skirmish-ffa${m.match.participants.length}-v1` &&
    m.pathVersion === 2
  );
}
