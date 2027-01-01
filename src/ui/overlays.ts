import type { TitlePanel } from './titleScreen';
import { renderTransportTrialControl } from './transportTrialControl';
import { renderBriefingShell } from './briefingShell';
import { renderActionSceneSetting } from './actionSceneSettings';
import { renderBattleSceneSetting } from './battleSceneSettings';
import { renderTitleCatalog, type CatalogFilters, type CatalogCategory, type CatalogFormat } from './titleCatalog';
import { timingSummary } from './turnTiming';
import { renderFourArmyMusic } from './fourArmyMusic';
import type { FourArmyPreferences } from './fourArmyPreferences';
import { renderMusicControls } from './musicControls';
import type { MusicSettings } from './music';
import { SUPPLY_CAPACITY } from '../game/supplyStock';
import { getLocale, renderLocalePicker } from './locale';
import { renderCpuSpeedControl } from './cpuSpeed';
import { renderBriefingPresentation, renderMatchZoomControl, type MatchPresentation } from './briefingPresentation';
import type { CommandSpeed } from './commandScheduler';
import type { MatchMode } from './matchControl';
import { escapeHtml, uiText } from './strings';

export interface ResultSummaryView {
  winner: 'red' | 'blue' | 'draw';
  turns: number;
  kills: Record<'red' | 'blue', number>;
  captures: Record<'red' | 'blue', number>;
}

/** Pure markup renderers keep modal structure out of the game-state coordinator. */
export function renderGameOverOverlay(options: {
  research?: boolean;
  visible: boolean;
  winner?: 'red' | 'blue' | 'draw';
  summary?: ResultSummaryView;
  summaryError?: string;
  mapName: string;
  difficultyName: string;
  campaignResult: string;
  campaignActions: string;
  /** Shown under the headline when the match ended by decision. */
  reasonLabel?: string;
  /** How each side is named; defaults to the player and the CPU. */
  sideNames?: { red: string; blue: string };
}): string {
  if (!options.visible || !options.winner) return '';
  const names = options.sideNames ?? { red: uiText.player, blue: uiText.cpu };
  const headline =
    options.winner === 'draw'
      ? getLocale() === 'en'
        ? 'Draw'
        : '引き分け'
      : options.sideNames
        ? uiText.sideVictory(names[options.winner])
        : options.winner === 'red'
          ? uiText.playerVictory
          : uiText.cpuVictory;
  const summary = options.summary
    ? `<dl class="result-summary"><div><dt>${uiText.resultMap}</dt><dd data-user-content>${escapeHtml(options.mapName)}</dd></div><div><dt>${uiText.resultDifficulty}</dt><dd>${escapeHtml(options.difficultyName)}</dd></div><div><dt>${uiText.resultWinner}</dt><dd>${escapeHtml(options.summary.winner === 'draw' ? (getLocale() === 'en' ? 'Draw' : '引き分け') : names[options.summary.winner])}</dd></div><div><dt>${uiText.resultTurns}</dt><dd>${options.summary.turns}</dd></div><div><dt>${escapeHtml(names.red)}</dt><dd>${uiText.resultScore(options.summary.kills.red, options.summary.captures.red)}</dd></div><div><dt>${escapeHtml(names.blue)}</dt><dd>${uiText.resultScore(options.summary.kills.blue, options.summary.captures.blue)}</dd></div></dl>`
    : `<p class="result-error">${escapeHtml(options.summaryError ?? uiText.resultUnavailable)}</p>`;
  return `<div class="game-over" role="dialog" aria-modal="true" aria-labelledby="result-title"><div class="game-over-card"><p class="card-kicker">RESULT</p><h2 id="result-title" tabindex="-1">${escapeHtml(headline)}</h2>${options.reasonLabel ? `<p class="result-reason">${escapeHtml(options.reasonLabel)}</p>` : ''}${summary}${options.campaignResult}<div id="classic-post-match"></div><div class="result-actions">${options.research ? '' : `<button id="view-replay" class="save-action">${uiText.viewReplay}</button><button id="export-replay" class="save-action">${uiText.exportReplay}</button>`}${options.campaignActions}</div></div></div>`;
}

export function renderCampaignOverlay(open: boolean, stageCount: number, notice: string, cards: string, archive = ''): string {
  if (!open) return '';
  return `<div class="campaign-overlay" role="dialog" aria-modal="true" aria-labelledby="campaign-title"><section class="campaign-screen"><div class="campaign-heading"><div><p class="card-kicker">MINI CAMPAIGN</p><h2 id="campaign-title">${getLocale() === 'en' ? 'Northern Corridor' : '北境回廊'}</h2><p>${getLocale() === 'en' ? `Advance through ${stageCount} operations. Surviving units carry their callsigns and experience forward.` : `全${stageCount}作戦を順に攻略。生還部隊の名前と経験を次の作戦へ引き継ぎます。`}</p></div><div class="campaign-heading-actions"><button id="campaign-skirmish" class="save-action">${uiText.campaignSkirmish}</button><button id="campaign-close" class="save-action">${uiText.close}</button></div></div>${notice ? `<p class="campaign-notice" aria-live="polite">${escapeHtml(notice)}</p>` : ''}<div class="campaign-grid">${cards}</div>${archive}</section></div>`;
}

export function renderBriefingOverlay(options: {
  visible: boolean;
  mapName: string;
  briefing: string;
  notice?: string;
  victoryConditions: readonly string[];
  defeatConditions: readonly string[];
  startingGold: number;
  unitLimit?: number;
  turnLimit?: number;
  timing?: string;
  difficultyName: string;
  campaignRun: boolean;
  campaignPreparation?: { support: number; veterans: number };
  /** Trusted markup from the deployment renderer, kept inside the existing briefing dialog. */
  deployment?: string;
  beginDisabled?: boolean;
  /** Offered outside campaigns; the chosen format applies when the operation starts. */
  matchMode?: MatchMode;
  humanPlayer?: 'red' | 'blue';
  /** Headings for the two condition lists; default to victory and defeat. */
  conditionHeadings?: { victory: string; defeat: string };
  /** Spectating: each side's CPU difficulty, chosen before the CPUs start. */
  spectateDifficulties?: SpectateDifficultyChoice;
  spectatorPresentation?: MatchPresentation;
  /** Offers a way back to the title's map list (skirmishes only). */
  backToTitle?: boolean;
  favorite?: boolean;
  variants?: string;
  preview?: string;
  advancedOpen?: boolean;
  dailyNote?: string;
  finiteSupplies?: boolean;
  requiresAirlift?: boolean;
  seaAirSupplies?: boolean;
  deploymentTrial?: boolean;
  transportTrial?: import('../game/types').TransportTrial;
  requiresStrategy?: boolean;
  requiresTactics?: boolean;
  /** Daily challenge: format and supply mode are fixed, so their controls are shown but disabled. */
  fixedConditions?: boolean;
}): string {
  if (!options.visible) return '';
  const headings = options.conditionHeadings ?? {
    victory: uiText.victoryConditions,
    defeat: uiText.defeatConditions,
  };
  const modeChoice = options.campaignRun || options.matchMode === undefined ? '' : renderMatchModeChoice(options.matchMode, options.fixedConditions);
  const spectator = options.matchMode === 'spectate' && options.spectatorPresentation ? renderBriefingPresentation(options.spectatorPresentation, 'briefing') : '';
  const difficultyChoice =
    options.campaignRun || options.matchMode !== 'spectate' || !options.spectateDifficulties ? '' : renderSpectateDifficultyChoice(options.spectateDifficulties);
  const english = getLocale() === 'en';
  const capacity =
    options.unitLimit === undefined
      ? ''
      : `<span id="briefing-unit-limit" data-unit-limit="${options.unitLimit}">${english ? 'Unit limit per army (including cargo)' : '各軍の部隊上限（搭載込み）'} <strong>${options.unitLimit}</strong></span>`;
  const humanChoice =
    options.matchMode === 'cpu' && options.humanPlayer
      ? `<fieldset class="briefing-mode"><legend>${english ? 'Your side' : '担当陣営'}</legend>${(['red', 'blue'] as const)
          .map(
            (side) =>
              `<label><input type="radio" id="briefing-human-${side}" name="human-player" value="${side}" ${side === options.humanPlayer ? 'checked' : ''}> ${english ? (side === 'red' ? 'Red (first)' : 'Blue (second)') : side === 'red' ? '赤軍（先手）' : '青軍（後手）'}</label>`,
          )
          .join('')}</fieldset>`
      : '';
  const airliftHint = options.requiresAirlift
    ? `<p>${english ? 'Transport helicopters require the finite-supply rules.' : '輸送ヘリを含む編成では有限補給方式を使用します。'}</p>`
    : '';
  const tacticalHint = options.requiresTactics ? `<p>${english ? 'Combined tactics uses finite APC supplies.' : '統合戦術では補給車の物資を有限として扱います。'}</p>` : '';
  const namedHint = options.requiresStrategy
    ? `<p>${english ? 'Named units require the current finite-supply rules.' : '名前付き部隊は現行の有限補給ルールを使用します。'}</p>`
    : '';
  const supplyChoice = `<section class="briefing-supplies">${options.campaignRun ? `<strong>${english ? `APC supplies: finite (${SUPPLY_CAPACITY} points)` : `補給車の物資：有限（${SUPPLY_CAPACITY}ポイント）`}</strong>` : `<label for="briefing-supply-mode">${options.seaAirSupplies ? (english ? 'APC and carrier supplies' : '補給車・空母の物資制限') : english ? 'APC supply mode' : '補給車の物資制限'}</label><select id="briefing-supply-mode" ${options.fixedConditions ? 'disabled' : ''}><option value="finite" ${options.finiteSupplies !== false ? 'selected' : ''}>${options.seaAirSupplies ? (english ? `Finite (${SUPPLY_CAPACITY} points per unit)` : `有限（各${SUPPLY_CAPACITY}ポイント）`) : english ? `Finite (${SUPPLY_CAPACITY} points per APC)` : `有限（1両${SUPPLY_CAPACITY}ポイント）`}</option><option value="unlimited" ${options.requiresAirlift || options.requiresStrategy || options.requiresTactics ? 'disabled' : ''} ${options.finiteSupplies === false ? 'selected' : ''}>${options.seaAirSupplies ? (english ? 'Unlimited' : '無制限') : english ? 'Unlimited (previous rules)' : '無制限（従来方式）'}</option></select>`}<p>${english ? 'Finite: ammo costs 10 points per round, fuel costs 1 per unit. Onboard units are supplied first, followed by adjacent units in a fixed order. Each receives primary ammo, secondary ammo, then fuel. Cities, factories, HQs and supply depots replenish stock. APCs cannot transfer stock; no HP repairs.' : '有限時：弾薬1発10、燃料1につき1ポイント。搭載部隊を優先し、次に隣接部隊へ決まった順番で配ります。各部隊では主武器の弾薬、副武器の弾薬、燃料の順に補給します。都市・工場・司令部・補給所で物資を補充。APC同士の物資移送・HP修理は行いません。'}</p></section>`;
  const deploymentTrial =
    options.deploymentTrial === undefined
      ? ''
      : `<label class="check"><input id="briefing-deployment-trial" type="checkbox" ${options.deploymentTrial ? 'checked' : ''}> ${english ? 'Trial rule: One step after ground deployment' : '試験規則：降車・上陸後に1マス移動'}</label>`;
  const carrierSupply = options.seaAirSupplies
    ? `<p>${english ? 'Carriers refill their stock in owned ports and resupply aircraft aboard.' : '空母は自軍港で物資を補充し、搭載中の航空部隊に補給します。'}</p>`
    : '';
  const list = (conditions: readonly string[]) => conditions.map((condition) => `<li>${escapeHtml(condition)}</li>`).join('');
  const preparation = options.campaignPreparation
    ? `<section class="campaign-preparation" aria-label="出撃支援と部隊継承"><strong>出撃支援 +${Number(options.campaignPreparation.support)}G ／ 経験継承 ${Number(options.campaignPreparation.veterans)}部隊</strong><p>初期資金は初回収入と支援込み。前作戦の生還部隊から同種の初期部隊へ経験を継承し、耐久・弾薬・燃料は全回復して出撃します。</p><p>指定地点の保持は、部隊を配置して自軍のターンを終了すると進みます。「占領して保持」の拠点では、先に歩兵などで占領してください。自軍ターン終了時に配置部隊がいなければ、連続保持はやり直しです。</p></section>`
    : '';
  return renderBriefingShell({
    mapName: options.mapName,
    variants: options.variants,
    preview: options.preview ?? '',
    describedBy: 'briefing-copy',
    favorite: options.favorite,
    overview: `${options.notice ? `<p role="status">${escapeHtml(options.notice)}</p>` : ''}<p id="briefing-copy" class="briefing-copy">${escapeHtml(options.briefing)}</p>${modeChoice}${spectator}${humanChoice}${difficultyChoice}<div class="briefing-objectives"><section><h3>${escapeHtml(headings.victory)}</h3><ul>${list(options.victoryConditions)}</ul></section><section><h3>${escapeHtml(headings.defeat)}</h3><ul>${list(options.defeatConditions)}</ul></section></div><div class="briefing-meta"><span>${uiText.startingGold} <strong>${Number(options.startingGold)}G</strong></span><span class="briefing-timing"><strong>${escapeHtml(options.timing ?? timingSummary({ deadline: options.turnLimit }))}</strong></span><span>${uiText.difficulty} <strong>${escapeHtml(options.difficultyName)}</strong></span>${capacity}</div>${preparation}${options.dailyNote ?? ''}`,
    settings: `<details id="briefing-advanced" class="briefing-advanced" ${options.advancedOpen ? 'open' : ''}><summary id="briefing-advanced-summary">${english ? 'Advanced settings' : '詳細設定'}</summary>${supplyChoice}${carrierSupply}${airliftHint}${namedHint}${tacticalHint}${deploymentTrial}${Object.hasOwn(options, 'transportTrial') ? renderTransportTrialControl('briefing-transport-trial', options.transportTrial) : ''}${options.deployment ?? ''}</details>`,
    actions: `${options.backToTitle && !options.campaignRun ? `<button id="briefing-back-to-title" class="save-action">${uiText.titleBackFromBriefing}</button>` : ''}<button id="open-campaign-briefing" class="save-action">${uiText.campaign}</button><button id="begin-operation" class="end-turn briefing-start" ${options.beginDisabled ? 'disabled' : ''}>${options.campaignRun ? uiText.beginCampaignOperation : uiText.beginOperation} <span aria-hidden="true">→</span></button>`,
  });
}

export interface SpectateDifficultyChoice {
  red: string;
  blue: string;
  levels: readonly { value: string; label: string }[];
}

function renderSpectateDifficultyChoice(choice: SpectateDifficultyChoice): string {
  const select = (id: string, label: string, current: string) =>
    `<label>${label}<select id="${id}" aria-label="${label}の難易度を選択">${choice.levels.map((level) => `<option value="${escapeHtml(level.value)}" ${level.value === current ? 'selected' : ''}>${escapeHtml(level.label)}</option>`).join('')}</select></label>`;
  return `<fieldset class="briefing-mode"><legend>${uiText.spectateDifficultyLegend}</legend>${select('briefing-red-difficulty', uiText.spectateRedDifficulty, choice.red)}${select('briefing-blue-difficulty', uiText.spectateBlueDifficulty, choice.blue)}</fieldset>`;
}

function renderMatchModeChoice(mode: MatchMode, fixed = false): string {
  const option = (value: MatchMode, label: string) =>
    `<label><input type="radio" id="briefing-mode-${value}" name="match-mode" value="${value}" ${mode === value ? 'checked' : ''} ${fixed ? 'disabled' : ''}> ${label}</label>`;
  return `<fieldset class="briefing-mode"><legend>${uiText.matchMode}</legend>${option('cpu', uiText.matchModeCpu)}${option('hotseat', uiText.matchModeHotseat)}${option('spectate', uiText.matchModeSpectate)}</fieldset>`;
}

export interface TitleMapCard {
  id: string;
  name: string;
  /** Display name of the map's theme. */
  theme: string;
  width: number;
  height: number;
  startingGold: number;
  startingGoldLabel?: string;
  turnLimit?: number;
  timing?: string;
  /** One line summarising how to win. */
  victory: string;
  custom: boolean;
  /** The map the current or last match used. */
  selected: boolean;
  /** Decorative SVG from `renderMapPreview`; markup built only from numbers and fixed colours. */
  preview: string;
  rules?: string;
  category?: Exclude<CatalogCategory, 'all'>;
  formats?: CatalogFormat[];
  clear?: 'cleared' | 'uncleared' | 'untracked';
}

/**
 * The first screen: pick a map to see its briefing, or continue, open the
 * campaign, import a replay, or edit maps. `canResume` is set when it was opened
 * from a match, which it then returns to unchanged.
 */
export function renderTitleOverlay(options: {
  visible: boolean;
  maps: readonly TitleMapCard[];
  catalogFilters?: CatalogFilters;
  panel?: TitlePanel;
  tactics?: string;
  operationRecords?: string;
  canContinue: boolean;
  canResume: boolean;
  canResumeMultiplayer?: boolean;
  notice: string;
  savePicker?: string;
  generator?: string;
  /** Trusted markup for the daily challenge card, shown above the save and map lists. */
  daily?: string;
  cpuSpeed?: CommandSpeed;
  boardZoom?: { index: number; automatic: boolean };
  musicSettings?: MusicSettings;
  battleScenesEnabled?: boolean;
  actionScenesEnabled?: boolean;
  musicOpen?: boolean;
  multiplayerPreferences?: Pick<FourArmyPreferences, 'music' | 'actionScenes' | 'battleScenes'>;
  multiMusicOpen?: boolean;
}): string {
  if (!options.visible) return '';
  const zoomControl = renderMatchZoomControl(options.boardZoom && !options.boardZoom.automatic ? options.boardZoom.index : 'auto', 'title-board-zoom');
  const en = getLocale() === 'en';
  const panel = options.panel ?? 'home';
  const labels = {
    home: uiText.titleHeading,
    settings: en ? 'Settings' : '設定',
    records: en ? 'Records and tools' : '記録・その他',
    daily: en ? "Today's battlefield" : '今日の戦域',
  };
  const other = (id: string, label: string) =>
    `<button id="title-open-${id}" class="save-action" type="button">${id === 'settings' ? '<span aria-hidden="true">⚙</span> ' : ''}${label}</button>`;
  const home = `<header class="title-home-header"><h2 id="title-heading" tabindex="-1">${uiText.titleHeading}</h2><div>${other('settings', labels.settings)}${other('records', labels.records)}</div></header>
    <nav class="title-home-menu" aria-label="${uiText.titleMenu}">
    <h3>${en ? 'Play' : '対局・作戦'}</h3>
    ${options.canResume ? `<button id="title-resume" class="save-action">${uiText.titleResume}</button>` : ''}
    ${options.canResumeMultiplayer ? `<button id="title-resume-multiplayer" class="save-action">${en ? 'Return to multiplayer match' : '複数軍の対局へ戻る'}</button>` : ''}
    <button id="title-continue" class="save-action" ${options.canContinue ? '' : 'disabled'}>${uiText.titleContinue}</button>
    <button id="title-new-game" class="end-turn">${en ? 'New match' : '新しい対局'}</button>
    <button id="daily-start" class="save-action">${labels.daily}</button><button id="title-campaign" class="save-action">${uiText.titleCampaign}</button>
    <button id="open-field-menu" class="save-action" aria-haspopup="dialog">${en ? 'Quick match & missions' : '短時間対局・特別作戦'}</button>
    <button id="open-async" type="button" class="save-action" aria-haspopup="dialog">${en ? 'Asynchronous match' : '非同期対戦'}</button>
    <h3>${en ? 'Practice & analysis' : '練習・分析'}</h3>
    <button id="open-cpu-league" class="save-action" aria-haspopup="dialog">${en ? 'CPU league' : 'CPUリーグ戦'}</button>
    <button id="title-training" class="save-action">${en ? 'Practice the basics' : '基本操作を練習'}</button>
    <button id="title-sea-air-training" class="save-action">${en ? 'Practice sea and air' : '海空の練習'}</button>
    <button id="open-tactical-puzzles" class="save-action" aria-haspopup="dialog">${en ? 'Tactics puzzles' : '詰め戦術'}</button>
    <button id="open-unit-comparison" class="save-action" aria-haspopup="dialog">${en ? 'Unit comparison' : '兵種比較'}</button>
    </nav>
    <details id="title-favorites"><summary>${en ? 'Favorite battlefields' : 'お気に入り戦域'}</summary><div id="title-presets"></div></details>
    ${renderTitleCatalog(options.maps, options.catalogFilters)}`;
  const multi = options.multiplayerPreferences;
  const settings =
    panel === 'settings'
      ? `<h3>${en ? 'Language & display' : '言語・表示・進行'}</h3><div class="title-menu title-settings-controls">${renderLocalePicker()}${renderCpuSpeedControl(options.cpuSpeed ?? 1, 'title-cpu-speed')}${zoomControl}</div>
    <h3>${en ? 'Scenes & music' : '演出・音楽'}</h3>
    <p>${en ? 'Arrangement is shared. Choose tracks, volume and scenes separately for each mode.' : 'BGMアレンジは全モード共通です。曲・音量・演出はモードごとに設定できます。'}</p>
    <div class="title-mode-grid"><fieldset class="title-mode-settings"><legend>${en ? 'Standard two-army match' : '通常2軍'}</legend>${renderBattleSceneSetting('twoArmy', options.battleScenesEnabled ?? true, 'title')}${renderActionSceneSetting('twoArmy', options.actionScenesEnabled ?? true, 'title')}
    <details id="title-music-settings" class="title-music-settings" ${options.musicOpen ? 'open' : ''}><summary>${en ? 'BGM settings' : 'BGM設定'}</summary>${renderMusicControls(options.musicSettings, 'title-music', true)}</details></fieldset>
    ${multi ? `<fieldset class="title-mode-settings"><legend>${en ? 'Multiplayer match' : '複数軍'}</legend>${renderBattleSceneSetting('multiArmy', multi.battleScenes, 'title')}${renderActionSceneSetting('multiArmy', multi.actionScenes, 'title')}${renderFourArmyMusic(multi.music, options.multiMusicOpen ?? false, 'title-four-music', options.musicSettings?.arrangement)}<p id="title-multi-scene-status" role="status"></p></fieldset>` : ''}</div>${options.tactics ?? ''}`
      : '';
  const records = `<div class="title-record-actions"><button id="open-async" type="button" class="save-action" aria-haspopup="dialog">${en ? 'Asynchronous match' : '非同期対戦'}</button><button id="title-import-replay" class="save-action">${en ? 'Open record' : '記録を開く'}</button><input id="title-replay-file" class="visually-hidden" type="file" accept=".json,application/json" aria-label="${en ? 'Select a replay or research JSON file' : 'リプレイ・研究JSONファイルを選択'}"><button id="title-editor" class="save-action">${uiText.titleEditor}</button></div>${options.savePicker ?? ''}${options.generator ?? ''}<div id="title-battlefields"></div>${options.operationRecords ?? ''}${options.daily ?? ''}`;
  const panelHeading = panel === 'home' ? 'title-heading' : 'title-panel-heading';
  const header =
    panel === 'home'
      ? ''
      : `<header class="title-panel-header"><h2 id="title-panel-heading" tabindex="-1">${labels[panel]}</h2><button type="button" id="title-home-back" class="save-action">${en ? 'Back to home' : 'ホームへ戻る'}</button></header>`;
  const content = panel === 'home' ? home : panel === 'settings' ? settings : records;
  return `<div class="title-overlay" role="dialog" aria-modal="true" aria-labelledby="${panelHeading}"><section id="title-${panel}" class="title-screen" data-title-panel="${panel}">${header}${options.notice ? `<p class="title-notice" role="status">${escapeHtml(options.notice)}</p>` : ''}${content}</section></div>`;
}

/**
 * Shown between hotseat turns. The caller renders nothing else that carries
 * match information, so the next player cannot see the previous side's view.
 */
export function renderHandoffOverlay(playerName: string): string {
  return `<div class="handoff-overlay" role="dialog" aria-modal="true" aria-labelledby="handoff-title"><section class="handoff-card"><p class="card-kicker">HANDOFF</p><h2 id="handoff-title">${escapeHtml(uiText.handoffTitle(playerName))}</h2><p>${uiText.handoffBody}</p><button id="handoff-start" class="end-turn">${uiText.handoffStart} <span aria-hidden="true">→</span></button></section></div>`;
}

export function renderUnitActionCluster(actions: readonly string[]): string {
  const content = actions.filter(Boolean).join('');
  return content ? `<section class="unit-action-cluster" aria-label="${uiText.selectedUnitActions}">${content}</section>` : '';
}

export function renderProductionCard(target: string, summary: string, units: string): string {
  return `<section class="production-card"><div><p class="card-kicker">PRODUCTION</p><h2>${uiText.unitProduction}</h2></div>${target}${summary}<div class="production-grid">${units}</div></section>`;
}
