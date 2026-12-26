import type { Medal, RecordChange } from '../game/battlefieldRecords';

const names: Record<Medal, [string, string]> = {
  first: ['初勝利', 'First victory'],
  lossless: ['無損失勝利', 'Flawless victory'],
  excellent: ['最高評価', 'Top grade'],
  veteran: ['歴戦の指揮官', 'Veteran commander'],
  formats: ['2・3・4軍制覇', 'Every army count'],
  allKinds: ['全兵種使用', 'All unit types'],
};
export function medalName(id: Medal, en: boolean) {
  return names[id][en ? 1 : 0];
}

/** Share the same text on both result screens, using only the just-saved victory. */
export function battlefieldReceipt(result: RecordChange | undefined, en: boolean) {
  if (!result) return '';
  if (!result.ok) return en ? 'Could not save this battlefield record.' : '戦域別攻略記録を保存できませんでした。';
  const warning = result.value.statsFailed ? (en ? 'Could not save player statistics.' : 'プレイヤー統計を保存できませんでした。') : '';
  if (!result.value.changed) return warning;
  const saved = en ? 'Battlefield record updated.' : '戦域別攻略記録を更新しました。';
  const names = result.value.newMedals?.map((id) => medalName(id, en)).join(en ? ' · ' : '・');
  return [names ? saved + (en ? ' New medals · ' : ' 新しい勲章　') + names : saved, warning].filter(Boolean).join(' ');
}
