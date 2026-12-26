import {
  dailyCoastalConditions,
  DAILY_GOAL_KEY,
  dailyGoal,
  dailyConditions,
  dailyMultiConditions,
  type DailyMultiConditions,
  type DailyConditions,
  type DailyRecord,
  type DailyRecords,
  type DailySaveResult,
} from '../game/dailyChallenge';
import type { StorageLike } from '../game/session';
import { getLocale, translateText } from './locale';
import type { DailyRole } from '../game/dailyTerrainD2';
import { dailyTerrainTitle } from '../game/dailyTerrainD5';
import { generatedHeight } from '../game/mapGenerator';
import { multiplayerName, multiplayerSize } from './matchVariants';
import { escapeHtml } from './strings';

const seaNames = { none: '海域なし', coast: '海域少なめ', ocean: '海域多め' } as const;
const presetNames = { standard: '標準', frontline: '前線補給・工兵' } as const;
const roleNames: Record<DailyRole, string> = { attack: '攻撃', defend: '防衛', breakthrough: '突破', escort: '護衛' };

/** Board dimensions use the same size convention as manual generation. */
export const dailyBoardLabel = (size: number): string => `${Number(size)}×${generatedHeight(size)}`;

export interface DailyCardView {
  conditions: DailyConditions | DailyMultiConditions;
  /** Today's saved record, if any. */
  today?: DailyRecord;
  /** Undefined when the stored records could not be read. */
  catalog?: DailyRecords;
  notice: string;
  recordsOpen: boolean;
}

function facts(conditions: DailyConditions | DailyMultiConditions): string {
  if ('count' in conditions) {
    const name = multiplayerName(conditions.source);
    const { width, height } = multiplayerSize(conditions.source);
    return `<dl class="daily-facts"><div><dt>識別子</dt><dd><code class="daily-code">${conditions.code}</code></dd></div><div><dt>盤面</dt><dd>${width}×${height}</dd></div><div><dt>種別</dt><dd>${name}</dd></div><div><dt>参加軍数</dt><dd>${conditions.count}</dd></div>${conditions.generation === 'd4' ? '<div><dt>ゲーム規則</dt><dd>海空規則</dd></div>' : ''}</dl>`;
  }
  const mode = conditions.generation === 'd1' ? presetNames[conditions.preset] : dailyTerrainTitle(conditions.generation, conditions.template);
  const role = conditions.generation === 'd1' ? '' : `<div><dt>今日の役割</dt><dd>${roleNames[conditions.role]}</dd></div>`;
  return `<dl class="daily-facts"><div><dt>識別子</dt><dd><code class="daily-code">${escapeHtml(conditions.code)}</code></dd></div><div><dt>盤面</dt><dd>${dailyBoardLabel(conditions.size)}</dd></div><div><dt>海域</dt><dd>${seaNames[conditions.sea]}</dd></div><div><dt>種別</dt><dd>${mode}</dd></div>${role}<div><dt>参加軍数</dt><dd>2</dd></div></dl>`;
}
const bestText = (record: Pick<DailyRecord, 'bestTurns' | 'bestLosses' | 'bestRemainingHp'>): string =>
  record.bestRemainingHp === undefined
    ? `最短${Number(record.bestTurns)}ターン・損失${Number(record.bestLosses)}`
    : `損失${Number(record.bestLosses)}・残存HP${Number(record.bestRemainingHp)}`;

/** The title's "today's battlefield" card. It deliberately does not reuse `.title-map-card`. */
export function renderDailyCard(view: DailyCardView): string {
  const { conditions } = view;
  const dates = view.catalog && new Set(view.catalog.records.map((record) => record.date)).size;
  const records = view.catalog
    ? view.catalog.records.length
      ? `<ol class="daily-record-list">${view.catalog.records
          .map((record) => {
            const classic = record.generation === 'd3' || record.generation === 'd4' ? undefined : dailyConditions(record.date, record.generation);
            const code = classic?.ok ? classic.value.code : (record.generation === 'd4' ? dailyCoastalConditions(record.date) : dailyMultiConditions(record.date))?.code;
            return `<li><article><h4><time datetime="${record.date}">${record.date}</time></h4><p><code class="daily-code">${escapeHtml(code ?? '')}</code></p><p>${bestText(record)}</p><button type="button" class="save-action" data-daily-delete="${record.date}" data-daily-generation="${record.generation}" aria-label="${record.date}の記録を削除">削除</button></article></li>`;
          })
          .join('')}</ol>`
      : '<p>日替わりチャレンジの記録はまだありません。</p>'
    : '<p>記録を読み出せませんでした。初期化すると記録保存を再開できます。</p>';
  return `<section data-ui-copy class="daily-card" aria-labelledby="daily-heading" data-daily-date="${conditions.date}"><p class="card-kicker">DAILY CHALLENGE</p><h3 id="daily-heading">今日の戦域</h3><p class="daily-date"><time datetime="${conditions.date}">${conditions.date}</time> <small>UTC基準</small></p><p class="daily-note">日付はUTC基準で切り替わります（日本時間では9時）。</p>${facts(conditions)}<p class="daily-best">${view.today ? bestText(view.today) : '今日はまだクリアしていません。'}</p><p class="daily-rules">${'count' in conditions ? '第1軍を操作します。他の軍は普通・均衡のCPUです。全軍が敵対し、第1軍の勝利を記録します。' : '固定条件：難易度は普通、補給は有限、人間の赤軍対CPU。編成を変えると記録されません。'}</p><button id="daily-start" data-daily-code="${escapeHtml(conditions.code)}" type="button" class="end-turn">今日の戦域を開始 <span aria-hidden="true">→</span></button>${'count' in conditions ? `<button id="daily-practice" data-daily-code="${escapeHtml(conditions.code)}" type="button" class="save-action">練習対局を設定</button>` : ''}${view.notice ? `<p class="daily-notice" role="status">${escapeHtml(view.notice)}</p>` : ''}<details id="daily-records" class="history-panel daily-records" ${view.recordsOpen ? 'open' : ''}><summary id="title-daily-records-heading">日替わりチャレンジの記録${dates !== undefined ? `：${dates}日分` : ''}</summary><p>最新の記録を最大60件、このブラウザーに保存します。ローカルで編集できるため、認証付きのランキングではありません。</p>${records}<button id="daily-records-reset" type="button" class="save-action">記録を初期化</button></details></section>`;
}

export function dailyGoalSummary(storage: StorageLike, record?: Pick<DailyRecord, 'bestTurns' | 'bestLosses'>): string {
  const goal = dailyGoal(storage.getItem(DAILY_GOAL_KEY));
  if (!goal) return '';
  const { losses, limit } = goal;
  const en = getLocale() === 'en';
  const label = en ? (losses ? `Lose at most ${limit} units` : `Win within ${limit} turns / rounds`) : losses ? `損失${limit}部隊以内で勝利` : `${limit}ターン・ラウンド以内に勝利`;
  const met = record && (losses ? record.bestLosses : record.bestTurns) <= limit;
  return (en ? ' Bonus · ' : ' 追加目標 · ') + label + (record ? (met ? (en ? ' ✓ Accomplished' : ' ✓ 達成') : en ? ' · Not met' : ' · 未達成') : '');
}

const weeklyHeading = () => (getLocale() === 'en' ? 'Weekly challenge' : '週間チャレンジ');

/** Shown above the deployment panel while a daily battlefield is being prepared. */
export function renderDailyBriefingNote(view: { conditions: DailyConditions; standard: boolean; goal?: string }): string {
  return `<section data-ui-copy class="daily-briefing" aria-label="${view.conditions.weekly ? weeklyHeading() : '日替わりチャレンジの条件'}"><h3>${view.conditions.weekly ? weeklyHeading() : '日替わりチャレンジ'}</h3>${!view.conditions.weekly && view.goal ? `<p>${escapeHtml(view.goal)}</p>` : ''}<p><code class="daily-code">${escapeHtml(view.conditions.code)}</code></p><p>難易度・補給方式・対戦形式は固定されています。</p><p class="${view.standard ? 'daily-ok' : 'daily-warning'}">${view.standard ? '標準編成：赤軍の勝利を記録します。' : '編成が標準と異なるため、この対局は記録されません。'}</p></section>`;
}

export interface DailyResultView {
  code: string;
  /** This match's figures, present only when it qualified. */
  record?: Pick<DailyRecord, 'bestTurns' | 'bestLosses' | 'bestRemainingHp'>;
  notice: string;
  copyNotice: string;
  goal?: string;
}
export function dailySaveNotice(saved: DailySaveResult): string {
  if (saved.newerRules) return '新しいルール版の最良記録を維持しました。今回の結果は保存されませんでした。';
  if (!saved.retained) return '保持対象の最新60日より古い日付のため、記録は保存されませんでした。';
  return saved.changed ? '日替わりチャレンジの最良記録を更新しました。' : '日替わりチャレンジの記録は保存済みです。';
}

/** Result-screen section: the shareable identifier with a copy button and the recording outcome. */
export function renderDailyResult(view: DailyResultView): string {
  const weekly = view.code.startsWith('W1-');
  const notice = weekly
    ? translateText(view.notice).replaceAll('日替わり', '週間').replace(/daily/gi, 'weekly').replace('60日', '60週').replace('60 days', '60 weeks')
    : view.notice;
  return `<section data-ui-copy class="daily-result" aria-label="${weekly ? weeklyHeading() : '日替わりチャレンジの結果'}"><h3>${weekly ? weeklyHeading() : '日替わりチャレンジ'}</h3>${!weekly && view.goal ? `<p>${escapeHtml(view.goal)}</p>` : ''}<p>識別子：<code id="daily-code" class="daily-code">${escapeHtml(view.code)}</code> <button id="daily-copy-id" type="button" class="save-action">識別子をコピー</button></p>${view.record ? `<p>今回：${bestText(view.record)}</p>` : ''}${notice ? `<p role="status">${escapeHtml(notice)}</p>` : ''}<p id="daily-copy-status" role="status">${escapeHtml(view.copyNotice)}</p></section>`;
}
