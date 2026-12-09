import { authoredTerrain, stationedUnits } from './authoredTerrain';
import type { ScenarioData } from './maps';
import type { TerrainKind } from './types';

type Design = (board: ReturnType<typeof authoredTerrain>) => {
  briefing: string;
  english: string;
  red: Parameters<typeof stationedUnits>[1];
  blue: Parameters<typeof stationedUnits>[1];
  openingBonus?: number;
};

/** Existing card IDs and victory rules are taken from the pre-revision definitions. */
const designs: Record<string, readonly [TerrainKind, Design]> = {
  skirmish: [
    'plain',
    (b) => {
      for (let y = 0; y < 14; y++) b.cells([[y < 4 ? 9 : y < 9 ? 8 : 7, y, 'sea']]);
      b.area('forest', 11, 3, 14, 5);
      b.area('forest', 10, 9, 13, 11);
      b.area('mountain', 14, 6, 15, 7);
      b.area('road', 2, 5, 13, 5);
      b.area('road', 5, 10, 11, 10);
      b.area('road', 5, 5, 5, 10);
      b.cells([
        [0, 0, 'capital', 'red'],
        [1, 0, 'factory', 'red'],
        [0, 2, 'factory', 'red'],
        [2, 0, 'city', 'red'],
        [3, 0, 'airport', 'red'],
        [17, 13, 'capital', 'blue'],
        [16, 13, 'factory', 'blue'],
        [17, 11, 'factory', 'blue'],
        [15, 13, 'city', 'blue'],
        [14, 13, 'airport', 'blue'],
        [6, 5, 'factory'],
        [10, 6, 'city'],
        [9, 10, 'factory'],
        [5, 9, 'city'],
      ]);
      return {
        briefing: '西の幹線と東の林・丘陵が国境河川を挟む。中央の橋は工場に近く、南の渡り道は森林へつながる。',
        english:
          'A winding border river divides the western highway from wooded eastern hills. The central bridge is near a factory, and the southern crossing leads into the woods.',
        red: [
          ['infantry', 0, 1],
          ['tank', 1, 1],
          ['recon', 2, 1],
        ],
        blue: [
          ['infantry', 17, 12],
          ['tank', 16, 12],
          ['recon', 15, 12],
        ],
        openingBonus: 4000,
      };
    },
  ],
  islands: [
    'sea',
    (b) => {
      b.area('plain', 0, 3, 4, 10);
      b.area('plain', 3, 8, 6, 11);
      b.area('plain', 16, 2, 19, 6);
      b.area('plain', 15, 9, 19, 13);
      b.area('plain', 9, 3, 12, 6);
      b.area('plain', 8, 9, 11, 11);
      b.area('forest', 4, 9, 5, 10);
      b.area('forest', 10, 4, 11, 4);
      b.cells([
        [1, 6, 'capital', 'red'],
        [2, 6, 'factory', 'red'],
        [2, 7, 'airport', 'red'],
        [4, 6, 'port', 'red'],
        [6, 9, 'port', 'red'],
        [4, 9, 'city', 'red'],
        [18, 4, 'capital', 'blue'],
        [18, 3, 'factory', 'blue'],
        [16, 4, 'port', 'blue'],
        [16, 9, 'port', 'blue'],
        [17, 10, 'city', 'blue'],
        [18, 10, 'airport', 'blue'],
        [9, 4, 'port'],
        [11, 5, 'factory'],
        [11, 10, 'port'],
        [9, 10, 'city'],
      ]);
      return {
        briefing: '西の湾と東の補給島から、岬の北航路か南の中立港へ向かう。港から内陸の工場・都市への進路を確保せよ。',
        english:
          'Sail from the western bay or eastern supply isle through the north channel or towards the neutral southern port. Secure the inland factory or town after landing.',
        red: [
          ['infantry', 3, 6],
          ['infantry', 5, 9],
          ['landingShip', 5, 6],
          ['landingShip', 7, 9],
          ['destroyer', 6, 6],
          ['fighter', 3, 5],
        ],
        blue: [
          ['infantry', 17, 4],
          ['infantry', 17, 9],
          ['landingShip', 15, 4],
          ['landingShip', 15, 8],
          ['destroyer', 14, 5],
          ['fighter', 17, 11],
        ],
        openingBonus: 1000,
      };
    },
  ],
  canyon: [
    'plain',
    (b) => {
      b.area('mountain', 8, 0, 10, 4);
      b.area('mountain', 10, 4, 12, 10);
      b.area('mountain', 12, 10, 14, 15);
      b.area('road', 4, 11, 17, 11);
      b.area('road', 6, 6, 15, 6);
      b.area('road', 4, 6, 4, 11);
      b.area('road', 16, 5, 16, 11);
      b.area('forest', 14, 7, 16, 8);
      b.area('forest', 5, 3, 7, 4);
      b.cells([
        [10, 11, 'factory'],
        [8, 6, 'supplyDepot'],
        [14, 6, 'city'],
        [14, 11, 'city'],
        [6, 9, 'factory'],
      ]);
      return {
        briefing: '盆地から南の谷口か北の狭い峠へ進める。中立工場は谷口、補給所は北の迂回路にある。',
        english:
          'Leave the basin through the broad southern valley or the narrow northern pass. The neutral factory is in the valley and the supply depot is on the northern route.',
        red: [],
        blue: [],
        openingBonus: 4000,
      };
    },
  ],
  siege: [
    'plain',
    (b) => {
      b.area('road', 2, 7, 17, 7);
      b.area('road', 7, 3, 18, 3);
      b.area('road', 7, 3, 7, 12);
      b.area('road', 7, 12, 19, 12);
      b.area('road', 18, 3, 18, 12);
      b.area('forest', 9, 8, 12, 9);
      b.area('swamp', 13, 9, 16, 10);
      b.area('mountain', 14, 0, 17, 1);
      b.cells([
        [2, 7, 'capital', 'red'],
        [3, 7, 'factory', 'red'],
        [6, 10, 'city', 'red'],
        [3, 8, 'airport', 'red'],
        [18, 4, 'capital', 'blue'],
        [19, 5, 'factory', 'blue'],
        [17, 5, 'city', 'blue'],
        [20, 3, 'airport', 'blue'],
        [11, 7, 'capital'],
        [9, 7, 'factory'],
        [13, 7, 'factory'],
        [12, 3, 'city'],
        [12, 12, 'city'],
      ]);
      return {
        briefing: '西の幹線から中央市街に入り、北の環状路か南の外郭から首都へ迫る。東の守備隊には市街内部の連絡路がある。',
        english: 'Enter the central city from the west, then take the northern ring road or the southern perimeter. The eastern defenders have shorter streets inside the ring.',
        red: [
          ['infantry', 7, 7],
          ['infantry', 6, 10],
          ['tank', 6, 7],
          ['rocket', 5, 6],
          ['apc', 7, 10],
          ['fighter', 4, 5],
        ],
        blue: [
          ['infantry', 15, 7],
          ['infantry', 14, 3],
          ['tank', 16, 7],
          ['rocket', 17, 6],
          ['apc', 16, 5],
          ['fighter', 18, 5],
        ],
        openingBonus: 1000,
      };
    },
  ],
  river: [
    'plain',
    (b) => {
      for (let y = 0; y < 15; y++) b.cells([[y < 5 ? 10 : y < 9 ? 9 : 11, y, 'sea']]);
      b.cells([
        [9, 5, 'sea'],
        [10, 8, 'sea'],
        [10, 9, 'sea'],
      ]);
      b.area('sea', 10, 10, 11, 14);
      b.area('road', 3, 3, 16, 3);
      b.area('road', 4, 9, 15, 9);
      b.area('road', 4, 3, 4, 9);
      b.area('forest', 12, 4, 15, 7);
      b.area('mountain', 17, 7, 19, 8);
      b.cells([
        [2, 6, 'capital', 'red'],
        [3, 6, 'factory', 'red'],
        [4, 6, 'city', 'red'],
        [3, 5, 'airport', 'red'],
        [9, 11, 'port', 'red'],
        [6, 7, 'city'],
        [17, 6, 'capital', 'blue'],
        [16, 6, 'factory', 'blue'],
        [16, 5, 'city', 'blue'],
        [18, 4, 'airport', 'blue'],
        [12, 12, 'port', 'blue'],
        [8, 3, 'city'],
        [12, 3, 'factory'],
        [8, 9, 'factory'],
        [13, 9, 'city'],
      ]);
      return {
        briefing: '街道の低地と森の段丘を蛇行する大河が分ける。北橋、南の渡河路、下流の両岸を結ぶ航路を利用できる。',
        english: 'A winding river divides the road in the lowlands from a wooded terrace. Use the northern bridge, the southern crossing or the shared downstream channel.',
        red: [
          ['infantry', 7, 3],
          ['infantry', 6, 9],
          ['tank', 6, 3],
          ['apc', 5, 6],
          ['rocket', 6, 6],
          ['landingShip', 10, 11],
        ],
        blue: [
          ['infantry', 13, 3],
          ['infantry', 14, 9],
          ['tank', 14, 3],
          ['apc', 14, 6],
          ['artillery', 15, 7],
          ['landingShip', 11, 12],
        ],
        openingBonus: 1500,
      };
    },
  ],
  tundra: [
    'plain',
    (b) => {
      b.area('mountain', 6, 1, 7, 5);
      b.area('mountain', 8, 5, 9, 10);
      b.area('mountain', 9, 11, 10, 14);
      b.area('forest', 3, 3, 6, 6);
      b.area('forest', 11, 6, 16, 7);
      b.area('road', 2, 10, 17, 10);
      b.area('road', 4, 5, 13, 5);
      b.area('road', 4, 5, 4, 10);
      b.cells([
        [2, 8, 'capital', 'red'],
        [3, 8, 'factory', 'red'],
        [4, 8, 'city', 'red'],
        [3, 9, 'airport', 'red'],
        [6, 8, 'supplyDepot', 'red'],
        [17, 5, 'capital', 'blue'],
        [17, 6, 'factory', 'blue'],
        [16, 6, 'city', 'blue'],
        [18, 5, 'airport', 'blue'],
        [12, 10, 'factory'],
        [10, 3, 'factory'],
        [8, 10, 'city'],
        [5, 5, 'city'],
      ]);
      return {
        briefing: '赤は谷の中継拠点を守る。青は東の高原から広い南峠と北の林道へ迫る。赤は第20ラウンド開始まで生存するか敵を全滅させれば勝利。',
        english:
          'Red defends a chain of depots in the valley. Blue advances from eastern high ground towards the broad southern pass and the northern forest road. Red wins by surviving to the start of round 20 or eliminating Blue.',
        red: [
          ['infantry', 5, 5],
          ['infantry', 6, 9],
          ['tank', 6, 10],
          ['artillery', 5, 9],
          ['rocket', 5, 10],
          ['apc', 5, 8],
        ],
        blue: [
          ['infantry', 12, 5],
          ['infantry', 13, 10],
          ['tank', 12, 10],
          ['tank', 12, 6],
          ['artillery', 14, 10],
          ['rocket', 14, 6],
          ['bomber', 15, 8],
          ['apc', 15, 5],
        ],
        openingBonus: 1500,
      };
    },
  ],
  outpost: [
    'plain',
    (b) => {
      b.area('mountain', 12, 7, 13, 10);
      b.area('mountain', 15, 8, 17, 8);
      b.area('forest', 10, 3, 15, 4);
      b.area('forest', 7, 9, 10, 11);
      b.area('road', 3, 7, 10, 7);
      b.area('road', 9, 5, 15, 5);
      b.area('road', 9, 11, 15, 11);
      b.area('road', 15, 5, 15, 11);
      b.cells([
        [2, 7, 'capital', 'red'],
        [2, 8, 'factory', 'red'],
        [3, 6, 'airport', 'red'],
        [4, 8, 'city', 'red'],
        [16, 10, 'capital', 'blue'],
        [16, 11, 'factory', 'blue'],
        [16, 12, 'airport', 'blue'],
        [15, 10, 'city', 'blue'],
        [7, 7, 'factory'],
        [10, 6, 'city'],
        [11, 11, 'factory'],
        [10, 8, 'city'],
      ]);
      return {
        briefing: '西の幹線上の工場を足掛かりに、南の正面道と北の迂回路から尾根の前哨地へ進む。',
        english: 'Use the factory on the western highway to support the assault on the ridge outpost, via the south road or north detour.',
        red: [
          ['infantry', 5, 7],
          ['infantry', 5, 9],
          ['tank', 5, 6],
          ['recon', 6, 8],
          ['infantry', 4, 7],
        ],
        blue: [
          ['infantry', 12, 11],
          ['infantry', 13, 5],
          ['tank', 14, 10],
          ['artillery', 14, 11],
          ['recon', 15, 6],
          ['infantry', 15, 9],
        ],
        openingBonus: 1000,
      };
    },
  ],
  landing: [
    'sea',
    (b) => {
      b.area('plain', 0, 1, 3, 11);
      b.area('plain', 3, 2, 5, 5);
      b.area('plain', 14, 0, 17, 10);
      b.area('plain', 12, 6, 14, 8);
      b.area('plain', 8, 2, 9, 4);
      b.area('plain', 8, 8, 10, 9);
      b.area('forest', 14, 3, 16, 4);
      b.area('forest', 2, 8, 3, 9);
      b.cells([
        [1, 5, 'capital', 'red'],
        [2, 5, 'factory', 'red'],
        [2, 4, 'airport', 'red'],
        [5, 3, 'port', 'red'],
        [3, 9, 'port', 'red'],
        [16, 5, 'capital', 'blue'],
        [16, 6, 'factory', 'blue'],
        [16, 3, 'airport', 'blue'],
        [14, 2, 'port', 'blue'],
        [12, 7, 'port', 'blue'],
        [8, 3, 'port'],
        [9, 3, 'city'],
        [10, 8, 'port'],
        [9, 9, 'city'],
      ]);
      return {
        briefing: '西の砂浜と東の岬を隔てる海峡。北の島か南の入江に上陸し、足場を築いて敵司令部を占領する。期限は40ラウンド。',
        english:
          'The strait separates western beaches from eastern headlands. Land in the northern islands or southern inlets and capture the enemy headquarters within 40 rounds.',
        red: [
          ['infantry', 4, 3],
          ['infantry', 2, 9],
          ['landingShip', 6, 3],
          ['landingShip', 4, 9],
          ['destroyer', 4, 6],
        ],
        blue: [
          ['infantry', 15, 2],
          ['infantry', 13, 7],
          ['landingShip', 13, 2],
          ['landingShip', 11, 7],
          ['destroyer', 14, 11],
        ],
        openingBonus: 1000,
      };
    },
  ],
  industrial: [
    'plain',
    (b) => {
      b.area('road', 2, 5, 17, 5);
      b.area('road', 2, 12, 18, 12);
      b.area('road', 5, 5, 5, 12);
      b.area('road', 17, 5, 17, 12);
      b.area('forest', 6, 7, 8, 8);
      b.area('swamp', 10, 8, 14, 10);
      b.area('mountain', 16, 1, 19, 2);
      b.cells([
        [2, 7, 'capital', 'red'],
        [3, 5, 'factory', 'red'],
        [4, 12, 'factory', 'red'],
        [3, 7, 'airport', 'red'],
        [18, 7, 'capital', 'blue'],
        [18, 6, 'factory', 'blue'],
        [19, 8, 'factory', 'blue'],
        [19, 6, 'airport', 'blue'],
        [9, 5, 'factory'],
        [14, 5, 'city'],
        [11, 12, 'factory'],
        [15, 12, 'city'],
        [9, 7, 'city'],
        [14, 7, 'city'],
      ]);
      return {
        briefing: '西の鉄道沿いに散った工場と東の工場街が競う。北の貨物道と南の外周路から中央の工場群を狙う。現行の18点競争は同点なら続行する。',
        english:
          'Scattered rail works in the west face a dense industrial district in the east. Contest the neutral plants via the north freight road or the southern perimeter. The 18-point race continues on a tie.',
        red: [
          ['infantry', 7, 5],
          ['infantry', 8, 12],
          ['tank', 5, 5],
          ['recon', 5, 11],
          ['artillery', 5, 7],
        ],
        blue: [
          ['infantry', 14, 5],
          ['infantry', 14, 12],
          ['tank', 15, 5],
          ['recon', 16, 11],
          ['artillery', 15, 7],
        ],
        openingBonus: 1500,
      };
    },
  ],
  marsh: [
    'plain',
    (b) => {
      b.area('swamp', 6, 4, 13, 10);
      b.area('swamp', 4, 7, 5, 9);
      b.area('forest', 6, 5, 8, 6);
      b.area('plain', 8, 6, 11, 6);
      b.area('forest', 12, 5, 13, 6);
      b.area('road', 4, 11, 15, 11);
      b.area('road', 15, 4, 15, 11);
      b.area('mountain', 10, 1, 13, 2);
      b.cells([
        [2, 10, 'capital', 'red'],
        [3, 10, 'factory', 'red'],
        [4, 8, 'factory', 'red'],
        [3, 11, 'city', 'red'],
        [3, 8, 'airport', 'red'],
        [15, 4, 'capital', 'blue'],
        [16, 4, 'factory', 'blue'],
        [15, 6, 'city', 'blue'],
        [16, 3, 'airport', 'blue'],
        [9, 6, 'city'],
        [10, 11, 'factory'],
        [10, 5, 'factory'],
        [13, 9, 'supplyDepot'],
      ]);
      return {
        briefing: '南西の乾燥地から、車両は長い堤道、歩兵は林と草地の短い道を進める。北東の守備と対峙し、進路上の拠点で補給を続ける。',
        english:
          'Vehicles from the southwest can take the long causeway, while infantry can take a shorter path through woods and grassland. Secure supplies on the route to the northeastern embankment.',
        red: [
          ['infantry', 7, 6],
          ['infantry', 6, 11],
          ['apc', 5, 11],
          ['tank', 5, 10],
          ['artillery', 4, 10],
        ],
        blue: [
          ['infantry', 13, 5],
          ['infantry', 13, 11],
          ['apc', 14, 10],
          ['tank', 14, 11],
          ['artillery', 14, 6],
        ],
        openingBonus: 1000,
      };
    },
  ],
};

const classicEnglish = new Map<string, string>();

function recordBriefing(id: string, briefing: string, english: string): string {
  classicEnglish.set(`${id}\0${briefing}`, english);
  return briefing;
}

export function reviseClassicMaps(previous: readonly ScenarioData[]): ScenarioData[] {
  return previous.map((scenario) => {
    const design = designs[scenario.id];
    if (!design) return scenario;
    const [fill, draw] = design;
    const board = authoredTerrain(scenario.board.width, scenario.board.height, fill);
    const { briefing, english, red, blue, openingBonus } = draw(board);
    if (scenario.id === 'canyon') board.cells(scenario.board.cells.filter((cell) => cell[3] !== undefined));
    return {
      ...scenario,
      briefing: recordBriefing(scenario.id, briefing, english),
      board: board.board(),
      initialUnits: scenario.id === 'canyon' ? scenario.initialUnits : [...stationedUnits('red', red), ...stationedUnits('blue', blue)],
      secondPlayerBonus: openingBonus,
    };
  });
}

const industrialScore = [{ type: 'score', target: 20 }, { type: 'captureCapital' }] as const;

/** New starts use these themes. Historical layouts are still built by reviseClassicMaps. */
export function themeClassicMaps(previous: readonly ScenarioData[]): ScenarioData[] {
  return previous.map((scenario) => {
    if (scenario.id === 'outpost') {
      const briefing = recordBriefing(
        scenario.id,
        '中央の二つの都市を争う。西の幹線や南の尾根沿いの中立工場を押さえ、敵司令部の占領か敵部隊の全滅を目指す。',
        'Contest the two central towns. Secure neutral factories on the western highway or along the southern ridge, then capture enemy headquarters or eliminate its forces.',
      );
      return { ...scenario, name: '中央都市の争奪', briefing };
    }
    if (scenario.id === 'forest-ambush') {
      const briefing = recordBriefing(
        scenario.id,
        '赤軍は森の南の平地に工場2か所を持ち、森を貫く東西2本の細道から北へ進む。青軍は北の平野に都市と空港を持ち、偵察で森の出口を見張って東西の街道から増援できる。敵司令部の占領か敵部隊の全滅で勝利。',
        'Red starts with two factories on the plains south of the forest and can advance north along either woodland lane. Blue has cities and an airport on the northern plain, where scouting and an east–west highway cover both exits. Capture enemy headquarters or eliminate its forces.',
      );
      return { ...scenario, briefing };
    }
    if (scenario.id !== 'siege' && scenario.id !== 'industrial' && scenario.id !== 'admiralty') return scenario;

    const board = authoredTerrain(scenario.board.width, scenario.board.height, scenario.board.fill);
    board.cells(scenario.board.cells);
    if (scenario.id === 'siege') {
      for (const x of [9, 11, 13]) board.area('road', x, 5, x, 9);
      for (const y of [6, 8]) board.area('road', 8, y, 14, y);
      board.cells([
        [9, 7, 'factory'],
        [11, 7, 'capital'],
        [13, 7, 'factory'],
        [10, 6, 'city'],
        [12, 6, 'city'],
        [10, 8, 'city'],
        [12, 8, 'city'],
      ]);
      const briefing = recordBriefing(
        scenario.id,
        '中央市街の道路網を抜け、北の環状路か南の外郭から敵首都へ迫る。中立司令部は足掛かりとなるが、首都占領の対象は敵の初期司令部。',
        'Advance through the central city, then approach the enemy capital via the northern ring road or the southern perimeter. The neutral headquarters is a foothold. The capture objective is the enemy’s starting headquarters.',
      );
      const initialUnits = scenario.initialUnits.map((unit) => (unit.owner === 'blue' && unit.kind === 'apc' ? { ...unit, kind: 'tank' as const } : unit));
      return { ...scenario, board: board.board(), initialUnits, briefing };
    }
    if (scenario.id === 'industrial') {
      for (const x of [10, 12]) board.area('road', x, 4, x, 9);
      for (const y of [4, 7, 9]) board.area('road', 9, y, 13, y);
      board.cells([
        [9, 7, 'city'],
        [11, 4, 'factory'],
        [12, 6, 'factory'],
        [11, 9, 'factory'],
        [11, 12, 'city'],
        [10, 6, 'city'],
        [12, 8, 'city'],
      ]);
      const briefing = recordBriefing(
        scenario.id,
        '北の貨物道と南の外周路から中央工業地区へ入り、4つの中立工場と都市を争う。占領と撃破で20点を目指し、ラウンド終了時に判定する。同点なら続行。',
        'Enter the central industrial district via the northern freight road or southern perimeter and contest its four neutral factories and towns. Capturing properties or destroying units earns points. Reach 20 points by the end of a round, with play continuing on a tie.',
      );
      return { ...scenario, board: board.board(), briefing, victoryConditions: industrialScore, defeatConditions: industrialScore, secondPlayerBonus: 500 };
    }

    board.area('sea', 9, 0, 13, 14);
    board.area('plain', 11, 6, 12, 8);
    board.cells([
      [8, 1, 'port', 'red'],
      [14, 13, 'port', 'blue'],
      [8, 5, 'port'],
      [14, 9, 'port'],
      [11, 7, 'port'],
      [12, 7, 'city'],
    ]);
    const initialUnits = [
      ...scenario.initialUnits,
      ...stationedUnits('red', [
        ['battleship', 10, 3],
        ['fighter', 3, 1],
        ['landingShip', 9, 1],
        ['infantry', 8, 2],
      ]),
      ...stationedUnits('blue', [
        ['battleship', 12, 11],
        ['fighter', 18, 13],
        ['landingShip', 13, 13],
        ['infantry', 14, 12],
      ]),
    ];
    const briefing = recordBriefing(
      scenario.id,
      '広い海峡で戦艦と航空機を連携させ、中央島の補給港を押さえながら輸送艦を護衛して敵岸に上陸する。後攻の青軍には補償資金が2,500G加算される。',
      'Coordinate battleships and aircraft across the strait. Secure the central island’s supply port and escort landing ships to the enemy shore. Blue receives 2,500G in opening compensation for going second.',
    );
    return { ...scenario, board: board.board(), initialUnits, briefing, secondPlayerBonus: 2500 };
  });
}

export function revisedClassicBriefing(id: string, briefing: string): string | undefined {
  return classicEnglish.get(`${id}\0${briefing}`);
}
