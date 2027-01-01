import { armyCountOptions, multiplayerMaps, type MultiplayerMap } from '../game/battlefieldFormats';
import {
  achievements,
  earnedMedals,
  medals,
  medalProgress,
  type Medal,
  loadBattlefieldRecords,
  STRONG_HP,
  SWIFT_ROUND,
  type Achievement,
  type BattlefieldFormat,
  type BattlefieldRecord,
} from '../game/battlefieldRecords';
import { loadCampaignProgress, NORTH_CORRIDOR_ID, northCorridorStages } from '../game/campaign';
import { maps, operationScenarios, type ScenarioDefinition } from '../game/maps';
import { loadOperationRecords, type OperationRecords } from '../game/operationRecords';
import type { StorageLike } from '../game/session';
import { escapeHtml } from './escapeHtml';
import { unitKinds } from '../game/units';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';
import { medalName } from './medals';
import './medals.css';
import { renderPlayerStats } from './playerStatsView';

function renderMedals(records: Parameters<typeof medalProgress>[0], en: boolean) {
  const progress = medalProgress(records);
  const achieved = earnedMedals(progress);
  const unitNames = en ? englishUnitNames : japaneseUnitNames;
  const goals: Record<Medal, string> = {
    first: en ? 'Win on a built-in battlefield.' : '組み込み戦域で初めて勝利する。',
    lossless: en ? 'Win without losing a unit of your own.' : '自軍の部隊を1つも失わずに勝利する。',
    excellent: en ? 'Earn an S in a single win.' : '1回の勝利でS評価を獲得する。',
    veteran: en ? 'Win five matches. Rematches count.' : '再戦を含めて通算5勝する。',
    formats: en ? 'Win with two, three and four armies.' : '2軍・3軍・4軍でそれぞれ勝利する。',
    allKinds: en ? 'Order or produce every unit type across victories.' : '勝利した対局で全兵種に命令を出すか、生産する。複数の対局で達成可能。',
  };
  const cards = medals
    .map((id) => {
      const earned = achieved.includes(id);
      const [current, total] = progress[id];
      const status = earned ? (en ? 'Earned' : '獲得済み') : en ? 'In progress' : '未獲得';
      return `<li data-medal="${id}" data-earned="${earned}"><i class="medal-icon" aria-hidden="true">${earned ? '★' : ''}</i><strong>${medalName(id, en)}</strong>
    <small>${status}${total > 1 ? ` · ${current} / ${total}` : ''}</small><p>${goals[id]}</p></li>`;
    })
    .join('');
  const kinds = unitKinds
    .map((kind) => {
      const earned = records.usedKinds.includes(kind);
      const status = earned ? (en ? 'Used' : '使用済み') : en ? 'Unused' : '未使用';
      return `<li data-earned="${earned}"><span aria-hidden="true">${earned ? '✓' : '–'}</span> ${escapeHtml(unitNames[kind])}<span class="visually-hidden"> ${status}</span></li>`;
    })
    .join('');
  return `<details id="personal-medals" class="history-panel"><summary>${en ? 'Medals & achievements' : '勲章・実績'} · ${achieved.length} / ${medals.length}</summary>
  <p>${en ? 'Personal battlefield wins with one human against CPUs. Medals give no combat benefits.' : '人間1軍とCPUの対局で、戦域別攻略記録に残る勝利が対象です。勲章による戦力の変化はありません。'}</p>
  <ul class="medal-list">${cards}</ul>
  <details><summary>${en ? 'Unit checklist' : '兵種別の使用状況'} · ${records.usedKinds.length} / ${unitKinds.length}</summary>
  <p>${en ? 'Older records do not include unit usage. Unused starting units and orders from other armies do not count.' : '過去の攻略記録に兵種の情報は含まれていません。初期配置のみで命令を出さなかった部隊や、他軍の命令は含みません。'}</p>
  <ul class="medal-kinds">${kinds}</ul></details></details>`;
}

import { loadPlayerStats, type RecentResult } from '../game/playerStats';

function mean(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
}

function breakdown(rows: RecentResult[], en: boolean) {
  const details = rows.flatMap((r) => (r[7] ? [r[7]] : []));
  const captures = details.flatMap(([value]) => (value === null ? [] : [value]));
  const produced = details.map(([, value]) => value);
  const losses = details.flatMap(([, , byKind]) => (byKind ? [byKind] : []));
  const names = en ? englishUnitNames : japaneseUnitNames;
  const measured = (values: number[]) => (values.length ? mean(values)!.toFixed(1) + ' (' + values.length + (en ? ' measured' : '戦計測') + ')' : '—');
  const kinds = unitKinds.flatMap((kind) => {
    const lost = losses.reduce((sum, r) => sum + (r[kind] ?? 0), 0);
    return lost ? [escapeHtml(names[kind]) + ' ' + lost] : [];
  });
  return (
    '<p>' +
    (en ? 'Average rounds ' : '平均決着ラウンド ') +
    mean(rows.map((r) => r[3]))!.toFixed(1) +
    '</p>' +
    (details.length
      ? '<p>' +
        (en ? 'Avg captures ' : '平均占領数 ') +
        measured(captures) +
        ' · ' +
        (en ? 'Avg produced ' : '平均生産数 ') +
        measured(produced) +
        '</p>' +
        (losses.length ? '<p>' + (en ? 'Losses by type' : '兵種別損失') + ' (' + losses.length + (en ? ' measured' : '戦計測') + ') · ' + (kinds.join(' / ') || '0') + '</p>' : '')
      : '')
  );
}

function trend(rows: RecentResult[], en: boolean, scale?: number) {
  const latest = rows.at(-1);
  if (!latest) return '';
  const previous = rows.at(-2);
  const label = (r: RecentResult) => ({ wins: en ? 'Win' : '勝', draws: en ? 'Draw' : '分', losses: en ? 'Loss' : '敗' })[r[2]] + ' R' + r[3];
  const delta = latest[3] - (previous?.[3] ?? 0);
  const compare = previous ? label(previous) + ' → ' + label(latest) + ' (' + (delta > 0 ? '+' : '') + delta + ' R)' : label(latest);
  const summarize = (games: RecentResult[]) => {
    const wins = games.filter((g) => g[2] === 'wins').length;
    const measured = games.flatMap((g) => (g[4] === undefined ? [] : [g[4]]));
    const average = measured.length ? (measured.reduce((sum, x) => sum + x, 0) / measured.length).toFixed(1) : '—';
    return (
      (en ? 'Win rate ' : '勝率 ') +
      Math.round((100 * wins) / games.length) +
      '% (' +
      wins +
      '/' +
      games.length +
      ') · ' +
      (en ? 'Avg units lost ' : '平均損失 ') +
      average +
      ' (' +
      measured.length +
      (en ? ' measured' : '戦計測') +
      ')'
    );
  };
  const levels = { easy: en ? 'Easy' : '初級', normal: en ? 'Normal' : '標準', hard: en ? 'Hard' : '上級', mixed: en ? 'Mixed' : '混在', unknown: en ? 'Unknown' : '不明' };
  const compareLevels = Object.entries(levels)
    .map(([id, title]) => {
      const matches = rows.filter((g) => (g[5] ?? 'unknown') === id);
      return matches.length ? `<p>${title} · ${summarize(matches)}</p>` : '';
    })
    .join('');
  const peak = scale ?? Math.max(...rows.map((r) => r[3]));
  const bars = rows
    .map(
      (r) =>
        `<span style="flex:1;min-width:1.2em;text-align:center"><i style="display:block;margin:auto;width:75%;height:${Math.max(2, Math.round((42 * r[3]) / peak))}px;background:${{ wins: '#45b89b', draws: '#acadb1', losses: '#eb9662' }[r[2]]}"></i>${{ wins: en ? 'W' : '勝', losses: en ? 'L' : '敗', draws: en ? 'D' : '分' }[r[2]]}</span>`,
    )
    .join('');
  return `<details><summary>${en ? 'Recent' : '直近'} · ${compare}</summary><p>${summarize(rows)}</p>${breakdown(rows, en)}${compareLevels}<small>${en ? 'Rounds, oldest first' : 'ラウンド数・左から古い順'}</small><div aria-hidden="true" style="display:flex;align-items:end;overflow-x:auto">${bars}</div><small>${rows.map((g) => label(g) + ' · ' + levels[g[5] ?? 'unknown'] + ' · ' + (en ? 'Lost ' : '損失 ') + (g[4] ?? '—')).join(' / ')}</small></details>`;
}
interface Row {
  recent: RecentResult[];
  name: string;
  result?: BattlefieldRecord;
  previousRound?: number;
}

function renderRow({ recent, name, result, previousRound }: Row, en: boolean) {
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
  const missing = achievements.filter((a) => !result?.achievements.includes(a)).map((a) => labels[a]);
  const goal =
    !result || result.bestGrade === 'S'
      ? ''
      : missing.length
        ? (en ? 'Next marks · ' : '次の目標 · ') + missing.join(' / ')
        : en
          ? 'Earn all three together for S'
          : '3項目を同時に達成してS評価へ';
  return `<li><article><strong>${escapeHtml(name)}</strong><p>${status}${marks ? ' · ' + marks : ''}</p>${goal ? `<small>${goal}</small>` : ''}${trend(recent, en)}</article></li>`;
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
    return `${start}${title}</summary><p role="alert">${en ? 'Cannot read battlefield records. Existing data has been preserved.' : '戦域別攻略記録を読み出せません。保存済みのデータは保持しています。'}</p></details>${renderPlayerStats(storage, en)}`;
  const campaign = loadCampaignProgress(storage, NORTH_CORRIDOR_ID);
  const legacy = operations ? { ok: true as const, value: operations } : loadOperationRecords(storage);
  const previous = new Map<string, number>();
  if (legacy.ok) for (const r of legacy.value.records) previous.set(r.scenarioId, Math.min(previous.get(r.scenarioId) ?? r.bestTurns, r.bestTurns));
  const stats = loadPlayerStats(storage);
  const recent = stats.ok ? (stats.value.recent ?? []) : [];
  const row = (id: string, format: BattlefieldFormat, name: string): Row => ({
    name,
    recent: recent.filter(([map, mode]) => map === id && mode === format),
    result: loaded.value.records.find((r) => r.mapId === id && r.format === format),
    previousRound: format === 'classic' ? previous.get(id) : undefined,
  });
  const groups: [string, Row[]][] = [[en ? 'Standard two-army' : '通常2軍', [...maps, ...operationScenarios].map((map) => row(map.id, 'classic', scenarioDisplayName(map)))]];
  for (const count of [2, 3, 4] as const) {
    const maps = multiplayerMaps.filter((map) => armyCountOptions(map).includes(count));
    groups.push([en ? `Multiplayer rules · ${count} armies` : `複数軍ルール · ${count}軍`, maps.map((map) => row(map, count, multiplayerName(map)))]);
  }
  const options = groups
    .flatMap(([label, rows]) =>
      rows.filter((row) => row.recent.length).map((row) => `<option value="${escapeHtml(JSON.stringify(row.recent[0]!.slice(0, 2)))}">${label} · ${escapeHtml(row.name)}</option>`),
    )
    .join('');
  const comparison = options
    ? `<details id="field-comparison"><summary>${en ? 'Compare battlefields by date' : '期間指定・戦域比較'}</summary>
 <p>${en ? 'Up to 100 recent matches per battlefield and format. Undated records only appear without date filters.' : '戦域・形式ごとに直近100戦まで。日付のない旧記録は期間指定なしの場合に含みます。'}</p>
 <label>${en ? 'From' : '開始日'} <input type="date"></label> <label>${en ? 'Through' : '終了日'} <input type="date"></label>
 <button type="button">${en ? 'Clear dates' : '期間解除'}</button>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem">${['A', 'B'].map((side) => `<div style="min-width:0"><label>${side} <select style="width:90%">${options}</select></label><div data-comparison></div></div>`).join('')}</div></details>`
    : '';
  let total = 0,
    cleared = 0;
  const sections = groups
    .map(([label, rows]) => {
      const won = rows.filter((r) => r.result || r.previousRound);
      const remaining = rows.filter((r) => !r.result && !r.previousRound);
      cleared += won.length;
      total += rows.length;
      const results = won.flatMap((row) => (row.result ? [row.result] : []));
      const wins = results.reduce((sum, r) => sum + r.wins, 0);
      const s = results.filter((r) => r.bestGrade === 'S').length;
      const best = results.length ? Math.max(...results.map((r) => r.wins)) : 0;
      const leaders = won
        .filter((r) => r.result?.wins === best)
        .map((r) => escapeHtml(r.name))
        .join(' / ');
      const summary = best ? `<p>${en ? 'Recorded wins' : '記録された勝利'} · ${wins} / S · ${s} / ${en ? 'Most wins' : '最多勝'} · ${leaders} (${best})</p>` : '';
      return `<details class="operation-records" ><summary>${label} · ${won.length} / ${rows.length}</summary>${summary}<ol>${[...won, ...remaining].map((r) => renderRow(r, en)).join('')}</ol></details>`;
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
  return `${start}${title} · ${cleared} / ${total}</summary>${comparison}${sections}<p>${separate}</p><details><summary>${en ? 'Eligibility and grades' : '集計対象と評価の見方'}</summary><p>${criteria}</p><p>${rules}</p></details></details>${renderMedals(loaded.value, en)}${renderPlayerStats(storage, en)}`;
}

export function inPeriod(rows: RecentResult[], from: string, through: string) {
  if (!from && !through) return rows;
  return rows.filter((r) => {
    if (r[6] === undefined) return false;
    const date = new Date(r[6]);
    const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    return (!from || day >= from) && (!through || day <= through);
  });
}

export function bindComparison(host: HTMLElement, en: boolean, storage: StorageLike) {
  const box = host.querySelector<HTMLElement>('#field-comparison');
  if (!box) return;
  const stats = loadPlayerStats(storage);
  if (!stats.ok) return;
  const history = stats.value.recent ?? [];
  const [from, through] = box.querySelectorAll('input');
  const fields = box.querySelectorAll('select');
  if (!from || !through) return;
  if (fields[1] && fields[1].length > 1) fields[1].selectedIndex = 1;
  const metric = document.createElement('select');
  metric.setAttribute('aria-label', en ? 'Comparison metric' : '比較指標');
  const labels = en ? ['Win rate', 'Average rounds', 'Average losses', 'Average captures', 'Average produced'] : ['勝率', '平均ラウンド', '平均損失', '平均占領数', '平均生産数'];
  const reported = unitKinds.filter((kind) => history.some((r) => r[7]?.[2]?.[kind]));
  for (const kind of reported) labels.push((en ? 'Average losses · ' : '平均損失 · ') + (en ? englishUnitNames : japaneseUnitNames)[kind]);
  for (const title of labels) metric.add(new Option(title));
  const measure = (r: RecentResult) => {
    switch (metric.selectedIndex) {
      case 0:
        return r[2] === 'wins' ? 100 : 0;
      case 1:
        return r[3];
      case 2:
        return r[4];
      case 3:
        return r[7]?.[0];
      case 4:
        return r[7]?.[1];
      default: {
        const kind = reported[metric.selectedIndex - 5];
        const byKind = r[7]?.[2];
        return kind && byKind ? (byKind[kind] ?? 0) : undefined;
      }
    }
  };
  const graph = document.createElement('div');
  const csv = document.createElement('button');
  csv.type = 'button';
  csv.textContent = en ? 'Export CSV' : 'CSV出力';
  box.querySelector('button')!.after(metric, csv, graph);
  let selection: RecentResult[][] = [];
  csv.onclick = () => {
    const url = URL.createObjectURL(new Blob([comparisonCsv(selection)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MiniStr-results.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const update = () => {
    selection = [];
    graph.replaceChildren();
    const period = inPeriod(history, from.value, through.value);
    const commonScale = Math.max(1, ...period.filter((r) => Array.from(fields).some((field) => field.value === JSON.stringify(r.slice(0, 2)))).map((r) => r[3]));
    fields.forEach((field, i) => {
      const out = box.querySelectorAll<HTMLElement>('[data-comparison]')[i]!;
      if (through.value && from.value > through.value) {
        out.textContent = en ? 'Check date range' : '期間を確認してください';
        return;
      }
      const rows = inPeriod(
        history.filter(([map, format]) => JSON.stringify([map, format]) === field.value),
        from.value,
        through.value,
      );
      selection.push(rows);
      out.innerHTML = trend(rows, en, commonScale) || (en ? 'No matches' : '該当対局なし');
      out.querySelector('details')?.setAttribute('open', '');
    });
    csv.disabled = !selection.some((s) => s.length);
    const values = selection.map((rows) => {
      return mean(rows.map(measure).filter((v): v is number => v != null));
    });
    const max = metric.selectedIndex === 0 ? 100 : Math.max(1, ...values.map((v) => v ?? 0));
    values.forEach((v, i) => {
      const row = document.createElement('p');
      row.textContent = (i ? 'B' : 'A') + ' · ' + (v === undefined ? '—' : v.toFixed(1) + (metric.selectedIndex === 0 ? '%' : ''));
      const bar = document.createElement('span');
      bar.style.cssText = 'display:block;height:.65rem;background:' + (i ? '#ecae55' : '#4abfa7');
      bar.style.width = ((v ?? 0) * 100) / max + '%';
      row.append(bar);
      graph.append(row);
    });
  };
  box.onchange = update;
  box.querySelector('button')!.onclick = () => {
    from.value = through.value = '';
    update();
  };
  update();
}

export function comparisonCsv(selection: RecentResult[][]) {
  const rows = selection.flatMap((list, i) =>
    list.map(([id, format, result, round, losses, level, stamp, details]) =>
      [
        i ? 'B' : 'A',
        /^[=+@-]/.test(id) ? "'" + id : id,
        format,
        result,
        round,
        losses ?? '',
        level ?? '',
        stamp === undefined ? '' : new Date(stamp).toISOString(),
        details?.[0] ?? '',
        details?.[1] ?? '',
        ...unitKinds.map((kind) => (details?.[2] ? (details[2][kind] ?? 0) : '')),
      ].join(','),
    ),
  );
  return (
    '\ufeffside,map,format,result,rounds,losses,difficulty,finished_utc,captures,produced,' +
    unitKinds.map((kind) => 'losses_' + kind).join(',') +
    '\r\n' +
    rows.join('\r\n') +
    '\r\n'
  );
}
