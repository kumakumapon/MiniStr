import { authoredBattlefield, authoredSiteTeam, isAuthoredFourSource, type AuthoredFourSource } from './asymmetricFourSites';
import type { FourArmyMap, FourArmyTerrain } from './fourArmyEngine';
import type { FourArmyId } from './fourArmyFoundation';
import type { ExpandedBattle } from './smallBattle';
import { FOUR_ARMY_SETUP_LIMITS, REINFORCED_SETUP, fourArmySetupLimit, type FourArmySetup } from './fourArmySetup';
import type { FourArmyRules } from './fourArmyRules';
import type { Position, UnitKind } from './types';
import { unitStats } from './units';
import { weaponsForUnit } from './weapons';
import { applyOfficialBattlefieldSetup } from './officialBattlefieldSetup';
import { applyFourArmyHandicap } from './fourArmyHandicap';

export type AsymmetricSource = 'encirclement' | 'crown' | 'canyon' | 'marsh' | 'river' | 'tundra' | AuthoredFourSource;
export function isAsymmetricSource(source: unknown): source is AsymmetricSource {
  return isFixedFourArmySource(source) || source === 'canyon' || source === 'marsh' || source === 'river' || source === 'tundra';
}

export function isFixedFourArmySource(source: unknown): source is 'crown' | 'encirclement' | AuthoredFourSource {
  return source === 'crown' || source === 'encirclement' || isAuthoredFourSource(source);
}

// A–D are permanent site identities within this layout. A row is west to east.
// # mountain, ~ swamp, = road, + forest, f neutral factory, c neutral city, w water, b bridged water.
// Version 4 is regenerated exactly when a recorded match is opened.
const historicalLayouts = {
  canyon: {
    3: [
      '..................',
      '..................',
      '......c.A.........',
      '.....#f...c.......',
      '...++......#......',
      '.....=####=##.....',
      '.....=..=.=.#.....',
      '..==.c=======.==..',
      '......#....c......',
      '...B..f##.........',
      '.........#f..C....',
      '.....c....#.......',
      '.....+.....c......',
      '..................',
    ],
    4: [
      '..................',
      '..................',
      '....#..A...++.....',
      '....##............',
      '.....c...c#..c....',
      '..==c==f====#.....',
      '..........=.f..C..',
      '..B..f##..=.......',
      '.......#..f..c....',
      '....c===c...c.+...',
      '......+.....#.....',
      '.....+....D..#....',
      '..................',
      '..................',
    ],
  },
  marsh: {
    3: [
      '..................',
      '..................',
      '.......c.A........',
      '.....~~f...c......',
      '...++.~...........',
      '.....~=~~~~=~.....',
      '...c.~~.=...~.....',
      '.....===========..',
      '..B..f~...~c......',
      '.......~~..~~.....',
      '....c~...~..f..C..',
      '..........~.+.....',
      '.....+.......c....',
      '..................',
    ],
    4: [
      '..................',
      '..................',
      '....~...A..++.....',
      '....~~............',
      '....c~c...c.......',
      '.....===f===~c=...',
      '..B..f...~=.~.....',
      '......~~.~=.f..C..',
      '....c..~f.=.~.....',
      '....=~c...c~=c+...',
      '......+...=.~.....',
      '.....+..D.=..~....',
      '..................',
      '..................',
    ],
  },
} as const;

const layouts = {
  canyon: {
    3: [
      '..................',
      '..................',
      '........A.........',
      '..##..........#...',
      '....##c.f..#.#....',
      '......#.=.#.......',
      '........=.........',
      '..+.====.====.....',
      '........=.........',
      '...B.f..=..f.C....',
      '..................',
      '...#c.+......c....',
      '..................',
      '..................',
    ],
    4: [
      '..................',
      '..................',
      '..................',
      '..#.....A.........',
      '...##...=...##....',
      '.....#..=..#......',
      '......c.=.........',
      '..+.B===f===C.....',
      '........=.c...+...',
      '........=..#......',
      '...#.#..=...#.....',
      '......+.D.........',
      '..................',
      '..................',
    ],
  },
  marsh: {
    3: [
      '..................',
      '..................',
      '........A.........',
      '..~~...f.c....~...',
      '....~~.....~.~....',
      '......~.=.~.......',
      '........=.........',
      '....c.==.====.....',
      '...B....=.....+...',
      '.....f..=.f.C.....',
      '...........c......',
      '...~..+......~....',
      '..................',
      '..................',
    ],
    4: [
      '..................',
      '..................',
      '..................',
      '..~.....A.........',
      '...~~...=...~~....',
      '.....~..=..~......',
      '......c.=.........',
      '..+.B===f===C.....',
      '........=.c...+...',
      '........=..~......',
      '...~.~..=...~.....',
      '......+.D.........',
      '..................',
      '..................',
    ],
  },
  river: {
    3: [
      '..................',
      '..................',
      '........A.........',
      '..................',
      '...=.c...=+...=...',
      '...=.+...=f.c.=...',
      'wwwbwwwwwbwwwwbwww',
      '...=...f.=..+.=...',
      '...=.c.+.=....=...',
      '...B.......c..C...',
      '..................',
      '..................',
      '..................',
      '..................',
    ],
    4: [
      '..................',
      '..................',
      '.....A............',
      '..............C...',
      '...=.c...=+...=...',
      '...=.+...=f.c.=...',
      'wwwbwwwwwbwwwwbwww',
      '...=...f.=..+.=...',
      '...=.c.+.=....=...',
      '...B.......c......',
      '..................',
      '............D.....',
      '..................',
      '..................',
    ],
  },
  tundra: {
    3: [
      '..................',
      '..................',
      '........A.........',
      '..................',
      '......c.=.c.......',
      '...##...f...##....',
      '.....##.=.##......',
      '..+.+...=...+..+..',
      '....=========.....',
      '.....c..=...c.....',
      '...B..........C...',
      '..................',
      '..................',
      '..................',
    ],
  },
} as const;

export const RIDGE_AND_WETLAND_LAYOUT_VERSION = 22;
export const BALANCED_PASS_LAYOUT_VERSION = 29;
export const PASS_APPROACH_LAYOUT_VERSION = 30;
export const PASS_ACCESS_LAYOUT_VERSION = 31;
const usesPassApproach = (version: unknown) => version === PASS_APPROACH_LAYOUT_VERSION || version === PASS_ACCESS_LAYOUT_VERSION;
export function validPassLayout(source: 'canyon' | 'marsh', count: number, version: unknown): boolean {
  return (
    version === 4 ||
    version === RIDGE_AND_WETLAND_LAYOUT_VERSION ||
    (version === BALANCED_PASS_LAYOUT_VERSION && (count === 3 || source === 'marsh')) ||
    version === PASS_APPROACH_LAYOUT_VERSION ||
    (version === PASS_ACCESS_LAYOUT_VERSION && count === 4)
  );
}
export function isPassLayout(version: unknown): boolean {
  return version === RIDGE_AND_WETLAND_LAYOUT_VERSION || version === BALANCED_PASS_LAYOUT_VERSION || usesPassApproach(version);
}
export const isRidgeOrWetland = (source: unknown): source is 'canyon' | 'marsh' => source === 'canyon' || source === 'marsh';

// Slot D becomes a neutral town in a three-army match. Keep the same three
// passes and causeway when changing the number of armies.
const themedLayouts = {
  canyon: [
    '.......####.......',
    '.......####.......',
    '......A====.......',
    '....======c===.+..',
    '....+..####.......',
    '.....c.####...+...',
    '...+..=+==+=......',
    '...====f==f====...',
    '...B...####...C...',
    '.......###........',
    '......+=c===+.....',
    '....c...##D..c....',
    '.......####...+...',
    '.......####.......',
  ],
  marsh: [
    '..................',
    '......+...........',
    '....===cA=====....',
    '....=~~~..~~~=....',
    '...+=~~~.~~~~=....',
    '....c~~~~~~~~f+...',
    '....=~~~~~~~~=....',
    '...B====f=====C...',
    '....=~~~~~~~~=....',
    '....f~~~~.~~~c+...',
    '...+=~~~..~~~=....',
    '....=====Dc===....',
    '...........+......',
    '..................',
  ],
} as const;

// Keep v22 immutable: archives reconstruct the original terrain from the layout ID.
// In a three-way battle the vacant southern site is still a neutral city.
function balancedPassRows(source: 'canyon' | 'marsh', count: 3 | 4) {
  const rows: string[] = [...themedLayouts[source]];
  if (source === 'canyon') {
    // Move the northern force into the pass and trade the eastern factory for
    // the northern city. Neither the initial armies nor the property totals change.
    rows[2] = '......==A==.......';
    rows[3] = '....======f===.+..';
    rows[4] = '....+..#=##.......';
    rows[7] = '...====f==c====...';
  } else {
    if (count === 3) {
      // Move the two flanks toward the empty south and away from the northern HQ.
      rows[4] = '...+=~~~f~~~~=....';
      rows[5] = '....c~~~~~~~~c+...';
      rows[7] = '...=====f======...';
      rows[9] = '...Bc~~~~.~~~cC+..';
    }
    // Retain the northern ring road in four-army games. Only the southern bank needs support.
    rows[10] = '...+=~~~.f~~~=....';
  }
  return rows;
}

// Recorded games reconstruct their board from the layout number. The four-army
// canyon still used layout 22 when the other three openings moved to 29.
function passRows(source: 'canyon' | 'marsh', count: 3 | 4, version: number) {
  if (version === RIDGE_AND_WETLAND_LAYOUT_VERSION) return themedLayouts[source];
  const rows = source === 'canyon' && count === 4 ? [...themedLayouts.canyon] : balancedPassRows(source, count);
  if (version === BALANCED_PASS_LAYOUT_VERSION) return rows;
  if (source === 'canyon') {
    if (count === 3) {
      // Place the contested factory one step farther along the eastern road.
      rows[3] = '....=======f==.+..';
    } else {
      // Separate the two closest headquarters without closing a pass.
      rows[0] = '......#####.......';
      rows[2] = '......=A===.......';
      rows[4] = '....+..=###.......';
      // The western flank can contest the town without approaching the northern road.
      if (version === PASS_ACCESS_LAYOUT_VERSION) rows[5] = '....c..####...+...';
      rows[7] = '...====f==f====C..';
      rows[8] = '...B...####.......';
      rows[11] = '....c...##=..c....';
      rows[12] = '.......###D...+...';
    }
  } else if (count === 3) {
    rows[10] = '...+=~~f.~~~~=....';
  } else {
    // Add one neutral city to the northern ring, keeping factory access unchanged.
    rows[2] = '....===cAc====....';
  }
  return rows;
}

const ground: Record<string, FourArmyTerrain['kind']> = {
  w: 'sea',
  b: 'sea',
  '.': 'plain',
  '#': 'mountain',
  '~': 'swamp',
  '=': 'road',
  '+': 'forest',
  f: 'factory',
  c: 'city',
  p: 'port',
  a: 'airport',
  d: 'supplyDepot',
};
const forward = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;
type SiteUnit = readonly [kind: UnitKind, side: number, front: number, embarked?: true];
type SiteFacility = readonly [kind: 'factory' | 'city' | 'airport' | 'port' | 'supplyDepot', side: number, front: number];
interface SiteResources {
  readonly gold: number;
  readonly units: readonly SiteUnit[];
  readonly facilities: readonly SiteFacility[];
}

const standardSite: SiteResources = {
  gold: 6000,
  units: [
    ['infantry', -1, 1],
    ['infantry', 1, 1],
    ['recon', 0, 2],
    ['tank', 0, 1],
  ],
  facilities: [
    ['factory', -1, 0],
    ['city', 0, -1],
  ],
};
const supportedNorthernSite: SiteResources = { ...standardSite, gold: 11000, units: [...standardSite.units, ['infantry', 0, 0]] };
const supportedLeveeSite: SiteResources = { ...standardSite, gold: 9000, units: [...standardSite.units, ['infantry', 0, 0]] };
const centralSite: SiteResources = {
  gold: 8000,
  units: [
    ['infantry', -1, -1],
    ['infantry', 1, 1],
    ['rocket', 0, -1],
    ['tank', 1, 0],
    ['heavyTank', 0, 0],
    ['mech', -1, 1],
    ['tank', 0, 2],
  ],
  facilities: [...standardSite.facilities, ['city', -2, 0], ['city', 2, 0], ['city', -1, -1], ['city', 1, -1]],
};

export const encirclementHegemonLimit = FOUR_ARMY_SETUP_LIMITS[1].hegemon;
export const encirclementAllianceLimit = FOUR_ARMY_SETUP_LIMITS[1].alliance;

const hegemonSite: SiteResources = {
  gold: 16000,
  units: [
    ['infantry', -1, 1],
    ['infantry', 1, 1],
    ['rocket', 0, 0],
    ['tank', 1, 0],
    ['heavyTank', -1, 0],
    ['heavyTank', 0, 2],
    ['antiAir', 0, 1],
    ['bomber', 0, -1],
    ['mech', -1, 2],
    ['heavyTank', 1, 2],
  ],
  facilities: [
    ['factory', -2, 0],
    ['factory', 2, 0],
    ['airport', 0, -1],
    ['city', -3, 0],
    ['city', 3, 0],
    ['city', -2, 2],
    ['city', 2, 2],
    ['city', -2, -1],
    ['city', 2, -1],
  ],
};

export function siteTeam(source: ExpandedBattle['sourceMapId'], sites: readonly FourArmyId[], army: FourArmyId): FourArmyId {
  if (isAuthoredFourSource(source)) return authoredSiteTeam(source, sites, army);
  return (source === 'tundra' || source === 'encirclement') && army !== sites[0] ? sites[1]! : army;
}

export function startingSiteResources(source: AsymmetricSource, site: number, layoutVersion?: number): SiteResources {
  if (isAuthoredFourSource(source)) return authoredBattlefield(source, layoutVersion).sites[site]!;
  if (isPassLayout(layoutVersion) && isRidgeOrWetland(source)) {
    if (site === 0) return supportedNorthernSite;
    // A small reserve for the western approach without moving the shared factory.
    if (source === 'marsh' && layoutVersion === PASS_ACCESS_LAYOUT_VERSION && site === 1) return { ...standardSite, gold: 7000 };
    if (source === 'marsh' && site === 3) return supportedLeveeSite;
  }
  if (site !== 0) return standardSite;
  return source === 'encirclement' ? hegemonSite : source === 'crown' ? centralSite : standardSite;
}

// Version 6 has four permanent sites. All relative offsets below refer to the site's approach direction.
const crownRows = [
  '++##..........##++',
  '+.................',
  '.....c......c.....',
  '....B.=....=.C....',
  '..c...=c..c=...c..',
  '....===....===....',
  '.....===A====.....',
  '....=...=....=....',
  '..c.=...=....=.c..',
  '....==..=...==....',
  '..+...........+...',
  '...#.....D....#...',
  '...+..........+...',
  '....#...++...#....',
] as const;

// Version 7 fixes the two teams to their sites. The ridge has three crossings.
const encirclementRows = [
  '..##..........##..',
  '...+..........+...',
  '........A.........',
  '..====..=..=====..',
  '..=..c..=..c...=..',
  '###=####=#####=###',
  '...=....=.....=...',
  '..c=....=.....=c..',
  '..B==...c...===C..',
  '....====.=====....',
  '......+.=.+.......',
  '........D.........',
  '...+..........+...',
  '..................',
] as const;

function sitePosition(home: Position, site: number, side: number, front: number): Position {
  const d = forward[site]!;
  return { x: home.x + front * d.x + side * d.y, y: home.y + front * d.y - side * d.x };
}
export function asymmetricBoard(source: AsymmetricSource, siteArmies: readonly FourArmyId[], layoutVersion = 5) {
  const count = siteArmies.length === 3 ? 3 : 4;
  const rows = isAuthoredFourSource(source)
    ? authoredBattlefield(source, layoutVersion).terrain
    : source === 'encirclement'
      ? encirclementRows
      : source === 'crown'
        ? crownRows
        : source === 'tundra'
          ? layouts.tundra[3]
          : isRidgeOrWetland(source) && isPassLayout(layoutVersion)
            ? passRows(source, count, layoutVersion)
            : layoutVersion === 4 && source !== 'river'
              ? historicalLayouts[source][count]
              : layouts[source][count];
  const bridges: NonNullable<FourArmyMap['bridges']> = [];
  const homes = {} as FourArmyMap['capitals'];
  const terrain = rows.map((row, y) =>
    Array.from(row, (tile, x): FourArmyTerrain => {
      const site = 'ABCD'.indexOf(tile);
      if (site >= 0) {
        const owner = siteArmies[site];
        if (!owner) return { kind: 'city', capturePoints: 20 };
        homes[owner] = { x, y };
        return { kind: 'capital', owner, capturePoints: 20 };
      }
      if (tile === 'b') bridges.push({ owner: siteArmies[bridges.length % siteArmies.length]!, position: { x, y } });
      const kind = ground[tile]!;
      return kind === 'city' || kind === 'factory' || kind === 'port' || kind === 'airport' || kind === 'supplyDepot' ? { kind, capturePoints: 20 } : { kind };
    }),
  );
  siteArmies.forEach((army, site) => {
    for (const [kind, side, front] of startingSiteResources(source, site, layoutVersion).facilities) {
      const p = isAuthoredFourSource(source) ? { x: side, y: front } : sitePosition(homes[army], site, side, front);
      terrain[p.y]![p.x] = { kind, owner: army, capturePoints: 20 };
    }
  });
  return { board: { width: rows[0]!.length, height: rows.length, terrain }, homes, bridges };
}

export function createAsymmetricLayout(
  source: AsymmetricSource,
  match: ExpandedBattle,
  seed: number,
  rules?: FourArmyRules,
  setupVersion: FourArmySetup['version'] = 1,
): FourArmyMap {
  const siteArmies = match.siteArmies!;
  const { board, homes, bridges } = asymmetricBoard(source, siteArmies, match.layoutVersion);
  const units: FourArmyMap['units'] = [];
  const players = {} as FourArmyMap['players'];
  const startZones = {} as NonNullable<FourArmyMap['setup']>['startZones'];
  siteArmies.forEach((army, site) => {
    if (match.version === 4 && !match.participants.includes(army)) {
      for (const row of board.terrain) {
        for (const tile of row) {
          if (tile.owner !== army) continue;
          delete tile.owner;
          if (tile.kind === 'capital') tile.kind = 'city';
        }
      }
      delete (homes as Partial<typeof homes>)[army];
      return;
    }
    const resources = startingSiteResources(source, site, match.layoutVersion);
    const local = (side: number, front: number) => (isAuthoredFourSource(source) ? { x: side, y: front } : sitePosition(homes[army], site, side, front));
    const first = local(-1, -1),
      last = local(1, 2);
    startZones[army] = { x: Math.min(first.x, last.x), y: Math.min(first.y, last.y), width: Math.abs(last.x - first.x) + 1, height: Math.abs(last.y - first.y) + 1 };
    // The pass itself has no free plain or forest. Include both shoulders for the optional infantry and recon.
    if (
      source === 'canyon' &&
      (match.layoutVersion === BALANCED_PASS_LAYOUT_VERSION || (usesPassApproach(match.layoutVersion) && siteArmies.length === 3)) &&
      setupVersion === REINFORCED_SETUP &&
      site === 0
    )
      startZones[army] = { x: 6, y: 1, width: 6, height: 4 };
    // The southern HQ now backs onto the ridge. Keep two legal reinforcement tiles on its eastern side.
    if (source === 'canyon' && usesPassApproach(match.layoutVersion) && setupVersion === REINFORCED_SETUP && site === 3) startZones[army] = { x: 9, y: 10, width: 4, height: 4 };
    if (isAuthoredFourSource(source)) {
      const positions = [homes[army], ...resources.units.map(([, x, y]) => ({ x, y }))];
      const xs = positions.map((p) => p.x),
        ys = positions.map((p) => p.y);
      const x = Math.min(...xs),
        y = Math.min(...ys);
      startZones[army] = { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 };
    }
    if (match.arrival?.army === army) startZones[army] = { ...match.arrival.zone };
    if (match.version === 4 && source === 'delayed-power' && site === authoredBattlefield(source, match.layoutVersion).arrival?.site)
      startZones[army] = { ...authoredBattlefield(source, match.layoutVersion).arrival!.zone };
    players[army] = { gold: resources.gold, income: 0 };
    for (const [kind, side, front, embarked] of resources.units) {
      // Give one eastern infantry unit a head start towards the neutral factory.
      // The offset follows the physical site even when players swap armies.
      const approach = source === 'canyon' && match.layoutVersion === PASS_ACCESS_LAYOUT_VERSION && site === 2 && kind === 'infantry' && side === -1;
      const position = local(side, approach ? front + 1 : front);
      const carrier = embarked ? units.find((u) => u.owner === army && u.kind === 'landingShip' && u.position?.x === position.x && u.position.y === position.y) : undefined;
      if (embarked && !carrier) throw Error('Missing starting landing ship');
      const stats = unitStats[kind],
        secondary = weaponsForUnit(kind, { ruleVersion: 12 })[1];
      units.push({
        id: `u${units.length + 1}`,
        owner: army,
        kind,
        ...(carrier ? { embarkedIn: carrier.id } : { position }),
        hp: 100,
        fuel: stats.fuel,
        ammo: stats.ammo,
        ...(secondary ? { secondaryAmmo: secondary.ammo } : {}),
        hasMoved: false,
        hasActed: false,
      });
    }
  });
  const map = applyOfficialBattlefieldSetup({
    id: `${source}-multi-${match.participants.join('-')}-v${match.layoutVersion}`,
    match,
    board,
    capitals: homes,
    units,
    players,
    order: [...match.initialOrder],
    seed,
    pathVersion: 3,
    bridges: match.version === 4 ? bridges.filter((bridge) => match.participants.includes(bridge.owner)) : bridges,
    setup: { version: setupVersion, unitLimitPerArmy: fourArmySetupLimit(setupVersion, board.width, source), startZones },
    ...(rules ? { rules: structuredClone(rules) } : {}),
  });
  return applyFourArmyHandicap(map);
}
