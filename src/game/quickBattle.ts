import { loadScenarioDefinitions, type ScenarioData, type ScenarioDefinition, type VictoryCondition } from './maps';

const objectives: VictoryCondition[] = [{ type: 'hold', positions: [{ x: 4, y: 3 }], turns: 3, requireOwnership: true, groundOnly: true }, { type: 'eliminate' }];

/** A self-contained match. Its board, orders and deadline travel with the save. */
export function quickBattle(en = false): ScenarioDefinition {
  const data: ScenarioData = {
    id: 'quick-hill-v1',
    name: en ? 'Hill Rush' : '丘の争奪',
    briefing: en
      ? 'Capture the hill town (5, 4) and end three turns in a row with a ground unit there, or eliminate the enemy. Each army has four units and no factories. Send infantry up the road under artillery cover. Blue wins if Red has not won by the end of round 8.'
      : '丘の町 (5, 4) を占領し、地上部隊を置いたまま自軍の手番を3回連続で終えると勝利。敵の全滅でも勝利できる。各軍4部隊で生産はできない。歩兵を街道から進め、砲兵で援護しよう。第8ラウンド終了までに赤軍が勝てなければ青軍の勝利。',
    theme: 'temperate',
    startingGold: 0,
    productionRules: 'facility-v2',
    battleSeed: 470,
    turnLimit: 8,
    board: {
      width: 9,
      height: 7,
      cells: [
        [3, 0, 'forest'],
        [6, 0, 'mountain'],
        [2, 1, 'mountain'],
        [3, 1, 'mountain'],
        [5, 1, 'forest'],
        [1, 2, 'forest'],
        [3, 2, 'road'],
        [4, 2, 'road'],
        [5, 2, 'road'],
        [6, 2, 'forest'],
        [1, 3, 'road'],
        [2, 3, 'road'],
        [3, 3, 'road'],
        [4, 3, 'city'],
        [5, 3, 'road'],
        [6, 3, 'road'],
        [7, 3, 'road'],
        [2, 4, 'forest'],
        [3, 4, 'road'],
        [4, 4, 'road'],
        [5, 4, 'road'],
        [7, 4, 'forest'],
        [3, 5, 'forest'],
        [5, 5, 'mountain'],
        [6, 5, 'mountain'],
        [2, 6, 'mountain'],
        [5, 6, 'forest'],
      ],
    },
    initialUnits: [
      { owner: 'red', kind: 'infantry', x: 1, y: 3 },
      { owner: 'red', kind: 'infantry', x: 1, y: 5 },
      { owner: 'red', kind: 'tank', x: 2, y: 2 },
      { owner: 'red', kind: 'artillery', x: 0, y: 4 },
      { owner: 'blue', kind: 'infantry', x: 7, y: 3 },
      { owner: 'blue', kind: 'infantry', x: 7, y: 1 },
      { owner: 'blue', kind: 'tank', x: 6, y: 4 },
      { owner: 'blue', kind: 'artillery', x: 8, y: 2 },
    ],
    victoryConditions: objectives,
    defeatConditions: objectives,
  };
  const loaded = loadScenarioDefinitions([data]);
  if (!loaded.ok) throw Error(loaded.error);
  return loaded.value[0]!;
}
