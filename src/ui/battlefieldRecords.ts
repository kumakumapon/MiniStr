import { armyCountOptions, multiplayerMaps, type MultiplayerMap } from '../game/battlefieldFormats';
import { loadBattlefieldRecords, STRONG_HP, SWIFT_ROUND, type Achievement, type BattlefieldFormat, type BattlefieldRecord } from '../game/battlefieldRecords';
import { loadCampaignProgress, NORTH_CORRIDOR_ID, northCorridorStages } from '../game/campaign';
import { maps, operationScenarios, type ScenarioDefinition } from '../game/maps';
import { loadOperationRecords, type OperationRecords } from '../game/operationRecords';
import type { StorageLike } from '../game/session';
import { escapeHtml } from './escapeHtml';

interface Row {
  name: string;
  result?: BattlefieldRecord;
  previousRound?: number;
}

function renderRow({ name, result, previousRound }: Row, en: boolean) {
  const labels: Record<Achievement, string> = en ? { swift: 'Swift', lossless: 'No losses', strong: 'High HP' } : { swift: '速攻', lossless: '損失なし', strong: '高HP' };
  const marks = result?.achievements.map((a) => labels[a]).join(' · ');
  const fastest = result && Math.min(result.bestRound, previousRound ?? result.bestRound);
  const status = result
    ? en
      ? `Wins ${result.wins} · Best R${fastest} · Top grade ${result.bestGrade}`
      : `${result.wins}勝 · 最短${fastest}ラウンド · 最高評価 ${result.bestGrade}`
    : previousRound
      ? en
        ? `Previous mission clear · Best R${previousRound}`
        : `単体作戦で攻略済み · 最短${previousRound}ラウンド`
      : en
        ? 'Uncleared'
        : '未攻略';
  return `<li><article><strong>${escapeHtml(name)}</strong><p>${status}${marks ? ' · ' + marks : ''}</p></article></li>`;
}

/** The legacy mission catalog has bests only. Never infer a win count or a
 * battlefield grade for it. Campaign progress belongs to its own route. */
export function renderBattlefieldRecords(
  storage: StorageLike,
  en: boolean,
  scenarioDisplayName: (scenario: ScenarioDefinition) => string,
  multiplayerName: (map: MultiplayerMap) => string,
  operations?: OperationRecords,
): string {
  const title = en ? 'Battlefield records' : '戦域別攻略記録';
  const loaded = loadBattlefieldRecords(storage);
  const start = '<details id="battlefield-records" class="history-panel"><summary>';
  if (!loaded.ok)
    return `${start}${title}</summary><p role="alert">${en ? 'Cannot read battlefield records. Existing data has been preserved.' : '戦域別攻略記録を読み出せません。保存済みのデータは保持しています。'}</p></details>`;
  const campaign = loadCampaignProgress(storage, NORTH_CORRIDOR_ID);
  const legacy = operations ? { ok: true as const, value: operations } : loadOperationRecords(storage);
  const previous = new Map<string, number>();
  if (legacy.ok) for (const r of legacy.value.records) previous.set(r.scenarioId, Math.min(previous.get(r.scenarioId) ?? r.bestTurns, r.bestTurns));
  const row = (id: string, format: BattlefieldFormat, name: string): Row => ({
    name,
    result: loaded.value.records.find((r) => r.mapId === id && r.format === format),
    previousRound: format === 'classic' ? previous.get(id) : undefined,
  });
  const groups: [string, Row[]][] = [[en ? 'Standard two-army' : '通常2軍', [...maps, ...operationScenarios].map((map) => row(map.id, 'classic', scenarioDisplayName(map)))]];
  for (const count of [2, 3, 4] as const) {
    const maps = multiplayerMaps.filter((map) => armyCountOptions(map).includes(count));
    groups.push([en ? `Multiplayer rules · ${count} armies` : `複数軍ルール · ${count}軍`, maps.map((map) => row(map, count, multiplayerName(map)))]);
  }
  let total = 0,
    cleared = 0;
  const sections = groups
    .map(([label, rows]) => {
      const won = rows.filter((r) => r.result || r.previousRound);
      const remaining = rows.filter((r) => !r.result && !r.previousRound);
      cleared += won.length;
      total += rows.length;
      return `<details class="operation-records"><summary>${label} · ${won.length} / ${rows.length}</summary><ol>${[...won, ...remaining].map((r) => renderRow(r, en)).join('')}</ol></details>`;
    })
    .join('');
  const criteria = en
    ? `One human against CPUs on built-in maps. Settings and difficulties are combined. Daily challenges, controller changes, research, replays and observation are excluded. The fastest win and highest grade can come from different matches.`
    : '組み込み戦域で、人間1軍とCPUでの勝利を設定・難易度を問わず集計します。日替わり、途中の担当変更、研究、再生、観戦は対象外です。最短と最高評価は別の対局の場合があります。';
  const rules = en
    ? `Swift within ${SWIFT_ROUND} rounds · No losses in your army · High HP with surviving units averaging at least ${STRONG_HP} HP. Earn 3, 2, 1 or 0 in one victory for S, A, B or C. Marks accumulate across wins and give no gameplay rewards.`
    : `速攻は${SWIFT_ROUND}ラウンド以内、損失なしは自軍の喪失0、高HPは自軍の生存部隊の平均HP${STRONG_HP}以上。1勝での達成数が3、2、1、0の順にS、A、B、C評価です。達成項目は累積し、戦力には影響しません。`;
  const chapters = campaign.ok ? `${Object.keys(campaign.value.bestGrades).length} / ${northCorridorStages.length}` : '—';
  const separate = en
    ? `Campaign ${chapters}. See Campaign on Home for chapter grades. Earlier mission records count towards clears and best rounds only.`
    : `キャンペーン ${chapters}。章の評価はホームの「キャンペーン」で確認できます。従来の単体作戦からは攻略済みと最短ラウンドを引き継ぎます。`;
  return `${start}${title} · ${cleared} / ${total}</summary>${sections}<p>${separate}</p><details><summary>${en ? 'Eligibility and grades' : '集計対象と評価の見方'}</summary><p>${criteria}</p><p>${rules}</p></details></details>`;
}
