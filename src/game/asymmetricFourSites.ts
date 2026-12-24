import { revisedFourSites } from './revisedFourSites';
import type { FourArmyId } from './fourArmyFoundation';
import type { UnitKind } from './types';
import type { FourArmyHoldObjective } from './fourArmyObjective';
import type { FourArmyStartZone } from './fourArmySetup';
import type { Position } from './types';

type Facility = 'factory' | 'city' | 'airport' | 'port' | 'supplyDepot';
type SiteUnit = readonly [kind: UnitKind, x: number, y: number, embarked?: true];
type SiteFacility = readonly [kind: Facility, x: number, y: number];
export interface NewSiteResources {
  readonly gold: number;
  readonly units: readonly SiteUnit[];
  readonly facilities: readonly SiteFacility[];
}
type Copy = readonly [japanese: string, english: string];
export interface Battlefield {
  title: Copy;
  briefing: Copy;
  terrain: readonly string[];
  regions: readonly Copy[];
  teams?: readonly [number, number, number, number];
  teamNames?: readonly Copy[];
  theme: 'coastal' | 'temperate';
  objective?: FourArmyHoldObjective;
  armyCounts?: readonly (3 | 4)[];
  defenseSite?: number;
  arrival?: { site: number; round: number; zone: FourArmyStartZone; capital: Position };
  sites: readonly [NewSiteResources, NewSiteResources, NewSiteResources, NewSiteResources];
}

export const authoredFourSites = {
  'ocean-alliance': {
    title: ['海洋同盟と大陸同盟', 'Oceanic and Continental Alliances'],
    briefing: [
      '北島と南島の海洋同盟は前線の輸送艦に歩兵を乗せた状態から大陸の両岸を狙う。大陸同盟の西軍と東軍は街道で合流でき、港から島を攻められる。固定2対2。最後の生存チームが勝利する。',
      'The oceanic allies begin with infantry aboard transports off separate northern and southern islands. Their continental opponents can reinforce one another overland or sail from their own ports. Teams are fixed at two versus two; the last team standing wins.',
    ],
    theme: 'coastal',
    teams: [0, 0, 2, 2],
    teamNames: [
      ['海洋同盟', 'Oceanic alliance'],
      ['海洋同盟', 'Oceanic alliance'],
      ['大陸同盟', 'Continental alliance'],
      ['大陸同盟', 'Continental alliance'],
    ],
    regions: [
      ['北島・大陸北岸への航路', 'North island · route to the north shore'],
      ['南島・大陸南岸への航路', 'South island · route to the south shore'],
      ['大陸西・街道と西の港', 'West mainland · highway and western port'],
      ['大陸東・街道と東の港', 'East mainland · highway and eastern port'],
    ],
    terrain: [
      'wwwwwwwwwwwwwwwwww',
      'wwww......wwwwwwww',
      'www...A....wwwwwww',
      'www........wwwwwww',
      'wwwwwwwwwwwwwwwwww',
      'ww....=c..==...www',
      'w..C===========D.w',
      'w...=.c...c.=....w',
      'w.....===c=......w',
      'ww.......c......ww',
      'wwwwwwwwwwwwwwwwww',
      'wwwwww...B.....www',
      'wwwww..........www',
      'wwwwwwwwwwwwwwwwww',
    ],
    sites: [
      {
        gold: 10500,
        facilities: [
          ['factory', 6, 1],
          ['city', 5, 2],
          ['port', 4, 3],
          ['port', 9, 3],
        ],
        units: [
          ['infantry', 4, 3],
          ['landingShip', 4, 4],
          ['landingShip', 9, 4],
          ['infantry', 9, 4, true],
          ['battleship', 6, 4],
          ['tank', 6, 3],
          ['mech', 7, 3],
        ],
      },
      {
        gold: 10500,
        facilities: [
          ['factory', 9, 12],
          ['city', 10, 12],
          ['port', 7, 11],
          ['port', 13, 11],
        ],
        units: [
          ['infantry', 7, 11],
          ['landingShip', 7, 10],
          ['landingShip', 12, 10],
          ['infantry', 12, 10, true],
          ['battleship', 10, 10],
          ['tank', 10, 11],
          ['mech', 11, 11],
        ],
      },
      {
        gold: 4000,
        facilities: [
          ['factory', 2, 6],
          ['city', 2, 7],
          ['city', 3, 8],
          ['port', 3, 5],
        ],
        units: [
          ['infantry', 4, 5],
          ['infantry', 5, 6],
          ['tank', 4, 6],
          ['recon', 3, 7],
          ['landingShip', 3, 5],
          ['destroyer', 1, 5],
        ],
      },
      {
        gold: 4000,
        facilities: [
          ['factory', 16, 7],
          ['city', 15, 8],
          ['city', 15, 7],
          ['port', 14, 9],
        ],
        units: [
          ['infantry', 14, 6],
          ['infantry', 14, 8],
          ['tank', 13, 7],
          ['recon', 13, 8],
          ['landingShip', 14, 10],
          ['destroyer', 16, 9],
        ],
      },
    ],
  },
  'sandwiched-alliance': {
    title: ['挟まれた同盟', 'Sandwiched Alliance'],
    briefing: [
      '中央の西軍と東軍は同盟を結び、北軍と南軍はそれぞれ単独で戦う。両側の中立都市へは北軍・南軍ともに別々の道を取れる。固定1対1対2。',
      'The central west and east armies form an alliance. North and south fight independently against both the alliance and each other. Separate roads let the two independent armies contest neutral towns on either flank.',
    ],
    theme: 'temperate',
    teams: [0, 1, 1, 3],
    teamNames: [
      ['北の単独軍', 'Northern independent'],
      ['中央同盟', 'Central alliance'],
      ['中央同盟', 'Central alliance'],
      ['南の単独軍', 'Southern independent'],
    ],
    regions: [
      ['北・北部の街道', 'North · northern highway'],
      ['西中部・西の平原', 'Central west · western plains'],
      ['東中部・東の平原', 'Central east · eastern plains'],
      ['南・南部の街道', 'South · southern highway'],
    ],
    terrain: [
      '..+............+..',
      '.....====A===.....',
      '..==...=...=...=..',
      '..=c...=...=..c=..',
      '..=..~~=...=~~.=..',
      '..=...==...==..=..',
      '..=.B==..f.==C.=..',
      '..=..===...===.=..',
      '..=....=...=...=..',
      '..=..~~=...=~~.=..',
      '..=c...=...=..c=..',
      '..====.=...=.===..',
      '.....====D===.....',
      '..+............+..',
    ],
    sites: [
      {
        gold: 10000,
        facilities: [
          ['factory', 7, 1],
          ['factory', 11, 1],
          ['city', 9, 0],
          ['city', 5, 2],
        ],
        units: [
          ['infantry', 7, 2],
          ['infantry', 11, 2],
          ['tank', 8, 2],
          ['artillery', 9, 2],
          ['mech', 10, 2],
        ],
      },
      {
        gold: 5000,
        facilities: [
          ['factory', 4, 5],
          ['city', 3, 7],
        ],
        units: [
          ['infantry', 4, 7],
          ['infantry', 5, 5],
          ['tank', 5, 6],
          ['artillery', 6, 6],
        ],
      },
      {
        gold: 5000,
        facilities: [
          ['factory', 13, 7],
          ['city', 14, 5],
        ],
        units: [
          ['infantry', 12, 7],
          ['infantry', 13, 5],
          ['tank', 12, 6],
          ['artillery', 13, 8],
        ],
      },
      {
        gold: 10000,
        facilities: [
          ['factory', 7, 12],
          ['factory', 11, 12],
          ['city', 9, 13],
          ['city', 13, 11],
        ],
        units: [
          ['infantry', 7, 11],
          ['infantry', 11, 11],
          ['tank', 8, 11],
          ['artillery', 9, 11],
          ['mech', 10, 11],
        ],
      },
    ],
  },
  'four-homelands': {
    title: ['四つの国土', 'Four Homelands'],
    briefing: [
      '北西の平原軍は工場2か所、北東の山岳軍は歩兵と砲兵、南西の水郷軍は水路と港、南東の群島軍は艦船と航空機を使う。群島の歩兵は輸送艦や輸送ヘリで本土へ進める。',
      'The northwest plains supply armour, the northeast mountains favor infantry and artillery, and the southwest wetlands favor river fleets. In the southeast, island infantry can reach the mainland by landing ship or helicopter.',
    ],
    theme: 'coastal',
    regions: [
      ['北西・道路の平原', 'Northwest · open roads'],
      ['北東・山岳と森', 'Northeast · mountain woods'],
      ['南西・水郷と港', 'Southwest · channels and ports'],
      ['南東・沖合の群島', 'Southeast · offshore islands'],
    ],
    terrain: [
      '.....=......#.+.#.',
      '..A========.+B..#.',
      '..==....#..+..+.#.',
      '...=c..#...#...+..',
      '..=======c====....',
      '...=...==..=......',
      '....==.c...=..cwww',
      'www~..===...wwwwww',
      'ww~~ww~=...wwwwwww',
      'w~~~~w~~=..www...w',
      'w~C~~w~~=..ww....w',
      'ww~~~w~~=...w.D..w',
      'www~~~~~...www...w',
      'wwwwwwwwwwwwwwwwww',
    ],
    sites: [
      {
        gold: 6000,
        facilities: [
          ['factory', 2, 2],
          ['factory', 5, 1],
          ['city', 3, 1],
        ],
        units: [
          ['infantry', 3, 2],
          ['infantry', 4, 3],
          ['tank', 5, 2],
          ['tank', 5, 3],
          ['artillery', 2, 3],
        ],
      },
      {
        gold: 6000,
        facilities: [
          ['factory', 13, 2],
          ['city', 14, 1],
          ['city', 15, 3],
        ],
        units: [
          ['infantry', 12, 2],
          ['infantry', 13, 3],
          ['mech', 14, 3],
          ['artillery', 12, 3],
          ['antiAir', 14, 2],
        ],
      },
      {
        gold: 8000,
        facilities: [
          ['factory', 3, 10],
          ['port', 3, 9],
          ['port', 2, 11],
        ],
        units: [
          ['infantry', 3, 8],
          ['infantry', 3, 11],
          ['landingShip', 4, 8],
          ['landingShip', 2, 12],
          ['destroyer', 1, 11],
          ['mech', 4, 10],
        ],
      },
      {
        gold: 12500,
        facilities: [
          ['airport', 15, 11],
          ['port', 14, 9],
          ['port', 16, 12],
        ],
        units: [
          ['infantry', 14, 9],
          ['infantry', 16, 12],
          ['landingShip', 14, 8],
          ['landingShip', 16, 13],
          ['transportHelicopter', 16, 11],
          ['destroyer', 12, 11],
          ['bomber', 14, 10],
        ],
      },
    ],
  },
  'canal-crossroads': {
    title: ['運河の要衝', 'Canal Crossing'],
    briefing: [
      '運河を横断できる中央都市を占領し、ラウンド終了時に4回連続で所有した軍が勝利する。西岸の要衝に近い軍は領土が狭く、離れた3軍は中立都市を確保して攻められる。',
      'Capture the city on the canal crossing and own it at four consecutive round endings to win. The closest army has little territory; the more distant armies can advance through neutral towns.',
    ],
    theme: 'coastal',
    objective: { type: 'hold', position: { x: 8, y: 7 }, rounds: 4 },
    regions: [
      ['西岸中央・要衝への近道', 'Central west bank · closest to the crossing'],
      ['北西・北西の街道網', 'Northwest · western highways'],
      ['北東・東岸の都市', 'Northeast · eastern towns'],
      ['南東・南の街道', 'Southeast · southern road'],
    ],
    terrain: [
      '..+.....w.....+...',
      '........w.........',
      '..B.=...w...=.C...',
      '....=c..w..c=.....',
      '....==..w..==.....',
      '..c..=..w..=..c...',
      '....A==.w.=.==....',
      '...=====c=====....',
      '..c..=..w..=..c...',
      '....==..w..==.....',
      '.....c..w..c=.....',
      '........w...=.....',
      '........w...=.D...',
      '..+.....w.....+...',
    ],
    sites: [
      {
        gold: 8000,
        facilities: [
          ['factory', 3, 6],
          ['city', 4, 5],
        ],
        units: [
          ['infantry', 5, 7],
          ['heavyTank', 5, 6],
          ['artillery', 4, 7],
          ['recon', 4, 8],
          ['infantry', 3, 8],
        ],
      },
      {
        gold: 6000,
        facilities: [
          ['factory', 3, 2],
          ['city', 2, 3],
          ['city', 4, 1],
        ],
        units: [
          ['infantry', 4, 3],
          ['infantry', 5, 3],
          ['tank', 3, 4],
          ['recon', 4, 4],
          ['artillery', 1, 2],
        ],
      },
      {
        gold: 7500,
        facilities: [
          ['factory', 15, 2],
          ['city', 14, 3],
          ['city', 15, 4],
        ],
        units: [
          ['infantry', 12, 3],
          ['infantry', 11, 4],
          ['tank', 12, 4],
          ['recon', 12, 5],
          ['artillery', 13, 4],
        ],
      },
      {
        gold: 8800,
        facilities: [
          ['factory', 15, 12],
          ['city', 14, 11],
          ['city', 13, 12],
        ],
        units: [
          ['infantry', 12, 10],
          ['mech', 11, 9],
          ['tank', 12, 11],
          ['recon', 12, 9],
          ['artillery', 13, 10],
        ],
      },
    ],
  },
  'delayed-power': {
    title: ['遅れて来る列強', 'The Late-Arriving Power'],
    briefing: [
      '北・西・東の3軍が先に開戦する。南軍は第8ラウンドから、南の予約区域が空いていれば資金と増援を持って参入する。区域が他軍に占有されている間は次のラウンドへ延期する。',
      'North, west and east begin the war. At round eight the southern power can bring in its starting forces and funds if its reserved area is clear. Occupation postpones its arrival until a later round.',
    ],
    theme: 'temperate',
    arrival: { site: 3, round: 8, zone: { x: 5, y: 12, width: 9, height: 2 }, capital: { x: 9, y: 13 } },
    regions: [
      ['北・北の街道', 'North · northern highways'],
      ['西・西の迂回路', 'West · western approach'],
      ['東・東の都市群', 'East · eastern towns'],
      ['南・南の予備区域', 'South · reserve area'],
    ],
    terrain: [
      '...+.........+....',
      '.....====A===.....',
      '..=..c...=...c.=..',
      '..=...#.===.#..=..',
      '..=..##.=.=.##.=..',
      '..B==c..=.=..c=C..',
      '.....=..=.=..=....',
      '..c..========..c..',
      '......+..=.+......',
      '....c....=..c.....',
      '....##=#####=##...',
      '.....c==...=c.....',
      '....+........+....',
      '.........D........',
    ],
    sites: [
      {
        gold: 6000,
        facilities: [
          ['factory', 7, 1],
          ['city', 9, 0],
        ],
        units: [
          ['infantry', 8, 2],
          ['infantry', 10, 2],
          ['tank', 9, 2],
          ['artillery', 9, 3],
        ],
      },
      {
        gold: 6000,
        facilities: [
          ['factory', 2, 4],
          ['city', 1, 5],
        ],
        units: [
          ['infantry', 3, 4],
          ['infantry', 3, 6],
          ['tank', 3, 5],
          ['recon', 4, 6],
        ],
      },
      {
        gold: 6000,
        facilities: [
          ['factory', 15, 4],
          ['city', 16, 5],
        ],
        units: [
          ['infantry', 14, 4],
          ['infantry', 14, 6],
          ['tank', 14, 5],
          ['recon', 13, 6],
        ],
      },
      {
        gold: 15000,
        facilities: [
          ['factory', 7, 13],
          ['city', 10, 13],
          ['city', 11, 13],
        ],
        units: [
          ['infantry', 7, 12],
          ['infantry', 11, 12],
          ['tank', 8, 12],
          ['heavyTank', 9, 12],
          ['artillery', 10, 12],
          ['apc', 12, 13],
        ],
      },
    ],
  },
  ...revisedFourSites,
} as const satisfies Record<string, Battlefield>;

export type AuthoredFourSource = keyof typeof authoredFourSites;
export const authoredFourSources = Object.keys(authoredFourSites) as AuthoredFourSource[];
export const isAuthoredFourSource = (source: unknown): source is AuthoredFourSource => typeof source === 'string' && Object.hasOwn(authoredFourSites, source);
const originalDelayed = authoredFourSites['delayed-power'];
const balancedDelayed: Battlefield = {
  ...originalDelayed,
  terrain: originalDelayed.terrain.map((row, y) => (y === 5 ? row.replace('B', 'c') : y === 7 ? '..B..========..c..' : row)),
  sites: [
    {
      ...originalDelayed.sites[0],
      facilities: [...originalDelayed.sites[0].facilities, ['city', 6, 2]],
      units: [...originalDelayed.sites[0].units, ['mech', 7, 2]],
    },
    {
      ...originalDelayed.sites[1],
      gold: 7500,
      facilities: [
        ['factory', 2, 6],
        ['city', 1, 5],
        ['city', 3, 7],
      ],
      units: [
        ['infantry', 2, 5],
        ['infantry', 3, 6],
        ['tank', 3, 5],
        ['artillery', 4, 6],
        ['mech', 5, 6],
      ],
    },
    originalDelayed.sites[2],
    {
      ...originalDelayed.sites[3],
      gold: 8000,
      units: [
        ['infantry', 7, 12],
        ['infantry', 11, 12],
        ['tank', 8, 12],
        ['engineer', 9, 12],
        ['artillery', 10, 12],
        ['recon', 12, 13],
      ],
    },
  ],
};

const replaceTerrain = (rows: readonly string[], changes: readonly [x: number, y: number, tile: string][]) =>
  rows.map((row, y) => [...row].map((tile, x) => changes.find(([cx, cy]) => x === cx && y === cy)?.[2] ?? tile).join(''));
const oceanAlliance = authoredFourSites['ocean-alliance'];
const inlandOceanCapital: Battlefield = {
  ...oceanAlliance,
  briefing: [
    '北島と南島の輸送艦は歩兵を搭載して開戦する。大陸西の司令部は長射程砲で守られ、大陸東からは街道と港を使って援軍を送れる。固定2対2で、最後の生存チームが勝利する。',
    'The northern and southern islands begin with infantry aboard transports. Rockets guard the western mainland headquarters, which the eastern army can reinforce by road or sea. The last surviving team wins this fixed two-versus-two match.',
  ],
  terrain: replaceTerrain(oceanAlliance.terrain, [
    [3, 6, '='],
    [2, 8, 'C'],
  ]),
  sites: [
    oceanAlliance.sites[0],
    oceanAlliance.sites[1],
    {
      ...oceanAlliance.sites[2],
      units: oceanAlliance.sites[2].units.map(([kind, x, y]) => [kind === 'recon' ? 'rocket' : kind, x, y]),
    },
    {
      ...oceanAlliance.sites[3],
      units: oceanAlliance.sites[3].units.map(([kind, x, y]) => [kind === 'recon' ? 'artillery' : kind, x, y]),
    },
  ],
};
const supportedHomelands: Battlefield = {
  ...authoredFourSites['four-homelands'],
  terrain: replaceTerrain(authoredFourSites['four-homelands'].terrain, [
    [3, 8, 'w'],
    [11, 11, 'a'],
    [11, 12, 'p'],
  ]),
  sites: [
    authoredFourSites['four-homelands'].sites[0],
    authoredFourSites['four-homelands'].sites[1],
    {
      ...authoredFourSites['four-homelands'].sites[2],
      units: authoredFourSites['four-homelands'].sites[2].units.map(([kind, x, y]) => (x === 3 && y === 8 ? [kind, 2, y] : [kind, x, y])),
    },
    authoredFourSites['four-homelands'].sites[3],
  ],
};
const homelandBeachhead: Battlefield = {
  ...supportedHomelands,
  briefing: [
    '北西は平原、北東は山岳、南西は水郷、南東は群島。南岸の中立工場を占領すると増援と補給に使える。水郷・群島への橋は陸路を開き、艦船と輸送ヘリからも上陸できる。',
    'Four armies begin in the plains, mountains, wetlands, and islands. Capture the neutral southern factory to reinforce and resupply ground troops. Bridges connect the wetlands and islands, and transports can still land troops from the water or air.',
  ],
  terrain: replaceTerrain(supportedHomelands.terrain, [
    [4, 8, 'b'],
    [10, 11, 'f'],
    [12, 11, 'b'],
  ]),
  sites: [
    {
      ...supportedHomelands.sites[0],
      units: supportedHomelands.sites[0].units.map(([kind, x, y, embarked]) => (kind === 'tank' && y === 3 ? ['apc', x, y] : [kind, x, y, embarked])),
    },
    supportedHomelands.sites[1],
    {
      ...supportedHomelands.sites[2],
      units: supportedHomelands.sites[2].units.map(([kind, x, y, embarked]) => (kind === 'landingShip' && x === 2 ? ['artillery', 4, 9] : [kind, x, y, embarked])),
    },
    {
      ...supportedHomelands.sites[3],
      units: supportedHomelands.sites[3].units.map(([kind, x, y, embarked]) => {
        if (kind === 'landingShip' && x === 16) return ['artillery', 14, 12];
        if (kind === 'destroyer') return [kind, 12, 10];
        return [kind, x, y, embarked];
      }),
    },
  ],
};
export const HIGHLAND_HOMELAND_LAYOUT_VERSION = 23;
const homelandHighlands: Battlefield = {
  ...homelandBeachhead,
  terrain: [
    '.....=.....#######',
    '..A========.+B.###',
    '..==....#..+..+###',
    '...=c..#...#...+##',
    '..=======c====.###',
    '...=...==..=.####.',
    ...homelandBeachhead.terrain.slice(6),
  ],
};
export const HOMELAND_SUPPLY_LAYOUT_VERSION = 26;
const homelandSupply: Battlefield = {
  ...homelandHighlands,
  terrain: replaceTerrain(homelandHighlands.terrain, [
    [15, 3, '.'],
    [13, 5, '='],
    [13, 6, 'p'],
    [11, 5, 'd'],
  ]),
  sites: [
    homelandHighlands.sites[0],
    {
      ...homelandHighlands.sites[1],
      // Move the single factory forward. Keep two cities so that the
      // northeast can reinforce the road without doubling production.
      facilities: [
        ['city', 13, 2],
        ['city', 14, 1],
        ['factory', 12, 4],
      ],
    },
    homelandHighlands.sites[2],
    homelandHighlands.sites[3],
  ],
};
export const HOMELAND_DEFENSE_LAYOUT_VERSION = 27;
const homelandDefense: Battlefield = {
  ...homelandSupply,
  terrain: replaceTerrain(homelandSupply.terrain, [
    // Break the northern express road and connect the pass to the existing factory.
    [9, 1, '#'],
    [10, 1, '+'],
    [11, 5, '='],
    [11, 2, 'd'],
    [12, 2, '='],
    [12, 3, '='],
    // The western marsh slows the direct approach to the contested southern factory.
    [8, 10, '~'],
    [8, 11, '+'],
    [10, 10, '='],
  ]),
};
export const HOMELAND_ROUTES_LAYOUT_VERSION = 28;
const homelandRoutes: Battlefield = {
  ...homelandDefense,
  terrain: replaceTerrain(homelandDefense.terrain, [
    // The eastern road opens a second front while ships can still cross the channel.
    [13, 7, '='],
    [13, 8, 'b'],
    [13, 9, '.'],
    // Reach the neutral factory directly from the island bridge.
    [10, 11, 'a'],
    [11, 11, 'f'],
  ]),
};
export const HOMELAND_PORT_LAYOUT_VERSION = 33;
// Leave the second harbour available for building ships, one step from its guard.
const homelandPort: Battlefield = {
  ...homelandRoutes,
  sites: [
    homelandRoutes.sites[0],
    homelandRoutes.sites[1],
    homelandRoutes.sites[2],
    {
      ...homelandRoutes.sites[3],
      units: homelandRoutes.sites[3].units.map((unit) => (unit[0] === 'infantry' && unit[1] === 16 && unit[2] === 12 ? ['infantry', 15, 12] : unit)),
    },
  ],
};
const canal = authoredFourSites['canal-crossroads'];
const easternCanal: Battlefield = {
  ...canal,
  sites: [
    canal.sites[0],
    canal.sites[1],
    {
      ...canal.sites[2],
      units: [
        ['infantry', 12, 3],
        ['infantry', 11, 6],
        ['tank', 12, 4],
        ['recon', 12, 5],
        ['artillery', 13, 4],
      ],
    },
    canal.sites[3],
  ],
};
const defendedDelayed: Battlefield = {
  ...balancedDelayed,
  sites: [
    balancedDelayed.sites[0],
    {
      ...balancedDelayed.sites[1],
      units: balancedDelayed.sites[1].units.map(([kind, x, y, embarked]) => (kind === 'tank' ? ['heavyTank', x, y] : [kind, x, y, embarked])),
    },
    balancedDelayed.sites[2],
    balancedDelayed.sites[3],
  ],
};
/** Site resources are versioned because they are part of the replay origin. */
export function authoredBattlefield(source: AuthoredFourSource, layoutVersion: number = latestAuthoredFourLayout(source)): Battlefield {
  if (source === 'ocean-alliance' && layoutVersion === 15) return inlandOceanCapital;
  if (source === 'four-homelands' && layoutVersion === HOMELAND_PORT_LAYOUT_VERSION) return homelandPort;
  if (source === 'four-homelands' && layoutVersion === HOMELAND_ROUTES_LAYOUT_VERSION) return homelandRoutes;
  if (source === 'four-homelands' && layoutVersion === HOMELAND_DEFENSE_LAYOUT_VERSION) return homelandDefense;
  if (source === 'four-homelands' && layoutVersion === HOMELAND_SUPPLY_LAYOUT_VERSION) return homelandSupply;
  if (source === 'four-homelands' && layoutVersion === HIGHLAND_HOMELAND_LAYOUT_VERSION) return homelandHighlands;
  if (source === 'four-homelands' && layoutVersion === 16) return homelandBeachhead;
  if (source === 'four-homelands' && layoutVersion === 12) return supportedHomelands;
  if (source === 'canal-crossroads' && layoutVersion === 13) return easternCanal;
  if (source === 'delayed-power') {
    if (layoutVersion === 14) return defendedDelayed;
    if (layoutVersion === 11) return balancedDelayed;
  }
  return authoredFourSites[source];
}
const authoredLayouts = {
  'ocean-alliance': [8, 15],
  'sandwiched-alliance': [8],
  'four-homelands': [
    8,
    12,
    16,
    HIGHLAND_HOMELAND_LAYOUT_VERSION,
    HOMELAND_SUPPLY_LAYOUT_VERSION,
    HOMELAND_DEFENSE_LAYOUT_VERSION,
    HOMELAND_ROUTES_LAYOUT_VERSION,
    HOMELAND_PORT_LAYOUT_VERSION,
  ],
  'canal-crossroads': [9, 13],
  'delayed-power': [10, 11, 14],
  'outpost-assault': [17],
  'border-river': [18],
  'strait-revised': [19],
  'wide-homelands': [20],
} as const satisfies Record<AuthoredFourSource, readonly number[]>;
export const validAuthoredFourLayout = (source: AuthoredFourSource, layout: unknown): boolean => (authoredLayouts[source] as readonly unknown[]).includes(layout);
export const latestAuthoredFourLayout = (source: AuthoredFourSource) => authoredLayouts[source].at(-1)!;

export function authoredSiteTeam(source: AuthoredFourSource, sites: readonly FourArmyId[], army: FourArmyId): FourArmyId {
  const index = sites.indexOf(army);
  const teamSite = authoredBattlefield(source).teams?.[index];
  return teamSite === undefined ? army : sites[teamSite]!;
}

export const coastalFourSource = (source: unknown): boolean => source === 'strait' || (isAuthoredFourSource(source) && authoredBattlefield(source).theme === 'coastal');

export function authoredArmyCounts(source: AuthoredFourSource): readonly (3 | 4)[] {
  return authoredBattlefield(source).armyCounts ?? [4];
}
export function supportsAuthoredReservations(source: unknown): source is AuthoredFourSource {
  return isAuthoredFourSource(source) && authoredBattlefield(source).armyCounts === undefined;
}
