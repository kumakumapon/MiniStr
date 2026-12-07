import type { ScenarioData } from './maps';

export const freePlayCapacityData: ScenarioData = {
  id: 'generated-v2-32-none-capacity',
  name: 'Capacity test',
  briefing: '',
  startingGold: 50_000,
  board: {
    width: 32,
    height: 32,
    cells: [
      [0, 0, 'capital', 'red'],
      [1, 0, 'factory', 'red'],
      [2, 0, 'factory', 'red'],
      [31, 31, 'capital', 'blue'],
    ],
  },
  initialUnits: [
    ...Array.from({ length: 31 }, (_, x) => ({ kind: x === 1 ? ('apc' as const) : ('infantry' as const), owner: 'red' as const, x, y: 2 })),
    { kind: 'infantry', owner: 'blue', x: 30, y: 31 },
  ],
  victoryConditions: [{ type: 'captureCapital' }],
  defeatConditions: [{ type: 'captureCapital' }],
};
