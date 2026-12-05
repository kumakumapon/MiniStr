import type { ScenarioData } from './maps';
import { authoredTerrain } from './authoredTerrain';

/** A separate practice operation; it does not consume a custom catalog slot. */
export const trainingData: ScenarioData = {
  id: 'training',
  name: '基本操作の練習',
  briefing: '3〜5分を目安に、移動・攻撃・占領・生産・輸送を試しましょう。いつでもヒントを閉じられます。',
  startingGold: 12000,
  productionRules: 'facility-v2',
  theme: 'temperate',
  board: {
    width: 6,
    height: 5,
    cells: [
      [0, 0, 'capital', 'red'],
      [1, 0, 'factory', 'red'],
      [0, 2, 'city'],
      [5, 4, 'capital', 'blue'],
      [5, 0, 'factory', 'blue'],
    ],
  },
  initialUnits: [
    { kind: 'infantry', owner: 'red', x: 0, y: 1 },
    { kind: 'apc', owner: 'red', x: 1, y: 1 },
    { kind: 'tank', owner: 'red', x: 3, y: 1 },
    { kind: 'infantry', owner: 'blue', x: 4, y: 1 },
    { kind: 'infantry', owner: 'blue', x: 5, y: 4 },
  ],
  victoryConditions: [{ type: 'captureCapital' }, { type: 'eliminate' }],
  defeatConditions: [{ type: 'captureCapital' }, { type: 'eliminate' }],
};

export const SEA_AIR_TRAINING_ID = 'sea-air-training';
const inlet = authoredTerrain(11, 8, 'sea');
inlet.area('plain', 0, 0, 2, 7);
inlet.area('plain', 8, 0, 10, 7);
inlet.area('plain', 5, 3, 6, 4);
inlet.cells([
  [0, 5, 'capital', 'red'],
  [1, 5, 'factory', 'red'],
  [2, 4, 'port', 'red'],
  [0, 2, 'airport', 'red'],
  [10, 2, 'capital', 'blue'],
  [9, 2, 'factory', 'blue'],
  [8, 4, 'port', 'blue'],
  [10, 1, 'airport', 'blue'],
  [5, 4, 'port'],
]);

export const seaAirTraining = {
  english: ['Sea and air practice', 'Load the infantry onto the landing ship and secure the island port. Use the carrier to launch or resupply your fighter.'],
  data: {
    id: SEA_AIR_TRAINING_ID,
    name: '海空の練習',
    briefing: '歩兵を輸送艦に搭載し、中央の島の港を確保します。空母では戦闘機の発艦と補給を試せます。',
    startingGold: 7000,
    turnLimit: 18,
    productionRules: 'facility-v2',
    theme: 'coastal',
    board: inlet.board(),
    initialUnits: [
      { kind: 'infantry', owner: 'red', x: 2, y: 4 },
      { kind: 'landingShip', owner: 'red', x: 3, y: 4 },
      { kind: 'carrier', owner: 'red', x: 3, y: 2 },
      { kind: 'fighter', owner: 'red', x: 2, y: 2 },
      { kind: 'infantry', owner: 'blue', x: 10, y: 2 },
      { kind: 'recon', owner: 'blue', x: 9, y: 4 },
    ],
    victoryConditions: [{ type: 'hold', positions: [{ x: 5, y: 4 }], turns: 1, requireOwnership: true, groundOnly: true }],
    defeatConditions: [{ type: 'captureCapital' }, { type: 'eliminate' }],
  } satisfies ScenarioData,
} as const;
