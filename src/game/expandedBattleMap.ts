import { authoredArrival } from './fourArmyArrival';
import type { FourArmyReservation } from './fourArmyMobilization';
import {
  authoredBattlefield,
  HOMELAND_DEFENSE_LAYOUT_VERSION,
  HOMELAND_SUPPLY_LAYOUT_VERSION,
  isAuthoredFourSource,
  latestAuthoredFourLayout,
  supportsAuthoredReservations,
} from './asymmetricFourSites';
import { createAsymmetricLayout, isAsymmetricSource, isRidgeOrWetland, PASS_APPROACH_LAYOUT_VERSION, PASS_ACCESS_LAYOUT_VERSION, siteTeam } from './asymmetricBattlefield';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { createFourArmyState, type FourArmyMap, type FourArmyTerrain } from './fourArmyEngine';
import {
  COASTAL_AIR_SETUP,
  fourArmySetupLimit,
  openingReinforcements,
  REINFORCED_SETUP,
  setupSupportsArmyCount,
  validFourArmySetupVersion,
  type FourArmySetup,
} from './fourArmySetup';
import { createLatestFourArmyMap32 } from './fourArmyMap32';
import { applyOfficialBattlefieldSetup } from './officialBattlefieldSetup';
import { applyFourArmyHandicap } from './fourArmyHandicap';
import { isFourArmyRules, type FourArmyRules } from './fourArmyRules';
import { expandedBattleDimensions, expandedBattleDeadline, fourArmyRoster, isSmallBattle, type ExpandedBattle } from './smallBattle';
import type { GameResult, Position, TransportTrial, UnitKind } from './types';
import { unitStats } from './units';
import { weaponsForUnit } from './weapons';
import { SUPPLY_CAPACITY } from './supplyStock';
import {
  EXPANDED_TERRAIN_LAYOUT_VERSION,
  FOUR_SITE_ACCESS_LAYOUT_VERSION,
  frontierTerrain,
  hasReplacementExpandedTerrain,
  isStraitDuelLayout,
  STRAIT_SUPPLY_LAYOUT_VERSION,
  straitTerrain,
} from './replacementBattlefieldTerrain';
import { isPropertyTerrainKind } from './facilities';
import { manhattanDistance, positionKey, terrainRules } from './terrain';

export interface ExpandedBattleOptions {
  sourceMapId?: ExpandedBattle['sourceMapId'];
  layoutVersion?: ExpandedBattle['layoutVersion'];
  siteArmies?: readonly FourArmyId[];
  reservations?: readonly FourArmyReservation[];
  participants?: readonly FourArmyId[];
  order?: readonly FourArmyId[];
  seed?: number;
  ending?: ExpandedBattle['ending'];
  variant?: ExpandedBattle['variant'];
  teams?: Partial<Record<FourArmyId, FourArmyId>>;
  sharedVision?: boolean;
  allianceRules?: ExpandedBattle['allianceRules'];
  handicap?: ExpandedBattle['handicap'];
  deadlineScoring?: ExpandedBattle['deadlineScoring'];
  rules?: FourArmyRules;
  setupVersion?: FourArmySetup['version'];
}
export { expandedBattleDimensions } from './smallBattle';
export function latestExpandedBattleLayout(source: ExpandedBattle['sourceMapId'], count: number, trial?: TransportTrial): ExpandedBattle['layoutVersion'] {
  // With restricted landing sites the northern pass overcorrects in favour of the northeast.
  if (source === 'four-homelands' && trial === 'coastal-beaches-v1') return HOMELAND_SUPPLY_LAYOUT_VERSION;
  // A missing army also removes its bridge. Keep the established routes in reduced rosters.
  if (source === 'four-homelands' && count < 4) return HOMELAND_DEFENSE_LAYOUT_VERSION;
  if (source === 'strait' && count === 2) return STRAIT_SUPPLY_LAYOUT_VERSION;
  if (count === 4 && hasReplacementExpandedTerrain(source)) return FOUR_SITE_ACCESS_LAYOUT_VERSION;
  if (source === 'wide' || hasReplacementExpandedTerrain(source)) return EXPANDED_TERRAIN_LAYOUT_VERSION;
  if (isAuthoredFourSource(source)) return latestAuthoredFourLayout(source);
  if (source === 'encirclement') return 7;
  if (source === 'crown') return 6;
  if (isRidgeOrWetland(source)) return count === 4 ? PASS_ACCESS_LAYOUT_VERSION : PASS_APPROACH_LAYOUT_VERSION;
  if (isAsymmetricSource(source)) return 5;
  // Layout 3 protects the northern neutral facilities from simultaneous flank pressure.
  return count === 3 && (source === 'skirmish' || source === 'outpost') ? 3 : 2;
}
/** Authored snapshots. No legacy preset is edited or used as a mutable source. */
export function createExpandedBattleMap(options: ExpandedBattleOptions = {}): GameResult<FourArmyMap> {
  if (
    !options ||
    typeof options !== 'object' ||
    (options.participants !== undefined && !Array.isArray(options.participants)) ||
    (options.order !== undefined && !Array.isArray(options.order)) ||
    (options.siteArmies !== undefined && (!isAsymmetricSource(options.sourceMapId) || !Array.isArray(options.siteArmies))) ||
    (options.reservations !== undefined && (!supportsAuthoredReservations(options.sourceMapId) || !Array.isArray(options.reservations)))
  )
    return { ok: false, error: '参加軍・チーム・初期条件が不正です。' };
  const { setupVersion = 1 } = options;
  const participants: FourArmyId[] = [...(options.participants ?? FOUR_ARMY_IDS)],
    sourceMapId = options.sourceMapId ?? 'skirmish',
    free = options.variant === 'open',
    seed = options.seed ?? 1522,
    objective = !free && isAuthoredFourSource(sourceMapId) ? authoredBattlefield(sourceMapId).objective : undefined,
    ending = options.ending ?? (sourceMapId === 'frontier' || sourceMapId === 'wide-homelands' || objective ? 'unlimited' : 'short');
  if (!validFourArmySetupVersion(setupVersion) || !setupSupportsArmyCount(sourceMapId, participants.length, setupVersion))
    return { ok: false, error: '参加軍数に対応した部隊上限を指定してください。' };
  if (setupVersion === COASTAL_AIR_SETUP && options.rules?.version !== 2) return { ok: false, error: '海空配置には海空規則が必要です。' };
  const reinforcements = setupVersion >= 3 && setupVersion < REINFORCED_SETUP ? openingReinforcements(sourceMapId) : undefined;
  const sites = options.siteArmies ?? (options.reservations ? FOUR_ARMY_IDS : participants);
  const layoutVersion =
    options.layoutVersion ??
    (sourceMapId === 'wide' || isAsymmetricSource(sourceMapId) ? latestExpandedBattleLayout(sourceMapId, participants.length, options.rules?.transportTrial) : 2);
  const arrival = !free && options.reservations === undefined ? authoredArrival(sourceMapId, sites, layoutVersion) : undefined;
  const team = (a: FourArmyId) => options.teams?.[a] ?? (free ? a : siteTeam(sourceMapId, sites, a));
  const initialOrder = [...(options.order ?? participants)];
  const teams = new Set(participants.map(team)).size < participants.length;
  const roundLimit = expandedBattleDeadline(sourceMapId, participants.length, ending, teams, free);
  const match: ExpandedBattle = {
    version: options.reservations !== undefined ? 4 : arrival ? 3 : 2,
    ...(arrival ? { arrival } : {}),
    ...(options.reservations
      ? {
          reservations: structuredClone(options.reservations)
            .slice()
            .sort((a, b) => initialOrder.indexOf(a?.army) - initialOrder.indexOf(b?.army)),
        }
      : {}),
    sourceMapId,
    layoutVersion,
    ...(options.variant === undefined ? {} : { variant: options.variant }),
    ...(isAsymmetricSource(sourceMapId) ? { siteArmies: [...sites] } : {}),
    participants,
    ...(objective ? { objective: structuredClone(objective) } : {}),
    initialOrder,
    initiative: participants.length === 2 ? 'fixed' : 'rotating',
    ending,
    ...(roundLimit === undefined ? {} : { roundLimit }),
    teams: fourArmyRoster(participants, team),
    sharedVision: options.sharedVision ?? (options.allianceRules === 1 || teams),
    ...(options.allianceRules !== undefined ? { allianceRules: options.allianceRules } : {}),
    ...(options.handicap !== undefined ? { handicap: options.handicap } : {}),
    ...(options.deadlineScoring !== undefined ? { deadlineScoring: options.deadlineScoring } : {}),
  };
  if (!isSmallBattle(match) || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || (options.rules !== undefined && !isFourArmyRules(options.rules)))
    return { ok: false, error: '参加軍・チーム・初期条件が不正です。' };
  if (match.handicap) match.handicap = structuredClone(match.handicap);
  if (sourceMapId === 'wide') {
    const fixed = createLatestFourArmyMap32(seed, initialOrder, options.rules, setupVersion === 1 ? 1 : 2);
    if (!fixed.ok) return fixed;
    const map = applyOfficialBattlefieldSetup({
      ...fixed.value,
      id: `${sourceMapId}-multi-${participants.join('-')}-v${layoutVersion}`,
      match,
      pathVersion: 3,
      setup: { ...fixed.value.setup!, version: setupVersion, unitLimitPerArmy: fourArmySetupLimit(setupVersion, 32) },
    });
    applyFourArmyHandicap(map);
    const checked = createFourArmyState(map);
    return checked.ok ? { ok: true, value: map } : checked;
  }
  if (isAsymmetricSource(sourceMapId)) {
    const map = createAsymmetricLayout(sourceMapId, match, seed, options.rules, setupVersion);
    const checked = createFourArmyState(map);
    return checked.ok ? { ok: true, value: map } : checked;
  }
  const { width, height } = expandedBattleDimensions(sourceMapId),
    wide = sourceMapId === 'frontier',
    sea = sourceMapId === 'strait',
    triangular = participants.length === 3;
  const replacementTerrain =
    layoutVersion === EXPANDED_TERRAIN_LAYOUT_VERSION || layoutVersion === FOUR_SITE_ACCESS_LAYOUT_VERSION || isStraitDuelLayout(layoutVersion)
      ? wide
        ? frontierTerrain()
        : straitTerrain(participants.length)
      : undefined;
  const board: FourArmyMap['board'] = {
    width,
    height,
    terrain:
      replacementTerrain?.map((row) => row.map((kind) => ({ kind }))) ??
      Array.from({ length: height }, () => Array.from({ length: width }, () => ({ kind: sea && triangular ? 'sea' : 'plain' }))),
  };
  const put = (p: Position, kind: FourArmyTerrain['kind'], owner?: FourArmyId) => {
    if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) throw Error('Preset outside board');
    board.terrain[p.y]![p.x] = { kind, ...(owner ? { owner } : {}), ...(isPropertyTerrainKind(kind) ? { capturePoints: 20 } : {}) };
  };
  const allHomes: Position[] = triangular
    ? wide
      ? [
          { x: 16, y: 4 },
          { x: 4, y: 16 },
          { x: 28, y: 16 },
        ]
      : [
          { x: 8, y: sea ? 2 : 1 },
          { x: 2, y: 8 },
          { x: 14, y: 8 },
        ]
    : [
        { x: wide ? 3 : 2, y: wide ? 3 : 2 },
        { x: width - (wide ? 4 : 3), y: wide ? 3 : 2 },
        { x: width - (wide ? 4 : 3), y: height - (wide ? 4 : 3) },
        { x: wide ? 3 : 2, y: height - (wide ? 4 : 3) },
      ];
  const slots = participants.length === 2 ? [0, 2] : participants.map((_, i) => i),
    homes = slots.map((i) => allHomes[i]!);
  const local = (i: number, side: number, front: number): Position => {
    const p = homes[i]!;
    if (triangular) return i === 0 ? { x: p.x + side, y: p.y + front } : i === 1 ? { x: p.x + front, y: p.y - side } : { x: p.x - front, y: p.y + side };
    return { x: p.x + (p.x < width / 2 ? 1 : -1) * side, y: p.y + (p.y < height / 2 ? 1 : -1) * front };
  };
  const units: FourArmyMap['units'] = [],
    zones = {} as Record<FourArmyId, { x: number; y: number; width: number; height: number }>;
  const bridges: NonNullable<FourArmyMap['bridges']> = [];
  if (!replacementTerrain && sea && !triangular) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (x === 8 || y === 7) put({ x, y }, 'sea');
  participants.forEach((army, i) => {
    const home = homes[i]!,
      margin = wide ? 4 : 2;
    zones[army] = {
      x: Math.max(0, home.x - margin),
      y: Math.max(0, home.y - margin),
      width: Math.min(width, home.x + margin + 1) - Math.max(0, home.x - margin),
      height: Math.min(height, home.y + (wide ? margin : 3) + 1) - Math.max(0, home.y - margin),
    };
    if (sea && triangular) {
      if (!replacementTerrain) for (let f = -2; f <= 2; f++) for (let side = -2; side <= 2; side++) put(local(i, side, f), 'plain');
      zones[army] = i === 0 ? { x: 6, y: 0, width: 5, height: 6 } : i === 1 ? { x: 0, y: 6, width: 6, height: 5 } : { x: 11, y: 6, width: 6, height: 5 };
    }
    put(home, 'capital', army);
    put(local(i, triangular && (sea || wide || i !== 0) ? 0 : 1, triangular && (sea || wide || i !== 0) ? -2 : 0), 'factory', army);
    put(local(i, 0, triangular ? -1 : 1), 'city', army);
    if (wide) {
      put(local(i, -2, 0), 'airport', army);
      put(local(i, 2, 0), 'city', army);
    }
    if (sea) {
      const port = triangular ? local(i, 0, 2) : { x: home.x < 8 ? 5 : 11, y: home.y < 7 ? 6 : 8 };
      put(port, 'port', army);
      const ship = triangular ? local(i, 0, 3) : { x: port.x, y: 7 };
      // Distinct naval starts on the same connected sea network.
      const shipPosition = triangular ? ship : { x: port.x + (home.y < 7 ? -1 : 1), y: 7 };
      put(shipPosition, 'sea');
      const carrierId = `u${units.length + 2}`;
      for (const [kind, position, embarkedIn] of [
        ['infantry', triangular ? local(i, 0, 1) : local(i, 0, 2), undefined],
        ['landingShip', port, undefined],
        ['infantry', undefined, carrierId],
        [triangular ? 'destroyer' : 'engineer', triangular ? shipPosition : isStraitDuelLayout(layoutVersion) ? home : { x: port.x, y: port.y + (home.y < 7 ? -1 : 1) }, undefined],
      ] as const) {
        const st = unitStats[kind];
        units.push({
          id: `u${units.length + 1}`,
          owner: army,
          kind,
          ...(position ? { position } : {}),
          ...(embarkedIn ? { embarkedIn } : {}),
          hp: 100,
          fuel: st.fuel,
          ammo: st.ammo,
          ...(weaponsForUnit(kind, { ruleVersion: 12 })[1] ? { secondaryAmmo: weaponsForUnit(kind, { ruleVersion: 12 })[1]!.ammo } : {}),
          hasMoved: false,
          hasActed: false,
        });
      }
      // A naval start may extend beyond the land rectangle; cargo shares its carrier's zone.
      const positions = units.filter((u) => u.owner === army && u.position).map((u) => u.position!);
      if (!(triangular && setupVersion === REINFORCED_SETUP)) {
        zones[army] = {
          x: Math.min(home.x, ...positions.map((p) => p.x)),
          y: Math.min(home.y, ...positions.map((p) => p.y)),
          width: Math.max(home.x, ...positions.map((p) => p.x)) - Math.min(home.x, ...positions.map((p) => p.x)) + 1,
          height: Math.max(home.y, ...positions.map((p) => p.y)) - Math.min(home.y, ...positions.map((p) => p.y)) + 1,
        };
      }
    } else {
      const starts: [UnitKind, number, number][] = triangular
        ? [
            ['infantry', -1, 1],
            ['infantry', 1, 1],
            ['recon', 0, 2],
            ['tank', 0, 1],
          ]
        : [['infantry', 0, 2], ['infantry', 1, 1], layoutVersion === FOUR_SITE_ACCESS_LAYOUT_VERSION ? ['recon', 3, 1] : ['recon', 2, 0], ['tank', 2, 1]];
      if (wide) starts.push(['artillery', -1, 2], ['apc', 1, 2], ['antiAir', -2, 1], ['infantry', 2, 2]);
      for (const [kind, s, f] of starts) {
        const st = unitStats[kind];
        units.push({
          id: `u${units.length + 1}`,
          owner: army,
          kind,
          position: local(i, s, f),
          hp: 100,
          fuel: st.fuel,
          ammo: st.ammo,
          ...(weaponsForUnit(kind, { ruleVersion: 12 })[1] ? { secondaryAmmo: weaponsForUnit(kind, { ruleVersion: 12 })[1]!.ammo } : {}),
          ...(kind === 'apc' ? { supplyStock: SUPPLY_CAPACITY } : {}),
          hasMoved: false,
          hasActed: false,
        });
      }
    }
  });
  if (sea && triangular) {
    if (!replacementTerrain) for (let y = 6; y <= 10; y++) for (let x = 6; x <= 10; x++) put({ x, y }, 'plain');
    for (const p of [
      { x: 8, y: 6 },
      { x: 6, y: 8 },
      { x: 10, y: 8 },
    ])
      put(p, 'city');
    put({ x: 8, y: 8 }, 'factory');
    [
      { x: 7, y: 5 },
      { x: 5, y: 7 },
      { x: 11, y: 9 },
    ].forEach((position, i) => bridges.push({ owner: participants[i]!, position }));
  } else if (sea) {
    const crossings = [
      { x: 8, y: 3 },
      { x: 13, y: 7 },
      { x: 8, y: 11 },
      { x: 3, y: 7 },
    ];
    crossings.forEach((position, i) => bridges.push({ owner: participants[i % participants.length]!, position }));
    for (const p of [
      { x: 6, y: 5 },
      { x: 10, y: 5 },
      { x: 10, y: 9 },
      { x: 6, y: 9 },
    ])
      put(p, 'city');
    // The four bridge approaches now have a capturable land supply point each.
    if (layoutVersion === FOUR_SITE_ACCESS_LAYOUT_VERSION) {
      for (const x of [2, 14]) for (const y of [5, 9]) put({ x, y }, 'supplyDepot');
    }
    if (layoutVersion === STRAIT_SUPPLY_LAYOUT_VERSION) {
      // Beach ramps at both bridge exits plus the southeast approach. The
      // trial derives beaches from these plains without changing older maps.
      put({ x: 3, y: 6 }, 'plain');
      put({ x: 13, y: 8 }, 'plain');
      put({ x: 14, y: 8 }, 'plain');
      // A captured depot supplies the adjacent shore; a port only services ships.
      put({ x: 2, y: 5 }, 'supplyDepot');
      put({ x: 14, y: 9 }, 'supplyDepot');
    }
  } else {
    participants.forEach((_army, i) => {
      const distance = wide ? 7 : triangular && match.layoutVersion === 3 && i === 0 ? 3 : 4;
      if (triangular) {
        put(local(i, 0, distance), 'factory');
        put(local(i, -1, distance - 1), 'city');
        put(local(i, 1, distance - 1), 'city');
        for (let f = 3; f < distance; f++) {
          const p = local(i, 0, f);
          if (!board.terrain[p.y]![p.x]!.owner) put(p, 'road');
        }
        for (const side of [-2, 2]) put(local(i, side, 1), 'forest');
      } else {
        put(local(i, 3, 2), 'factory');
        put(local(i, 3, 0), 'city');
        put(local(i, 0, 3), 'city');
        for (const p of [local(i, 4, 1), local(i, 4, 2)]) put(p, 'forest');
      }
      if (sourceMapId === 'outpost') {
        for (const p of [local(i, -1, 3), local(i, 1, 3)]) if (!board.terrain[p.y]![p.x]!.owner) put(p, 'forest');
      }
    });
    if (sourceMapId === 'outpost')
      for (const p of triangular
        ? [
            { x: 8, y: 7 },
            { x: 7, y: 8 },
            { x: 9, y: 8 },
          ]
        : [
            { x: 8, y: 6 },
            { x: 9, y: 6 },
            { x: 8, y: 7 },
            { x: 9, y: 7 },
          ])
        put(p, 'city');
  }
  const map: FourArmyMap = {
    id: `${sourceMapId}-multi-${participants.join('-')}-v${match.layoutVersion}`,
    match,
    board,
    capitals: fourArmyRoster(participants, (_, i) => homes[i]!),
    units,
    players: fourArmyRoster(participants, () => ({ gold: wide ? 10000 : 6000, income: 0 })),
    order: [...match.initialOrder],
    seed,
    pathVersion: 3,
    bridges,
    setup: { version: setupVersion, unitLimitPerArmy: fourArmySetupLimit(setupVersion, width), startZones: zones },
    ...(options.rules ? { rules: structuredClone(options.rules) } : {}),
  };
  if (reinforcements && !addOpeningUnits(map, participants, reinforcements)) return { ok: false, error: '開始区域に増援部隊を配置できません。' };
  applyOfficialBattlefieldSetup(map);
  applyFourArmyHandicap(map);
  const checked = createFourArmyState(map);
  return checked.ok ? { ok: true, value: map } : checked;
}

/** Setup 3 fills empty ground in the existing zones, nearest to each headquarters first. */
function addOpeningUnits(map: FourArmyMap, armies: readonly FourArmyId[], kinds: readonly UnitKind[]): boolean {
  const occupied = new Set(map.units.flatMap((unit) => (unit.position ? [positionKey(unit.position)] : [])));
  for (const bridge of map.bridges ?? []) occupied.add(positionKey(bridge.position));
  for (const army of armies) {
    const zone = map.setup!.startZones[army];
    const capital = map.capitals[army];
    const cells: Position[] = [];
    for (let y = zone.y; y < zone.y + zone.height; y += 1) {
      for (let x = zone.x; x < zone.x + zone.width; x += 1) {
        if (!isPropertyTerrainKind(map.board.terrain[y]![x]!.kind) && !occupied.has(positionKey({ x, y }))) cells.push({ x, y });
      }
    }
    cells.sort((a, b) => manhattanDistance(a, capital) - manhattanDistance(b, capital) || a.y - b.y || a.x - b.x);
    for (const kind of kinds) {
      const position = cells.find((cell) => !occupied.has(positionKey(cell)) && Number.isFinite(terrainRules[map.board.terrain[cell.y]![cell.x]!.kind].movement[kind]));
      if (!position) return false;
      occupied.add(positionKey(position));
      const stats = unitStats[kind];
      const secondary = weaponsForUnit(kind, { ruleVersion: 12 })[1];
      map.units.push({
        id: `u${map.units.length + 1}`,
        owner: army,
        kind,
        position,
        hp: 100,
        fuel: stats.fuel,
        ammo: stats.ammo,
        ...(secondary ? { secondaryAmmo: secondary.ammo } : {}),
        ...(kind === 'apc' ? { supplyStock: SUPPLY_CAPACITY } : {}),
        hasMoved: false,
        hasActed: false,
      });
    }
  }
  return true;
}
