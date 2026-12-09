import type { Battlefield } from './asymmetricFourSites';

const defenders = ['尾根の守備隊', 'Ridge defenders'] as const;
const attackers = ['強襲隊', 'Assault forces'] as const;
const rows = (width: number, height: number, tile: (x: number, y: number) => string) =>
  Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => tile(x, y)).join(''));

export const revisedFourSites = {
  'outpost-assault': {
    title: ['前哨基地強襲・改', 'Outpost Assault Revised'],
    briefing: [
      '西と北の強襲隊は中立工場を使い、南東の尾根にある前哨基地へ進む。守備隊が期限まで生き残れば勝利。3軍は守備1対強襲2、4軍は守備2対強襲2。',
      'The western and northern assault forces can reinforce from the neutral factory. Clear the two passes to the ridge outpost. Any defender still active at the deadline wins for the defending team.',
    ],
    theme: 'temperate',
    armyCounts: [3, 4],
    defenseSite: 0,
    teams: [0, 1, 1, 0],
    teamNames: [defenders, attackers, attackers, defenders],
    regions: [
      ['南東・尾根の司令部と補給所', 'Southeast · ridge headquarters and depot'],
      ['西・街道から西の関門', 'West · highway to the western pass'],
      ['北東・空港から北の関門', 'Northeast · airfield and northern pass'],
      ['南・西の関門の守備', 'South · western pass garrison'],
    ],
    terrain: [
      '...c..............',
      '.B=...+++.........',
      '..==..+++..+++C...',
      '..=........+++.++.',
      '..========...c.++.',
      '..=......=...=....',
      '..=.+c..f=.##=###.',
      '..=.++...=.##=###.',
      '..=..~~..=====....',
      '..=..~~...#######.',
      '..========#.......',
      '.....c...==D===A..',
      '.......++.#######.',
      '.......++.#######.',
    ],
    sites: [
      {
        gold: 10000,
        facilities: [
          ['factory', 14, 10],
          ['supplyDepot', 12, 10],
          ['city', 16, 10],
        ],
        units: [
          ['infantry', 13, 8],
          ['mech', 12, 11],
          ['heavyTank', 14, 11],
          ['antiAir', 16, 11],
          ['artillery', 13, 10],
          ['artillery', 15, 10],
        ],
      },
      {
        gold: 8500,
        facilities: [
          ['factory', 1, 3],
          ['city', 3, 0],
        ],
        units: [
          ['infantry', 5, 4],
          ['infantry', 6, 10],
          ['tank', 7, 4],
          ['tank', 7, 10],
          ['apc', 6, 4],
          ['artillery', 5, 10],
        ],
      },
      {
        gold: 8500,
        facilities: [
          ['factory', 15, 3],
          ['airport', 16, 2],
          ['city', 13, 4],
        ],
        units: [
          ['infantry', 13, 5],
          ['mech', 11, 5],
          ['tank', 14, 5],
          ['artillery', 15, 5],
          ['helicopter', 14, 3],
        ],
      },
      {
        gold: 4500,
        facilities: [
          ['factory', 11, 10],
          ['city', 10, 11],
        ],
        units: [
          ['infantry', 9, 11],
          ['mech', 10, 10],
          ['recon', 11, 11],
        ],
      },
    ],
  },
  'border-river': {
    title: ['緑の国境・改', 'Green Border Revised'],
    briefing: [
      '蛇行する国境河川を、二つの浅瀬と中央の橋で渡れる。平原の街道、北東の森林、南東の丘陵、南西の湿地で前線の進め方が異なる。',
      'A meandering border river has two fords and a central bridge. Roads, woods, hills and wetlands give the four sites different approaches.',
    ],
    theme: 'temperate',
    armyCounts: [4],
    regions: [
      ['北西・都市と街道の平原', 'Northwest · towns and highways'],
      ['北東・森に面した工場', 'Northeast · woodland industry'],
      ['南東・丘陵と東岸の街道', 'Southeast · hills and east-bank road'],
      ['南西・湿地と南の浅瀬', 'Southwest · wetlands and south ford'],
    ],
    terrain: [
      '.........w........',
      '.........w..++.+..',
      '...A.c...w..+.+...',
      '..c.f=...=...+B...',
      '........w....f.c..',
      '.....=c.w.........',
      '..======b=c=====..',
      '.....=...w..=.....',
      '.....=f...ww=.....',
      '..~~.=....f==###..',
      '.~~~~c.....=c.#C..',
      '..D~.=.....w.##...',
      '.c.f.=......w.f...',
      '............w.....',
    ],
    sites: [
      {
        gold: 6500,
        facilities: [
          ['factory', 4, 3],
          ['city', 2, 3],
          ['city', 5, 2],
        ],
        units: [
          ['infantry', 4, 2],
          ['infantry', 5, 3],
          ['tank', 6, 3],
          ['recon', 4, 4],
          ['artillery', 3, 4],
        ],
      },
      {
        gold: 6000,
        facilities: [
          ['factory', 13, 4],
          ['factory', 15, 3],
          ['city', 15, 4],
        ],
        units: [
          ['infantry', 12, 3],
          ['mech', 11, 4],
          ['infantry', 13, 5],
          ['artillery', 14, 4],
          ['tank', 15, 5],
        ],
      },
      {
        gold: 7000,
        facilities: [
          ['factory', 14, 12],
          ['city', 15, 11],
          ['city', 13, 10],
        ],
        units: [
          ['infantry', 14, 10],
          ['mech', 13, 11],
          ['tank', 12, 10],
          ['artillery', 12, 11],
          ['antiAir', 16, 10],
        ],
      },
      {
        gold: 6500,
        facilities: [
          ['factory', 3, 12],
          ['city', 1, 12],
          ['city', 5, 10],
        ],
        units: [
          ['infantry', 3, 11],
          ['mech', 4, 10],
          ['infantry', 4, 11],
          ['apc', 5, 11],
          ['artillery', 5, 12],
          ['tank', 4, 12],
        ],
      },
    ],
  },
  'strait-revised': {
    title: ['交差海峡・改', 'Cross Strait Revised'],
    briefing: [
      '西岸の陸地は街道でつながり、北東へは細い海峡の橋を渡れる。南東は島で、艦船や輸送ヘリで対岸へ進む。3軍では南西の集落が中立になる。',
      'The western banks share an overland road, and a bridge crosses the narrow channel to the northeast. The southeastern island uses ships and airlift. In three-army play the southwestern town is neutral.',
    ],
    theme: 'coastal',
    armyCounts: [3, 4],
    regions: [
      ['北西・河口と西岸の街道', 'Northwest · estuary and western highway'],
      ['北東・狭い海峡の橋', 'Northeast · bridge over the narrow strait'],
      ['南東・沖の島と飛行場', 'Southeast · offshore island and airfield'],
      ['南西・広い陸路と港', 'Southwest · broad land routes and harbor'],
    ],
    terrain: [
      'wwwwwwwwwwwwwwwwww',
      'w...+...w....+...w',
      'w.A.....w..B.....w',
      'w..==...w...=....w',
      'w...====b====....w',
      'w......pw....p...w',
      'w.....+www.......w',
      'w.....+wwwwwwwwwww',
      'w.....pwwwwwwwwwww',
      'w..D...wwwww.....w',
      'w......wwww..C...w',
      'w.....wwwww......w',
      'w....wwwwww......w',
      'wwwwwwwwwwwwwwwwww',
    ],
    sites: [
      {
        gold: 8000,
        facilities: [
          ['factory', 3, 2],
          ['city', 2, 3],
          ['port', 7, 5],
        ],
        units: [
          ['infantry', 3, 3],
          ['tank', 4, 3],
          ['infantry', 6, 4],
          ['artillery', 5, 4],
          ['landingShip', 8, 5],
          ['destroyer', 8, 6],
        ],
      },
      {
        gold: 8500,
        facilities: [
          ['factory', 12, 2],
          ['city', 11, 3],
          ['port', 13, 6],
          ['port', 16, 5],
        ],
        units: [
          ['infantry', 11, 4],
          ['infantry', 12, 4],
          ['tank', 10, 4],
          ['artillery', 12, 5],
          ['destroyer', 16, 7],
          ['landingShip', 13, 7],
        ],
      },
      {
        gold: 11000,
        facilities: [
          ['airport', 14, 11],
          ['factory', 14, 10],
          ['port', 12, 9],
          ['city', 15, 10],
        ],
        units: [
          ['infantry', 12, 10],
          ['infantry', 13, 9],
          ['landingShip', 12, 8],
          ['destroyer', 11, 8],
          ['transportHelicopter', 14, 9],
          ['artillery', 14, 12],
          ['helicopter', 15, 11],
        ],
      },
      {
        gold: 7500,
        facilities: [
          ['factory', 3, 10],
          ['city', 4, 10],
          ['port', 6, 8],
        ],
        units: [
          ['infantry', 3, 8],
          ['infantry', 4, 9],
          ['tank', 5, 8],
          ['artillery', 5, 10],
          ['landingShip', 7, 8],
          ['destroyer', 8, 8],
        ],
      },
    ],
  },
  'wide-homelands': {
    title: ['広域・四つの国土', 'Four Homelands Wide'],
    briefing: [
      '北の山岳、西の平原と大河、東の沿岸、南の平原と補給所が広がる32×32の個人戦。各地方の工場・港・補給所と、河川の渡河点を活用する。',
      'A 32×32 free-for-all across northern mountains, western plains and a river, eastern shores, and southern plains with supply depots. Use regional factories, harbors, depots, and river crossings as you advance.',
    ],
    theme: 'coastal',
    armyCounts: [4],
    regions: [
      ['北・山岳と三つの峠', 'North · mountains and three passes'],
      ['西・平原の工業地帯と大河', 'West · plains and river industry'],
      ['東・沿岸の港と沖の島', 'East · ports and offshore islands'],
      ['南・平原の街道と補給所', 'South · highways and depots on the plains'],
    ],
    terrain: rows(32, 32, (x, y) => {
      if (x === 14 && y === 3) return 'A';
      if (x === 4 && y === 15) return 'B';
      if (x === 25 && y === 15) return 'C';
      if (x === 17 && y === 27) return 'D';
      const river = y < 12 ? 9 : y < 22 ? 10 : 11;
      if (x === river || (y === 12 && x === 9) || (y === 22 && x === 10)) return y === 9 || y === 16 || y === 24 ? 'b' : 'w';
      if (x === 29 && y === 11) return 'p';
      if (x === 30 && y === 10) return 'c';
      if (x >= 28 && !(x >= 29 && x <= 30 && y >= 9 && y <= 12)) return 'w';
      if (x === 27 && y > 6 && y < 23 && y % 5 !== 0) return 'w';
      if (y === 9 || y === 16 || y === 24 || x === 5 || x === 17 || x === 24) return '=';
      if (y < 8 && x > 10 && x < 24 && (x * 3 + y) % 11 < 7) return '#';
      if (x < 8 && y > 10 && y < 22 && (x + y) % 5 < 2) return '+';
      if ((x === 20 && y === 16) || (x === 12 && y === 24) || (x === 6 && y === 9)) return 'f';
      return x % 7 === 0 && y % 5 === 0 ? 'c' : '.';
    }),
    sites: [
      {
        gold: 10000,
        facilities: [
          ['factory', 15, 3],
          ['factory', 17, 5],
          ['city', 17, 3],
        ],
        units: [
          ['infantry', 13, 3],
          ['infantry', 14, 4],
          ['mech', 15, 4],
          ['engineer', 16, 4],
          ['artillery', 17, 4],
          ['artillery', 17, 5],
          ['tank', 17, 6],
          ['antiAir', 17, 7],
        ],
      },
      {
        gold: 12000,
        facilities: [
          ['factory', 5, 15],
          ['factory', 4, 17],
          ['city', 4, 14],
          ['city', 6, 16],
        ],
        units: [
          ['infantry', 5, 16],
          ['infantry', 6, 15],
          ['tank', 7, 15],
          ['heavyTank', 5, 17],
          ['apc', 7, 16],
          ['engineer', 7, 17],
          ['artillery', 6, 17],
          ['recon', 5, 14],
        ],
      },
      {
        gold: 15000,
        facilities: [
          ['airport', 24, 15],
          ['factory', 25, 17],
          ['port', 26, 14],
          ['port', 26, 17],
        ],
        units: [
          ['infantry', 24, 16],
          ['infantry', 25, 14],
          ['landingShip', 27, 14],
          ['destroyer', 28, 17],
          ['transportHelicopter', 24, 14],
          ['bomber', 25, 16],
          ['artillery', 24, 17],
          ['mech', 25, 18],
        ],
      },
      {
        gold: 10000,
        facilities: [
          ['factory', 17, 26],
          ['city', 18, 27],
          ['supplyDepot', 17, 24],
          ['supplyDepot', 19, 26],
        ],
        units: [
          ['infantry', 17, 25],
          ['infantry', 18, 25],
          ['mech', 19, 25],
          ['tank', 18, 26],
          ['rocket', 16, 26],
          ['apc', 17, 28],
          ['apc', 18, 28],
          ['engineer', 19, 27],
        ],
      },
    ],
  },
} as const satisfies Record<string, Battlefield>;
