import { afterEach, expect, it } from 'vitest';
import { BATTLEFIELD_RECORDS_KEY, saveBattlefieldVictory } from '../game/battlefieldRecords';
import { multiplayerMaps, armyCountOptions } from '../game/battlefieldFormats';
import { createScenarioInitialState, maps, operationScenarios, scenarioById } from '../game/maps';
import { valueOf } from '../game/operations.fixture';
import { endTurn } from '../game/commands';
import { operationVictory, saveOperationVictory } from '../game/operationRecords';
import type { StorageLike, GameCommand } from '../game/session';
import { prepareLocale, setLocale } from './locale';
import { multiplayerName } from './matchVariants';
import { scenarioDisplayName } from './scenarioText';
import { renderBattlefieldRecords } from './battlefieldRecords';

afterEach(() => setLocale('ja'));
function store(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

it('lists each supported combination and labels win counts, grades, marks, campaign progress and uncleared maps in both languages', async () => {
  const storage = store();
  const total = maps.length + operationScenarios.length + multiplayerMaps.reduce((n, m) => n + armyCountOptions(m).length, 0);
  const empty = renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName);
  expect(empty).toContain(`戦域別攻略記録 · 0 / ${total}`);
  expect(empty.match(/未攻略/g)).toHaveLength(total);
  valueOf(saveBattlefieldVictory(storage, {}, 'compact', 3, 14, 0, [{ hp: 80 }]));
  const jp = renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName);
  expect(jp).toContain(`戦域別攻略記録 · 1 / ${total}`);
  expect(jp).toContain('1勝 · 最短14ラウンド · 最高評価 S · 速攻 · 損失なし · 高HP');
  expect(jp).toContain('複数軍ルール · 3軍 · 1 /');
  expect(jp).toContain('キャンペーン 0 /');
  expect(jp).toContain('戦力には影響しません');
  await prepareLocale('en');
  setLocale('en');
  const en = renderBattlefieldRecords(storage, true, scenarioDisplayName, multiplayerName);
  expect(en).toContain('Battlefield records');
  expect(en).toContain('Multiplayer rules · 3 armies · 1 /');
  expect(en).toContain('Wins 1 · Best R14 · Top grade S · Swift · No losses · High HP');
  expect(en).toContain('Uncleared');
  expect(en).not.toContain('緑の国境');
});

it('recognizes past mission clears without inventing grades or victory counts, and keeps corrupt data intact', () => {
  const storage = store();
  const initial = createScenarioInitialState(scenarioById('frontier-defense')!);
  const commands: GameCommand[] = [];
  let final = initial;
  while (!final.winner && commands.length < 40) {
    commands.push({ type: 'endTurn' });
    final = endTurn(final);
  }
  const victory = valueOf(operationVictory(initial, final, commands, 'normal'));
  valueOf(saveOperationVictory(storage, victory));
  const html = renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName);
  expect(html).toContain(`単体作戦で攻略済み · 最短${victory.bestTurns}ラウンド`);
  expect(html).not.toContain('1勝 ·');
  valueOf(saveBattlefieldVictory(storage, {}, 'frontier-defense', 'classic', victory.bestTurns + 2, 0, [{ hp: 90 }]));
  expect(renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName)).toContain(`1勝 · 最短${victory.bestTurns}ラウンド`);
  storage.setItem(BATTLEFIELD_RECORDS_KEY, 'broken');
  expect(renderBattlefieldRecords(storage, true, scenarioDisplayName, multiplayerName)).toContain('Cannot read battlefield records');
  expect(storage.getItem(BATTLEFIELD_RECORDS_KEY)).toBe('broken');
});
