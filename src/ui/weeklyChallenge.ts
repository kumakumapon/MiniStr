import { DAILY_GOAL_KEY, WEEKLY_RECORDS_KEY, dailyDateKey, dailyGoal, loadDailyRecords, weeklyConditions, type DailyConditions, type DailyRecord } from '../game/dailyChallenge';
import { dailyTerrainTitle } from '../game/dailyTerrainD5';
import type { StorageLike } from '../game/session';
import { dailyBoardLabel, dailyGoalSummary } from './dailyChallenge';
import { escapeHtml } from './escapeHtml';
import { getLocale, translateGameText } from './locale';
import './weeklyChallenge.css';

const t = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);

function bindGoal(card: HTMLElement, storage: StorageLike) {
  const host = document.createElement('div');
  host.className = 'daily-target';
  card.querySelector('#daily-start')!.before(host);
  host.innerHTML = `<label>${t('追加目標（任意）', 'Optional bonus goal')}
    <select id="daily-goal"><option value="">${t('指定なし', 'None')}</option><option value="losses">${t('損失部隊数の上限', 'Unit loss limit')}</option><option value="turns">${t('ターン・ラウンド上限', 'Turn / round limit')}</option></select>
    </label>
    <label hidden>${t('上限', 'Limit')}<select id="daily-goal-limit"></select></label>
    <p id="daily-goal-status" role="status"></p>
    <small>${t('記録対象の勝利時に判定します。勝利条件は変わりません。設定は次回も使用します。', 'Checked on eligible victories. Does not affect the win conditions. Your choice carries over to future daily games.')}</small>`;
  const kind = host.querySelector<HTMLSelectElement>('#daily-goal')!;
  const limit = host.querySelector<HTMLSelectElement>('#daily-goal-limit')!;
  const status = host.querySelector<HTMLElement>('#daily-goal-status')!;
  function setLimit(n: number) {
    limit.parentElement!.hidden = !kind.value;
    const min = kind.value === 'losses' ? 0 : 1;
    limit.replaceChildren(...Array.from({ length: 100 - min }, (_, i) => new Option(String(i + min), String(i + min))));
    limit.value = String(n);
  }
  function restore() {
    const goal = dailyGoal(storage.getItem(DAILY_GOAL_KEY));
    kind.value = goal ? (goal.losses ? 'losses' : 'turns') : '';
    setLimit(goal?.limit ?? 1);
    status.textContent = dailyGoalSummary(storage);
  }
  restore();
  host.addEventListener('change', (event) => {
    if (event.target === kind) setLimit(kind.value === 'losses' ? 0 : 20);
    const choice = kind.value + ':' + limit.value;
    try {
      if (!kind.value) storage.removeItem(DAILY_GOAL_KEY);
      else if (dailyGoal(choice)) storage.setItem(DAILY_GOAL_KEY, choice);
      restore();
    } catch {
      restore();
      status.textContent = t('追加目標を保存できませんでした。', 'Could not save the bonus goal.');
    }
  });
}

function best(record: DailyRecord) {
  const { bestTurns, bestLosses, bestRemainingHp } = record;
  const score =
    bestRemainingHp === undefined ? t(`最短${bestTurns}ターン`, `Fastest win in ${bestTurns} turns`) : t(`残存HP ${bestRemainingHp}`, `Remaining HP ${bestRemainingHp}`);
  return score + t(` · 損失${bestLosses}`, ` · Losses ${bestLosses}`);
}

/** Loaded only on the records panel. Recheck the week on both sides of a blocking confirmation. */
export function bindChallenges(card: HTMLElement, storage: StorageLike, clock: () => Date, confirmReplace: () => boolean, launch: (week: DailyConditions) => void) {
  bindGoal(card, storage);
  const host = document.createElement('section');
  host.className = 'weekly-card';
  host.setAttribute('aria-labelledby', 'weekly-heading');
  card.after(host);
  function draw(message = '') {
    const week = weeklyConditions(dailyDateKey(clock()));
    if (!week || week.generation === 'd1') return;
    const loaded = loadDailyRecords(storage, true);
    const history = loaded.ok ? loaded.value.records : [];
    const cleared = history.find((r) => r.date === week.date);
    const end = dailyDateKey(new Date(Date.parse(week.date) + 6 * 86400000));
    const title = dailyTerrainTitle(week.generation, week.template);
    host.innerHTML = `<p class="card-kicker">WEEKLY CHALLENGE</p>
      <h3 id="weekly-heading">${t('週間チャレンジ', 'Weekly challenge')}</h3>
      <p>${week.date} – ${end} UTC · ${t('毎週月曜の日本時間9時に更新', 'Resets Mondays at 00:00 UTC')}</p>
      <strong>${escapeHtml(translateGameText(title))} · ${dailyBoardLabel(week.size)}</strong>
      <p><code class="daily-code">${week.code}</code></p>
      <p>${t('全員が同じ戦域に挑戦します。赤軍対CPU・普通・補給有限。標準編成での勝利を日替わりとは別に記録します。', 'One battlefield for everyone. Red vs normal CPU with finite supplies. Standard deployment wins are tracked separately from daily results.')}</p>
      <p id="weekly-best">${cleared ? best(cleared) : loaded.ok ? t('今週は未クリア', 'No victory this week') : t('記録を読み込めません。週間記録を初期化できます。', 'Could not read records. You can reset weekly records.')}</p>
      <p role="status">${message}</p>
      <button type="button" class="end-turn" id="weekly-start">${t('今週の戦域を開始', 'Start this week’s battlefield')}</button>
      <details class="history-panel daily-records"><summary>${t('週間記録', 'Weekly results')} · ${history.length} / 60</summary>
        <ol>${history.map((r) => `<li>${r.date} · ${best(r)}</li>`).join('')}</ol>
        <button type="button" class="save-action" id="weekly-reset">${t('週間記録を初期化', 'Reset weekly records')}</button>
      </details>`;
    host.querySelector('#weekly-start')!.addEventListener('click', () => {
      function current() {
        if (!host.isConnected) return false;
        if (weeklyConditions(dailyDateKey(clock()))?.code === week!.code) return true;
        draw(t('週が変わりました。新しい条件を確認して、もう一度開始してください。', 'The week changed. Check the new conditions and start again.'));
        host.querySelector<HTMLButtonElement>('#weekly-start')?.focus();
        return false;
      }
      if (current() && confirmReplace() && current()) launch(week);
    });
    host.querySelector('#weekly-reset')!.addEventListener('click', () => {
      if (!window.confirm(t('週間記録のみを初期化しますか？', 'Reset only weekly results?'))) return;
      try {
        storage.removeItem(WEEKLY_RECORDS_KEY);
        draw(t('週間記録を初期化しました。', 'Weekly results reset.'));
      } catch {
        draw(t('初期化できませんでした。', 'Could not reset weekly results.'));
      }
    });
  }
  draw();
}
