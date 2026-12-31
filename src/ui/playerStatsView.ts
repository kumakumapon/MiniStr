import { games, loadPlayerStats, overall, statFormats, type MatchTotals } from '../game/playerStats';
import type { StorageLike } from '../game/session';
import { unitKinds } from '../game/units';
import { escapeHtml } from './escapeHtml';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';
import './playerStats.css';

function rate(wins: number, count: number) {
  return count ? Math.round((wins / count) * 1000) / 10 + '%' : '—';
}
function average(t: MatchTotals, en: boolean) {
  if (!t.timed) return '—';
  const seconds = Math.round(t.seconds / t.timed);
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return en ? `${min}m ${sec}s` : `${min}分${sec}秒`;
}

export function renderPlayerStats(storage: StorageLike, en: boolean): string {
  const start = `<details id="player-stats" class="history-panel"><summary>${en ? 'Player statistics' : 'プレイヤー統計'}`;
  const stats = loadPlayerStats(storage);
  if (!stats.ok)
    return `${start}</summary><p role="alert">${en ? 'Cannot read player statistics. Existing data has been preserved.' : 'プレイヤー統計を読み出せません。保存済みのデータは保持しています。'}</p></details>`;
  const total = overall(stats.value);
  const count = games(total);
  const played = (n: number) => (en ? `${n} ${n === 1 ? 'match' : 'matches'}` : `${n}戦`);
  const won = (n: number) => (en ? `${n} ${n === 1 ? 'win' : 'wins'}` : `${n}勝`);
  const score = (t: MatchTotals) => (en ? `${t.wins}W · ${t.losses}L · ${t.draws}D` : `${t.wins}勝 · ${t.losses}敗 · ${t.draws}分`);
  const criteria = en
    ? 'New results on built-in battlefields with one human against CPUs. Team results count. Campaigns, daily challenges, controller changes, research, replays and observation are excluded.'
    : '組み込み戦域で、人間1軍とCPUの対局を新しく終えた分から集計します。チーム戦はチームの勝敗を反映します。キャンペーン、日替わり、途中の担当変更、研究、再生、観戦は対象外です。';
  if (!count) return `${start}</summary><p>${en ? 'No completed matches yet.' : '集計済みの対局はありません。'}</p><p>${criteria}</p></details>`;
  const names = en ? englishUnitNames : japaneseUnitNames;
  const kinds = unitKinds
    .flatMap((kind) => {
      const use = stats.value.kinds[kind];
      return use ? [{ name: escapeHtml(names[kind]), ...use }] : [];
    })
    .sort((a, b) => b.wins - a.wins || b.games - a.games);
  const unitRows = kinds
    .map(
      (kind) =>
        `<li><span>${kind.name}</span><span>${en ? `${won(kind.wins)} in ${played(kind.games)}` : `${played(kind.games)}${kind.wins}勝`}</span><strong>${rate(kind.wins, kind.games)}</strong></li>`,
    )
    .join('');
  const formats = statFormats
    .map((id) => {
      const t = stats.value.formats[id];
      const label = id === 'classic' ? (en ? 'Standard 2 armies' : '通常2軍') : en ? `Multi · ${id} armies` : `複数軍 · ${id}軍`;
      return `<li><span>${label}${t.timed ? `<small> · ${en ? 'Avg' : '平均'} ${average(t, en)} (${played(t.timed)})</small>` : ''}</span><span>${score(t)}</span><strong>${rate(t.wins, games(t))}</strong></li>`;
    })
    .join('');
  const top = kinds[0];
  const timing = en
    ? 'Win rate includes draws in the match count. Average time uses only matches timed from the start in this page. It excludes time off the board, in hidden tabs and beyond two minutes between inputs.'
    : '勝率は引き分けを含む対局数で計算します。平均時間は同じページで開始から計測できた対局のみ。盤面を離れた時間、非表示の時間、入力間隔のうち2分を超えた分を除きます。';
  const usage = en
    ? 'Ranked by wins in matches where you ordered or produced the type, then by matches played. Each type counts once per match.'
    : '自分が命令を出した兵種と生産した兵種を、勝利数の多い順、同数なら使用した対局数の多い順に表示します。兵種ごとに1対局1回まで数えます。';
  return `${start} · ${played(count)}</summary>
    <dl>
      <div><dt>${en ? 'Win rate' : '勝率'}</dt><dd>${rate(total.wins, count)}<small>${score(total)}</small></dd></div>
      <div><dt>${en ? 'Average play time' : '平均対局時間'}</dt><dd>${average(total, en)}<small>${en ? 'Timed' : '計測'} · ${played(total.timed)}</small></dd></div>
      <div><dt>${en ? 'Top unit by wins' : '得意兵種'}</dt><dd>${top?.wins ? top.name : '—'}<small>${top?.wins ? won(top.wins) : ''}</small></dd></div>
    </dl>
    <ul aria-label="${en ? 'By match format' : '形式別成績'}">${formats}</ul>
    ${unitRows ? `<details><summary>${en ? 'Unit performance' : '兵種別成績'}</summary><p>${usage}</p><ol>${unitRows}</ol></details>` : ''}
    <details><summary>${en ? 'How results are counted' : '集計対象と計算方法'}</summary><p>${criteria}</p><p>${timing}</p></details>
  </details>`;
}
