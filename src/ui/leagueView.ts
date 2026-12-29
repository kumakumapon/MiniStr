import { scenarioById } from '../game/maps';
import { multiplayerName } from './matchVariants';
import { scenarioDisplayName } from './scenarioText';
import { escapeHtml } from './escapeHtml';
import {
  leagueTrends,
  leagueWinners,
  leagueBreakdown,
  teamBalance,
  type LeagueBatch,
  leagueComparison,
  seatStats,
  leagueCsv,
  leagueMaps,
  schedule,
  standings,
  matchesFor,
  LeagueBook,
  LEAGUE_HISTORY_LIMIT,
  validLeagueResult,
  type LeagueSeries,
  type LeagueStorage,
  type Fixture,
  type LeagueCount,
  type LeagueMap,
  type LeagueMatch,
  type LeagueResult,
} from './league';
import { getLocale } from './locale';
import './league.css';

export function openLeague(storage: LeagueStorage, writable: () => boolean) {
  const book = new LeagueBook(storage, writable);
  const en = getLocale() === 'en';
  const t = (ja: string, eng: string) => (en ? eng : ja);
  const labels = {
    easy: t('易しい', 'Easy'),
    normal: t('普通', 'Normal'),
    hard: t('難しい', 'Hard'),
    offense: t('難しい・攻勢', 'Hard · Offensive'),
    defense: t('難しい・守勢', 'Hard · Defensive'),
  };
  const dialog = document.createElement('dialog');
  dialog.id = 'cpu-league';
  dialog.setAttribute('aria-labelledby', 'league-heading');
  dialog.innerHTML = `<header><h2 id="league-heading">${t('CPUリーグ戦', 'CPU league')}</h2><button type="button" id="league-close" autofocus>${t('閉じる', 'Close')}</button></header>
  <div class="league-body">
    <div id="league-storage" role="status"></div>
    <div id="league-pending"></div>
    <details id="league-history"><summary></summary><div id="league-entries"></div></details>
    <details><summary>${t('完了したリーグの戦域別勝率', 'Win rates by battlefield')}</summary><small>${t('横棒は通算勝率。縦棒は同じ戦域・軍数・参加CPUで古い順。差は直近2回の勝率差です。', 'Overall win rate and matching leagues, oldest first. Change compares the latest two in percentage points.')}</small><div id="league-stats"></div></details>
    <details id="league-conditions"><summary>${t('同一条件の比較・CPU相性', 'Matched conditions and CPU matchups')}</summary><div id="league-pairs"></div></details>
    <details id="league-breakdown"><summary>${t('地点・作戦方針・ペア別成績', 'Sites, CPU policies and partnerships')}</summary><div id="league-sites"></div></details>
    <details id="league-comparison"><summary>${t('地点別勝率・決着の比較', 'Seat and finish comparison')}</summary><div id="league-summary"></div></details>
    <fieldset>
      <label>${t('軍数', 'Armies')}<select id="league-count"><option value="2">${t('2軍・総当たり', '2 · Round robin')}</option><option value="3">${t('3軍・全軍敵対', '3 · Free-for-all')}</option><option value="4">${t('4軍・全軍敵対', '4 · Free-for-all')}</option><option value="teams">${t('4軍・固定チーム', '4 · Fixed teams')}</option></select></label>
      <label>${t('戦域', 'Battlefield')}<select id="league-map"></select></label>
      <label>${t('参加CPU', 'CPU lineup')}<select id="league-mode"><option value="levels">${t('難易度別・均衡', 'Difficulty · Balanced')}</option><option value="policies">${t('方針別・難しい', 'Policy · Hard')}</option></select></label>
      <label>${t('乱数種', 'Seed')}<input type="number" id="league-seed" min="0" max="4294967295" step="1" required value="7919"></label>
    <label>${t('連続する乱数種の数', 'Consecutive seeds')}<select id="league-runs"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>
    </fieldset>
    <p id="league-format"></p>
    <div class="league-actions"><button id="league-run"></button><button id="league-stop">${t('中断', 'Stop')}</button></div>
    <progress aria-labelledby="league-status"></progress>
    <div id="league-status" role="status"></div>
    <table aria-label="${t('順位表', 'Standings')}"><thead><tr>${(en ? ['#', 'CPU', 'P', 'W', 'D', 'L', 'Pts'] : ['順位', 'CPU', '戦', '勝', '分', '敗', '勝点']).map((title) => '<th scope="col">' + title + '</th>').join('')}</tr></thead><tbody></tbody></table>
    <p>${t('勝ち3点・引き分け1点・負け0点。同点なら勝利数で比較し、同数なら同順位です。', '3 points for a win, 1 for a draw. Wins break ties, then ranks are shared.')}</p>
    <button id="league-csv">${t('試合結果をCSV保存', 'Save results as CSV')}</button><h3>${t('対戦一覧', 'Fixtures')}</h3><ol></ol>
    <small>${t(`試合ごとに進行中の1件と完了した直近${LEAGUE_HISTORY_LIMIT}件を専用保存します。未完の試合は初めから再計算します。通常のセーブや戦績には反映しません。`, `Each match saves your current league and the latest ${LEAGUE_HISTORY_LIMIT} completed leagues separately. Unfinished matches restart. Saves and player stats are unaffected.`)}</small>
  </div>`;
  const get = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const count = get<HTMLSelectElement>('#league-count'),
    map = get<HTMLSelectElement>('#league-map'),
    mode = get<HTMLSelectElement>('#league-mode'),
    seed = get<HTMLInputElement>('#league-seed');
  const runs = get<HTMLSelectElement>('#league-runs');
  const csv = get<HTMLButtonElement>('#league-csv');
  csv.onclick = () => {
    const a = document.createElement('a');
    a.download = 'MiniStr-league.csv';
    a.href = URL.createObjectURL(new Blob([leagueCsv(results)], { type: 'text/csv;charset=utf-8' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  const run = get<HTMLButtonElement>('#league-run'),
    stop = get<HTMLButtonElement>('#league-stop'),
    status = get('#league-status'),
    bar = get<HTMLProgressElement>('progress');
  const teamMatch = () => count.value === 'teams';
  const armyCount = () => (teamMatch() ? 4 : (Number(count.value) as LeagueCount));
  const mapName = (id: LeagueMap) =>
    id === 'skirmish' || id === 'outpost' || id === 'canyon' || id === 'marsh' || id === 'strait'
      ? multiplayerName(id === 'skirmish' ? 'compact' : id)
      : scenarioDisplayName(scenarioById(id)!);
  const history = get<HTMLDetailsElement>('#league-history');
  const storageNotice = get('#league-storage');
  const saveFailed = t('保存できませんでした。空き容量と他のタブを確認してください。', 'Could not save. Check free space and other tabs.');
  const allFields = () => map.value === 'all' || map.value === 'legacy';
  const batch = (): LeagueBatch | false => (allFields() ? (armyCount() === 2 || map.value === 'legacy' ? true : 'expanded') : false);
  const batchLabel = (s: LeagueSeries) => (s.all === true && s.count !== 2 ? t('旧2戦域', 'Legacy pair of fields') : t('全対象戦域', 'All fields'));
  const teamLabel = t('固定チーム', 'Fixed teams');
  function maps(legacy = false) {
    const n = armyCount();
    mode.disabled = n === 4;
    mode.parentElement!.hidden = n === 4;
    map.innerHTML = leagueMaps[n === 2 ? 'duel' : 'multi'].map((id) => `<option value="${id}">${escapeHtml(mapName(id))}</option>`).join('');
    map.add(new Option(t('全対象戦域を一括開催', 'All eligible battlefields'), 'all'));
    if (legacy) map.add(new Option(t('旧2戦域を一括開催', 'Legacy pair of fields'), 'legacy'));
  }
  let fixtures: Fixture[] = [];
  let results: LeagueMatch[] = [];
  let selected: LeagueSeries | undefined;
  let active: Worker | undefined;
  function selectSeries(series: LeagueSeries) {
    if (active) return;
    selected = series;
    const legacy = series.all === true && series.count !== 2;
    count.value = series.teams ? 'teams' : String(series.count);
    maps(legacy);
    map.value = legacy ? 'legacy' : series.all ? 'all' : series.map;
    seed.value = String(series.seed);
    runs.value = String(series.runs ?? 1);
    mode.value = series.byPolicy ? 'policies' : 'levels';
    ({ fixtures, results } = matchesFor(series));
    history.open = false;
    draw();
    run.focus();
  }
  function archivedRow(series: LeagueSeries, index?: number) {
    const pending = index === undefined;
    const { fixtures: games, results: scores } = matchesFor(series);
    const summary = pending
      ? t('中断中 ', 'Paused ') + scores.length + ' / ' + games.length
      : t('優勝 ', 'Winner ') +
        standings(games, scores)
          .filter((r) => r.rank === 1)
          .map((r) => labels[r.id])
          .join(' / ');
    const date = new Date(series.updatedAt).toLocaleString(en ? 'en-US' : 'ja-JP', { dateStyle: 'short', timeStyle: 'short' });
    const lineup = series.teams ? teamLabel + ' · ' : series.count === 4 ? '' : series.byPolicy ? t('方針別 · ', 'Policy · ') : t('難易度別 · ', 'Difficulty · ');
    const row = document.createElement('div');
    row.className = 'league-entry';
    row.innerHTML = `<div><strong>${summary}</strong>
    <span>${escapeHtml(series.all ? batchLabel(series) : mapName(series.map))} · ${series.count}${t('軍', ' armies')} · ${lineup}${t('乱数種', 'Seed')} ${series.seed} × ${series.runs ?? 1}</span><span>${date}</span></div>
    <button type="button" data-league-view="${index ?? 'pending'}">${pending ? t('読込', 'Load') : t('詳細', 'View')}</button>
    <button type="button" data-league-delete="${index ?? 'pending'}">${t('削除', 'Delete')}</button>`;
    const view = row.querySelector<HTMLButtonElement>('[data-league-view]')!;
    const remove = row.querySelector<HTMLButtonElement>('[data-league-delete]')!;
    view.disabled = !!active;
    if (series === selected) view.textContent = t('順位へ', 'Standings');
    view.onclick = () => selectSeries(series);
    if (!pending) {
      const repeat = document.createElement('button');
      repeat.dataset.leagueRepeat = String(index);
      repeat.textContent = t('同条件で再開催', 'Repeat settings');
      repeat.disabled = !!active || book.dirty;
      repeat.onclick = () => {
        if (active) return;
        selectSeries(series);
        start();
      };
      view.after(repeat);
    }
    remove.disabled = !!active || book.dirty;
    remove.onclick = () => {
      if (active || !window.confirm(pending ? t('中断中のリーグを削除しますか？', 'Delete the paused league?') : t('このリーグ結果を削除しますか？', 'Delete this league result?')))
        return;
      if (!book.remove(series)) {
        storageNotice.textContent = saveFailed;
        return;
      }
      if (series === selected) prepare();
      else draw();
    };
    return row;
  }
  function drawArchive() {
    const { history: entries, pending } = book.archive;
    storageNotice.replaceChildren();
    if (book.invalid || book.dirty) {
      storageNotice.textContent = book.invalid
        ? t(
            'リーグ記録を読み込めません。元の記録は保持しています。バックアップを保存してから初期化してください。',
            'Cannot load league records. The original data is intact. Back it up before resetting.',
          )
        : saveFailed + t(' 閉じると未保存分は失われます。', ' Unsaved results will be lost when you close.');
      const retry = document.createElement('button');
      retry.id = 'league-retry';
      retry.textContent = book.invalid ? t('リーグを初期化', 'Reset league data') : t('保存を再試行', 'Retry save');
      retry.onclick = () => {
        if (book.invalid) {
          if (!window.confirm(t('読み込めないリーグ記録をすべて削除しますか？', 'Delete all unreadable league records?'))) return;
          if (!book.resetInvalid()) {
            status.textContent = saveFailed;
            return;
          }
        } else book.retry();
        draw();
      };
      storageNotice.append(retry);
    }
    get('#league-pending').replaceChildren(...(pending && !active ? [archivedRow(pending)] : []));
    history.hidden = !entries.length;
    get('#league-history summary').textContent = t('結果履歴', 'Results history') + ' (' + entries.length + ')';
    get('#league-entries').replaceChildren(...entries.map(archivedRow));
  }
  function draw() {
    drawArchive();
    csv.disabled = !results.length;
    get('#league-stats').replaceChildren(
      ...leagueTrends(book.archive.history).map((row) => {
        const line = document.createElement('p');
        line.textContent = [
          mapName(row.map),
          row.count + t('軍', ' armies'),
          row.teams ? teamLabel : row.count === 4 ? '' : row.policy ? t('方針別', 'Policy') : t('難易度別', 'Difficulty'),
          labels[row.id],
          row.wins + '/' + row.games + ' (' + row.rate + '%)',
        ]
          .filter(Boolean)
          .join(' · ');
        const bar = document.createElement('span');
        bar.className = 'league-rate';
        const fill = document.createElement('span');
        fill.style.width = row.rate + '%';
        bar.append(fill);
        line.append(bar);
        const trend = document.createElement('span');
        trend.className = 'league-trend';
        for (const sample of row.samples) {
          const point = document.createElement('span');
          point.title = sample.wins + '/' + sample.games + ' · ' + sample.rate + '%';
          point.style.height = sample.rate + '%';
          trend.append(point);
        }
        trend.setAttribute('aria-hidden', 'true');
        line.append(trend);
        const delta = row.change === undefined ? '' : ' · ' + (row.change > 0 ? '+' : '') + row.change + t('ポイント', ' pp');
        line.append(row.samples.map((r) => r.rate + '%').join(' → ') + delta);
        return line;
      }),
    );
    const summary = get('#league-summary');
    summary.replaceChildren();
    const pct = (n: number, d: number) => (d ? Math.round((n * 1000) / d) / 10 + '%' : '—');
    const compare = (title: string, series: LeagueSeries[]) => {
      const rows = seatStats(series);
      if (!rows.length) return;
      const heading = document.createElement('strong');
      heading.textContent = title;
      summary.append(heading);
      for (const row of rows) {
        const line = document.createElement('p');
        const seats = row.wins.map((wins, i) => (row.count === 2 ? (i === 0 ? t('赤', 'Red') : t('青', 'Blue')) : '#' + (i + 1)) + ' ' + pct(wins, row.games));
        line.textContent = [
          mapName(row.map),
          row.count + t('軍', ' armies'),
          row.teams ? teamLabel : row.count === 4 ? '' : row.policy ? t('方針別', 'Policy') : t('難易度別', 'Difficulty'),
          row.games + t('試合', ' games'),
          t('平均', 'Mean ') + row.mean + ' R',
          t('自然決着 ', 'Natural ') + pct(row.natural, row.classified) + ' (' + row.natural + '/' + row.classified + ')',
          ...seats,
        ]
          .filter(Boolean)
          .join(' · ');
        summary.append(line);
      }
    };
    if (selected) compare(t('表示中のリーグ', 'Selected league'), [selected]);
    compare(t('完了したリーグ', 'Completed leagues'), book.archive.history);
    if (!summary.childElementCount) summary.textContent = t('試合終了後に表示します。', 'Available after one match.');
    const sitePanel = get('#league-sites');
    sitePanel.replaceChildren();
    const add = (label: string, heading = false) => {
      const line = document.createElement(heading ? 'strong' : 'p');
      line.textContent = label;
      sitePanel.append(line);
    };
    const breakdown = leagueBreakdown(results);
    if (!results.length) add(t('試合終了後に表示します。', 'Available after one match.'));
    const balances = teamBalance(results);
    if (balances.length) {
      add(t('陣営別の勝数と決着', 'Alliance wins and finishes'), true);
      add(
        t(
          '第1・3軍側が初手です。先手と地点の影響を含みます。12戦で全ペアの交替が完了します。',
          'Seats 1+3 open first. Results reflect both position and turn order. A full rotation takes 12 games.',
        ),
      );
      for (const row of balances) {
        const label = mapName(row.map) + ' · #' + row.seed + ' · ' + row.games + '/12';
        add(
          label +
            ' · 1+3 ' +
            row.first +
            ' – ' +
            row.second +
            ' 2+4 · ' +
            t('引き分け ', 'Draws ') +
            row.draws +
            ' · ' +
            t('自然決着 ', 'Natural ') +
            row.natural +
            ' · ' +
            t('期限判定 ', 'Deadline ') +
            row.deadline,
        );
      }
    }
    if (breakdown.partners.length) {
      add(t('固定ペアの勝率', 'Partner win rates'), true);
      for (const row of breakdown.partners)
        add(
          mapName(row.map) +
            ' · ' +
            row.ids.map((id) => labels[id]).join(' + ') +
            ' · ' +
            row.wins +
            '/' +
            row.games +
            ' (' +
            pct(row.wins, row.games) +
            ') · ' +
            t('引き分け ', 'Draws ') +
            row.draws,
        );
    }
    if (breakdown.sites.length) add(t('表示中の戦域・地点・CPU別勝率', 'Win rates by field, site and CPU in this league'), true);
    for (const row of breakdown.sites) {
      const seat = armyCount() === 2 ? (row.seat === 1 ? t('赤', 'Red') : t('青', 'Blue')) : '#' + row.seat;
      add(mapName(row.map) + ' · ' + seat + ' · ' + labels[row.id] + ' · ' + row.wins + '/' + row.games + ' (' + pct(row.wins, row.games) + ')');
    }
    const panel = get('#league-pairs');
    panel.replaceChildren();
    const info = (message: string) => {
      const line = document.createElement('p');
      line.textContent = message;
      panel.append(line);
    };
    const signed = (n: number) => (n > 0 ? '+' : '') + n;
    const comparison = leagueComparison(results, book.archive.history, selected);
    if (!results.length) info(t('試合終了後に表示します。', 'Available after one match.'));
    else {
      info(t('表示中の結果と戦域・軍の並び・乱数種が一致する直近の過去試合を比較。', 'Compared with the latest earlier match for each field, seat order and seed.'));
      info(
        comparison.matched
          ? t('一致 ', 'Matched ') +
              comparison.matched +
              '/' +
              results.length +
              t('試合 · 勝者変化 ', ' · Winner changed ') +
              comparison.changed +
              t('件 · 平均ラウンド差 ', ' · Mean round change ') +
              signed(comparison.roundDelta)
          : t('一致する履歴なし', 'No matching history'),
      );
      for (const r of comparison.rates)
        info(
          labels[r.id] +
            ' · ' +
            r.wins +
            '/' +
            r.games +
            ' (' +
            pct(r.wins, r.games) +
            ')' +
            (r.matched ? t(' · 同条件の勝数差 ', ' · Matched win change ') + signed(r.delta) : ''),
        );
      if (comparison.pairs.length) info(t('直接対決（左の勝ち / 引き分け / 右の勝ち）', 'Head-to-head (left wins / draws / right wins)'));
      for (const p of comparison.pairs) info(labels[p.left] + ' ' + p.wins + ' / ' + p.draws + ' / ' + p.losses + ' ' + labels[p.right]);
    }
    const n = armyCount();
    const done = fixtures.length > 0 && fixtures.length === results.length;
    get<HTMLFieldSetElement>('fieldset').disabled = !!active;
    run.disabled = !!active || !fixtures.length || book.invalid;
    run.textContent = done ? t('もう一度', 'Run again') : selected ? t('次の試合から再開', 'Resume league') : t('リーグ開始', 'Start league');
    stop.hidden = !active;
    bar.max = fixtures.length || 1;
    bar.value = results.length;
    get('#league-format').textContent =
      (teamMatch()
        ? t(
            '第1・3軍対第2・4軍。全3通りのペアを4地点で交代し、1戦域・1乱数種ごとに12戦。勝ったチームの両軍に勝点を加算。',
            'Seats 1+3 vs 2+4. Three pairings rotate through four sites for 12 games per field and seed. Both teammates score.',
          )
        : n === 2
          ? t('赤・青を入れ替え、各組2戦。', 'Two games per pair, swapping Red and Blue.')
          : t('短期決戦。第1軍から順に表示し、全地点を一度ずつ担当します。', 'Short matches. Listed in army order. Every CPU plays each seat once.')) +
      t(' 方針の表記がないCPUは均衡です。', ' Unmarked CPUs use Balanced.');
    const rows = standings(fixtures, results);
    get('tbody').innerHTML = rows
      .map(
        (r) =>
          `<tr><td>${r.games ? r.rank : '–'}</td><th scope="row">${labels[r.id]}</th><td>${r.games}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.points}</td></tr>`,
      )
      .join('');
    get('ol').innerHTML = fixtures
      .map(({ seats, seed: fixtureSeed, map: field }, i) => {
        const result = results[i];
        const score = result
          ? (result.winner
              ? leagueWinners(result)
                  .map((id) => labels[id])
                  .join(' + ') + t(' 勝利', ' won')
              : t('引き分け', 'Draw')) +
            ' · R' +
            result.rounds
          : '';
        return `<li${active && results.length === i ? ' aria-current="true"' : ''}>${allFields() ? escapeHtml(mapName(field)) + ' · ' : ''}${runs.value === '1' ? '' : '#' + fixtureSeed + ' · '}${seats.map((id) => labels[id]).join(' / ')}<strong>${score}</strong></li>`;
      })
      .join('');
    const leaders = rows
      .filter((r) => r.rank === 1)
      .map((r) => labels[r.id])
      .join(' / ');
    status.textContent = done ? t('全戦終了 · 優勝 ', 'Final · Winner ') + leaders : t('完了 ', 'Completed ') + results.length + ' / ' + fixtures.length;
  }
  function prepare() {
    if (active) return;
    selected = undefined;
    results = [];
    fixtures = schedule(
      armyCount(),
      allFields() ? leagueMaps[armyCount() === 2 ? 'duel' : 'multi'][0] : (map.value as LeagueMap),
      seed.valueAsNumber,
      mode.value === 'policies',
      Number(runs.value),
      batch(),
      teamMatch(),
    );
    draw();
    if (!fixtures.length) status.textContent = t('乱数種は0〜4294967295の整数です。', 'Seed must be an integer from 0 to 4294967295.');
  }
  function halt(note?: string) {
    active?.terminate();
    active = undefined;
    if (!dialog.open) return;
    draw();
    if (note) status.textContent = note + ' · ' + status.textContent;
  }
  function start() {
    if (!dialog.open || active || !fixtures.length || book.invalid) return;
    const { pending } = book.archive;
    const resume = selected === pending;
    if (pending && !resume && !window.confirm(t('新しいリーグを開始して中断中の記録を上書きしますか？', 'Start a new league and replace the paused league?'))) return;
    const failed = () => halt(t('計算を中断しました。再試行してください。', 'Calculation stopped. Try again.'));
    try {
      const worker = new Worker(new URL('./leagueWorker.ts', import.meta.url), { type: 'module' });
      active = worker;
      history.open = false;
      if (!resume) {
        results = [];
        const count = armyCount();
        const all = batch();
        selected = {
          count,
          ...(all ? { all } : {}),
          ...(teamMatch() ? { teams: true as const } : {}),
          ...(runs.value === '1' ? {} : { runs: Number(runs.value) }),
          map: fixtures[0]!.map,
          seed: fixtures[0]!.seed,
          byPolicy: count !== 4 && mode.value === 'policies',
          updatedAt: Date.now(),
          results: [],
        };
        book.record(selected);
      }
      function running(round: number) {
        status.textContent = t('対戦中 ', 'Playing ') + (results.length + 1) + ' / ' + fixtures.length + ' · R' + round;
      }
      function next() {
        if (results.length === fixtures.length) return halt();
        draw();
        running(1);
        worker.postMessage(fixtures[results.length]);
      }
      worker.onmessage = ({ data }: MessageEvent<{ round: number } | { result: LeagueResult }>) => {
        if (active !== worker || !dialog.open) return;
        if (!data || typeof data !== 'object') return failed();
        if ('round' in data) return Number.isSafeInteger(data.round) && data.round > 0 ? running(data.round) : failed();
        const fixture = fixtures[results.length];
        if (!fixture || !selected || !validLeagueResult(data.result, fixture)) return failed();
        results.push({ ...fixture, ...data.result });
        selected = { ...selected, results: [...selected.results, data.result], updatedAt: Date.now() };
        book.record(selected);
        next();
      };
      worker.onerror = worker.onmessageerror = () => {
        if (active === worker) failed();
      };
      next();
      stop.focus({ preventScroll: true });
    } catch {
      failed();
    }
  }
  count.onchange = () => {
    maps();
    prepare();
  };
  runs.onchange = mode.onchange = map.onchange = seed.oninput = prepare;
  run.onclick = start;
  const confirmStop = () =>
    !active || window.confirm(t('計算を中断しますか？再開時は未完の試合を初めから計算します。', 'Stop calculating? The unfinished match will restart when you resume.'));
  stop.onclick = () => {
    if (!confirmStop()) return;
    halt(t('中断しました。未完の試合は初めから再計算します。', 'Stopped. The unfinished match will restart.'));
    run.focus({ preventScroll: true });
  };
  const canLeave = () => confirmStop() && (!book.dirty || window.confirm(t('未保存の結果が失われます。閉じますか？', 'Unsaved results will be lost. Close?')));
  get('#league-close').onclick = () => {
    if (canLeave()) dialog.close();
  };
  dialog.oncancel = (event) => {
    if (!canLeave()) event.preventDefault();
  };
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  const leave = () => dialog.close();
  window.addEventListener('pagehide', leave, { once: true });
  dialog.onclose = () => {
    window.removeEventListener('pagehide', leave);
    halt();
    dialog.remove();
    document.getElementById('open-cpu-league')?.focus({ preventScroll: true });
  };
  if (book.archive.pending) selectSeries(book.archive.pending);
  else {
    maps();
    prepare();
  }
  document.body.append(dialog);
  dialog.showModal();
}
