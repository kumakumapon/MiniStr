import { inPeriod, comparisonCsv } from './battlefieldRecords';
import type { RecentResult } from '../game/playerStats';
import { recordPlayerResult } from '../game/playerStats';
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
import { battlefieldReceipt } from './medals';
import { bindComparison, renderBattlefieldRecords } from './battlefieldRecords';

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
  expect(jp).toContain('記録された勝利 · 1 / S · 1 / 最多勝');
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

it('shows medal requirements, progress and usage in both languages and announces only newly earned medals', () => {
  const storage = store();
  const gallery = (en: boolean) => renderBattlefieldRecords(storage, en, scenarioDisplayName, multiplayerName);
  expect(gallery(false)).toContain('勲章・実績 · 0 / 6');
  const win = () => saveBattlefieldVictory(storage, {}, 'compact', 4, 16, 2, [{ hp: 60 }], new Set(['tank']));
  const result = win();
  expect(battlefieldReceipt(result, false)).toContain('新しい勲章　初勝利');
  expect(battlefieldReceipt(result, true)).toContain('New medals · First victory');
  expect(gallery(false)).toContain('勲章・実績 · 1 / 6');
  expect(gallery(false)).toContain('兵種別の使用状況 · 1 / 20');
  expect(gallery(true)).toContain('Medals & achievements · 1 / 6');
  expect(gallery(true)).toContain('Unit checklist · 1 / 20');
  expect(gallery(true)).toContain('Order or produce every unit type across victories.');
  expect(battlefieldReceipt(win(), false)).toBe('戦域別攻略記録を更新しました。');
  expect(battlefieldReceipt({ ok: true, value: { changed: false } }, false)).toBe('');
  expect(battlefieldReceipt(undefined, true)).toBe('');
  expect(battlefieldReceipt({ ok: false, error: 'quota' }, true)).toContain('Could not save');
  expect(battlefieldReceipt({ ok: false, error: 'quota' }, false)).toContain('保存できません');
});

it('compares recent results on the same field and format even before the first victory', () => {
  const storage = store();
  valueOf(recordPlayerResult(storage, {}, 3, 'losses', new Set(), undefined, { id: 'compact', round: 24 }));
  valueOf(recordPlayerResult(storage, {}, 4, 'draws', new Set(), undefined, { id: 'compact', round: 35 }));
  valueOf(recordPlayerResult(storage, {}, 3, 'draws', new Set(), undefined, { id: 'compact', round: 26 }));
  const markup = renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName);
  expect(markup).toContain('敗 R24 → 分 R26 (+2 R)');
  expect(markup).toContain('ラウンド数・左から古い順');
});

it('compares measured losses and win rates by difficulty without guessing legacy data', () => {
  const storage = store();
  for (const [result, difficulty, losses] of [
    ['wins', 'normal', 1],
    ['losses', 'hard', 3],
  ] as const)
    valueOf(recordPlayerResult(storage, {}, 3, result, new Set(), undefined, { id: 'compact', round: 18, difficulty, losses }));
  const markup = renderBattlefieldRecords(storage, false, scenarioDisplayName, multiplayerName);
  expect(markup).toContain('勝率 50% (1/2) · 平均損失 2.0');
  expect(markup).toContain('上級 · 勝率 0% (0/1) · 平均損失 3.0');
});

it('filters both local date boundaries and keeps undated results only without a period', () => {
  const rows: RecentResult[] = [
    ['compact', 3, 'wins', 10],
    ['compact', 3, 'losses', 11, 2, 'normal', new Date(2026, 0, 2, 23, 59).getTime()],
  ];
  expect(inPeriod(rows, '', '')).toHaveLength(2);
  expect(inPeriod(rows, '2026-01-02', '2026-01-02')).toHaveLength(1);
  expect(inPeriod(rows, '', '2026-01-01')).toHaveLength(0);
});
it('exports dated and legacy rows with empty missing values and safe map identifiers', () => {
  const csv = comparisonCsv([[['compact', 3, 'wins', 7, 0, 'normal', 1000]], [['-2', 4, 'draws', 10]]]);
  expect(csv).toContain('A,compact,3,wins,7,0,normal,1970-01-01T00:00:01.000Z');
  expect(csv).toContain("B,'-2,4,draws,10,,,");
});

it('compares two series using the selected metric and disables empty exports', () => {
  const storage = store();
  valueOf(recordPlayerResult(storage, {}, 3, 'wins', new Set(), undefined, { id: 'compact', round: 18, difficulty: 'hard', losses: 2, details: [3, 5, { tank: 2 }] }));
  valueOf(recordPlayerResult(storage, {}, 4, 'draws', new Set(), undefined, { id: 'compact', round: 9 }));
  const host = document.createElement('div');
  host.innerHTML = renderBattlefieldRecords(storage, true, scenarioDisplayName, multiplayerName);
  bindComparison(host, true, storage);
  const box = host.querySelector('#field-comparison')!;
  const metric = box.querySelector<HTMLSelectElement>('select[aria-label]')!;
  const change = () => metric.dispatchEvent(new Event('change', { bubbles: true }));
  expect(box.textContent).toContain('100.0%');
  metric.selectedIndex = 1;
  change();
  expect(box.textContent).toContain('· 18.0');
  expect(box.textContent).toContain('· 9.0');
  metric.selectedIndex = 2;
  change();
  expect(box.textContent).toContain('· 2.0');
  expect(box.textContent).toContain('· —');
  expect(box.textContent).toContain('Losses by type (1 measured) · Tank 2');
  for (const [index, value] of [
    [3, '3.0'],
    [4, '5.0'],
    [5, '2.0'],
  ] as const) {
    metric.selectedIndex = index;
    change();
    expect(box.textContent).toContain('· ' + value);
    expect(box.textContent).toContain('· —');
  }
  const [start, end] = box.querySelectorAll('input');
  start!.value = '2026-01-02';
  end!.value = '2026-01-01';
  change();
  const [reset, csv] = box.querySelectorAll('button');
  expect(box.textContent).toContain('Check date range');
  expect(csv!.disabled).toBe(true);
  reset!.click();
  expect(csv!.disabled).toBe(false);
});

it('keeps unmeasured losses blank and reports zero separately for each measured kind', () => {
  const csv = comparisonCsv([
    [
      ['compact', 3, 'wins', 7, 2, 'normal', 1000, [1, 3, { tank: 2 }]],
      ['compact', 3, 'wins', 12, 0],
    ],
  ]);
  const [header, first, second] = csv.split('\r\n').map((line) => line.split(','));
  expect(first![header!.indexOf('captures')]).toBe('1');
  expect(first![header!.indexOf('produced')]).toBe('3');
  expect(first![header!.indexOf('losses_tank')]).toBe('2');
  expect(first![header!.indexOf('losses_infantry')]).toBe('0');
  expect(second![header!.indexOf('losses_tank')]).toBe('');
});
