import { scenarioById } from '../game/maps';
import { multiplayerName } from './matchVariants';
import { scenarioDisplayName } from './scenarioText';
import { escapeHtml } from './escapeHtml';
import { leagueMaps, schedule, standings, type Fixture, type LeagueCount, type LeagueMap, type LeagueMatch, type LeagueResult } from './league';
import { getLocale } from './locale';
import './league.css';

export function openLeague() {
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
    <fieldset>
      <label>${t('軍数', 'Armies')}<select id="league-count"><option value="2">${t('2軍・総当たり', '2 · Round robin')}</option><option value="3">${t('3軍・全軍敵対', '3 · Free-for-all')}</option><option value="4">${t('4軍・全軍敵対', '4 · Free-for-all')}</option></select></label>
      <label>${t('戦域', 'Battlefield')}<select id="league-map"></select></label>
      <label>${t('参加CPU', 'CPU lineup')}<select id="league-mode"><option value="levels">${t('難易度別・均衡', 'Difficulty · Balanced')}</option><option value="policies">${t('方針別・難しい', 'Policy · Hard')}</option></select></label>
      <label>${t('乱数種', 'Seed')}<input type="number" id="league-seed" min="0" max="4294967295" step="1" required value="7919"></label>
    </fieldset>
    <p id="league-format"></p>
    <div class="league-actions"><button id="league-run"></button><button id="league-stop">${t('中断', 'Stop')}</button></div>
    <progress aria-labelledby="league-status"></progress>
    <div id="league-status" role="status"></div>
    <table aria-label="${t('順位表', 'Standings')}"><thead><tr>${(en ? ['#', 'CPU', 'P', 'W', 'D', 'L', 'Pts'] : ['順位', 'CPU', '戦', '勝', '分', '敗', '勝点']).map((title) => '<th scope="col">' + title + '</th>').join('')}</tr></thead><tbody></tbody></table>
    <p>${t('勝ち3点・引き分け1点・負け0点。同点なら勝利数で比較し、同数なら同順位です。', '3 points for a win, 1 for a draw. Wins break ties, then ranks are shared.')}</p>
    <h3>${t('対戦一覧', 'Fixtures')}</h3><ol></ol>
    <small>${t('閉じると計算を終了し、結果を消去します。対局セーブやプレイヤー統計には影響しません。', 'Closing stops the league and clears its results. Saves and player stats are unaffected.')}</small>
  </div>`;
  const get = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const count = get<HTMLSelectElement>('#league-count'),
    map = get<HTMLSelectElement>('#league-map'),
    mode = get<HTMLSelectElement>('#league-mode'),
    seed = get<HTMLInputElement>('#league-seed');
  const run = get<HTMLButtonElement>('#league-run'),
    stop = get<HTMLButtonElement>('#league-stop'),
    status = get('#league-status'),
    bar = get<HTMLProgressElement>('progress');
  const armyCount = () => Number(count.value) as LeagueCount;
  function maps() {
    const n = armyCount();
    mode.disabled = n === 4;
    mode.parentElement!.hidden = n === 4;
    map.innerHTML = leagueMaps[n === 2 ? 'duel' : 'multi']
      .map(
        (id) =>
          `<option value="${id}">${escapeHtml(id === 'skirmish' || id === 'outpost' ? multiplayerName(id === 'skirmish' ? 'compact' : id) : scenarioDisplayName(scenarioById(id)!))}</option>`,
      )
      .join('');
  }
  let fixtures: Fixture[] = [];
  const results: LeagueMatch[] = [];
  let active: Worker | undefined;
  function draw() {
    const n = armyCount();
    const done = fixtures.length > 0 && fixtures.length === results.length;
    get<HTMLFieldSetElement>('fieldset').disabled = !!active;
    run.disabled = !!active || !fixtures.length;
    run.textContent = done ? t('もう一度', 'Run again') : results.length ? t('次の試合から再開', 'Resume league') : t('リーグ開始', 'Start league');
    stop.hidden = !active;
    bar.max = fixtures.length || 1;
    bar.value = results.length;
    get('#league-format').textContent =
      (n === 2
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
      .map(({ seats }, i) => {
        const result = results[i];
        const score = result ? (result.winner ? t(labels[result.winner] + ' 勝利', labels[result.winner] + ' won') : t('引き分け', 'Draw')) + ' · R' + result.rounds : '';
        return `<li${active && results.length === i ? ' aria-current="true"' : ''}>${seats.map((id) => labels[id]).join(' / ')}<strong>${score}</strong></li>`;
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
    results.length = 0;
    fixtures = schedule(armyCount(), map.value as LeagueMap, seed.valueAsNumber, mode.value === 'policies');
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
    if (active || !fixtures.length) return;
    if (results.length === fixtures.length) results.length = 0;
    const failed = () => halt(t('計算を中断しました。再試行してください。', 'Calculation stopped. Try again.'));
    try {
      const worker = new Worker(new URL('./leagueWorker.ts', import.meta.url), { type: 'module' });
      active = worker;
      function running(round: number) {
        status.textContent = t('対戦中 ', 'Playing ') + (results.length + 1) + ' / ' + fixtures.length + ' · R' + round;
      }
      function next() {
        draw();
        if (results.length === fixtures.length) return halt();
        running(1);
        worker.postMessage(fixtures[results.length]);
      }
      worker.onmessage = ({ data }: MessageEvent<{ round: number } | { result: LeagueResult }>) => {
        if (active !== worker || !dialog.open) return;
        if ('round' in data) return running(data.round);
        const fixture = fixtures[results.length]!;
        if (!data.result || (data.result.winner !== null && !fixture.seats.includes(data.result.winner)) || !Number.isSafeInteger(data.result.rounds) || data.result.rounds < 1)
          return failed();
        results.push({ ...fixture, ...data.result });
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
  mode.onchange = map.onchange = seed.oninput = prepare;
  run.onclick = start;
  stop.onclick = () => {
    halt(t('中断しました。未完の試合は初めから再計算します。', 'Stopped. The unfinished match will restart.'));
    run.focus({ preventScroll: true });
  };
  get('#league-close').onclick = () => dialog.close();
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  const leave = () => dialog.close();
  window.addEventListener('pagehide', leave, { once: true });
  dialog.onclose = () => {
    window.removeEventListener('pagehide', leave);
    halt();
    dialog.remove();
    document.getElementById('open-cpu-league')?.focus({ preventScroll: true });
  };
  maps();
  prepare();
  document.body.append(dialog);
  dialog.showModal();
}
