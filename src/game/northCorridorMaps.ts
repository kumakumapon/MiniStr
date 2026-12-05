import { authoredTerrain, stationedUnits } from './authoredTerrain';
import type { InitialUnit, ScenarioData, VictoryCondition } from './maps';

const defeatConditions = [{ type: 'captureCapital' }, { type: 'eliminate' }] as const;
const ownAndHold = (positions: { x: number; y: number }[], turns: number): VictoryCondition => ({
  type: 'hold',
  positions,
  turns,
  requireOwnership: true,
  groundOnly: true,
});

function operation(
  id: string,
  name: string,
  briefing: string,
  board: ScenarioData['board'],
  initialUnits: InitialUnit[],
  objective: VictoryCondition,
  startingGold: number,
  turnLimit?: number,
  theme?: ScenarioData['theme'],
): ScenarioData {
  return {
    id: `north-corridor-${id}`,
    name,
    briefing,
    board,
    initialUnits,
    startingGold,
    turnLimit,
    theme,
    productionRules: 'facility-v2',
    victoryConditions: [objective],
    defeatConditions,
    battleSeed: 36901 + board.width,
  };
}

const relay = authoredTerrain(14, 10);
relay.area('road', 1, 7, 8, 7);
relay.area('road', 8, 4, 8, 7);
relay.area('forest', 4, 8, 9, 9);
relay.area('forest', 8, 1, 11, 3);
relay.area('mountain', 10, 3, 12, 3);
relay.cells([
  [1, 8, 'capital', 'red'],
  [2, 7, 'factory', 'red'],
  [10, 5, 'city', 'blue'],
  [12, 1, 'capital', 'blue'],
  [12, 2, 'factory', 'blue'],
  [8, 5, 'city'],
]);

const rescue = authoredTerrain(16, 12);
rescue.area('mountain', 5, 3, 11, 5);
rescue.area('forest', 4, 8, 10, 10);
rescue.area('forest', 12, 3, 14, 5);
rescue.area('road', 1, 6, 13, 6);
rescue.area('road', 1, 6, 1, 10);
rescue.area('road', 1, 10, 7, 10);
rescue.cells([
  [1, 8, 'capital', 'red'],
  [2, 9, 'factory', 'red'],
  [11, 9, 'city'],
  [14, 1, 'capital', 'blue'],
  [13, 2, 'factory', 'blue'],
  [12, 6, 'city', 'blue'],
  [5, 7, 'supplyDepot', 'red'],
]);

const convoy = authoredTerrain(18, 12, 'sea');
convoy.area('plain', 0, 7, 3, 11);
convoy.area('plain', 3, 10, 6, 11);
convoy.area('plain', 13, 0, 17, 3);
convoy.area('plain', 13, 3, 14, 4);
convoy.area('plain', 8, 4, 10, 7);
convoy.cells([
  [1, 10, 'capital', 'red'],
  [2, 10, 'factory', 'red'],
  [3, 8, 'port', 'red'],
  [9, 4, 'port'],
  [9, 5, 'city'],
  [9, 6, 'forest'],
  [16, 1, 'capital', 'blue'],
  [14, 1, 'factory', 'blue'],
  [16, 3, 'port', 'blue'],
]);

const defense = authoredTerrain(18, 13);
defense.area('mountain', 0, 4, 9, 4);
defense.area('mountain', 9, 4, 9, 12);
defense.area('forest', 5, 3, 8, 7);
defense.area('mountain', 0, 4, 4, 4);
defense.area('mountain', 9, 9, 9, 12);
defense.area('road', 2, 9, 13, 9);
defense.area('road', 2, 7, 2, 11);
defense.cells([
  [2, 11, 'capital', 'red'],
  [2, 9, 'factory', 'red'],
  [4, 8, 'city', 'red'],
  [6, 7, 'supplyDepot', 'red'],
  [7, 9, 'city', 'red'],
  [16, 2, 'capital', 'blue'],
  [15, 2, 'factory', 'blue'],
  [14, 4, 'city', 'blue'],
]);

const works = authoredTerrain(20, 14);
works.area('road', 2, 4, 17, 4);
works.area('road', 6, 4, 6, 11);
works.area('road', 6, 11, 14, 11);
works.area('swamp', 8, 6, 13, 9);
works.area('forest', 3, 7, 5, 11);
works.area('road', 15, 3, 15, 11);
works.cells([
  [1, 7, 'capital', 'red'],
  [2, 6, 'factory', 'red'],
  [3, 4, 'factory', 'red'],
  [9, 4, 'factory'],
  [11, 11, 'factory'],
  [6, 10, 'city'],
  [7, 5, 'supplyDepot'],
  [18, 5, 'capital', 'blue'],
  [17, 6, 'factory', 'blue'],
  [17, 10, 'city', 'blue'],
]);

const fortress = authoredTerrain(22, 16);
fortress.area('mountain', 7, 5, 16, 5);
fortress.area('mountain', 13, 6, 17, 6);
fortress.area('mountain', 16, 7, 18, 8);
fortress.area('forest', 5, 5, 6, 10);
fortress.area('forest', 12, 9, 16, 11);
fortress.area('road', 4, 4, 4, 13);
fortress.area('road', 4, 4, 18, 4);
fortress.area('road', 4, 13, 13, 13);
fortress.area('road', 13, 4, 13, 13);
fortress.area('road', 18, 3, 18, 4);
fortress.cells([
  [8, 14, 'capital', 'red'],
  [8, 13, 'factory', 'red'],
  [13, 11, 'factory'],
  [4, 8, 'city'],
  [12, 4, 'supplyDepot'],
  [19, 3, 'capital', 'blue'],
  [19, 1, 'factory', 'blue'],
  [17, 3, 'city', 'blue'],
]);

export const northCorridorChapters = [
  {
    recommendedTurns: 6,
    english: [
      'The Road Relay',
      'Screen your infantry with a recon and supply truck. Take the neutral relay town via the exposed road or the forest track and hold it through a Red turn. Blue covers the town from the northeastern ridge.',
    ],
    data: operation(
      'relay',
      '街道の中継所',
      '赤は幹線と林道のいずれかから前進する。偵察車と補給車で歩兵を支え、中継都市を占領し手番終了まで守る。青は北東の尾根から中継都市を守る。',
      relay.board(),
      [
        ...stationedUnits('red', [
          ['infantry', 4, 7],
          ['recon', 4, 6],
          ['apc', 2, 8],
          ['tank', 3, 7],
          ['artillery', 3, 8],
        ]),
        ...stationedUnits('blue', [
          ['infantry', 11, 4],
          ['recon', 11, 5],
          ['artillery', 11, 2],
        ]),
      ],
      ownAndHold([{ x: 8, y: 5 }], 1),
      2000,
      14,
    ),
  },
  {
    recommendedTurns: 10,
    english: [
      'The Redrock Rescue',
      'Withdraw two of the three isolated scouts at either western exit. The plateau road is quicker and exposed to artillery. The wooded valley is longer. Escorts advance from the west.',
    ],
    data: operation(
      'rescue',
      '赤岩の救出路',
      '南東の指定偵察隊を西の出口まで導き、3部隊のうち2部隊を撤退させる。北の台地道は短いが砲火にさらされ、南の谷道は森を使える。護衛隊は西から合流する。',
      rescue.board(),
      [
        ...stationedUnits('red', [
          ['recon', 12, 8],
          ['recon', 13, 9],
          ['recon', 14, 10],
          ['tank', 4, 6],
          ['artillery', 4, 7],
          ['infantry', 3, 8],
          ['apc', 3, 9],
        ]),
        ...stationedUnits('blue', [
          ['artillery', 12, 5],
          ['tank', 13, 5],
          ['infantry', 13, 4],
          ['recon', 14, 5],
        ]),
      ],
      {
        type: 'withdraw',
        unitIds: ['r1', 'r2', 'r3'],
        positions: [
          { x: 1, y: 6 },
          { x: 1, y: 10 },
        ],
        required: 2,
      },
      3000,
      18,
      'desert',
    ),
  },
  {
    recommendedTurns: 12,
    english: [
      'Convoy of the Lighthouse Isles',
      'Escort two of the three empty transports to eastern exits. Follow the short channel north of the lighthouse or sail around the southern shoals. The island port offers supplies.',
    ],
    data: operation(
      'convoy',
      '灯台列島の護送',
      '空の輸送艦3隻のうち2隻を東の出口から撤退させる。灯台の北を通る短い航路と、南から外海を回る航路がある。中央島の港を補給に使える。',
      convoy.board(),
      [
        ...stationedUnits('red', [
          ['landingShip', 4, 8],
          ['landingShip', 4, 9],
          ['landingShip', 4, 7],
          ['destroyer', 5, 8],
          ['destroyer', 5, 9],
          ['battleship', 5, 7],
          ['infantry', 3, 8],
        ]),
        ...stationedUnits('blue', [
          ['destroyer', 15, 4],
          ['artillery', 14, 3],
          ['infantry', 14, 2],
          ['recon', 16, 2],
        ]),
      ],
      {
        type: 'escort',
        unitIds: ['r1', 'r2', 'r3'],
        positions: [
          { x: 17, y: 6 },
          { x: 17, y: 9 },
        ],
        required: 2,
      },
      2000,
      18,
      'coastal',
    ),
  },
  {
    recommendedTurns: 12,
    english: [
      'The White Ridge',
      'Defend until Blue finishes round 12. Watch both the open eastern pass and the narrow forest trail. Use the valley road to resupply and replace damaged defenders.',
    ],
    data: operation(
      'defense',
      '白嶺の中継線',
      '第12ラウンドの青手番終了まで司令部を守る。東の広い峠と北の林道を監視し、谷の連絡路で補給と部隊の交代を行う。',
      defense.board(),
      [
        ...stationedUnits('red', [
          ['tank', 7, 8],
          ['tank', 7, 10],
          ['infantry', 6, 9],
          ['artillery', 5, 9],
          ['rocket', 6, 8],
          ['antiAir', 4, 9],
          ['apc', 4, 10],
        ]),
        ...stationedUnits('blue', [
          ['tank', 12, 8],
          ['tank', 13, 7],
          ['recon', 13, 9],
          ['infantry', 12, 6],
          ['artillery', 14, 8],
          ['fighter', 16, 4],
        ]),
      ],
      { type: 'survive', untilTurn: 13 },
      4500,
      undefined,
      'snow',
    ),
  },
  {
    recommendedTurns: 14,
    english: [
      'The Two Works',
      'Capture both works and hold both with ground units for two consecutive Red turns. Send mobile units down the north road and keep the southern detachment supplied through the connecting road.',
    ],
    data: operation(
      'works',
      '南岸の二工区',
      '北の舗装路と南の低地から二つの工場へ進む。両方を占領し、それぞれを地上部隊で2手番連続して守る。中央の道から補給を振り分ける。',
      works.board(),
      [
        ...stationedUnits('red', [
          ['infantry', 5, 4],
          ['infantry', 6, 10],
          ['mech', 4, 5],
          ['tank', 6, 4],
          ['tank', 7, 11],
          ['apc', 5, 10],
          ['artillery', 5, 5],
          ['rocket', 5, 11],
          ['apc', 5, 7],
        ]),
        ...stationedUnits('blue', [
          ['infantry', 12, 10],
          ['tank', 14, 11],
          ['recon', 13, 4],
          ['artillery', 12, 4],
          ['infantry', 16, 5],
          ['apc', 16, 7],
        ]),
      ],
      ownAndHold(
        [
          { x: 9, y: 4 },
          { x: 11, y: 11 },
        ],
        2,
      ),
      5000,
      24,
      'urban',
    ),
  },
  {
    recommendedTurns: 18,
    english: [
      'The Three Ridges Fortress',
      'Capture the original Blue headquarters. Advance from the southern valley along the ridge road or the long western approach. Capture the forward factory to sustain the assault.',
    ],
    data: operation(
      'fortress',
      '三稜要塞',
      '南の谷口から尾根の正面道と西の連絡道へ進み、青の初期司令部を占領する。中立の前進工場を確保して歩兵と補給車を前線へ送る。',
      fortress.board(),
      [
        ...stationedUnits('red', [
          ['infantry', 12, 12],
          ['infantry', 5, 12],
          ['recon', 11, 13],
          ['tank', 12, 13],
          ['tank', 5, 13],
          ['artillery', 10, 13],
          ['rocket', 11, 12],
          ['apc', 9, 13],
          ['mech', 5, 11],
        ]),
        ...stationedUnits('blue', [
          ['infantry', 18, 3],
          ['tank', 15, 4],
          ['artillery', 16, 3],
          ['recon', 14, 4],
          ['infantry', 19, 2],
          ['antiAir', 17, 2],
        ]),
      ],
      { type: 'captureCapital' },
      5500,
      28,
      'desert',
    ),
  },
] as const;

const originalConvoy = northCorridorChapters.find((chapter) => chapter.data.id === 'north-corridor-convoy')!.data;
const convoyAirfields = [
  [0, 9, 'airport', 'red'],
  [16, 0, 'airport', 'blue'],
] as const;

/** Optional deployment of the same chapter. The escort ships and their exits retain their IDs and conditions. */
export const northCorridorSeaAirConvoy = {
  english: [
    'Convoy of the Lighthouse Isles · Sea and air',
    'Escort two of the three transports to the eastern exits. Use the carrier and airfields to protect the convoy. The island port can resupply your ships.',
  ],
  data: {
    ...originalConvoy,
    name: '灯台列島の護送・海空編成',
    briefing: '空の輸送艦3隻のうち2隻を東の出口から撤退させる。空母と飛行場を使って護衛し、中央島の港で艦船を補給できる。',
    board: {
      ...originalConvoy.board,
      cells: [...originalConvoy.board.cells.filter(([x, y]) => !convoyAirfields.some(([ax, ay]) => x === ax && y === ay)), ...convoyAirfields],
    },
    initialUnits: [
      ...originalConvoy.initialUnits,
      ...stationedUnits('red', [
        ['carrier', 5, 6],
        ['fighter', 5, 5],
      ]),
      ...stationedUnits('blue', [['bomber', 15, 2]]),
    ],
  } satisfies ScenarioData,
} as const;
