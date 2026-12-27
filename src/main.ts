import { fixedTeamFormat } from './ui/matchVariants';
import { coastalFourSource } from './game/asymmetricFourSites';
import { isFixedFourArmySource, startingSiteResources } from './game/asymmetricBattlefield';
import { confirmMobileEndTurn, renderMatchActionBar, renderTurnProgress } from './ui/matchHud';
import { bindContextPanel, closeContextSheet, compactHudViewport, openContextSheet, readContextPanel, renderContextPanel } from './ui/contextPanel';
import { loadActionSceneSettings, saveActionSceneSetting, renderActionSceneSetting } from './ui/actionSceneSettings';
import { loadBattleSceneSettings, saveBattleSceneSetting, renderBattleSceneSetting } from './ui/battleSceneSettings';
import { campaignTimingSummary, isDeadlineCondition, objectiveTimingDescription, scenarioConditionDescription, scenarioTiming, timingProgress, timingSummary } from './ui/turnTiming';
import { playClock } from './ui/playClock';
import { updateScreen } from './ui/screenView';
import { FourArmyPreferences } from './ui/fourArmyPreferences';
import { editFourArmyMusic } from './ui/fourArmyMusic';
import type { FourArmyScreen } from './ui/fourArmyScreen';
// Keep the base multiplayer styles ahead of the shared HUD overrides.
import './ui/fourArmyScreen.css';
import type { FourArmyFileCodec } from './ui/fourArmyFileCodec';
import type { FourArmyFileResult } from './game/fourArmySpectatorProtocol';
import { FOUR_ARMY_AUTO_SAVE_KEY, FOUR_ARMY_FILE_BYTES, FOUR_ARMY_SAVE_KEYS, FOUR_RESEARCH_KEY, FOUR_RESEARCH_FORMAT, fourArmySlotName, isFourArmySaveKey, canReplayFourArmySave } from './game/fourArmySaveMetadata';
import { armyCountOptions, type MultiplayerMap, multiplayerCardId, multiplayerName, multiplayerOnlyMaps, multiplayerSize, multiplayerVariant, renderMatchVariants } from './ui/matchVariants';
import { boardTileSelector, syncBoardFocus } from './ui/boardFocus';
import { TileMarkupCache } from './ui/tileMarkupCache';
import { BoardInput, isTouchBoardClick } from './ui/boardInput';
import { isTransportTrial, withTransportTrial } from './game/transportTrial';
import { deploymentStepAvailable, usesDeploymentTrial } from './game/deploymentStep';
import { FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION, FREE_PLAY_UNLIMITED_DEPLOYMENT_TRIAL_RULE_VERSION, FREE_PLAY_RULE_VERSION, FREE_PLAY_UNLIMITED_RULE_VERSION, SEA_AIR_RULE_VERSION, SEA_AIR_UNLIMITED_RULE_VERSION, usesFreePlayUnitLimit, usesSeaAirRules } from './game/types';
import { validFreePlayUnitCounts } from './game/facilities';
import { resolveTransportLoading, transportLoadingCompanions, transportLoadingOrders, transportUnloadingOrders, withLoadingCompanion, type TransportLoadingOrder, type UnloadingCommand } from './game/transportOrders';
import { unitCost } from './game/units';
import { bindSeaAirCargo, cargoResultMessage, finishSeaAirCargo, loadingCompanion, readCargoSheet, readTransportCargo, renderSeaAirCargo, renderTransportLoadingConfirmation, showCargoError } from './ui/seaAirCargo';
import './ui/seaAirCargo.css';
import { classicUnitAttacks } from './ui/classicUnitAttacks';
import { captureActionCopy, captureResultCopy, UnitActionMenu, unitCargoActions, unitHudActions } from './ui/unitActionMenu';
import './ui/unitActionMenu.css';
import { propertyCaptureProgress } from './game/commands';
import { renderLogisticsRoster, bindLogisticsRoster } from './ui/logisticsRoster';
import { observedCommand, tacticalScenario, tacticalEnabled, detectedContact, TACTICAL_RULE_VERSION, zocTiles } from './game/classic';
import { DEFAULT_TACTICAL_PRESET, renderTacticalControls } from './ui/tactics';
import { BoardView } from './ui/boardView';
import { installAudioRecovery } from './ui/audioRecovery';
import { retainControls } from './ui/retainControls';
import { CpuPlanner } from './ui/cpuPlanner';
import { previewSaveRecovery, restoreRecoveredSaves } from './game/saveRecovery';
import { UndoHistory } from './ui/undoHistory';
import { StateMemo } from './ui/stateMemo';
import { updateBoardZoomView } from './ui/boardZoomView';
import { renderCampaignRoster } from './ui/campaignRoster';
import { CAMPAIGN_STORAGE_KEY, campaignGraph, NORTH_CORRIDOR_ID, northCorridorStages, recordNorthCorridorResult, renameCampaignVeteran } from './game/campaign';
import { northCorridorScenarioById, northCorridorSeaAirScenario, seaAirTrainingScenario } from './game/maps';
import { SEA_AIR_TRAINING_ID } from './game/training';
import { defaultArmyPolicies, isArmyPolicy } from './game/armyPolicy';
import { renderArmyPolicies, renderArmyPolicySummary } from './ui/armyPolicy';
import { renderTerrainArt } from './ui/terrainAppearance';
import { bridgeAxes, roadMask } from './ui/roadAppearance';
import { renderTerrainLegend } from './ui/terrainLegend';
import { renderMusicControls, syncMusicControls } from './ui/musicControls';
import { BRIDGE_RULE_VERSION, CURRENT_RULE_VERSION } from './game/types';
import { japaneseUnitNames } from './ui/unitNameText';
import { createDeploymentScenario, deploymentSlots, evacuationObjectives, canEvacuateUnit, isEvacuationCondition, isEvacuationTarget, operationScenarios, type GameResult } from './game/classic';
import { renderDeployment } from './ui/deployment';
import { createPositionedDeploymentScenario, defaultDeploymentPlacements, deploymentPositionOptions, supportsDeploymentPositions } from './game/deploymentPositions';
import { BattleHistory } from './game/battleHistory';
import { remainingRecon } from './game/recon';
import { renderControlObjective, renderOperationChallenges, renderReconControl } from './ui/operationsExpansion';
import { deleteOperationRecord, loadOperationRecords, operationIds, operationVictory, resetOperationRecords, saveOperationVictory, type OperationRecord } from './game/operationRecords';
import { applyDeploymentPreset, deleteDeploymentPreset, loadDeploymentPresets, resetDeploymentPresets, saveDeploymentPreset } from './game/deploymentPresets';
import { scheduledDaily, dailyConditions, dailyDateKey, dailyConditionsForScenario, challengeScenario, dailyVictory, type DailyConditions, deleteDailyRecord, isDailyScenarioId, isStandardDailyDefinition, loadDailyRecords, resetDailyRecords, saveDailyVictory, type DailyRecord } from './game/dailyChallenge';
import { dailyGoalSummary, dailySaveNotice, renderDailyBriefingNote, renderDailyResult } from './ui/dailyChallenge';
import { ANALYSIS_METRICS, presetNameKey, reconContactLabel, renderBattleAnalysis, renderReconMarker, renderReconPanel, type AnalysisMetric } from './ui/standaloneSystems';
import { weaponNames } from './ui/labels';
import { hasUsableWeapon, weaponsForUnit, type WeaponSlot } from './game/classic';
import './style.css';
import './ui/battleScene.css';
import './ui/turnAssist.css';
import './ui/postMatchView.css';
import './ui/liveCommentary.css';
import type { CpuDecision } from './ui/cpuDecision';
import type { ClassicTurnAssist } from './ui/classicTurnAssist';
import { getLocale, setLocale, prepareLocale, featureLoadError, localizeControls, renderLocalePicker, localized, translateText, translateGameText } from './ui/locale';
import { fieldTitle } from './game/fieldTitles';
import { publicBattlefieldName, scenarioDisplayName, scenarioDisplayBriefing } from './ui/scenarioText';
import { renderLearning } from './ui/learning';
import { emptyLearningProgress } from './game/learningLog';
import { isLearningOperation } from './ui/learningSteps';
import { ResultCache } from './ui/resultCache';
import { buildInfo, diagnosticReport } from './ui/buildInfo';
const resultCache = new ResultCache();
let learningOpen = false;
import { ScreenController } from './ui/screenController';
const screens = new ScreenController();
import { TitleState, buildTitleOverlay, multiplayerCatalogFormat } from './ui/titleScreen';
import { TitlePreviews } from './ui/titlePreviews';
const titlePreviews = new TitlePreviews();
const drawMultiplayerPreview = (map: MultiplayerMap, count: 2 | 3 | 4) =>
  import('./ui/multiplayerPreview').then(({ multiplayerPreview }) => multiplayerPreview(map, count));

import type { MatchPreset } from './game/matchPresets';
import { bindTitleEvents, installShareLink, installTitleDelegation, type TitleEventDeps } from './ui/titleEvents';
import { renderShareLinkDialog, shareDialogVisible } from './ui/shareLinkDialog';
const titleState = new TitleState(screens);
import { AsyncRequestGate } from './ui/asyncRequest';
const fileReadGate = new AsyncRequestGate();
import { installModalFocusTrap } from './ui/modalFocus';
import { focusIfChanged, FocusRestoreGuard } from './ui/focusRestore';
import { EditorHistory, inspectEditorScenario, paintEditor, resizeEditor, type PaintMode } from './game/editorTools';
import { deleteCustomScenario, scenarioDefinitionToData } from './game/maps';
import { createReplayRuntime, type ReplayRuntime } from './ui/replayRuntime';
import { renderReplayNavigation } from './ui/replayControls';
import { forkResearch, createResearchSave, parseResearch, loadResearch, saveResearch, retryResearch, researchSavedMatch, isResearchKey, RESEARCH_AUTO_KEY, RESEARCH_MANUAL_KEY, type ResearchOrigin } from './game/research';
import { parseBoundedJson } from './game/jsonBoundary';
import { renderResearchFork, renderResearchStatus, renderResearchSaves } from './ui/research';
import type { ArmyPolicy } from './game/armyPolicy';
import { exportBackup, MAX_BACKUP_BYTES } from './game/backupExport';
import { downloadJson } from './ui/download';
import { createBrowserStorage } from './ui/storage';
import { createStorageWriter, renderStorageWriterNotice } from './ui/storageWriter';
import { supportsDuelSideChoice } from './game/duelSide';
import { scenarioForState, type ScenarioDefinition } from './game/maps';
import { campaignDeployment, campaignOperations, createCampaignScenario, isNorthCorridorDeployment } from './game/campaignOperations';
import { parseSavedGame, withinInteractiveMatchBudget } from './game/session';
const storageWriter = createStorageWriter(() => navigator.locks);
const localStorage = createBrowserStorage(() => window.localStorage, () => storageWriter.writable);
const initialLocale = localStorage.getItem('ministr.locale');
document.documentElement.lang = setLocale('ja');
let localeStarting = initialLocale === 'en';
let localeRequest = 0;

function rememberLocale(value: 'ja' | 'en'): boolean {
  try { localStorage.setItem('ministr.locale', value); return true; }
  catch { return false; }
}

async function changeLocale(value: string | null, current = () => true): Promise<boolean> {
  const request = ++localeRequest;
  const failure = await prepareLocale(value).then(() => undefined, (error: unknown) => ({ error }));
  if (request !== localeRequest || !current()) return false;
  if (failure) throw failure.error;
  document.documentElement.lang = setLocale(value);
  return true;
}

import { isMergeableUnit, otherPlayer, transportCapacity } from './game/classic';
import { allProducibleUnitKinds, applyGameCommand, AUTO_SAVE_KEY, availableScenarios, campaignStages, countProductionFacilities, createCampaignProgress, createReplay, createScenarioEditor, createScenarioInitialState, decisionStanding, deleteSaves, experienceRank, enemyThreatPreview, exportScenarioEditorJson, getConditionProgress, gradeCampaignBattle, hasSavedGame, hasStoredSaveData, idleProductionFacilities, importScenarioEditorJson, isCampaignScenarioUnlocked, isDeployedUnit, isUnitKindAvailable, isPropertyTerrainKind, loadCampaignProgress, loadCustomScenarios, loadGame, MANUAL_SAVE_KEY, maps, MAX_REPLAY_BYTES, parseReplay, productionKindsForRule, productionRules, reachablePositionsForPlayer, saveCampaignProgress, saveCustomScenario, saveGame, scenarioById, scenarioLoadError, serializeReplay, summarizeRepairs, unitLimit, usesDecisionRules, usesFiniteSupplyRules, victoryReason, type CampaignGradeResult, type DeployedUnit, type GameCommand, type GameState, type PlayerId, type Position, type ProductionRule, type ReplayFile, type ScenarioEditorState, type TerrainKind, type UnitKind, type VictoryCondition, unitStats, visibleEnemies, visibleEnemyThreats, visiblePositions } from './game/classic';
import { type CpuDifficulty } from './ai';
import { nextBoardPosition } from './ui/boardNavigation';
import { renderCpuSpeedControl } from './ui/cpuSpeed';
import { BOARD_ZOOM_LEVELS, boardAreaWidth, boardTileSize, boardZoomPercent, defaultBoardZoomIndex, seaAirPracticeZoomIndex } from './ui/boardZoom';
import { parseMatchZoom, type MatchPresentation } from './ui/briefingPresentation';
import type { ExpandedBattle } from './game/smallBattle';
import { rankNames, rankStars, terrainNames, unitNames, unitTokens, unitWeaponName } from './ui/labels';
import { describeTileInspection, inspectTile, type InspectorRow } from './ui/tileInspector';
import { fortificationAt, renderFrontlineControls, supplyRange } from './ui/frontline';
import { bridgeDestinations, bridgeError } from './game/bridges';
import { hasBridge } from './game/terrain';
import { bridgeMarker, renderBridgeControls, type BridgePending } from './ui/bridges';
import { fortificationError } from './game/engineering';
import { renderUnitBrief } from './ui/unitBrief';
import { COMMAND_SPEEDS, CommandScheduler, parseCommandSpeed, type CommandSpeed } from './ui/commandScheduler';
import { effectsForViewer, presentationEffectsForCommand, renderPresentationEffects, type PresentationEffect } from './ui/presentationEffects';
import { renderProductionMenu } from './ui/productionMenu';
import { captureRenderScroll } from './ui/renderScroll';
import { centerBoardOnPosition, renderSpectatorCamera, spectatorActionPosition, spectatorUnits } from './ui/spectatorCamera';
import { playBattleSceneAudio } from './ui/battleAudio';
import { BATTLE_SCENE_DURATION_MS, battleSceneForCommand, renderBattleScene, type BattleScene } from './ui/battleScene';
import { ACTION_SCENE_DURATION_MS, actionSceneForCommand, actionSceneForVisiblePositions, renderActionScene, type ActionScene } from './ui/actionScene';
import { capturePointsLabel, displayedPositions, isPropertyDisplayed, observedCapturePoints } from './ui/fogDisplay';
import { loadSoundSettings, ProceduralSoundPlayer, saveSoundSettings, type SoundSettings } from './ui/sound';
import { isMusicArrangement } from './game/musicSettings';
import { MusicPreferences } from './ui/musicPreferences';
import { BackgroundMusicPlayer, FIELD_TRACKS, type MusicSettings } from './ui/music';
import { commandErrorMessage, escapeHtml, uiText } from './ui/strings';
import { renderSaveSlotManager } from './ui/saveSlots';
import { renderScenarioBriefingMap } from './ui/scenarioBriefingMap';
import { toggleBriefingPreview } from './ui/briefingShell';
import { renderMapPreview } from './ui/mapPreview';
/** Previews per scenario object; a changed custom map is a new object, so it is redrawn. */
const mapPreviews = new WeakMap<object, string>();
import { renderBriefingOverlay, renderCampaignOverlay, renderGameOverOverlay, renderHandoffOverlay, renderProductionCard, renderUnitActionCluster } from './ui/overlays';
import './ui/contextPanel.css';
import './ui/editorLayout.css';
import { commandAllowed, cpuDifficultyFor, cpuShouldRun, cpuSkipAllowed, handoffAfterEndTurn, menuAllowed, parseMatchMode, autosaveAllowed, manualSaveTarget, matchSaveDeletionAllowed, showsWholeBoard, sideName, spectateContinues, SPECTATE_TURN_LIMIT, undoAllowed, viewerFor, type MatchContext, type MatchMode } from './ui/matchControl';
import { deleteSaveSlot, getStorageUsage, listSaveSlots, loadGameFromSlot, saveGameToSlot, type SavedGame, type ScenarioTheme } from './game/classic';

let campaignRun: { scenarioId: string; attemptId?: string } | undefined;
let tacticalPreset = DEFAULT_TACTICAL_PRESET;
let selectedMap = maps[0]!;
let game = start(selectedMap.id);
let asyncBattle: import('./ui/asyncBattle').AsyncBattle | undefined;
let deploymentBase: ScenarioDefinition | undefined = selectedMap;
let deploymentChoices: Record<PlayerId, UnitKind[]> = { red: deploymentSlots(selectedMap, 'red').map(slot => slot.kind), blue: deploymentSlots(selectedMap, 'blue').map(slot => slot.kind) };
let deploymentPlacements = defaultDeploymentPlacements(selectedMap);
let deploymentOpen = false;
let deploymentNotice = '';
const presetLoad = loadDeploymentPresets(localStorage);
let presetCatalog = presetLoad.ok ? presetLoad.value : undefined;
let presetNotice = presetLoad.ok ? '' : presetLoad.error;
let presetDraftNames: Record<string, string> = {};
let reconOpen = false;
let showSupplyRange = false;
let fortifyPending: string | undefined;
let bridgePending: BridgePending | undefined;
let reconTargeting = false;
const recordsLoad = loadOperationRecords(localStorage);
let operationCatalog = recordsLoad.ok ? recordsLoad.value : undefined;
let operationNotice = recordsLoad.ok ? '' : recordsLoad.error;
const dailyLoad = loadDailyRecords(localStorage);
let dailyCatalog = dailyLoad.ok ? dailyLoad.value : undefined;
let dailyNotice = dailyLoad.ok ? '' : dailyLoad.error;
let dailyOutcome: { code: string; record?: Pick<DailyRecord, 'bestTurns' | 'bestLosses' | 'bestRemainingHp'>; notice: string } | undefined;
let dailyResultGame: GameState | undefined;
let dailyCopyNotice = '';
/** The clock is replaceable only here, so the date a daily match uses is decided in one place. */
const dailyClock = (): Date => new Date();
let operationOutcome: OperationRecord | undefined;
let operationResultGame: GameState | undefined;
let showReconMarkers = true;
let analysisOpen = false;
let analysisMetric: AnalysisMetric = 'units';
let selected: string | undefined;
let weaponSelection: { unitId: string; slot: WeaponSlot } | undefined;
const selectedWeaponSlot = (): WeaponSlot | undefined => weaponSelection?.unitId === selected ? weaponSelection?.slot : undefined;
let boardPointerPending = false;
let focusedPosition: Position = { x: 0, y: 0 };
let message: string = uiText.defaultInstruction;
const loadedCustomScenarios = loadCustomScenarios(localStorage);
if (!loadedCustomScenarios.ok) message = loadedCustomScenarios.error;
/** The CPU's difficulty; in spectating it is blue's, and red uses `redDifficulty`. */
let difficulty: CpuDifficulty = 'normal';
/** Spectating only: red's CPU difficulty. Saves and replays keep recording `difficulty`. */
let redDifficulty: CpuDifficulty = 'normal';
let cpuPolicies = defaultArmyPolicies();
let boardZoomIndex = defaultBoardZoomIndex(boardAreaWidth(window.innerWidth), game.board.width);
/** Cleared the first time the player uses the zoom controls, so a resize stops overriding them. */
let boardZoomAuto = true;
/** Production target chosen by tapping an idle facility; falls back to the first free one. */
let selectedFacility: Position | undefined;
let productionMenuOpen = false;
let productionNotice = '';
let productionReturnSelector: string | undefined;
let preventBoardFocusScroll = false;

function openProductionMenu(position?: Position, returnSelector = '#open-production'): void {
  if (!canCommand()) return;
  const facilities = idleProductionFacilities(game, viewer(), selectedMap.productionRules);
  const facility = facilities.find(candidate => position && key(candidate.position) === key(position)) ?? facilities[0];
  if (!facility) return;
  selected = undefined;
  selectedFacility = { ...facility.position };
  productionMenuOpen = true;
  productionNotice = '';
  productionReturnSelector = returnSelector;
  focusSelector = '#production-facility';
  render();
}
function closeProductionMenu(): void {
  productionMenuOpen = false;
  selectedFacility = undefined;
  focusSelector = productionReturnSelector;
  productionReturnSelector = undefined;
  preventBoardFocusScroll = true;
  render();
}
let initialState = structuredClone(game);
let commandHistory: GameCommand[] = [];
let loadingConfirmation: { state: GameState; order: TransportLoadingOrder; passengerId: string } | undefined;
let unloadingTarget: { state: GameState; transportId: string; passengerId: string } | undefined;
let assist: ClassicTurnAssist | undefined;
let assistRequested = false;
type ClassicReview = ClassicTurnAssist['review'];
let pendingComparison: ((review: ClassicReview) => void) | undefined;
function prepareComparison(action?: (review: ClassicReview) => void) {
  pendingComparison = assist ? undefined : action;
  if (assist) {
    assist.review.comparison.clear();
    action?.(assist.review);
  }
}
function rematchConditions(opening = initialState) {
  // Old saves without an embedded map have already been validated against this definition.
  const start = opening.scenarioSnapshot ? opening : { ...opening, scenarioSnapshot: scenarioDefinitionToData(selectedMap) };
  return { opening: start, matchMode, difficulty, cpuPolicies: (opening.ruleVersion ?? 0) >= 12 ? cpuPolicies : undefined,
    side: matchMode === 'cpu' ? humanPlayer : undefined, redDifficulty: matchMode === 'spectate' ? redDifficulty : undefined };
}
function comparable() {
  return !campaignRun && !fixedMatchLocked() && !research && !replay && selectedMap.id !== 'training' && selectedMap.id !== SEA_AIR_TRAINING_ID;
}
function prepareAssist(): void {
  if (assistRequested) return;
  assistRequested = true;
  void import('./ui/classicTurnAssist').then(({ ClassicTurnAssist }) => {
    assist = new ClassicTurnAssist();
    pendingComparison?.(assist.review);
    if (pendingComparison && !screens.briefingOpen) assist.review.comparison.check(rematchConditions());
    pendingComparison = undefined;
    // BattleHistory will feed the exact legal prefix to the new observer.
    insightCache = undefined;
    if (document?.body && app.isConnected && !fourArmyScreen?.active && !screens.titleOpen && !screens.briefingOpen) render();
  }, () => {
    message = featureLoadError();
    if (document?.body && app.isConnected && !fourArmyScreen?.active && !screens.titleOpen && !screens.briefingOpen) render();
  });
}
let reportPending = false;
let inspected: { state: GameState; viewer: PlayerId; id: string } | undefined;
let insightCache: { initial: GameState; commands: readonly GameCommand[]; history: BattleHistory } | undefined;
function historyFor(initial: GameState, commands: readonly GameCommand[]): BattleHistory {
  if (!insightCache || insightCache.initial !== initial || insightCache.commands !== commands) insightCache = { initial, commands, history: new BattleHistory(initial, commands, assist?.review.observer) };
  return insightCache.history;
}
const renderMemo = new StateMemo<GameState>();
const boardView = new BoardView();
const tileMarkupCache = new TileMarkupCache<GameState>();
const boardInput = new BoardInput();
let undoStack = new UndoHistory(() => initialState, () => commandHistory);
let replay: ReplayRuntime | undefined;
let research: ResearchOrigin | undefined;
let researchPolicy: ArmyPolicy = 'balanced';
let researchForkPending = false;
const cpuPlanner = new CpuPlanner(() => new Worker(new URL('./ui/cpuWorker.ts', import.meta.url), { type: 'module' }));
const commandScheduler = new CommandScheduler(() => cpuPlanner.cancel());
let cpuInProgress = false;
let cpuSkipRequested = false;
let cpuActivity: string[] = [];
let turnStartNotice = '';
/** CPU match or two players on one device; chosen on the briefing (campaigns are CPU only). */
let matchMode: MatchMode = 'cpu';
let humanPlayer: PlayerId = 'red';
/** Hotseat: the next side has not taken the device yet, so nothing with match data is drawn. */
let handoffPending = false;
let cpuSpeed: CommandSpeed = 1;
const titlePresentation: MatchPresentation = { speed: 1, zoom: 'auto' };
let briefingPresentation: MatchPresentation | undefined;
let briefingEnding: ExpandedBattle['ending'] | undefined;
let skipCpuImmediately: (() => void) | undefined;
/** Re-queues the next CPU step; used when a battle scene is closed before its timed wait ends. */
let resumeCpuStep: (() => void) | undefined;
const CPU_STEP_DELAY_MS = 350;
/** Spectating: the viewer stopped the CPU loop; menus work until they resume. */
let spectatePaused = false;
let cpuRunGeneration = 0;
/**
 * Spectating pauses itself when this turn number begins (the turn count rises
 * after blue's end turn); resuming moves it another limit ahead.
 */
let spectatePauseAtTurn = SPECTATE_TURN_LIMIT;
/** Spectating: the viewer asked to see the whole board without fog. Kept across matches. */
let spectateWholeBoard = false;
/** Camera choices belong to the viewer; they never affect CPU decisions or saves. */
let spectateFollow = true;
let spectateLastAction: Position | undefined;
let spectateLocatedUnitId: string | undefined;
let pendingBoardCenter: Position | undefined;
let preserveBoardOnCover = true;
let coveredBoardScroll: { viewport: HTMLElement; zoom: number; left: number; top: number } | undefined;

function resetSpectatorCamera(): void {
  coveredBoardScroll = undefined;
  preserveBoardOnCover = false;
  spectateLastAction = undefined;
  spectateLocatedUnitId = undefined;
  pendingBoardCenter = undefined;
}

function centerSpectatorOn(position: Position): void {
  focusedPosition = { ...position };
  pendingBoardCenter = { ...position };
  preventBoardFocusScroll = true;
}
let finiteSupplies = true;

let campaignReturnToBriefing = false;
let campaignOutcome: { result: CampaignGradeResult; persisted: boolean; nextScenarioId?: string; veteranCount: number } | undefined;

let editor: ScenarioEditorState = createScenarioEditor();
let editorNotice = '';
let renderEditorView: typeof import('./ui/editorView').renderEditorView | undefined;
function openEditorView(): void {
  screens.editorOpen = true;
  editorNotice = '編集したシナリオはJSONとして書き出せます。';
  if (!renderEditorView) {
    const revision = screens.revision;
    editorNotice = getLocale() === 'en' ? 'Loading editor…' : 'マップ編集を読み込んでいます…';
    void import('./ui/editorView').then(m => {
      if (!screens.editorOpen || screens.revision !== revision) return;
      renderEditorView = m.renderEditorView;
      editorNotice = '編集したシナリオはJSONとして書き出せます。';
      render();
    }, () => {
      if (!screens.editorOpen || screens.revision !== revision) return;
      editorNotice = featureLoadError();
      render();
    });
  }
  render();
}
const editorHistory = new EditorHistory();
let paintMode: PaintMode = 'brush';
function syncEditorHistoryControls(): void {
  const undo = app.querySelector<HTMLButtonElement>('#editor-undo');
  const redo = app.querySelector<HTMLButtonElement>('#editor-redo');
  if (undo) undo.disabled = !editorHistory.canUndo;
  if (redo) redo.disabled = !editorHistory.canRedo;
}
function commitEditor(next: ScenarioEditorState, group?: string): void {
  editor = editorHistory.commit(editor, next, group);
  syncEditorHistoryControls();
}
let focusSelector: string | undefined;
const END_TURN_CONFIRM_KEY = 'ministr.confirmEndTurnWithUnacted';
let confirmEndTurnWithUnacted = localStorage.getItem(END_TURN_CONFIRM_KEY) !== 'false';
let legacyCampaign = loadCampaignProgress(localStorage);
const loadedCampaign = loadCampaignProgress(localStorage, NORTH_CORRIDOR_ID);
let campaignProgress = loadedCampaign.ok ? loadedCampaign.value : createCampaignProgress(undefined, NORTH_CORRIDOR_ID);
let campaignNotice = loadedCampaign.ok ? '' : loadedCampaign.error;
const app = document.querySelector<HTMLDivElement>('#app')!;
const unitActionMenu = new UnitActionMenu(app, '#board-viewport', position => {
  focusedPosition = position;
  syncFocusedTile();
  const tile = app.querySelector<HTMLElement>(boardTileSelector(position));
  tile?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  focusIfChanged(tile, { preventScroll: true });
});
let titleRecordCodec: FourArmyFileCodec | undefined;
let titleRecordRevision: number | undefined;
let multiplayerTitleCard: string | undefined;
let pendingMultiplayerRecord: FourArmyFileResult | undefined;
const exportDiagnostics = () => downloadJson('ministr-diagnostics.json', diagnosticReport({ persistent: localStorage.persistent, bytes: getStorageUsage(localStorage).bytes, locale: document.documentElement.lang, viewport: { width: window.innerWidth, height: window.innerHeight } }));
let fourArmyScreen: FourArmyScreen | undefined;
let loadingMultiplayer: Promise<FourArmyScreen> | undefined;
const musicPreferences = new MusicPreferences(localStorage);
const multiplayerPreferences = new FourArmyPreferences(localStorage);
const multiplayerDependencies: ConstructorParameters<typeof FourArmyScreen>[0] = {
  exportDiagnostics,
  onDailyVictory: record => {
    const saved = saveDailyVictory(localStorage, record);
    if (saved.ok) dailyCatalog = saved.value.catalog;
    return translateText(saved.ok ? dailySaveNotice(saved.value) : saved.error) + dailyGoalSummary(localStorage, record);
  },
  storage: localStorage,
  persistent: () => localStorage.persistent,
  writable: () => !localStorage.persistent || storageWriter.writable && !localStorage.conflicted,
  conflicted: () => localStorage.conflicted,
  writerState: () => storageWriter.state,
  retrySaving: () => storageWriter.acquire(storageWriterChanged),
  preferences: multiplayerPreferences,
  musicPreferences,
  titlePresentation: () => titlePresentation,
  onMusic: settings => musicPlayer.setSettings(settings),
  onOpen: () => {
    commandScheduler.cancel(); cpuRunGeneration += 1; cpuInProgress = false; fileReadGate.invalidate();
    titleRecordCodec?.cancel(); titleRecordRevision = undefined; pendingMultiplayerRecord = undefined;
    pauseSpectate(false); dismissTacticalScene(false);
    app.querySelector('.briefing-overlay')?.remove();
    app.hidden = true; app.inert = true;
  },
  allowClassicMap: map => screens.briefingOpen && selectedMap.id === map || confirmReplaceMatch(),
  onClose: (classicMap, setup) => {
    showNormalScreen();
    if (classicMap) {
      titleState.leaveTitle();
      if (!screens.briefingOpen || selectedMap.id !== classicMap) {
        campaignRun = undefined; campaignOutcome = undefined;
        resetGame(classicMap);
      }
      if (setup) {
        matchMode = setup.mode;
        briefingPresentation = setup.presentation;
        briefingEnding = setup.ending;
      }
      focusSelector = '#briefing-match-variants input:checked';
    } else {
      if (screens.briefingOpen) titleState.openFromBriefing();
      titleState.panel = 'home';
      focusSelector = multiplayerTitleCard ?? '#title-heading';
    }
    multiplayerTitleCard = undefined;
    render();
  },
  onTitle: () => {
    multiplayerTitleCard = undefined;
    showNormalScreen();
    if (screens.briefingOpen) titleState.openFromBriefing();
    else if (!screens.titleOpen) titleState.openFromMatch();
    titleState.panel = 'home';
    focusSelector = '#title-heading';
    render();
  },
  onLocale: async locale => {
    rememberLocale(locale);
    if (await changeLocale(locale) && !fourArmyScreen?.active) render();
  },
  onGesture: () => unlockAudio(),
  onSound: sound => soundPlayer.play(sound),
  onBattleSound: scene => {
    musicPlayer.setBattle(true, true);
    const stop = playBattleSceneAudio(scene, (cue, kind) => soundPlayer.playBattle(cue, kind));
    return () => { stop(); musicPlayer.setBattle(false); };
  },
};

function loadMultiplayer(): Promise<FourArmyScreen> {
  if (fourArmyScreen) return Promise.resolve(fourArmyScreen);
  return (loadingMultiplayer ??= import('./ui/fourArmyScreen')
    .then(({ FourArmyScreen }) => (fourArmyScreen = new FourArmyScreen(multiplayerDependencies)))
    .finally(() => { loadingMultiplayer = undefined; }));
}

let openingMultiplayer = false;
async function showMultiplayer(action: (screen: FourArmyScreen) => void, selector?: string): Promise<void> {
  if (openingMultiplayer) return;
  openingMultiplayer = true;
  const request = fileReadGate.begin();
  const revision = screens.revision;
  const panel = titleState.panel;
  const current = () => fileReadGate.isCurrent(request) && screens.revision === revision && titleState.panel === panel && !fourArmyScreen?.active;
  try {
    const screen = await loadMultiplayer();
    if (current()) {
      unitActionMenu.close();
      action(screen);
    }
  } catch {
    if (!current()) return;
    message = featureLoadError();
    titleState.setNotice(message);
    focusSelector = selector;
    render();
  } finally {
    openingMultiplayer = false;
  }
}
function showNormalScreen(): void {
  app.hidden = false; app.inert = false;
  musicPlayer.setSettings(musicPreferences.current);
}
app.addEventListener('input', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  if (input.dataset.presetName) presetDraftNames[input.dataset.presetName] = input.value;
});
installTitleDelegation(app, titleState);
app.addEventListener('change', event => {
  const input = event.target;
  if (!(input instanceof HTMLSelectElement) || input.id !== 'attack-weapon' || !canCommand() || !selected) return;
  const slot = input.value === '0' ? 0 : input.value === '1' ? 1 : undefined;
  weaponSelection = slot === undefined ? undefined : { unitId: selected, slot };
  focusSelector = '#attack-weapon';
  render();
});
installModalFocusTrap(document);
const focusRestoreGuard = new FocusRestoreGuard();
document.addEventListener('focusin', () => focusRestoreGuard.noteFocusChange());
const difficultyNames = localized<Record<CpuDifficulty, string>>({ easy: '易しい', normal: '普通', hard: '難しい' }, { easy: 'Easy', normal: 'Normal', hard: 'Hard' });
const cpuDifficulties: readonly CpuDifficulty[] = ['easy', 'normal', 'hard'];
/** Form values are checked against the known levels rather than cast. */
const parseCpuDifficulty = (value: string): CpuDifficulty | undefined => cpuDifficulties.find(level => level === value);
let soundSettings: SoundSettings = loadSoundSettings(localStorage);
const soundPlayer = new ProceduralSoundPlayer(soundSettings);
let terrainLegendOpen = false;
const musicPlayer = new BackgroundMusicPlayer(musicPreferences.current);
let pendingPresentationEffects: PresentationEffect[] = [];
let battleSceneSettings = loadBattleSceneSettings(localStorage);
let actionSceneSettings = loadActionSceneSettings(localStorage);
let activeTacticalScene: BattleScene | ActionScene | undefined;
let tacticalSceneTimer: number | undefined;
let activeTacticalSceneDurationMs = BATTLE_SCENE_DURATION_MS;
let pendingHandoffActionScene: ActionScene | undefined;
let stopBattleAudio: (() => void) | undefined;

function showTacticalScene(scene: BattleScene | ActionScene): void {
  if ('attacker' in scene ? !battleSceneSettings.twoArmy : !actionSceneSettings.twoArmy) return;
  if (tacticalSceneTimer !== undefined) window.clearTimeout(tacticalSceneTimer);
  stopBattleAudio?.();
  stopBattleAudio = undefined;
  musicPlayer.setBattle('attacker' in scene, true);
  if ('attacker' in scene) stopBattleAudio = playBattleSceneAudio(scene, (cue, kind) => soundPlayer.playBattle(cue, kind));
  activeTacticalScene = scene;
  activeTacticalSceneDurationMs = 'attacker' in scene ? BATTLE_SCENE_DURATION_MS : ACTION_SCENE_DURATION_MS;
  tacticalSceneTimer = window.setTimeout(() => dismissTacticalScene(), activeTacticalSceneDurationMs);
}
function dismissTacticalScene(redraw = true): boolean {
  if (tacticalSceneTimer !== undefined) window.clearTimeout(tacticalSceneTimer);
  tacticalSceneTimer = undefined;
  stopBattleAudio?.();
  stopBattleAudio = undefined;
  musicPlayer.setBattle(false);
  const wasShowing = activeTacticalScene !== undefined;
  activeTacticalScene = undefined;
  if (redraw) render();
  return wasShowing;
}
function battleSceneIsVisible(scene: BattleScene, visible: ReadonlySet<string>): boolean {
  return [scene.attacker.position, scene.defender.position]
    .every(position => visible.has(`${position.x},${position.y}`));
}

// The context is intentionally created only from a real user gesture. CPU and
// replay playback before that gesture remain silent under browser autoplay rules.
installAudioRecovery([soundPlayer, musicPlayer]);
const unlockAudio = (): void => { void soundPlayer.unlock(); void musicPlayer.unlock(); };
app.addEventListener('pointerdown', event => {
  boardPointerPending = event.target instanceof Element && event.target.closest('.tile') !== null;
  unlockAudio();
}, { capture: true });
// Touch compatibility focus/click may arrive after the pointerup task. Keep the
// brief stable through that focus: expanding it here can move the intended tile
// before Chrome dispatches the tap's click. Abandoned gestures reset outside the
// board, on cancellation, or on the next pointer/keyboard action.
document.addEventListener('pointerup', event => {
  if (!(event.target instanceof Element) || !event.target.closest('.tile')) boardPointerPending = false;
});
document.addEventListener('pointercancel', () => { boardPointerPending = false; });
// Touch pointerdown does not grant audio activation on iOS. The trusted click
// after touchend also covers taps and assistive activation before UI handlers.
app.addEventListener('click', event => { boardPointerPending = false; if (event.isTrusted) unlockAudio(); }, { capture: true });
app.addEventListener('keydown', () => { boardPointerPending = false; unlockAudio(); }, { capture: true });

const producibleUnits = allProducibleUnitKinds;


function editorVictoryCondition(kind: VictoryCondition['type'], target: number): VictoryCondition {
  if (kind === 'eliminate' || kind === 'captureCapital') return { type: kind };
  if (kind === 'escort' || kind === 'withdraw') {
    const previous = editor.data.victoryConditions[0];
    const entered = app.querySelector<HTMLInputElement>('#editor-victory-units')?.value;
    const unitIds = entered !== undefined ? entered.split(/[\s,・]+/).filter(Boolean)
      : previous && isEvacuationCondition(previous) ? previous.unitIds : editor.data.initialUnits.some(unit => unit.owner === 'red') ? ['r1'] : [];
    return { type: kind, unitIds, required: Math.max(1, target), positions: previous && isEvacuationCondition(previous) ? previous.positions : [{ ...editor.selected }] };
  }
  if (kind === 'control') return { type: 'control', positions: [{ ...editor.selected }], target: Math.max(1, target) };
  if (kind === 'hold') return { type: 'hold', positions: [{ ...editor.selected }], turns: Math.max(1, target) };
  if (kind === 'survive') return { type: 'survive', untilTurn: Math.max(1, target) };
  return { type: 'score', target: Math.max(1, target) };
}

function setEditorVictory(kind: VictoryCondition['type'], target: number): void {
  const condition = editorVictoryCondition(kind, target);
  const keep = (conditions: readonly VictoryCondition[]) => conditions.filter(item => item.type !== 'control');
  commitEditor({ ...editor, data: { ...editor.data,
    victoryConditions: [condition, ...keep(editor.data.victoryConditions.slice(1))],
    defeatConditions: kind === 'control' ? [condition] : keep(editor.data.defeatConditions).length ? keep(editor.data.defeatConditions) : [{ type: 'captureCapital' }],
  } });
}

interface MatchSettings { difficulty: CpuDifficulty; matchMode: MatchMode; finiteSupplies: boolean }
/** The player's own settings, set aside while a mission or challenge forces fixed conditions. */
let previousSettings: MatchSettings | undefined;
/** Fixed match settings parked while a replay of another match is shown. */
let parkedSettings: { user: MatchSettings; fixed: MatchSettings } | undefined;
const currentSettings = (): MatchSettings => ({ difficulty, matchMode, finiteSupplies });
function applySettings(settings: MatchSettings): void { ({ difficulty, matchMode, finiteSupplies } = settings); }
function restoreUserSettings(): void {
  parkedSettings = undefined;
  if (!previousSettings) return;
  applySettings(previousSettings);
  previousSettings = undefined;
}
/** A challenge or field mission forces difficulty, match format and supplies; anything else gives the player's settings back. */
function applyStartPolicy(targetId: string, operation?: ScenarioDefinition): void {
  if (!campaignRun && (isDailyScenarioId(targetId) || fieldTitle(operation))) {
    parkedSettings = undefined;
    previousSettings ??= currentSettings();
    applySettings({ difficulty: 'normal', matchMode: 'cpu', finiteSupplies: true });
  } else restoreUserSettings();
}
/** True while the fixed conditions must not be changed (also enforced by the handlers, not only by disabled controls). */
const fixedMatchLocked = (): boolean => !!asyncBattle || !replay && !research && !campaignRun && (isDailyScenarioId(selectedMap.id) || !!fieldTitle(selectedMap));
/** Rematches use the recorded board revision. Official daily matches use their canonical opening. */
function restartDefinition(): ScenarioDefinition {
  const daily = campaignRun ? undefined : dailyConditionsForScenario(selectedMap.id);
  const canonical = daily && challengeScenario(daily);
  return canonical?.ok ? canonical.value : selectedMap;
}

function start(id: string, operation?: ScenarioDefinition, useSettings = true): GameState {
  selectedMap = operation ?? scenarioById(id) ?? maps[0]!;
  if (useSettings && tacticalPreset && !campaignRun && !isDailyScenarioId(selectedMap.id) && selectedMap.id !== 'training' && selectedMap.id !== SEA_AIR_TRAINING_ID) selectedMap = tacticalScenario(selectedMap);
  return createScenarioInitialState(selectedMap);
}

const key = (p: Position) => `${p.x},${p.y}`;
const adjacent = (first: Position, second: Position) => Math.abs(first.x - second.x) + Math.abs(first.y - second.y) === 1;

function unactedOwnUnits(state: GameState, player: PlayerId): DeployedUnit[] {
  return state.units.filter((unit): unit is DeployedUnit => isDeployedUnit(unit) && unit.owner === player && !unit.hasActed);
}

function matchDifficultyName(): string {
  if (matchMode === 'hotseat') return uiText.hotseatDifficulty;
  return matchMode === 'spectate' ? uiText.spectateDifficulty(difficultyNames[redDifficulty], difficultyNames[difficulty]) : difficultyNames[difficulty];
}
function matchContext(): MatchContext {
  return { mode: matchMode, humanPlayer, activePlayer: game.activePlayer, winner: game.winner, draw: game.draw, replay: replay !== undefined, cpuInProgress, handoffPending };
}
/** The selected commander sees their own fog even while the opposing CPU moves. */
function viewer(): PlayerId {
  return replay ? (replay.viewpoint === 'all' ? replay.file.humanPlayer ?? 'red' : replay.viewpoint) : viewerFor(matchMode, game.activePlayer, humanPlayer);
}
function fullBoardView(): boolean {
  return replay ? replay.viewpoint === 'all' : showsWholeBoard(matchMode, spectateWholeBoard, false);
}
/** Tiles the screen may draw for the current viewer (see `showsWholeBoard`). */
function shownPositions(state: GameState): Position[] {
  const player = viewer();
  const whole = fullBoardView();
  return renderMemo.get(state, `visibility:${player}:${whole}`, () => displayedPositions(state, player, whole));
}
function canCommand(): boolean {
  return (!asyncBattle || asyncBattle.available && asyncBattle.playing) && commandAllowed(matchContext());
}

function fuelTurnsRemaining(unit: DeployedUnit): number | undefined {
  const stats = unitStats[unit.kind];
  if (stats.fuelPerTurn === 0) return undefined;
  return Math.ceil((unit.fuel ?? stats.fuel) / stats.fuelPerTurn);
}

function objectiveProgress(condition: VictoryCondition, state: GameState, player: PlayerId): string {
  if (isDeadlineCondition(scenarioForState(state), condition, player)) return timingProgress({ deadline: scenarioForState(state)?.turnLimit }, state.turn);
  const progress = getConditionProgress(state, condition, player);
  return progress.complete ? '達成' : `${progress.current} / ${progress.target}`;
}

function objectiveList(conditions: readonly VictoryCondition[], state: GameState, player: PlayerId, viewingPlayer: PlayerId): string {
  if (conditions.length === 0) return '<li><span>条件なし</span></li>';
  return conditions.map(condition => `<li><span>${escapeHtml(objectiveTimingDescription(state, condition, player, viewingPlayer))}${condition.type === 'hold' || condition.type === 'control' || isEvacuationCondition(condition) ? ` (${condition.positions.map(position => `${Number(position.x) + 1}, ${Number(position.y) + 1}`).join(' / ')})` : ''}</span><strong>${escapeHtml(objectiveProgress(condition, state, player))}</strong></li>`).join('');
}


const inspectorRows = (rows: readonly InspectorRow[]) => `<dl class="tile-inspector-rows">${rows.map(row => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`).join('')}</dl>`;

/**
 * Touch devices never hover, so the board's tooltips are unreachable there. This
 * panel is the primary way to read a tile, and mirrors itself as one announced
 * sentence for screen readers. It is built separately from the board so moving
 * focus can refresh it without rebuilding the board.
 */
function renderTileInspector(state: GameState, productionRule: ProductionRule): string {
  const me = viewer();
  const visible = new Set(shownPositions(state).map(key));
  const selectedUnit = state.units.find(unit => unit.id === selected);
  const inspection = inspectTile(state, focusedPosition, me, visible,
    selectedUnit?.owner === me && isDeployedUnit(selectedUnit) ? selectedUnit.kind : undefined, productionRule, fullBoardView());
  const body = inspection
    ? `<div class="tile-inspector-head"><div><p class="card-kicker">TILE INTEL</p><h3 id="tile-inspector-title">${escapeHtml(inspection.title)}</h3></div><span class="tile-inspector-coordinate">(${Number(inspection.position.x) + 1}, ${Number(inspection.position.y) + 1})</span></div><p class="tile-inspector-summary visually-hidden" aria-live="polite">${escapeHtml(describeTileInspection(inspection))}</p>${inspectorRows(inspection.rows)}${inspection.unit ? `<div class="tile-inspector-unit"><h4>${escapeHtml(inspection.unit.title)}</h4>${inspectorRows(inspection.unit.rows)}</div>` : ''}${inspection.hidden ? '<p class="tile-inspector-fog">未索敵のマスです。ユニットを近づけて視界を広げてください。</p>' : ''}`
    : '<div class="tile-inspector-head"><div><p class="card-kicker">TILE INTEL</p><h3 id="tile-inspector-title">マスを選択してください</h3></div></div>';
  return `<section data-ui-copy class="tile-inspector" aria-labelledby="tile-inspector-title">${body}</section>`;
}

/**
 * Focus moved by a pointer must not rebuild the board: replacing the DOM between
 * mousedown and mouseup detaches the tile, and the browser then never dispatches
 * its click — every tap would need a second one. Only the views that depend on
 * which tile has focus are patched in place. Keyboard navigation still goes
 * through `focusBoardPosition`, which renders normally.
 */
function syncFocusedTile(): void { syncBoardFocus(app, focusedPosition); }
function refreshFocusedTileViews(): void {
  syncFocusedTile();
  const inspector = app.querySelector('.tile-inspector');
  const renderedMap = replay ? scenarioForState(replay.state) ?? selectedMap : selectedMap;
  if (inspector) inspector.outerHTML = renderTileInspector(replay?.state ?? game, renderedMap.productionRules);
  const brief = app.querySelector('#unit-brief');
  const state = replay?.state ?? game;
  // Expanding a focused unit's weapon list during pointerdown moves the board
  // before pointerup, so the browser can discard the intended tile click.
  if (brief && !boardPointerPending) brief.outerHTML = renderUnitBrief(state, viewer(), new Set(shownPositions(state).map(key)), selected, focusedPosition, selectedWeaponSlot(), canCommand(), fullBoardView());
}

/** Re-applies the width-derived default zoom unless the player has set it themselves. */
function syncBoardZoom(boardWidth: number): void {
  if (!boardZoomAuto) return;
  boardZoomIndex = (replay?.state ?? game).scenarioId === SEA_AIR_TRAINING_ID
    ? seaAirPracticeZoomIndex(window.innerWidth, boardWidth)
    : defaultBoardZoomIndex(boardAreaWidth(window.innerWidth), boardWidth);
}

function setMatchZoom(zoom: MatchPresentation['zoom']): void {
  boardZoomAuto = zoom === 'auto';
  if (zoom === 'auto') syncBoardZoom(game.board.width);
  else boardZoomIndex = zoom;
}

function canChooseHumanPlayer(): boolean {
  return !campaignRun && !research && !fieldTitle(selectedMap) && supportsDuelSideChoice(selectedMap.id);
}
function positionDeploymentPlayers(): readonly PlayerId[] { return matchMode === 'cpu' ? [humanPlayer] : ['red', 'blue']; }
function canPositionDeployment(): boolean { return !!deploymentBase && !campaignRun && !fixedMatchLocked() && supportsDeploymentPositions(deploymentBase); }

function planDeployment(): GameResult<ScenarioDefinition> {
  if (!deploymentBase || deploymentBase.id === 'training') return { ok: true, value: selectedMap };
  if (canPositionDeployment()) return createPositionedDeploymentScenario(deploymentBase, deploymentChoices, deploymentPlacements, positionDeploymentPlayers(), game.ruleVersion);
  const veterans = campaignRun?.attemptId ? campaignDeployment(campaignProgress, campaignRun.scenarioId).veterans : undefined;
  if (matchMode === 'cpu') return createDeploymentScenario(deploymentBase, deploymentChoices[humanPlayer], humanPlayer, veterans, game.ruleVersion);
  const red = createDeploymentScenario(deploymentBase, deploymentChoices.red, 'red', veterans, game.ruleVersion);
  if (!red.ok) return red;
  return createDeploymentScenario(red.value, deploymentChoices.blue, 'blue', undefined, game.ruleVersion);
}

function plannedDeployment(): GameResult<ScenarioDefinition> {
  const planned = planDeployment();
  if (!planned.ok || validFreePlayUnitCounts(planned.value.board, planned.value.initialUnits, game.ruleVersion)) return planned;
  const limit = unitLimit(planned.value.board, game.ruleVersion);
  return { ok: false, error: getLocale() === 'en' ? `Starting forces exceed the limit of ${limit} units per army.` : `初期配置が各軍${limit}部隊の上限を超えています。` };
}

function confirmReplaceMatch(): boolean {
  return (game.winner !== undefined || game.draw) || commandHistory.length === 0 || window.confirm(translateText('進行中の対局を置き換えますか？未保存の操作は失われます。'));
}
function deleteCustomMapWithConfirmation(id: string): GameResult<void> | undefined {
  if (!id) return;
  const map = scenarioById(id);
  if (!map || [...maps, ...operationScenarios].some(candidate => candidate.id === id)) return deleteCustomScenario(localStorage, id);
  if (!window.confirm(uiText.customMapDeleteConfirm(scenarioDisplayName(map)))) return;
  return deleteCustomScenario(localStorage, id);
}

function standaloneSeaAirRules(freePlayLimit: boolean, trial = false): GameState['ruleVersion'] {
  if (freePlayLimit && trial) return finiteSupplies ? FREE_PLAY_DEPLOYMENT_TRIAL_RULE_VERSION : FREE_PLAY_UNLIMITED_DEPLOYMENT_TRIAL_RULE_VERSION;
  if (freePlayLimit) return finiteSupplies ? FREE_PLAY_RULE_VERSION : FREE_PLAY_UNLIMITED_RULE_VERSION;
  return finiteSupplies ? SEA_AIR_RULE_VERSION : SEA_AIR_UNLIMITED_RULE_VERSION;
}

function resetGame(mapId: string, operation?: ScenarioDefinition, side: PlayerId = 'red', recordedRules?: Pick<GameState, 'ruleVersion' | 'transportTrial'>): void {
  prepareComparison();
  humanPlayer = side;
  research = undefined;
  briefingPresentation = undefined;
  briefingEnding = undefined;
  applyStartPolicy(operation?.id ?? mapId, operation);
  weaponSelection = undefined;
  productionMenuOpen = false;
  productionNotice = '';
  productionReturnSelector = undefined;
  dismissTacticalScene(false);
  commandScheduler.cancel();
  cpuInProgress = false;
  cpuSkipRequested = false;
  skipCpuImmediately = undefined;
  pendingPresentationEffects = [];
  pendingHandoffActionScene = undefined;
  game = start(mapId, operation, !recordedRules);
  if (game.tactics) finiteSupplies = true;
  if (recordedRules) {
    game = withTransportTrial({ ...game, ruleVersion: recordedRules.ruleVersion }, recordedRules.transportTrial);
    finiteSupplies = usesFiniteSupplyRules(game);
  } else if (!campaignRun && !fixedMatchLocked() && selectedMap.id !== 'training') {
    const freePlayLimit = maps.some(map => map.id === selectedMap.id) || /^generated-v[1-4]-/.test(selectedMap.id);
    game = { ...game, ruleVersion: standaloneSeaAirRules(freePlayLimit) };
  } else if (selectedMap.id === 'training' && !finiteSupplies) game = { ...game, ruleVersion: BRIDGE_RULE_VERSION };
  deploymentBase = fieldTitle(selectedMap) ? undefined : selectedMap;
  deploymentChoices = { red: deploymentSlots(selectedMap, 'red').map(slot => slot.kind), blue: deploymentSlots(selectedMap, 'blue').map(slot => slot.kind) };
  deploymentPlacements = defaultDeploymentPlacements(selectedMap);
  deploymentOpen = false;
  deploymentNotice = '';
  presetDraftNames = {};
  if (presetCatalog) presetNotice = '';
  resetSpectatorCamera();
  initialState = structuredClone(game);
  if (isLearningOperation(game)) learningOpen = true;
  commandHistory = [];
  undoStack = new UndoHistory(() => initialState, () => commandHistory);
  selected = undefined;
  selectedFacility = undefined;
  focusedPosition = { x: 0, y: 0 };
  screens.briefingOpen = true;
  handoffPending = false;
  spectatePaused = false;
  spectatePauseAtTurn = SPECTATE_TURN_LIMIT;
  cpuActivity = [];
  turnStartNotice = '';
  syncBoardZoom(game.board.width);
}

function openMatchPreset(preset: MatchPreset): void {
  if (!screens.titleOpen || fourArmyScreen?.active) return;
  if (preset.format === 'multi') {
    void showMultiplayer(screen => screen.open({ map: preset.map, count: preset.count, preset }), '#title-favorites summary');
    return;
  }
  const base = scenarioById(preset.map);
  if (!base || !confirmReplaceMatch()) return;
  titleEventDeps.cancelRecordRead?.();
  titleState.leaveTitle();
  campaignRun = undefined; campaignOutcome = undefined;
  restoreUserSettings();
  applySettings({ matchMode: preset.mode, difficulty: preset.difficulty, finiteSupplies: preset.finiteSupplies });
  resetGame(preset.map, preset.tactics ? tacticalScenario(base) : base, preset.human, {
    ruleVersion: standaloneSeaAirRules(maps.includes(base), preset.deploymentTrial), transportTrial: preset.transportTrial,
  });
  redDifficulty = preset.redDifficulty;
  cpuPolicies = preset.policies;
  briefingPresentation = preset.presentation;
  deploymentChoices = preset.choices;
  if (preset.placements) deploymentPlacements = preset.placements;
  message = '作戦ブリーフィングを確認してください。';
  render();
}

function createOperationOpening(map: ScenarioDefinition): GameState {
  return withTransportTrial({ ...createScenarioInitialState(map), ruleVersion: game.ruleVersion }, game.transportTrial);
}
function finishCampaignBattle(): void {
  if (replay || research || !campaignRun?.attemptId || game.winner !== 'red' || campaignOutcome || !isNorthCorridorDeployment(selectedMap)) return;
  const stage = northCorridorStages.find(candidate => candidate.scenarioId === campaignRun!.scenarioId);
  const summary = resultCache.summarize(game, initialState, commandHistory, selectedMap.id, difficulty);
  if (!stage) { campaignNotice = 'キャンペーン作戦が見つかりません。'; return; }
  if (!summary.ok) { campaignNotice = summary.error; return; }
  const graded = gradeCampaignBattle({
    initialState, finalState: game, losses: summary.value.kills.blue,
    recommendedTurns: stage.recommendedTurns,
  });
  if (!graded.ok) { campaignNotice = graded.error; return; }
  const latest = loadCampaignProgress(localStorage, NORTH_CORRIDOR_ID);
  const result = latest.ok ? recordNorthCorridorResult(latest.value, game, graded.value.grade, campaignRun.attemptId) : latest;
  const nextScenarioId = campaignGraph(campaignProgress).successors[stage.scenarioId]?.[0];
  const saved = result.ok
    ? result.value === (latest.ok && latest.value) ? { ok: true as const } : saveCampaignProgress(localStorage, result.value)
    : result;
  if (saved.ok && result.ok) campaignProgress = result.value;
  campaignOutcome = { result: graded.value, persisted: saved.ok, nextScenarioId: saved.ok ? nextScenarioId : undefined,
    veteranCount: campaignProgress.veteransByScenario?.[stage.scenarioId]?.length ?? 0 };
  campaignNotice = saved.ok ? `${graded.value.grade}評価を記録しました。` : saved.error;
}
function commitOrders(commands: GameCommand[]): boolean {
  const error = asyncBattle?.commit(commands);
  if (!error) return true;
  message = error;
  return false;
}

function dispatch(command: GameCommand, undoable = false, decision?: CpuDecision): boolean {
  if (replay) return false;
  const result = applyGameCommand(game, command);
  if (!result.ok) { message = commandErrorMessage(result.error); return false; }
  if (asyncBattle && !commitOrders([command])) return false;
  if (undoable) checkpointUndo();
  publishCommand(command, result.value, decision);
  return true;
}

function checkpointUndo(): void {
  if (!asyncBattle && undoAllowed(matchMode) && game.activePlayer === viewer()) undoStack.push({ state: game, commandCount: commandHistory.length });
}

function publishCommand(command: GameCommand, next: GameState, decision?: CpuDecision): void {
  const before = game;
  game = next;
  if (command.type === 'endTurn') reportPending = true;
  if (matchMode === 'spectate') {
    assist?.review.spectator(initialState, before, commandHistory.length).observe(before, game, command, before.activePlayer, before.turn, game.turn, decision);
    spectateLastAction = showsWholeBoard(matchMode, spectateWholeBoard, false) || observedCommand(before, game, command, viewer()) ? spectatorActionPosition(before, game, command) : undefined;
    if (spectateFollow && spectateLastAction && !cpuSkipRequested) centerSpectatorOn(spectateLastAction);
  }
  commandHistory.push(command);
  // Sealed turns go directly to file exchange, without switching viewers or recording a result.
  if (asyncBattle && !asyncBattle.playing) return;
  if (command.type === 'produce') assist?.organizer.produced(initialState, before.activePlayer, before.turn, commandHistory.length, command.factory, command.kind);
  if ((game.winner || game.draw) && !before.winner && !before.draw) {
    const result = { play: comparable() ? playClock.finish(initialState) : undefined, initial: initialState, final: game, commands: commandHistory, mode: matchMode, human: humanPlayer, replay: !!replay, research: !!research, campaign: !!campaignRun };
    if (assist) assist.review.record(localStorage, result);
    else void import('./game/battlefieldRecords').then(m => m.recordClassicVictory(localStorage, result), () => { message = featureLoadError(); });
  }
  // Only the upkeep of the side about to play is reported, and only to that side:
  // the CPU's repairs would reveal hidden units and funds. In hotseat the notice
  // is shown after the handoff, once the new player has the device.
  if (command.type === 'endTurn' && (matchMode === 'hotseat' || (matchMode === 'cpu' && game.activePlayer === humanPlayer))) {
    const repairs = summarizeRepairs(before, game, game.activePlayer);
    turnStartNotice = repairs.units === 0 ? '' : repairs.cost > 0
      ? `${repairs.units}部隊を修理しました（修理費 ${repairs.cost}G）。`
      : `${repairs.units}部隊を修理しました。`;
  }
  if (!cpuSkipRequested && (showsWholeBoard(matchMode, spectateWholeBoard, false) || observedCommand(before, game, command, viewer()))) {
    const effects = presentationEffectsForCommand(before, command, game);
    // The opponent's actions are animated only where the viewer can see them;
    // effects in fog would reveal hidden moves, captures, and production (#125).
    const me = viewer();
    const seen = new Set([...shownPositions(before), ...shownPositions(game)].map(key));
    pendingPresentationEffects.push(...effectsForViewer(effects, before.activePlayer, me, seen));
    const scene = battleSceneForCommand(before, command, game);
    if (scene) {
      const visibleUnits = new Set([...shownPositions(before), ...shownPositions(game)].map(position => `${position.x},${position.y}`));
      if (before.activePlayer === me || battleSceneIsVisible(scene, visibleUnits)) showTacticalScene(scene);
    }
    const actionScene = actionSceneForCommand(before, command, game);
    if (actionScene?.kind === 'capture') {
      const visiblePositionsForScene = new Set([...shownPositions(before), ...shownPositions(game)].map(key));
      const visibleScene = actionSceneForVisiblePositions(actionScene, visiblePositionsForScene);
      if (before.activePlayer === me) showTacticalScene(actionScene);
      else if (visibleScene) showTacticalScene(visibleScene);
    } else if (actionScene?.kind === 'logistics' && game.activePlayer === me) {
      if (matchMode === 'hotseat') pendingHandoffActionScene = actionScene;
      else showTacticalScene(actionScene);
    }
  }
  finishCampaignBattle();
}

/** Keep CPU activity useful without naming units or places the player could not see. */
function recordVisibleCpuAction(before: GameState, command: GameCommand): void {
  const visible = new Set([...visiblePositions(before, humanPlayer), ...visiblePositions(game, humanPlayer)].map(key));
  const visibleUnit = (id: string) => {
    const prior = before.units.find(unit => unit.id === id);
    const current = game.units.find(unit => unit.id === id);
    return [prior, current].find(unit => unit && isDeployedUnit(unit) && visible.has(key(unit.position)) && (unit.owner === humanPlayer || [before, game].some(s => visibleEnemies(s, humanPlayer).some(e => e.id === unit.id))));
  };
  let entry: string | undefined;
  if (command.type === 'attack') {
    const target = before.units.find(unit => unit.id === command.targetId);
    const attacker = visibleUnit(command.unitId);
    entry = attacker && isDeployedUnit(attacker) && target?.owner === humanPlayer
      ? `敵の${japaneseUnitNames[attacker.kind]}が自軍の${japaneseUnitNames[target.kind]}を攻撃しました。`
      : target?.owner === humanPlayer ? `自軍の${japaneseUnitNames[target.kind]}が攻撃を受けました。` : undefined;
  } else if (command.type === 'move') {
    const unit = visibleUnit(command.unitId);
    entry = unit && isDeployedUnit(unit) ? `敵の${japaneseUnitNames[unit.kind]}が視認範囲内で移動しました。` : undefined;
  } else if (command.type === 'destroyBridge') {
    entry = getLocale() === 'en' ? 'A temporary bridge was destroyed (public information).' : '仮設橋が破壊されました（公開情報）。';
  } else if (command.type === 'bridge') {
    entry = `(${Number(command.destination.x) + 1}, ${Number(command.destination.y) + 1}) に仮設橋が完成しました（公開情報）。`;
  } else if (command.type === 'fortify') {
    const actor = visibleUnit(command.unitId);
    entry = actor ? '敵の工兵が視認範囲内に陣地を設営しました。' : undefined;
  } else if (command.type === 'evacuate') {
    const unit = visibleUnit(command.unitId);
    if (unit) entry = `${japaneseUnitNames[unit.kind]}が脱出地点から撤退`;
  } else if (command.type === 'capture') {
    const unit = visibleUnit(command.unitId);
    entry = unit && isDeployedUnit(unit) ? `敵の${japaneseUnitNames[unit.kind]}が視認範囲内の拠点を占領中です。` : undefined;
  }
  if (entry) cpuActivity = [...cpuActivity, entry].slice(-6);
}
/** What a save records about the match; `redDifficulty` exists only for spectating. */
function savedMatch(): Omit<SavedGame, 'schemaVersion' | 'savedAt'> {
  return {
    mapId: selectedMap.id, difficulty, initialState, commands: commandHistory, gameState: game,
    campaignScenarioId: campaignRun?.scenarioId, campaignAttemptId: campaignRun?.attemptId, mode: matchMode,
    ...((game.ruleVersion ?? 0) >= 12 ? { cpuPolicies: structuredClone(fixedMatchLocked() ? defaultArmyPolicies() : cpuPolicies) } : {}),
    ...(matchMode === 'spectate' ? { redDifficulty } : matchMode === 'cpu' && humanPlayer === 'blue' ? { humanPlayer } : {}),
  };
}
function persist(key: string): boolean {
  if (asyncBattle) return false;
  if (key === AUTO_SAVE_KEY && !autosaveAllowed(matchMode)) return false;
  if (key === MANUAL_SAVE_KEY && manualSaveTarget(matchMode) !== 'manual') return false;
  const result = research ? saveResearch(localStorage, key === AUTO_SAVE_KEY ? RESEARCH_AUTO_KEY : RESEARCH_MANUAL_KEY, research, savedMatch()) : saveGame(localStorage, key, savedMatch());
  if (result.ok && 'savedAt' in result.value) assist?.review.comparison.link(result.value.savedAt, commandHistory.length, key === AUTO_SAVE_KEY);
  message = result.ok ? (research ? (getLocale() === 'en' ? 'Research saved separately.' : '研究専用の保存先にセーブしました。') : 'セーブしました。') : result.error;
  return result.ok;
}
function saveNamedSlot(): void {
  if (research) { persist(MANUAL_SAVE_KEY); return; }
  const name = window.prompt(translateText('セーブ名を入力してください（40文字まで）'), scenarioDisplayName(selectedMap))?.trim();
  if (!name) { message = 'セーブをキャンセルしました。'; return; }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const result = saveGameToSlot(localStorage, id, name, savedMatch());
  if (result.ok) assist?.review.comparison.link(result.value.savedAt, commandHistory.length, false);
  message = result.ok ? `「${name}」にセーブしました。` : result.error;
}
function hasSave(): boolean {
  return hasSavedGame(localStorage);
}
function hasStoredSave(): boolean {
  return hasStoredSaveData(localStorage);
}
/** Returns whether a save was loaded; otherwise `message` says why. */
function continueSavedGame(slotId?: string): boolean {
  const selectedSlot = slotId ?? listSaveSlots(localStorage).find(slot => slot.status === 'valid')?.id;
  const loaded = selectedSlot ? loadGameFromSlot(localStorage, selectedSlot) : loadGame(localStorage);
  if (!loaded) { message = 'セーブデータがありません。'; return false; }
  if (!loaded.ok) { message = loaded.error; return false; }
  return restoreMatch(loaded.value);
}
function restoreMatch(saved: SavedGame, origin?: ResearchOrigin, confirmed = false): boolean {
  if (!withinInteractiveMatchBudget(saved.initialState, saved.gameState, saved.commands.length)) {
    message = 'このセーブは現在の対話プレイ上限を超えています。元データは保持されています。バックアップから書き出して保管できます。';
    return false;
  }
  const map = scenarioForState(saved.initialState);
  if (!map) { message = 'セーブデータのマップは利用できません。'; return false; }
  if (!confirmed && !confirmReplaceMatch()) return false;
  commandScheduler.cancel();
  dismissTacticalScene(false); pendingPresentationEffects = []; pendingHandoffActionScene = undefined;
  research = origin ? { ...origin } : undefined;
  replay = undefined;
  cpuInProgress = false;
  cpuSkipRequested = false;
  campaignRun = undefined;
  campaignOutcome = undefined;
  restoreUserSettings();
  const settingsBeforeLoad = currentSettings();
  selectedMap = map;
  deploymentBase = undefined;
  difficulty = saved.difficulty;
  if (!asyncBattle) cpuPolicies = structuredClone(saved.cpuPolicies ?? defaultArmyPolicies());
  matchMode = saved.mode ?? 'cpu';
  humanPlayer = saved.humanPlayer ?? 'red';
  // Only a spectated save sets red's CPU; other formats keep the viewer's last choice.
  if (matchMode === 'spectate') redDifficulty = saved.redDifficulty ?? difficulty;
  cpuActivity = [];
  turnStartNotice = '';
  initialState = { ...structuredClone(saved.initialState), scenarioId: map.id };
  commandHistory = [...saved.commands];
  reportPending = false;
  game = { ...structuredClone(saved.gameState), scenarioId: map.id };
  if (isLearningOperation(game)) learningOpen = true;
  resetSpectatorCamera();
  if (!origin && saved.campaignScenarioId) {
    if (saved.campaignAttemptId && saved.initialState.ruleVersion === CURRENT_RULE_VERSION && isNorthCorridorDeployment(map)) {
      campaignRun = { scenarioId: saved.campaignScenarioId, attemptId: saved.campaignAttemptId };
    } else if (campaignStages.some(stage => stage.scenarioId === saved.campaignScenarioId)) {
      campaignRun = { scenarioId: saved.campaignScenarioId };
    }
  }
  // A resumed fixed match keeps its saved settings; the player's own are kept aside and given back on leaving it.
  if (asyncBattle || !research && !campaignRun && (isDailyScenarioId(map.id) || fieldTitle(map))) previousSettings = settingsBeforeLoad;
  if (asyncBattle) finiteSupplies = true;
  const conditions = rematchConditions();
  prepareComparison(comparable() ? review => review.comparison.restore(conditions, ['red', 'blue'], saved.savedAt, saved.commands.length) : undefined);
  finishCampaignBattle();
  undoStack = new UndoHistory(() => initialState, () => commandHistory);
  selected = undefined;
  selectedFacility = undefined;
  focusedPosition = { x: 0, y: 0 };
  screens.briefingOpen = false;
  screens.editorOpen = false; screens.campaignMenuOpen = false; titleState.clearReturn();
  // A resumed two-player match always starts behind the handoff screen.
  handoffPending = matchMode === 'hotseat' && !game.winner && !game.draw;
  syncBoardZoom(game.board.width);
  // A spectated match resumes paused, so the viewer chooses when the CPUs continue.
  spectatePaused = matchMode === 'spectate' && !game.winner && !game.draw;
  spectatePauseAtTurn = SPECTATE_TURN_LIMIT;
  message = research ? (getLocale() === 'en' ? 'Research match resumed. Normal records are excluded.' : '研究対局を再開しました。通常の記録には反映しません。') : spectatePaused ? uiText.spectateLoaded : 'セーブデータから再開しました。';
  return true;
}


async function openExchange(): Promise<void> {
  const button = app.querySelector<HTMLButtonElement>('#open-async');
  if (!button || !screens.titleOpen) return;
  try {
    const { exchange } = await import('./ui/asyncBattle');
    if (!button.isConnected || !screens.titleOpen || fourArmyScreen?.active || document.querySelector('dialog[open]')) return;
    titleEventDeps.cancelRecordRead?.();
    exchange(localStorage, () => storageWriter.writable, getLocale() === 'en', battle => {
      if (!screens.titleOpen || fourArmyScreen?.active || localStorage.checkForChanges() || !battle.available) return;
      if (titleState.resumable && !confirmReplaceMatch()) { void openExchange(); return; }
      asyncBattle = battle;
      if (restoreMatch(battle.position(), undefined, true)) {
        titleState.leaveTitle();
        message = getLocale() === 'en' ? 'Your turn. Orders are saved automatically.' : '自軍の手番です。命令ごとに自動保存します。';
      } else {
        asyncBattle = undefined;
        titleState.setNotice(message);
      }
      render();
    }, () => app.querySelector<HTMLElement>('#open-async')?.focus());
  } catch {
    if (button.isConnected) { titleState.setNotice(featureLoadError()); render(); }
  }
}

function leaveExchangeBoard(): void {
  if (!asyncBattle) return;
  asyncBattle = undefined;
  resetGame(maps[0]!.id);
  titleState.openFromBriefing();
  titleState.panel = 'records';
  render();
  void openExchange();
}

function openCampaignMenu(): void {
  campaignReturnToBriefing = screens.briefingOpen;
  screens.briefingOpen = false;
  screens.campaignMenuOpen = true;
  render();
}
function startCampaignScenario(scenarioId: string, retry?: ScenarioDefinition, seaAir = false): void {
  const operation = retry ? { ok: true as const, value: retry } : createCampaignScenario(campaignProgress, scenarioId, seaAir);
  if (!operation.ok) {
    campaignNotice = operation.error;
    render();
    return;
  }
  if (!confirmReplaceMatch()) return;
  campaignRun = { scenarioId, attemptId: crypto.randomUUID() };
  campaignOutcome = undefined;
  screens.campaignMenuOpen = false;
  titleState.clearReturn();
  // Give the player's own settings back before overriding them; resetGame would otherwise restore over this.
  restoreUserSettings();
  matchMode = 'cpu';
  finiteSupplies = true;
  resetGame(scenarioId, operation.value);
  message = '作戦ブリーフィングを確認してください。';
  render();
}


function completedReplay(): ReturnType<typeof createReplay> {
  if (research) return { ok: false, error: getLocale() === 'en' ? 'Export this match as research JSON.' : '研究対局は研究JSONとして書き出してください。' };
  return createReplay({
    mapId: selectedMap.id, difficulty, initialState, commands: commandHistory,
    ...(matchMode === 'spectate' ? { redDifficulty } : matchMode === 'cpu' && humanPlayer === 'blue' ? { humanPlayer } : {}),
  });
}
function beginReplay(file: ReplayFile): void {
  if (!withinInteractiveMatchBudget(file.initialState, file.finalState, file.commands.length)) {
    message = 'このリプレイは現在の対話プレイ上限を超えています。現在の対局は保持されています。';
    render();
    return;
  }
  if (screens.titleOpen) titleState.leaveTitleAndReturn();
  dismissTacticalScene(false);
  commandScheduler.cancel();
  cpuInProgress = false;
  cpuSkipRequested = false;
  skipCpuImmediately = undefined;
  pendingPresentationEffects = [];
  // Restore the original settings temporarily during an unrelated replay.
  if (previousSettings && !isDailyScenarioId(file.mapId)) { parkedSettings = { user: previousSettings, fixed: currentSettings() }; applySettings(previousSettings); previousSettings = undefined; }
  resetSpectatorCamera();
  researchPolicy = 'balanced';
  replay = createReplayRuntime(file);
  selected = undefined; selectedFacility = undefined; screens.briefingOpen = false; syncBoardZoom(replay.state.board.width); message = 'リプレイを読み込みました。再生ボタンで開始できます。'; render();
}
function advanceReplay(): boolean {
  if (!replay || replay.index >= replay.file.commands.length) {
    if (replay) replay.playing = false;
    commandScheduler.cancel(); render(); return false;
  }
  const before = replay.state;
  const command = replay.file.commands[replay.index]!;
  const result = applyGameCommand(before, command);
  if (!result.ok) {
    replay.playing = false; commandScheduler.cancel();
    message = `リプレイを再生できません: ${commandErrorMessage(result.error)}`; render(); return false;
  }
  replay.state = result.value;
  const observableReplay = replay.viewpoint === 'all' || observedCommand(before, replay.state, command, viewer());
  const battleScene = battleSceneForCommand(before, command, replay.state);
  if (battleScene && observableReplay) {
    const visibleUnits = new Set([...visiblePositions(before, viewer()), ...visiblePositions(replay.state, viewer())].map(position => `${position.x},${position.y}`));
    if (replay.viewpoint === 'all' || battleSceneIsVisible(battleScene, visibleUnits)) showTacticalScene(battleScene);
  }
  const actionScene = actionSceneForCommand(before, command, replay.state);
  if (actionScene && observableReplay) {
    if (replay.viewpoint === 'all') showTacticalScene(actionScene);
    else {
      const visiblePositionsForScene = new Set([...visiblePositions(before, viewer()), ...visiblePositions(replay.state, viewer())].map(key));
      const visibleScene = actionSceneForVisiblePositions(actionScene, visiblePositionsForScene);
      if (visibleScene) showTacticalScene(visibleScene);
    }
  }
  const effects = presentationEffectsForCommand(before, command, replay.state);
  if (observableReplay) pendingPresentationEffects.push(...(replay.viewpoint === 'all' ? effects : effectsForViewer(effects, before.activePlayer, viewer(), new Set([...visiblePositions(before, viewer()), ...visiblePositions(replay.state, viewer())].map(key)))));
  replay.index += 1;
  if (replay.highlight && replay.index >= replay.highlight.end) {
    replay.playing = false; commandScheduler.cancel(); message = getLocale() === 'en' ? 'Highlight complete.' : 'ハイライトの再生が完了しました。';
  } else if (replay.index >= replay.file.commands.length) {
    replay.playing = false; commandScheduler.cancel(); message = 'リプレイの再生が完了しました。';
  }
  render();
  return replay.playing;
}
function scheduleReplay(): void {
  if (!replay?.playing || replay.index >= replay.file.commands.length) return;
  commandScheduler.start({ step: advanceReplay, nextDelayMs: () => activeTacticalScene ? activeTacticalSceneDurationMs + 50 : 1000 / replay!.speed });
}
function leaveReplay(): void {
  commandScheduler.cancel(); dismissTacticalScene(false); pendingPresentationEffects = []; pendingHandoffActionScene = undefined; replay = undefined; selected = undefined;
  if (parkedSettings) { previousSettings = parkedSettings.user; applySettings(parkedSettings.fixed); parkedSettings = undefined; }
  message = game.winner ? '対局結果に戻りました。' : '通常の対局に戻りました。';
  titleState.backToTitleIfOpenedThere();
  render();
}
async function startResearchFromReplay(): Promise<void> {
  if (!replay || replay.playing || researchForkPending) return;
  const source = replay; const index = source.index; const policy = researchPolicy;
  const expectedGame = game; const expectedRevision = screens.revision;
  researchForkPending = true; render();
  const prepared = await forkResearch(source.file, index, policy);
  researchForkPending = false;
  if (replay !== source || source.index !== index || researchPolicy !== policy || game !== expectedGame || screens.revision !== expectedRevision) { if (replay) render(); return; }
  if (!prepared.ok) { message = prepared.error; render(); return; }
  if (restoreMatch(researchSavedMatch(prepared.value), prepared.value.origin)) {
    titleState.leaveTitle(); persist(AUTO_SAVE_KEY); focusSelector = '#save';
  }
  render();
}
function saveResearchManually(): void {
  if (!research || !menuAllowed(matchContext())) return;
  if (!localStorage.getItem(RESEARCH_MANUAL_KEY) || window.confirm(getLocale() === 'en' ? 'Replace the manual research save?' : '研究用の手動セーブを上書きしますか？')) persist(MANUAL_SAVE_KEY);
  render();
}
function exportResearchMatch(): void {
  if (!research) return;
  const created = createResearchSave(research, savedMatch());
  if (!created.ok) { message = created.error; titleState.setNotice(message); render(); return; }
  downloadJson('ministr-research.json', JSON.stringify(created.value));
}
function retryCurrentResearch(): void {
  if (!research || !menuAllowed(matchContext()) || !confirmReplaceMatch()) return;
  const retried = retryResearch(research, savedMatch());
  if (retried.ok && restoreMatch(researchSavedMatch(retried.value), retried.value.origin, true)) persist(AUTO_SAVE_KEY);
  else if (!retried.ok) message = retried.error;
  render();
}
function resumeResearch(key: string): void {
  if ((!screens.titleOpen && !menuAllowed(matchContext())) || !isResearchKey(key)) return;
  const loaded = loadResearch(localStorage, key);
  if (!loaded.ok) { message = loaded.error; titleState.setNotice(message); render(); return; }
  if (restoreMatch(researchSavedMatch(loaded.value), loaded.value.origin)) titleState.leaveTitle();
  else titleState.setNotice(message);
  render();
}

const multiplayerSaveKeys = [FOUR_ARMY_AUTO_SAVE_KEY, ...FOUR_ARMY_SAVE_KEYS];
const multiplayerSaveNames = new Map<string, { raw: string; name?: string }>();
function hasOtherMatchSaves(): boolean {
  return [...multiplayerSaveKeys, FOUR_RESEARCH_KEY, RESEARCH_MANUAL_KEY, RESEARCH_AUTO_KEY].some(key => localStorage.getItem(key) !== null);
}
async function resumeMultiplayerSlot(key: string): Promise<void> {
  const initialPanel = titleState.panel;
  if (!screens.titleOpen || (!isFourArmySaveKey(key) && key !== FOUR_RESEARCH_KEY)) return;
  const raw = localStorage.getItem(key);
  if (raw === null) return;
  const request = fileReadGate.begin();
  const revision = screens.revision;
  pendingMultiplayerRecord = undefined;
  const current = () => fileReadGate.isCurrent(request) && revision === screens.revision && titleState.panel === initialPanel && !fourArmyScreen?.active && !localStorage.conflicted;
  if (!await verifyMultiplayerRecord(raw, current, true, key === FOUR_RESEARCH_KEY)) return;
  if (!fourArmyScreen?.active) {
    titleState.panel = 'records';
    titleState.setNotice(message);
    focusSelector = '#title-saves-heading';
    render();
  }
}

/** Read candidate timestamps on demand. Each selected file still follows its normal validated resume path. */
function continueLatestOtherSave(): boolean {
  if (!hasOtherMatchSaves()) return false;
  const classic = listSaveSlots(localStorage).find(slot => slot.status === 'valid');
  let latest = classic ? Date.parse(classic.savedAt) : -Infinity;
  let chosen: string | undefined;
  for (const key of [...multiplayerSaveKeys, FOUR_RESEARCH_KEY]) {
    const raw = localStorage.getItem(key);
    if (raw === null) continue;
    const file = parseBoundedJson(raw, FOUR_ARMY_FILE_BYTES, 1_000_000);
    if (!file.ok || typeof file.value !== 'object' || file.value === null || !('savedAt' in file.value)) continue;
    const at = typeof file.value.savedAt === 'string' ? Date.parse(file.value.savedAt) : NaN;
    if (at > latest) { latest = at; chosen = key; }
  }
  for (const key of [RESEARCH_MANUAL_KEY, RESEARCH_AUTO_KEY]) {
    if (!localStorage.getItem(key)) continue;
    const file = loadResearch(localStorage, key);
    const at = file.ok ? Date.parse(file.value.match.savedAt) : NaN;
    if (at > latest) { latest = at; chosen = key; }
  }
  if (chosen && isResearchKey(chosen)) { resumeResearch(chosen); return true; }
  if (chosen) { void resumeMultiplayerSlot(chosen); return true; }
  if (classic) return false;
  titleState.panel = 'records';
  focusSelector = '#title-saves-heading';
  render();
  return true;
}
function renderMultiplayerSaves(): string {
  const en = getLocale() === 'en';
  const study = localStorage.getItem(FOUR_RESEARCH_KEY) === null ? '' : `<li><strong>${en ? '3–4 army research' : '3・4軍の研究対局'}</strong><button class="save-action" id="resume-four-research" data-multiplayer-save="${FOUR_RESEARCH_KEY}">${en ? 'Resume' : '再開'}</button></li>`;
  const rows = study + multiplayerSaveKeys.map((key, index) => {
    const raw = localStorage.getItem(key);
    if (raw === null) { multiplayerSaveNames.delete(key); return ''; }
    let cached = multiplayerSaveNames.get(key);
    if (cached?.raw !== raw) {
      cached = { raw, name: fourArmySlotName(raw) };
      multiplayerSaveNames.set(key, cached);
    }
    const slot = index === 0 ? (en ? 'Autosave' : '自動保存') : (en ? `Slot ${index}` : `保存${index}`);
    return `<li><div><strong data-user-content>${escapeHtml(cached.name ?? (en ? 'Verify on load' : '読込時に検証'))}</strong><span>${slot}</span></div><button class="save-action" data-multiplayer-save="${key}">${en ? 'Resume' : '再開'}</button></li>`;
  }).join('');
  return rows ? `<section class="save-slot-manager"><h3>${en ? 'Multiplayer saves' : '複数軍のセーブ'}</h3><ol>${rows}</ol></section>` : '';
}
function renderPendingRecord(): string {
  if (!pendingMultiplayerRecord) return '';
  const saved = pendingMultiplayerRecord.save;
  const en = getLocale() === 'en';
  return `<section class="title-record-choice" aria-labelledby="title-record-name"><h3 id="title-record-name" data-user-content>${escapeHtml(saved.name)}</h3><div class="backup-actions"><button id="title-record-resume" class="save-action">${en ? 'Resume match' : '対局として再開'}</button>${canReplayFourArmySave(saved) ? `<button id="title-record-replay" class="save-action">${en ? 'Replay record' : '記録を再生'}</button>` : ''}<button id="title-record-cancel" class="save-action">${en ? 'Cancel' : '取消'}</button></div></section>`;
}
async function verifyMultiplayerRecord(raw: string, current: () => boolean, resume: boolean, study = false): Promise<boolean> {
  titleRecordCodec?.cancel();
  titleRecordRevision = screens.revision;
  const verifying = getLocale() === 'en' ? 'Verifying the record…' : '記録を検証しています…';
  titleState.setNotice(verifying);
  message = verifying;
  render();
  try {
    if (study) {
      const screen = await loadMultiplayer();
      if (!current()) return false;
      const error = await screen.openResearch(raw, current);
      if (!current()) return false;
      message = error ?? '';
      return true;
    }
    const { FourArmyFileCodec } = await import('./ui/fourArmyFileCodec');
    if (!current()) return false;
    const checked = await (titleRecordCodec ??= new FourArmyFileCodec()).run(raw);
    if (!current() || !checked) return false;
    if (!checked.ok) { message = checked.error; return true; }
    if (resume) {
      const screen = await loadMultiplayer();
      if (!current()) return false;
      message = screen.openVerifiedRecord(checked.value, 'resume') ?? '';
    } else {
      if (!screens.titleOpen) titleState.openFromMatch();
      pendingMultiplayerRecord = checked.value;
      message = '';
    }
  } catch {
    if (!current()) return false;
    message = featureLoadError();
  } finally {
    if (titleRecordRevision === screens.revision && current()) titleRecordRevision = undefined;
  }
  return true;
}

function downloadReplay(): void {
  const created = completedReplay();
  if (!created.ok) { message = created.error; render(); return; }
  const serialized = serializeReplay(created.value);
  if (!serialized.ok) { message = serialized.error; render(); return; }
  const url = URL.createObjectURL(new Blob([serialized.value], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = `ministr-${selectedMap.id}-${new Date().toISOString().slice(0, 10)}.json`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  message = 'リプレイを書き出しました。'; render();
}
/** Shared by the header's and the title's file inputs. */
function chooseReplayFile(event: Event): void {
  if (replay) return;
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  // A rejected file leaves the title open; say why there.
  if (file) void importReplay(file).then(applied => {
    if (!applied) return;
    if (!screens.titleOpen) return;
    titleState.setNotice(message);
    focusSelector = pendingMultiplayerRecord ? '#title-record-resume' : '#title-import-replay';
    render();
  });
}
async function importReplay(file: File): Promise<boolean> {
  const request = fileReadGate.begin();
  titleRecordCodec?.cancel();
  pendingMultiplayerRecord = undefined;
  const expectedGame = game; const expectedRevision = screens.revision;
  const isCurrent = () => fileReadGate.isCurrent(request) && screens.revision === expectedRevision && game === expectedGame;
  if (file.size > FOUR_ARMY_FILE_BYTES) { message = 'リプレイデータが大きすぎます。'; render(); return true; }
  let text: string;
  try { text = await file.text(); } catch { if (!isCurrent()) return false; message = 'リプレイファイルを読み込めませんでした。'; render(); return true; }
  if (!isCurrent()) return false;
  const envelope = parseBoundedJson(text, FOUR_ARMY_FILE_BYTES, 1_000_000);
  const record = envelope.ok && envelope.value && typeof envelope.value === 'object' ? envelope.value : undefined;
  if (record && 'format' in record && [FOUR_RESEARCH_FORMAT, 'ministr-four-army-spectator', 'ministr-four-army-match', 'ministr-four-army-configurable'].some(format => format === record.format)) {
    const applied = await verifyMultiplayerRecord(text, isCurrent, false, record.format === FOUR_RESEARCH_FORMAT);
    if (applied) render();
    return applied;
  }
  if (file.size > MAX_REPLAY_BYTES) { message = 'リプレイデータが大きすぎます。'; render(); return true; }
  if (record && 'format' in record && record.format === 'ministr-research') {
    const studied = parseResearch(text);
    if (!studied.ok) { message = studied.error; titleState.setNotice(message); render(); return true; }
    if (restoreMatch(researchSavedMatch(studied.value), studied.value.origin)) titleState.leaveTitle();
    titleState.setNotice(message); render(); return true;
  }
  if (record && 'gameState' in record) {
    const saved = parseSavedGame(text);
    if (!saved.ok) message = saved.error;
    else if (restoreMatch(saved.value)) titleState.leaveTitle();
    render();
    return true;
  }
  const parsed = parseReplay(text);
  if (!parsed.ok) { message = parsed.error; render(); return true; }
  beginReplay(parsed.value);
  return true;
}

let renderGeneration = 0;
function syncOperationOutcome(): void {
  if (screens.titleOpen || screens.briefingOpen || screens.campaignMenuOpen || screens.editorOpen) return;
  if (replay || research || campaignRun || matchMode !== 'cpu' || !operationIds.has(selectedMap.id) || game.winner !== 'red') { operationOutcome = undefined; operationResultGame = undefined; return; }
  if (operationResultGame === game) return;
  operationResultGame = game;
  const outcome = operationVictory(initialState, game, commandHistory, difficulty);
  if (!outcome.ok) { operationOutcome = undefined; operationNotice = outcome.error; return; }
  operationOutcome = outcome.value;
  const saved = saveOperationVictory(localStorage, outcome.value);
  if (saved.ok) { operationCatalog = saved.value.catalog; operationNotice = saved.value.changed ? '最良記録と達成済み課題を更新しました。' : 'この条件のクリア記録は保存済みです。'; }
  else operationNotice = saved.error;
}
function syncDailyOutcome(): void {
  if (screens.titleOpen || screens.briefingOpen || screens.campaignMenuOpen || screens.editorOpen) return;
  const conditions = !replay && !research && !campaignRun && game.winner ? dailyConditionsForScenario(selectedMap.id) : undefined;
  if (!conditions) { dailyOutcome = undefined; dailyResultGame = undefined; dailyCopyNotice = ''; return; }
  if (dailyResultGame === game) return;
  dailyResultGame = game;
  dailyCopyNotice = '';
  const code = conditions.code;
  const result = dailyVictory(initialState, game, commandHistory, { difficulty, matchMode, humanPlayer }, dailyClock());
  if (!result.ok) { dailyOutcome = { code, notice: result.error }; return; }
  const { bestTurns, bestLosses, bestRemainingHp } = result.value.record;
  const figures = { bestTurns, bestLosses, bestRemainingHp };
  const saved = saveDailyVictory(localStorage, result.value.record, conditions.weekly);
  if (saved.ok && !conditions.weekly) dailyCatalog = saved.value.catalog;
  dailyOutcome = { code, record: figures, notice: saved.ok ? dailySaveNotice(saved.value) : saved.error };
}
function dailyBriefingConditions() {
  const origin = dailyConditionsForScenario(selectedMap.id);
  if (origin) return origin;
  const conditions = dailyConditions(dailyDateKey(dailyClock()));
  if (!conditions.ok) throw Error(conditions.error);
  return conditions.value;
}
function startDaily(displayedCode?: string, practice = false): void {
  if (!screens.titleOpen) return;
  const today = scheduledDaily(dailyDateKey(dailyClock()));
  if (!today.ok) { dailyNotice = today.error; render(); return; }
  const day = today.value;
  const selectedCode = displayedCode ?? day.code;
  const stillCurrent = () => {
    if (day.code === selectedCode && day.date === dailyDateKey(dailyClock())) return true;
    titleState.panel = 'records';
    dailyNotice = getLocale() === 'en'
      ? "Today's battlefield has changed. Check the new conditions and start again."
      : '日替わり戦域が切り替わりました。新しい条件を確認して、もう一度開始してください。';
    focusSelector = '#daily-start';
    render();
    return false;
  };
  if (!stillCurrent() || !confirmReplaceMatch() || !stillCurrent()) return;
  dailyNotice = '';
  if ('count' in day) {
    void showMultiplayer(screen => {
      if (!stillCurrent()) return;
      if (practice) screen.open({ map: day.source, count: day.count, mode: 'cpu', ending: 'short', practice: day });
      else screen.openDaily(day, stillCurrent);
    }, practice ? '#daily-practice' : '#daily-start');
    return;
  }
  if (practice) return;
  startChallenge(day);
}
function startChallenge(day: DailyConditions): void {
  const scenario = challengeScenario(day);
  if (!scenario.ok) { dailyNotice = scenario.error; render(); return; }
  titleState.leaveTitle(); campaignRun = undefined; campaignOutcome = undefined;
  resetGame(scenario.value.id, scenario.value);
  message = '作戦ブリーフィングを確認してください。';
  render();
}
async function copyDailyCode(code: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(code);
    dailyCopyNotice = '識別子をコピーしました。';
  } catch {
    dailyCopyNotice = 'コピーできませんでした。識別子を選択してコピーしてください。';
  }
  // Updated in place so the copy button keeps focus; a later redraw renders the same text.
  const status = app.querySelector('#daily-copy-status');
  if (status) status.textContent = translateText(dailyCopyNotice);
}
/** Record management on the title; the buttons are bound in `ui/titleEvents.ts`. */
const operationRecordActions: TitleEventDeps['operationRecords'] = {
  reset() {
    if (!window.confirm(translateText('作戦戦績のみを初期化しますか？ 対局・キャンペーン・プリセットは保持します。'))) return;
    const result = resetOperationRecords(localStorage);
    if (result.ok) { operationCatalog = result.value; operationResultGame = undefined; operationNotice = '作戦戦績を初期化しました。'; }
    else operationNotice = result.error;
    focusSelector = '#operation-records-heading'; render();
  },
  delete(id) {
    if (!window.confirm(translateText('この条件の戦績を削除しますか？'))) return;
    const result = deleteOperationRecord(localStorage, id);
    if (result.ok) { operationCatalog = result.value; operationNotice = 'この条件の戦績を削除しました。'; }
    else operationNotice = result.error;
    focusSelector = '#operation-records-heading'; render();
  },
};
const dailyRecordActions: TitleEventDeps['dailyRecords'] = {
  reset() {
    if (!window.confirm(translateText('日替わりチャレンジの記録のみを初期化しますか？ 対局・キャンペーン・作戦戦績は保持します。'))) return;
    const result = resetDailyRecords(localStorage);
    if (result.ok) { dailyCatalog = result.value; dailyNotice = '日替わりチャレンジの記録を初期化しました。'; }
    else dailyNotice = result.error;
    titleState.dailyRecordsOpen = true; focusSelector = '#title-daily-records-heading'; render();
  },
  delete(date, generation) {
    if (!window.confirm(translateText('この日の記録を削除しますか？'))) return;
    const result = deleteDailyRecord(localStorage, date, generation);
    if (result.ok) { dailyCatalog = result.value; dailyNotice = 'この日の記録を削除しました。'; }
    else dailyNotice = result.error;
    titleState.dailyRecordsOpen = true; focusSelector = '#title-daily-records-heading'; render();
  },
};
const titleEventDeps: TitleEventDeps = {
  screens,
  state: titleState,
  render: () => render(),
  setFocus: selector => { focusSelector = selector; },
  cancelRecordRead: () => {
    fileReadGate.invalidate();
    titleRecordCodec?.cancel();
    if (titleRecordRevision !== undefined) titleState.setNotice('');
    titleRecordRevision = undefined;
    pendingMultiplayerRecord = undefined;
  },
  confirmReplaceMatch: () => confirmReplaceMatch(),
  scenarios: () => availableScenarios().map(map => tacticalPreset && !isDailyScenarioId(map.id) && map.id !== 'training' ? tacticalScenario(map) : map),
  scenarioExists: id => scenarioById(id) !== undefined,
  deleteCustomMap: id => deleteCustomMapWithConfirmation(id),
  saveGeneratedMap: generated => saveCustomScenario(localStorage, scenarioDefinitionToData(generated)),
  startGeneratedMap: saved => {
    campaignRun = undefined; campaignOutcome = undefined;
    resetGame(saved.id, saved);
  },
  startMap: mapId => {
    campaignRun = undefined; campaignOutcome = undefined;
    resetGame(mapId);
    message = '作戦ブリーフィングを確認してください。';
  },
  startDaily,
  continueSave: () => continueSavedGame(),
  continueOtherSave: () => continueLatestOtherSave(),
  openMultiplayerMap: (id, count) => {
    const map = multiplayerOnlyMaps.find(candidate => multiplayerCardId(candidate) === id) ?? (count && multiplayerVariant(id));
    if (!map) return false;
    const card = `.title-map-card[data-map-id="${CSS.escape(id)}"]`;
    void showMultiplayer(screen => {
      multiplayerTitleCard = card;
      screen.open({ map, count: count ?? 4, mode: 'cpu' });
    }, card);
    return true;
  },
  message: () => message,
  openCampaign: () => openCampaignMenu(),
  openEditor: openEditorView,
  isCampaignRun: () => campaignRun !== undefined,
  chooseReplayFile: event => chooseReplayFile(event),
  previewMusic: army => { musicPlayer.setArmy(army); void musicPlayer.unlock(); },
  operationRecords: operationRecordActions,
  dailyRecords: dailyRecordActions,
  pageBase: () => ({ origin: window.location.origin, pathname: window.location.pathname }),
  clipboard: () => navigator.clipboard,
  clearShareHash: () => clearShareHash(),
};
/** Drops the share link from the address bar; `replaceState` fires no `hashchange`. */
function clearShareHash(): void {
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* the address bar is cosmetic */ }
}
function render(): void {
  if (localeStarting) return;
  if (asyncBattle && !asyncBattle.playing) { leaveExchangeBoard(); return; }
  if (titleRecordRevision !== undefined && titleRecordRevision !== screens.revision) {
    titleRecordCodec?.cancel();
    titleRecordRevision = undefined;
  }
  if (!screens.titleOpen || fourArmyScreen?.active) pendingMultiplayerRecord = undefined;
  if (fourArmyScreen?.active) { assist?.clear(); inspected = undefined; unitActionMenu.close(); fourArmyScreen.refreshStorage(); return; }
  if (screens.briefingOpen && !finiteSupplies && !usesSeaAirRules(game) && (game.tactics || game.units.some(unit => unit.callsign !== undefined) || game.units.some(unit => unit.kind === 'transportHelicopter') || [...deploymentChoices.red, ...deploymentChoices.blue].includes('transportHelicopter'))) {
    finiteSupplies = true; game = { ...game, ruleVersion: campaignRun || fixedMatchLocked() ? CURRENT_RULE_VERSION : standaloneSeaAirRules(usesFreePlayUnitLimit(game)) }; initialState = structuredClone(game);
  }

  playClock.sync(screens.current === 'battle' && matchMode === 'cpu' && comparable() && !game.winner && !game.draw && !localStorage.conflicted ? initialState : undefined, commandHistory.length);
  syncOperationOutcome();
  syncDailyOutcome();
  if (!canCommand()) reconTargeting = false;
  if (!selected || selected !== fortifyPending || !canCommand()) fortifyPending = undefined;
  if (bridgePending && (!canCommand() || selected !== bridgePending.unitId || bridgeError(game, bridgePending.unitId))) bridgePending = undefined;
  // A save can legitimately resume during the CPU's turn. Start only after its
  // loading screen has closed; the in-progress guard prevents duplicate timers.
  if (screens.current === 'battle' && matchMode === 'cpu' && !localStorage.conflicted && !cpuInProgress
    && !activeTacticalScene && cpuShouldRun(matchContext())) runCpu(CPU_STEP_DELAY_MS / cpuSpeed);
  const boardCovered = screens.titleOpen || screens.briefingOpen || screens.campaignMenuOpen;
  if (screens.briefingOpen || !boardCovered) prepareAssist();
  if (boardCovered && preserveBoardOnCover && !coveredBoardScroll && app.querySelector('.board .tile')) {
    const viewport = app.querySelector<HTMLElement>('#board-viewport');
    if (viewport) coveredBoardScroll = { viewport, zoom: boardZoomIndex, left: viewport.scrollLeft, top: viewport.scrollTop };
  }
  // Read before DOM writes. A retained, unchanged viewport already has its
  // saved offsets; writing them again would force layout during menu resume.
  const coveredViewport = !boardCovered && coveredBoardScroll ? app.querySelector<HTMLElement>('#board-viewport') : null;
  const coveredScrollRetained = coveredBoardScroll && coveredViewport === coveredBoardScroll.viewport && boardZoomIndex === coveredBoardScroll.zoom
    && coveredViewport.scrollLeft === coveredBoardScroll.left && coveredViewport.scrollTop === coveredBoardScroll.top;
  preserveBoardOnCover = true;
  const generation = ++renderGeneration;
  const restoreScroll = captureRenderScroll(app, window, Boolean(pendingBoardCenter && matchMode === 'spectate' && !replay));
  const allowBoardFocusScroll = !preventBoardFocusScroll && !(matchMode === 'spectate' && spectateFollow && !replay);
  preventBoardFocusScroll = false;
  const activeElement = document.activeElement;
  if (!focusSelector && activeElement instanceof HTMLElement && app.contains(activeElement)) {
    if (activeElement.id) focusSelector = `#${activeElement.id}`;
    else if (activeElement.matches('.produce[data-kind]')) focusSelector = `${productionMenuOpen ? '#production-menu ' : ''}.produce[data-kind="${activeElement.dataset.kind}"]`;
    else if (activeElement.matches('.title-map-card[data-map-id]')) focusSelector = `.title-map-card[data-map-id="${activeElement.dataset.mapId}"]`;
    else if (activeElement.matches('.editor-tile')) focusSelector = `.editor-tile[data-editor-x="${activeElement.dataset.editorX}"][data-editor-y="${activeElement.dataset.editorY}"]`;
    else if (activeElement.matches('.tile[data-x][data-y]')) focusSelector = `.tile[data-x="${activeElement.dataset.x}"][data-y="${activeElement.dataset.y}"]`;
  }
  const bridgeTargets = bridgePending ? new Set(bridgeDestinations(game, bridgePending.unitId).map(key)) : new Set<string>();
  const replayMode = replay !== undefined;
  const spectating = !replayMode && matchMode === 'spectate';
  const compactSpectating = spectating && !!compactHudViewport?.matches;
  const renderedGame = replay?.state ?? game;
  const displayedHuman = replay ? (replay.file.humanPlayer ?? 'red') : humanPlayer;
  musicPlayer.setArmy(screens.titleOpen && !replay ? titleState.musicPreviewArmy : renderedGame.activePlayer);
  const renderedMap = replay ? scenarioForState(replay.state) ?? selectedMap : selectedMap;
  const productionRule = renderedMap.productionRules;
  const renderedDifficulty = replay?.file.difficulty ?? difficulty;
  const tileSize = boardTileSize(boardZoomIndex);
  const boardViewportHeight = renderedGame.board.height * tileSize + 10;
  const me = viewer();
  const foe = otherPlayer(me);
  const canAct = canCommand();
  const concealed = !replayMode && handoffPending;
  const visible = boardCovered ? new Set<string>() : renderMemo.get(renderedGame, `visibleKeys:${me}:${fullBoardView()}`, () => new Set(shownPositions(renderedGame).map(key)));
  // No tile is fogged in the whole-board view, so the legend drops its fog entry.
  const wholeBoardShown = fullBoardView();
  const history = historyFor(replay?.file.initialState ?? initialState, replay?.file.commands ?? commandHistory);
  const historyIndex = replay?.index ?? commandHistory.length;
  const learning = learningOpen ? history.learning(historyIndex, me) : undefined;
  const recordedContacts = !boardCovered && !wholeBoardShown && !concealed ? history.recon(historyIndex, me) : undefined;
  const contacts = recordedContacts?.ok ? recordedContacts.value : [];
  const contactsByPosition = new Map(showReconMarkers ? contacts.map(contact => [key(contact.position), contact]) : []);
  const reconPanel = !wholeBoardShown ? renderReconPanel(contacts, showReconMarkers, reconOpen) : '';
  const analysis = !boardCovered && wholeBoardShown ? history.analysis(historyIndex, 'all') : undefined;
  const analysisPanel = renderBattleAnalysis(analysis?.ok ? analysis.value : undefined, analysisMetric, analysisOpen);
  const selectedUnit = renderedGame.units.find(unit => unit.id === selected);
  if (unloadingTarget && (unloadingTarget.state !== renderedGame || unloadingTarget.transportId !== selected)) unloadingTarget = undefined;
  if (loadingConfirmation && (loadingConfirmation.state !== renderedGame || loadingConfirmation.passengerId !== selected)) loadingConfirmation = undefined;
  const cargoReady = !boardCovered && !replayMode && canAct && selectedUnit?.owner === me;
  const loadingOrders = cargoReady && selectedUnit
    ? renderMemo.get(renderedGame, `loading:${selectedUnit.id}`, () => transportLoadingOrders(renderedGame, selectedUnit)) : [];
  const loadingByTransport = new Map(loadingOrders.map(order => [order.command.transportId, order]));
  const unloadingPassenger = cargoReady && unloadingTarget?.state === renderedGame && unloadingTarget.transportId === selectedUnit?.id
    ? renderedGame.units.find(unit => unit.id === unloadingTarget?.passengerId) : undefined;
  const unloadingOrders = unloadingPassenger && selectedUnit ? transportUnloadingOrders(renderedGame, selectedUnit, unloadingPassenger) : [];
  const unloadingPositions = new Set(unloadingOrders.map(({ position }) => key(position)));
  const activeLoading = cargoReady && loadingConfirmation?.state === renderedGame ? loadingConfirmation.order : undefined;
  const loadTransport = activeLoading && renderedGame.units.find(unit => unit.id === activeLoading.command.transportId);
  const loadingOverlay = loadTransport && selectedUnit && activeLoading
    ? renderTransportLoadingConfirmation(
      renderedGame, selectedUnit, loadTransport, activeLoading.move?.destination, undefined,
      transportLoadingCompanions(renderedGame, activeLoading),
      app.querySelector<HTMLInputElement>('#transport-load-confirmation input[name="companion"]:checked')?.value,
    ) : '';
  const movable = !boardCovered && !replayMode && selectedUnit?.owner === me && ((!selectedUnit.hasMoved && !selectedUnit.hasActed) || deploymentStepAvailable(renderedGame, selectedUnit))
    ? renderMemo.get(renderedGame, `move:${me}:${selectedUnit.id}`, () => new Set(reachablePositionsForPlayer(renderedGame, selectedUnit.id, me).map(key))) : new Set<string>();
  const focusedUnit = renderedGame.units.find(unit => isDeployedUnit(unit) && key(unit.position) === key(focusedPosition));
  const previewedEnemy = selectedUnit?.owner === foe && isDeployedUnit(selectedUnit) && detectedContact(renderedGame, me, selectedUnit)
    ? selectedUnit
    : focusedUnit?.owner === foe && isDeployedUnit(focusedUnit) && visible.has(key(focusedUnit.position)) && detectedContact(renderedGame, me, focusedUnit) ? focusedUnit : undefined;
  const previewedEnemyThreat = !boardCovered && previewedEnemy ? renderMemo.get(renderedGame, `enemy:${me}:${previewedEnemy.id}`, () => enemyThreatPreview(renderedGame, previewedEnemy.id, me)) : { movement: new Set<string>(), attack: new Set<string>() };
  const knownEnemyThreats = !boardCovered && selectedUnit?.owner === me ? renderMemo.get(renderedGame, `threats:${me}:${selectedUnit.kind}:${selectedUnit.submerged}:${selectedUnit.id}`, () => visibleEnemyThreats(renderedGame, me, selectedUnit.kind, selectedUnit.submerged, selectedUnit.id)) : new Set<string>();
  // Resolved before the board is drawn so idle facilities can be marked on the
  // tiles that produce, not only counted in the panel.
  const idleFacilities = boardCovered ? [] : renderMemo.get(renderedGame, `facilities:${me}:${productionRule}`, () => idleProductionFacilities(renderedGame, me, productionRule));
  const targetFacility = (selectedFacility && idleFacilities.find(facility => key(facility.position) === key(selectedFacility!))) || (productionMenuOpen ? idleFacilities[0] : undefined);
  const ownUnitCount = renderedGame.units.filter(unit => unit.owner === me).length;
  const ownUnitLimit = usesDecisionRules(renderedGame) ? unitLimit(renderedGame.board, renderedGame.ruleVersion) : undefined;
  const atUnitLimit = ownUnitLimit !== undefined && ownUnitCount >= ownUnitLimit;
  const idleFacilityKeys = new Set(atUnitLimit ? [] : idleFacilities.map(facility => key(facility.position)));
  const ownEvacuation = evacuationObjectives(renderedGame, me);
  const exitPositions = new Set(ownEvacuation.flatMap(condition => condition.positions.map(key)));
  const evacuationDetails = !campaignRun?.attemptId ? '' : ownEvacuation.map(condition => {
    const targets = condition.unitIds.flatMap(id => initialState.units.find(unit => unit.id === id && unit.owner === me) ?? []);
    const names = targets.map(unit => unit.callsign ?? `${unitNames[unit.kind]} ${unit.id.slice(1)}`);
    const completed = getConditionProgress(renderedGame, condition, me).current;
    return `<p class="campaign-evacuation" data-user-content>${getLocale() === 'en' ? 'Targets' : '作戦対象'} · ${names.map(escapeHtml).join(' / ')} · ${getLocale() === 'en' ? 'Still required' : '残り必要数'} ${Math.max(0, condition.required - completed)}</p>`;
  }).join('');
  const missionTargets = new Set(ownEvacuation.flatMap(condition => condition.unitIds));
  const objectivePositions = new Set(renderedMap.victoryConditions.flatMap(condition => condition.type === 'hold' || condition.type === 'control' || isEvacuationCondition(condition) ? condition.positions.map(key) : []));
  const supplyTiles = !boardCovered && showSupplyRange ? supplyRange(renderedGame, me, selected) : new Set<string>();
  const detectedEnemies = renderMemo.get(renderedGame, `detected:${me}`, () => visibleEnemies(renderedGame, me));
  const detectedIds = new Set(detectedEnemies.map(u => u.id));
  const zones = selectedUnit?.owner === me ? renderMemo.get(renderedGame, `zoc:${me}:${selectedUnit.id}`, () => zocTiles(renderedGame, selectedUnit, detectedEnemies)) : new Set<string>();
  const unitsByPosition = new Map(renderedGame.units.filter(isDeployedUnit).filter(u => wholeBoardShown || u.owner === me || detectedIds.has(u.id)).map(unit => [key(unit.position), unit]));
  const cargoByTransport = new Map(renderedGame.units.filter(unit => unit.embarkedIn !== undefined).map(unit => [unit.embarkedIn!, unit]));
  const terrainArtwork = new Map<TerrainKind | number, string>();
  const crossings = bridgeAxes(renderedGame.board, renderedGame.bridges);
  const terrainLabels = new Map<string, string>();
  const boardIdentity = `${getLocale()}:${renderedGame.board.width}:${renderedGame.board.height}:${replayMode}`;
  const tileIdentity = `${getLocale()}:${me}:${wholeBoardShown}:${matchMode}:${replayMode}:${canAct}:${showReconMarkers}:${historyIndex}:${renderedMap.id}:${renderedMap.theme}`;
  const board = boardCovered ? [] : renderedGame.board.terrain.flatMap((row, y) => row.map((terrain, x) => {
    const positionKey = `${x},${y}`;
    const unit = unitsByPosition.get(positionKey);
    const hidden = !visible.has(positionKey);
    const isSelected = selected !== undefined && unit?.id === selected;
    const isReachable = movable.has(positionKey);
    const isTransport = !!unit && loadingByTransport.has(unit.id);
    const isUnloadingDestination = unloadingPositions.has(positionKey);
    const enemyMovement = previewedEnemyThreat.movement.has(positionKey);
    const enemyAttack = previewedEnemyThreat.attack.has(positionKey);
    const movementDanger = isReachable && knownEnemyThreats.has(positionKey);
    const productionReady = !hidden && idleFacilityKeys.has(positionKey);
    const isFacilityTarget = productionReady && !!targetFacility && key(targetFacility.position) === positionKey;
    const flags = [hidden, isSelected, isReachable, enemyMovement, enemyAttack, movementDanger,
      productionReady, isFacilityTarget, bridgeTargets.has(positionKey), supplyTiles.has(positionKey),
      zones.has(positionKey), focusedPosition.x === x && focusedPosition.y === y,
      !replayMode && matchMode === 'spectate' && !!spectateLastAction && key(spectateLastAction) === positionKey,
      isTransport, isUnloadingDestination]
      .reduce((mask, flag, bit) => mask | (flag ? 1 << bit : 0), 0);
    return tileMarkupCache.get(renderedGame, tileIdentity, y * renderedGame.board.width + x, flags, () => {
      const remembered = contactsByPosition.get(positionKey);
      const contact = hidden || remembered?.kind === 'submarine' && !unit ? remembered : undefined;
      const terrainName = terrainNames[terrain.kind] ?? terrain.kind;
      const isProperty = isPropertyTerrainKind(terrain.kind);
      const propertyOwner = isProperty ? terrain.owner : undefined;
      const capturePoints = observedCapturePoints(terrain, !hidden);
      const facilityDetail = translateText(terrain.kind === 'supplyDepot' ? '、周囲の地上部隊を補給（修理・収入・生産なし）' : terrain.kind === 'port' ? '、補給・艦艇を生産可能' : terrain.kind === 'airport' ? '、補給・航空ユニットを生産可能' : terrain.kind === 'factory' ? '、補給・地上ユニット生産拠点' : '');
      const terrainLabelKey = `${terrain.kind}:${propertyOwner}:${capturePoints}`;
      if (!terrainLabels.has(terrainLabelKey)) terrainLabels.set(terrainLabelKey, escapeHtml(translateGameText(isProperty ? `${terrainName}${propertyOwner ? `（${propertyOwner === me ? '自軍' : '敵軍'}）` : '（中立）'}${capturePoints !== undefined ? `、占領値 ${escapeHtml(capturePointsLabel(capturePoints))}` : ''}${facilityDetail}` : terrainName)));
      const propertyLabel = terrainLabels.get(terrainLabelKey)!;
      const cargo = unit && transportCapacity(unit.kind, renderedGame.ruleVersion, renderedGame.transportTrial) > 0 && (unit.kind !== 'carrier' || unit.owner === me || wholeBoardShown) ? cargoByTransport.get(unit.id) : undefined;
      // Fuel data stays private: only warn about the player's own units, never
      // expose an enemy's exact reserve through a visible tile.
      const fuelTurns = unit && isDeployedUnit(unit) && unit.owner === me ? fuelTurnsRemaining(unit) : undefined;
      const fuelWarning = fuelTurns !== undefined && fuelTurns <= 2
        ? `、燃料警告: ${unit!.fuel ?? unitStats[unit!.kind].fuel}、補給まで残り ${Number(fuelTurns)} 行動機会`
        : '';
      const ammoEmpty = unit && !hidden && unit.owner === me && unitStats[unit.kind].ammo > 0 && !hasUsableWeapon(renderedGame, unit, false);
      const ammoWarning = ammoEmpty ? `、${uiText.ammoEmpty}` : '';
      const rank = unit ? experienceRank(unit.experience) : 0;
      const unitLabel = escapeHtml(translateGameText(unit && !hidden ? `${sideName(asyncBattle ? 'hotseat' : matchMode, unit.owner, displayedHuman)}の${unitNames[unit.kind]}${rank ? `（${rankNames[rank]}）` : ''}、耐久 ${Number(unit.hp)}${cargo ? `、搭載 ${unitNames[cargo.kind]}` : ''}${fuelWarning}${ammoWarning}` : ''));
      const label = unit && !hidden
        ? `<span class="unit ${escapeHtml(unit.owner)} unit-${escapeHtml(unit.kind)}${unit.submerged ? ' unit-submerged' : ''}" aria-hidden="true"><span class="unit-art"></span><small>${Number(unit.hp)}</small><em>${escapeHtml(unitNames[unit.kind])}${cargo ? `・${escapeHtml(unitNames[cargo.kind])}搭載` : ''}</em><i class="unit-owner-marker">${unit.owner === me ? '自' : '敵'}</i>${cargo ? '<i class="cargo-marker">積</i>' : ''}${rank ? `<i class="rank-marker">${rankStars(rank)}</i>` : ''}${fuelWarning ? `<i class="fuel-warning">燃${fuelTurns}</i>` : ''}${ammoEmpty ? `<i class="ammo-warning">${uiText.ammo}0</i>` : ''}</span>`
        : contact ? renderReconMarker(contact) : '';
      const mask = !hidden && terrain.kind === 'road' ? roadMask(renderedGame.board, x, y, crossings) : undefined;
      const artworkKey = mask ?? terrain.kind;
      if (!hidden && !terrainArtwork.has(artworkKey)) terrainArtwork.set(artworkKey, renderTerrainArt(terrain.kind, renderedMap.theme, mask));
      const terrainArt = hidden ? '' : terrainArtwork.get(artworkKey)!;
      const facility = isPropertyDisplayed(terrain, me, !hidden)
        ? `<span class="facility facility-${escapeHtml(terrain.kind)} ${escapeHtml(propertyOwner ?? 'neutral')}" aria-hidden="true"><b>${terrain.kind === 'supplyDepot' ? '補' : terrain.kind === 'city' ? '市' : terrain.kind === 'factory' ? '工' : terrain.kind === 'airport' ? '空' : terrain.kind === 'port' ? '港' : '司'}</b><small>${propertyOwner === me ? '自軍' : propertyOwner === foe ? '敵軍' : '中立'}${capturePoints !== undefined ? ` ${escapeHtml(capturePointsLabel(capturePoints))}` : ''}</small></span>`
        : '';
      // `selected` is undefined until a unit is picked, so the unit must exist too:
      // comparing two undefined values would mark every empty tile as selected.
      const statuses = [
        exitPositions.has(positionKey) ? '脱出地点' : objectivePositions.has(positionKey) ? '作戦目標地点' : '',
        unit && !hidden && missionTargets.has(unit.id) ? `作戦対象 ${unitNames[unit.kind]}` : '',
        unit?.submerged && !hidden ? (getLocale() === 'en' ? 'Submerged contact' : '潜航中（探知済み）') : '',
        isSelected ? '選択中' : '',
        isReachable ? '移動可能' : '',
        enemyMovement ? '選択中の敵ユニットの移動範囲' : '',
        enemyAttack ? '選択中の敵ユニットの攻撃危険域' : '',
        movementDanger ? '敵の攻撃危険域' : '',
        isTransport ? (getLocale() === 'en' ? 'Board transport' : '搭載先') : '',
        isUnloadingDestination ? (getLocale() === 'en' ? 'Deploy here' : '展開先') : '',
        isFacilityTarget ? '生産先に選択中' : productionReady ? '生産可能' : '',
        contact ? reconContactLabel(contact) : '',
        hidden ? '未索敵' : '',
      ].filter(Boolean).map(translateText);
      const stateMarker = `${exitPositions.has(positionKey) ? '<span class="objective-marker evacuation-exit" aria-hidden="true">脱</span>' : objectivePositions.has(positionKey) ? '<span class="objective-marker" aria-hidden="true">目</span>' : ''}${unit && !hidden && missionTargets.has(unit.id) ? '<span class="mission-unit-marker" aria-hidden="true">任</span>' : ''}${isSelected ? '<span class="tile-state-marker selected-marker" aria-hidden="true">選</span>' : ''}${isReachable ? '<span class="tile-state-marker reachable-marker" aria-hidden="true">移</span>' : ''}${productionReady ? '<span class="tile-state-marker facility-ready-marker" aria-hidden="true">産</span>' : ''}${enemyMovement ? '<span class="tile-state-marker enemy-move-marker" aria-hidden="true">敵移</span>' : ''}${(enemyAttack || movementDanger) ? '<span class="tile-state-marker danger-marker" aria-hidden="true">危</span>' : ''}`;
      return `<button data-ui-copy ${!canAct ? 'disabled' : ''} class="tile ${!replayMode && matchMode === 'spectate' && spectateLastAction && key(spectateLastAction) === positionKey ? 'spectate-current' : ''} ${escapeHtml(terrain.kind)} ${bridgeTargets.has(positionKey) ? 'bridge-target' : ''} ${supplyTiles.has(positionKey) ? 'supply-coverage' : ''} ${isSelected ? 'selected' : ''} ${isReachable ? 'reachable' : ''} ${enemyMovement ? 'enemy-move-zone' : ''} ${enemyAttack ? 'enemy-attack-zone' : ''} ${movementDanger ? 'movement-danger' : ''} ${isTransport ? 'embark-target' : ''} ${isUnloadingDestination ? 'cargo-board-target' : ''} ${isFacilityTarget ? 'facility-target' : ''} ${hidden ? 'fog' : ''}" data-x="${x}" data-y="${y}" data-zoc="${zones.has(positionKey)}" data-terrain="${escapeHtml(terrain.kind)}" tabindex="${focusedPosition.x === x && focusedPosition.y === y ? '0' : '-1'}" title="${propertyLabel}${unitLabel ? ` — ${unitLabel}` : ''}${statuses.length ? ` — ${escapeHtml(statuses.join('、'))}` : ''}" aria-label="${propertyLabel}${hasBridge(renderedGame, { x, y }) ? '、仮設橋（位置は公開）' : ''}${bridgeTargets.has(positionKey) ? '、架橋可能' : ''}${unitLabel ? `、${unitLabel}` : ''}${supplyTiles.has(positionKey) ? '、自軍補給範囲' : ''}${!hidden && renderedGame.fortifications?.some(site => key(site.position) === positionKey) ? '、防御陣地' : ''}${statuses.length ? `、${escapeHtml(statuses.join('、'))}` : ''}">${terrainArt}${bridgeMarker(renderedGame, { x, y })}${stateMarker}${fortificationAt(renderedGame, { x, y }, visible)}${facility}${label}</button>`;
    }, history);
  }));
  const production = producibleUnits.filter(kind => (kind !== 'submarine' || tacticalEnabled(renderedGame, 'submarines')) && isUnitKindAvailable(kind, renderedGame.ruleVersion) && (!productionMenuOpen || !targetFacility || targetFacility.kinds.includes(kind))).map(kind => {
    // A chosen facility restricts the roster to what it can build; otherwise any
    // idle facility of the right type may take the order.
    const facility = targetFacility ?? idleFacilities.find(candidate => candidate.kinds.includes(kind));
    const buildable = facility !== undefined && facility.kinds.includes(kind);
    const cost = unitCost(kind, renderedGame.ruleVersion);
    const affordable = renderedGame.players[me].gold >= cost;
    const missing = Math.max(0, cost - renderedGame.players[me].gold);
    const productionTerrain = (['port', 'airport', 'factory'] as const).find(terrain => productionKindsForRule(productionRule, renderedGame.ruleVersion)[terrain]?.includes(kind));
    const facilityName = terrainNames[facility?.kind ?? productionTerrain ?? 'factory'];
    const where = buildable ? `${facilityName} (${Number(facility.position.x) + 1}, ${Number(facility.position.y) + 1})` : facilityName;
    const availability = atUnitLimit ? '部隊数が上限です' : !buildable ? '生産可能な空き施設がありません' : !affordable ? `資金不足（あと ${Number(missing)}G）` : '生産可能';
    return `<button data-ui-copy class="produce produce-${kind}" data-kind="${kind}" ${!canAct || atUnitLimit || !buildable || !affordable ? 'disabled' : ''} title="${escapeHtml(where)}で${escapeHtml(unitNames[kind])}を生産 (${Number(cost)}G) — ${unitWeaponName(kind, renderedGame)}・${uiText.ammoCapacity} ${weaponsForUnit(kind, renderedGame).map(weapon => weapon.ammo).join(' / ')} — ${availability}" aria-label="${escapeHtml(where)}で${escapeHtml(unitNames[kind])}を${Number(cost)}ゴールドで生産、${availability}"><span aria-hidden="true">${escapeHtml(unitTokens[kind])}</span>${escapeHtml(unitNames[kind])} <em>${Number(cost)}G</em>${!affordable ? ` <small>資金不足（あと ${Number(missing)}G）</small>` : ''}</button>`;
  }).join('');
  const productionLauncher = `<button id="open-production" class="save-action production-launcher" ${!canAct || !idleFacilities.length ? 'disabled' : ''}>ユニット生産 <span>${idleFacilities.length}施設</span></button>`;
  const productionSummary = `<p data-ui-copy class="production-summary">空き生産施設 <strong>${idleFacilities.length}</strong> / ${countProductionFacilities(renderedGame, me, productionRule)}${ownUnitLimit !== undefined ? `・部隊数 <strong data-unit-count="${ownUnitCount}" data-unit-limit="${ownUnitLimit}">${ownUnitCount}</strong> / ${ownUnitLimit}` : ''}</p>`;
  const productionTargetLine = targetFacility
    ? `<p class="production-target">生産先 <strong>${escapeHtml(terrainNames[targetFacility.kind])} (${Number(targetFacility.position.x) + 1}, ${Number(targetFacility.position.y) + 1})</strong><button id="clear-production-facility" class="save-action">自動選択</button></p>`
    : '<p class="production-target">生産先 <strong>自動選択</strong>（盤面の「産」マスを選ぶと指定できます）</p>';
  const productionOverlay = productionMenuOpen && canAct ? renderProductionMenu({
    facilities: idleFacilities, target: targetFacility?.position, funds: renderedGame.players[me].gold,
    summary: productionSummary, units: production, notice: productionNotice,
  }) : '';
  const activeLabel = sideName(asyncBattle ? 'hotseat' : matchMode, renderedGame.activePlayer, displayedHuman);
  const selectedTerrain = selectedUnit && isDeployedUnit(selectedUnit) ? renderedGame.board.terrain[selectedUnit.position.y]?.[selectedUnit.position.x] : undefined;
  const canCapture = selectedUnit?.owner === renderedGame.activePlayer && isDeployedUnit(selectedUnit)
    && !selectedUnit.hasActed && unitStats[selectedUnit.kind].capturePower > 0 && selectedTerrain
    && isPropertyTerrainKind(selectedTerrain.kind) && selectedTerrain.owner !== renderedGame.activePlayer;
  const captureAction = !replayMode && canCapture ? `<section class="capture-card"><p class="card-kicker">PROPERTY ACTION</p><strong>${escapeHtml(terrainNames[selectedTerrain!.kind])}を占領</strong><span>${selectedTerrain!.owner === foe ? '敵軍' : '中立'}拠点・占領値 ${escapeHtml(String(selectedTerrain!.capturePoints ?? '—'))}</span><button class="capture" id="capture" aria-label="この拠点を占領する">占領する</button></section>` : '';
  const canWait = !replayMode && selectedUnit?.owner === renderedGame.activePlayer && isDeployedUnit(selectedUnit) && !selectedUnit.hasActed;
  const waitAction = canWait ? `<section class="capture-card"><p class="card-kicker">UNIT ACTION</p><strong>${escapeHtml(unitNames[selectedUnit!.kind])}の行動</strong><span>移動・攻撃・占領を行わず、この部隊の行動を終了します。</span><button id="wait" aria-label="選択中のユニットの行動を終了する">行動を終了</button></section>` : '';
  const mergeTargets = !replayMode && selectedUnit?.owner === renderedGame.activePlayer && isDeployedUnit(selectedUnit) && !selectedUnit.hasActed && !isEvacuationTarget(renderedGame, selectedUnit.id, selectedUnit.owner)
    ? renderedGame.units.filter(unit => isDeployedUnit(unit) && unit.owner === selectedUnit.owner && unit.kind === selectedUnit.kind
      && isMergeableUnit(unit.kind) && !unit.hasActed && adjacent(selectedUnit.position, unit.position))
    : [];
  const mergeAction = mergeTargets.length > 0
    ? `<section class="capture-card merge-card"><p class="card-kicker">UNIT ACTION</p><strong>${escapeHtml(unitNames[selectedUnit!.kind])}を合流</strong><span>隣接する同種部隊を1部隊にまとめます。耐久・補給値を合算し、選択中の部隊が行動済みになります。</span>${mergeTargets.map(unit => `<button class="merge" data-target-id="${escapeHtml(unit.id)}">${escapeHtml(unitNames[unit.kind])}（${Number(unit.position!.x) + 1}, ${Number(unit.position!.y) + 1}）と合流</button>`).join('')}</section>`
    : '';
  const selectedUnitActions = renderUnitActionCluster([captureAction, waitAction, mergeAction]);
  const transportAction = loadingOrders.length ? `<section class="cargo-entry-buttons">${loadingOrders.map(order => {
    const transport = renderedGame.units.find(unit => unit.id === order.command.transportId)!;
    const name = unitNames[transport.kind];
    const label = getLocale() === 'en' ? `${order.move ? 'Move and load' : 'Load'} onto ${name}`
      : `${name}に${order.move ? '移動して搭載' : '搭載'}`;
    return `<button type="button" class="save-action embark" data-transport-id="${escapeHtml(transport.id)}">${escapeHtml(label)}</button>`;
  }).join('')}</section>` : '';
  const seaAirCargo = !boardCovered && selectedUnit?.owner === me ? renderSeaAirCargo(renderedGame, selectedUnit, canAct && !replayMode, undefined, 'classic', true) : '';
  const cancelUnloading = unloadingPassenger && unloadingOrders.length
    ? `<button id="cancel-cargo-unload" type="button" class="save-action">${getLocale() === 'en' ? 'Cancel deployment' : '展開を取り消す'}</button>` : '';
  const evacuationAction = !replayMode && selectedUnit?.owner === me && isEvacuationTarget(renderedGame, selectedUnit.id, me)
    ? `<section class="transport-card evacuation-card"><p class="card-kicker">撤退操作</p><strong>作戦対象 ${escapeHtml(unitNames[selectedUnit.kind])}</strong><p>脱出地点「脱」へ移動し、未行動の状態で撤退してください。搭載部隊は先に降車させます。</p><button id="evacuate-unit" class="end-turn" ${canAct && canEvacuateUnit(renderedGame, selectedUnit.id) ? '' : 'disabled'}>脱出地点から撤退</button></section>` : '';
  const indirectFireBlocked = !replayMode && selectedUnit?.owner === renderedGame.activePlayer
    && unitStats[selectedUnit.kind].indirect && selectedUnit.hasMoved && !selectedUnit.hasActed
    && !hasUsableWeapon(renderedGame, selectedUnit);
  const attacks = !replayMode && selectedUnit?.owner === me
    ? renderMemo.get(renderedGame, `action-attacks:${selectedUnit.id}`, () => classicUnitAttacks(renderedGame, selectedUnit)) : [];
  const weapon = selectedWeaponSlot();
  const forecasts = attacks.flatMap(({ enemy, forecasts }) => {
    const prediction = weapon === undefined ? forecasts[0] : forecasts.find(forecast => forecast.attackWeapon === weapon);
    return prediction ? [{ enemy, prediction }] : [];
  });
  const forecastCard = forecasts.length > 0 || indirectFireBlocked ? `<section class="forecast-card"><p class="card-kicker">戦闘予測</p>${tacticalEnabled(renderedGame, 'simultaneous') ? `<p>${getLocale() === 'en' ? 'Adjacent direct fire: simultaneous damage' : '隣接直接射撃は同時損害'}</p>` : ''}${forecasts.map(({ enemy, prediction }) => {
    const { outgoing, incoming, possibleCounter, attackWeapon } = prediction;
    return `<div class="forecast-row"><span>${escapeHtml(unitNames[enemy.kind])}（耐久 ${Number(enemy.hp)}）<small>${weaponNames[weaponsForUnit(selectedUnit!.kind, renderedGame)[attackWeapon]!.kind]}</small></span><span class="forecast-damage">与 ${Number(outgoing.min)}〜${Number(outgoing.max)}</span><span class="forecast-counter">被 ${possibleCounter ? `${Number(incoming.min)}〜${Number(incoming.max)}` : 'なし'}</span></div>`;
  }).join('')}${indirectFireBlocked ? '<p class="forecast-note">間接砲は移動したターンに射撃できません。</p>' : ''}</section>` : '';
  const summaryResult = !replayMode && (renderedGame.winner || renderedGame.draw) ? resultCache.summarize(renderedGame, initialState, commandHistory, renderedMap.id, difficulty) : undefined;
  const summary = summaryResult?.ok ? summaryResult.value : undefined;
  const campaignResult = campaignRun && campaignOutcome
    ? `<section class="campaign-result"><span class="campaign-grade grade-${escapeHtml(campaignOutcome.result.grade.toLowerCase())}">${escapeHtml(campaignOutcome.result.grade)}</span><div><strong>作戦評価</strong><p>${Number(campaignOutcome.result.score)}点・残存 ${Number(campaignOutcome.result.survivingUnits)}部隊・損失 ${Number(campaignOutcome.result.losses)}部隊</p>${campaignOutcome.persisted ? `<p>経験を記録：${Number(campaignOutcome.veteranCount)}部隊${campaignOutcome.nextScenarioId ? '・次作戦の同種部隊へ継承' : '・全作戦完了'}</p>` : `<p class="campaign-save-error">${escapeHtml(campaignNotice)}</p>`}</div></section>`
    : '';
  const campaignResultActions = research
    ? `<button id="restart" class="save-action">${getLocale() === 'en' ? 'Retry from branch point' : '分岐点からやり直す'}</button><button id="result-title-menu" class="save-action">${getLocale() === 'en' ? 'Title' : 'タイトルへ'}</button>`
    : campaignRun
    ? `${campaignRun.attemptId ? `<button id="campaign-retry" class="save-action">${getLocale() === 'en' ? 'Retry same conditions' : '同条件で再挑戦'}</button>` : ''}<button id="campaign-back" class="save-action">${getLocale() === 'en' ? 'Chapter list' : '章一覧へ'}</button>${campaignOutcome?.nextScenarioId ? `<button id="campaign-next" class="end-turn">${getLocale() === 'en' ? 'Next operation' : '次の作戦'}</button>` : ''}`
    : `<button id="restart" class="save-action">${getLocale() === 'en' ? 'Rematch same conditions' : '同条件で再戦'}</button><button id="result-title-menu" class="save-action">タイトルへ</button>`;
  const gameOverOverlay = renderGameOverOverlay({
    visible: !activeTacticalScene && !screens.campaignMenuOpen && !screens.titleOpen && !replayMode && (renderedGame.winner !== undefined || renderedGame.draw === true),
    winner: renderedGame.draw ? 'draw' : renderedGame.winner,
    summary,
    summaryError: summaryResult && !summaryResult.ok ? summaryResult.error : undefined,
    mapName: scenarioDisplayName(renderedMap),
    difficultyName: matchDifficultyName(),
    research: research !== undefined,
    campaignResult: (research ? renderResearchStatus(research, true) : '') + campaignResult + (operationOutcome ? renderOperationChallenges(renderedMap.id, operationOutcome) + `<p role="status">${escapeHtml(operationNotice)}</p>` : '') + (dailyOutcome && !campaignRun ? renderDailyResult({ ...dailyOutcome, copyNotice: dailyCopyNotice, goal: dailyOutcome.record && dailyGoalSummary(localStorage, dailyOutcome.record) }) : ''),
    campaignActions: campaignResultActions,
    reasonLabel: victoryReason(renderedGame, renderedMap) === 'objectiveLost' ? '必要な作戦対象を失いました。' : victoryReason(renderedGame, renderedMap) === 'decision' ? uiText.decisionVictory : victoryReason(renderedGame, renderedMap) === 'control' ? '拠点支配得点で勝利しました。' : undefined,
    sideNames: matchMode === 'cpu' && humanPlayer === 'red' ? undefined : { red: sideName(matchMode, 'red', humanPlayer), blue: sideName(matchMode, 'blue', humanPlayer) },
  });
  const commander = renderedGame.activePlayer === 'red'
    ? { image: './assets/commander-red.webp', alt: '赤軍司令官の肖像', title: 'RED COMMAND', label: matchMode === 'cpu' ? (me === 'red' ? '前線司令部' : '敵軍司令部') : '赤軍司令部' }
    : { image: './assets/commander-blue.webp', alt: '青軍司令官の肖像', title: 'BLUE COMMAND', label: matchMode === 'cpu' ? (me === 'blue' ? '前線司令部' : '敵軍司令部') : '青軍司令部' };
  const mapTheme = `theme-${renderedMap.theme}`;
  const tileInspectorPanel = renderTileInspector(renderedGame, productionRule);
  const unitBriefPanel = renderUnitBrief(renderedGame, me, visible, selected, focusedPosition, selectedWeaponSlot(), canCommand(), fullBoardView());
  const turnStatus = !renderedGame.winner && !renderedGame.draw
    ? renderTurnProgress(
      `${replayMode ? (replay?.playing ? (getLocale() === 'en' ? 'Replaying' : 'リプレイ再生中') : (getLocale() === 'en' ? 'Replay paused' : 'リプレイ停止中'))
        : matchMode === 'spectate' ? (spectatePaused ? uiText.spectatePaused : (getLocale() === 'en' ? 'Spectating' : '観戦中'))
        : matchMode === 'hotseat' ? sideName(matchMode, renderedGame.activePlayer, displayedHuman)
        : renderedGame.activePlayer !== humanPlayer ? cpuInProgress ? uiText.enemyTurnTitle : uiText.enemyTurnPausedTitle : uiText.playerTurnTitle} · ${Number(renderedGame.turn)}`,
      { tone: cpuInProgress ? 'enemy' : 'player',
        hint: localStorage.conflicted ? uiText.turnStopped : replayMode || matchMode !== 'cpu' ? undefined : cpuInProgress ? uiText.enemyTurnHint : uiText.playerTurnHint,
      }) : '';
  // The current numbered turn is still playable; timeout is normalized to a
  // survive condition that resolves only after this count reaches zero.
  const renderedTiming = scenarioTiming(renderedMap, renderedGame);
  // Property ownership is public; unit value is not shown because it would reveal hidden units.
  const renderedDecisionRound = renderedTiming.decision;
  const decisionPanel = renderedDecisionRound === undefined ? '' : `<div class="objective-group decision"><h3>判定</h3><ul><li><span>${escapeHtml(uiText.decisionRule(renderedDecisionRound))}</span><strong>${getLocale() === 'en' ? 'Properties' : '拠点'} ${Number(decisionStanding(renderedGame, me).properties)} ${getLocale() === 'en' ? 'vs' : '対'} ${Number(decisionStanding(renderedGame, foe).properties)}・${escapeHtml(timingProgress(renderedTiming, renderedGame.turn))}</strong></li></ul></div>`;
  const objectivePanel = `<section class="objective-card" aria-labelledby="objective-title"><div class="objective-heading"><div><p class="card-kicker">MISSION</p><h2 id="objective-title">作戦目標</h2></div><span class="turn-limit">${escapeHtml(timingProgress(renderedTiming, renderedGame.turn))}</span></div><p class="mission-timing">${escapeHtml(timingSummary(renderedTiming))}</p><div class="objective-group victory"><h3>勝利条件</h3><ul>${me === 'red' ? objectiveList(renderedMap.victoryConditions, renderedGame, 'red', me) : objectiveList(renderedMap.defeatConditions, renderedGame, 'blue', me)}</ul></div><div class="objective-group defeat"><h3>敗北条件</h3><ul>${me === 'red' ? objectiveList(renderedMap.defeatConditions, renderedGame, 'blue', me) : objectiveList(renderedMap.victoryConditions, renderedGame, 'red', me)}</ul></div>${decisionPanel}${evacuationDetails}${campaignRun ? `<details class="campaign-orders"><summary>作戦指令・補給方針</summary><p data-user-content>${escapeHtml(scenarioDisplayBriefing(renderedMap))}</p></details>` : ''}</section>`;
  const unactedUnits = !replayMode && canAct ? unactedOwnUnits(renderedGame, me) : [];
  const unitQueuePanel = !replayMode ? `<section class="unit-queue-card" aria-labelledby="unit-queue-title"><div><p class="card-kicker">UNIT STATUS</p><h2 id="unit-queue-title">未行動部隊 <strong>${unactedUnits.length}</strong></h2></div>${unactedUnits.length ? `<ol>${unactedUnits.map(unit => `<li><button class="unit-queue-item" data-unit-id="${escapeHtml(unit.id)}" aria-label="${escapeHtml(unitNames[unit.kind])}、耐久 ${Number(unit.hp)}、マス ${Number(unit.position.x) + 1}、${Number(unit.position.y) + 1} を選択"><span class="${escapeHtml(unit.owner)}" aria-hidden="true">${escapeHtml(unitTokens[unit.kind])}</span>${escapeHtml(unitNames[unit.kind])} <em>${Number(unit.hp)}</em></button></li>`).join('')}</ol><button id="next-unit" class="save-action" ${canAct ? '' : 'disabled'}>次の未行動部隊 <kbd>N</kbd></button>` : '<p class="unit-queue-empty">未行動の自軍ユニットはありません。</p>'}</section>` : '';
  // Phones put the command panel a long scroll below the board, so the actions a
  // turn actually needs stay reachable in a bar fixed to the bottom of the screen.
  const mobileActionBar = !replayMode && !compactSpectating
    ? renderMatchActionBar([
      { id: 'mobile-next-unit', label: '未行動', icon: '▶', enabled: canAct && unactedUnits.length > 0, count: unactedUnits.length },
      { id: 'mobile-wait', label: '行動終了', icon: '✓', enabled: canWait },
      { id: 'mobile-capture', label: '占領', icon: '⚑', enabled: canCapture },
      { id: 'mobile-production', label: '生産', icon: '＋', enabled: canAct && idleFacilities.length > 0 },
      { id: 'mobile-panel', label: '作戦情報', icon: '☰' },
      { id: 'mobile-end', label: 'ターン終了', icon: '→', enabled: canAct, primary: true },
    ]) : '';
  const turnSetting = !replayMode ? `<section class="turn-setting"><label><input id="confirm-end-turn" type="checkbox" ${confirmEndTurnWithUnacted ? 'checked' : ''}> 未行動部隊がいる時にターン終了を確認する</label></section>` : '';
  const saveSlotManager = !asyncBattle && !replayMode && !research && !screens.titleOpen ? renderSaveSlotManager(listSaveSlots(localStorage), getStorageUsage(localStorage), true, matchMode === 'spectate') : '';
  const cpuActivityPanel = !asyncBattle && !replayMode && matchMode === 'cpu' ? `<section class="intel-card" aria-labelledby="cpu-activity-title"><p class="card-kicker">ENEMY ACTIVITY</p><h2 id="cpu-activity-title">直前のCPU行動</h2>${cpuActivity.length ? `<ol>${cpuActivity.map(entry => `<li>${escapeHtml(translateGameText(entry))}</li>`).join('')}</ol>` : '<p>視認できる敵行動はありません。</p>'}</section>` : '';
  const english = getLocale() === 'en';
  const campaignCards = screens.campaignMenuOpen ? northCorridorStages.map((stage, index) => {
    const map = northCorridorScenarioById(stage.scenarioId)!;
    const unlocked = isCampaignScenarioUnlocked(campaignProgress, stage.scenarioId);
    const grade = campaignProgress.bestGrades[stage.scenarioId];
    const deployment = campaignDeployment(campaignProgress, stage.scenarioId);
    return `<article class="campaign-stage ${unlocked ? '' : 'locked'}"><div class="campaign-stage-number">${index + 1}</div><div>
      <p class="card-kicker">${grade ? (english ? 'CLEARED' : 'クリア済み') : unlocked ? (english ? 'OPEN' : '解放済み') : (english ? 'LOCKED' : '未解放')}</p>
      <h3>${escapeHtml(scenarioDisplayName(map))}</h3><p>${escapeHtml(scenarioDisplayBriefing(map))}</p>
      <span class="campaign-timing">${escapeHtml(campaignTimingSummary(stage.recommendedTurns, { deadline: map.turnLimit }))}</span>
      ${renderCampaignRoster(stage.scenarioId, campaignProgress.veteransByScenario?.[stage.scenarioId] ?? [])}
      ${unlocked ? `<p class="campaign-deployment">${english ? 'Support' : '出撃支援'} +${deployment.support}G · ${english ? 'Veteran candidates' : '引継候補'} ${deployment.veterans.length}</p>` : ''}</div>
      ${grade ? `<strong class="campaign-grade grade-${grade.toLowerCase()}">${grade}</strong>` : ''}
      <button class="save-action campaign-start" data-campaign-id="${stage.scenarioId}" ${unlocked ? '' : 'disabled'}>${grade ? (english ? 'Deploy again' : '再出撃') : (english ? 'Prepare operation' : '作戦準備')}</button>
      ${stage.scenarioId === northCorridorSeaAirScenario.id ? `<button class="save-action" data-campaign-id="${stage.scenarioId}" data-campaign-sea-air ${unlocked ? '' : 'disabled'}>${english ? 'Sea and air deployment' : '海空編成で準備'}</button>` : ''}</article>`;
  }).join('') : '';
  const legacy = screens.campaignMenuOpen && legacyCampaign.ok && localStorage.getItem(CAMPAIGN_STORAGE_KEY) ? legacyCampaign.value : undefined;
  const archive = legacy ? `<details class="campaign-orders"><summary>${english ? 'Border Campaign archive' : '旧「国境戦役」の記録'}</summary><ul>${campaignStages.map(({ scenarioId }) => {
    const stage = campaignOperations[scenarioId]!;
    const roster = (legacy.veteransByScenario?.[scenarioId] ?? []).flatMap(unit => unit.callsign ? [unit.callsign] : []);
    const grade = legacy.bestGrades[scenarioId] ?? (legacy.unlockedScenarioIds.includes(scenarioId) ? (english ? 'Open' : '解放済み') : (english ? 'Locked' : '未解放'));
    return `<li>${escapeHtml(translateGameText(stage.title))} · ${escapeHtml(grade)}${roster.length ? ` · ${escapeHtml(roster.join('、'))}` : ''}</li>`;
  }).join('')}</ul></details>` : '';
  const campaignOverlay = renderCampaignOverlay(screens.campaignMenuOpen, northCorridorStages.length, campaignNotice, campaignCards, archive);
  const editorSection = (id: string) => app.querySelector<HTMLDetailsElement>(id)?.open ?? !window.matchMedia?.('(max-width: 760px), (max-height: 500px)').matches;
  const editorOverlay = !screens.editorOpen ? '' : !renderEditorView
    ? `<div class="editor-overlay" role="dialog" aria-modal="true" aria-labelledby="editor-loading"><section class="editor-screen"><p id="editor-loading" role="status">${escapeHtml(editorNotice)}</p><button id="editor-close" class="save-action">${getLocale() === 'en' ? 'Close' : '閉じる'}</button></section></div>`
    : renderEditorView(editor, editorNotice, paintMode, editorHistory, {
    settings: editorSection('#editor-settings'), json: editorSection('#editor-json-options'),
  });
  const boardZoomControls = `<div class="board-zoom-controls" aria-label="盤面の拡大率"><button id="board-zoom-out" class="save-action" aria-label="盤面を縮小" title="盤面を縮小" ${boardZoomIndex === 0 ? 'disabled' : ''}>−</button><span aria-live="polite">${boardZoomPercent(boardZoomIndex)}%</span><button id="board-zoom-in" class="save-action" aria-label="盤面を拡大" title="盤面を拡大" ${boardZoomIndex === BOARD_ZOOM_LEVELS.length - 1 ? 'disabled' : ''}>＋</button></div>`;
  const boardUnitActions = matchMode === 'spectate' || replayMode ? '' : `<button type="button" id="open-unit-actions" class="save-action" aria-haspopup="dialog" ${canAct && canWait ? '' : 'disabled'}>${getLocale() === 'en' ? 'Actions' : '行動'}</button>`;
  const cameraExpanded = app.querySelector<HTMLDetailsElement>('#spectate-camera')?.open ?? !compactSpectating;
  // Spectating starts from the briefing and has nothing to pause once decided;
  // modal screens hide it so it is not reachable behind them.
  const spectateControl = !replayMode && matchMode === 'spectate' && !screens.briefingOpen && !screens.campaignMenuOpen && !screens.editorOpen && !renderedGame.winner && !renderedGame.draw
    ? `<button id="spectate-toggle" class="save-action" aria-pressed="${spectatePaused}">${spectatePaused ? uiText.spectateResume : uiText.spectatePause}</button>`
    : '';
  // Spectating sets each side's CPU; replays record a single difficulty.
  // A spectated replay shows both sides' recorded difficulties, read-only.
  const renderedRedDifficulty = replay ? replay.file.redDifficulty : matchMode === 'spectate' ? redDifficulty : undefined;
  const spectateDifficulties = renderedRedDifficulty !== undefined;
  const difficultyOptions = (current: CpuDifficulty) => cpuDifficulties
    .map(level => `<option value="${level}" ${level === current ? 'selected' : ''}>${difficultyNames[level]}</option>`).join('');
  // Viewing only, so it stays usable while the CPUs play.
  const wholeBoardControl = !replayMode && matchMode === 'spectate' && !screens.briefingOpen && !screens.campaignMenuOpen && !screens.editorOpen
    ? `<button id="spectate-whole-board" class="save-action" aria-pressed="${spectateWholeBoard}">${uiText.spectateWholeBoard}</button>`
    : '';
  const spectatorCamera = spectating && !screens.briefingOpen && !screens.titleOpen && !screens.campaignMenuOpen && !screens.editorOpen
    ? renderSpectatorCamera(renderedGame, visible, spectateFollow, spectateLocatedUnitId, wholeBoardShown) : '';
  const deadline = escapeHtml(timingProgress(renderedTiming, renderedGame.turn));
  const spectateCameraControls = compactSpectating && spectatorCamera
    ? `<details id="spectate-camera" ${cameraExpanded ? 'open' : ''}><summary>${uiText.spectateCamera}</summary>${deadline ? `<p class="spectate-deadline">${deadline}</p>` : ''}${wholeBoardControl}${spectatorCamera}</details>`
    : spectatorCamera;
  // The share-link confirmation is a dialog of its own, so the title steps aside while it shows.
  const shareDialogOpen = shareDialogVisible({
    hasPending: titleState.pendingShare !== undefined, titleOpen: screens.titleOpen, replayMode,
    campaignMenuOpen: screens.campaignMenuOpen, editorOpen: screens.editorOpen, briefingOpen: screens.briefingOpen,
    gameOverVisible: gameOverOverlay !== '', handoffConcealed: concealed, productionMenuOpen: productionOverlay !== '',
    tacticalSceneActive: activeTacticalScene !== undefined, cpuInProgress,
  });
  if (shareDialogOpen && titleState.shareReturnFocus === undefined) titleState.shareReturnFocus = focusSelector?.startsWith('#title-') || focusSelector?.startsWith('.title-map-card') ? focusSelector : '';
  const shareDialog = shareDialogOpen && titleState.pendingShare
    ? renderShareLinkDialog({ share: titleState.pendingShare.share, name: scenarioDisplayName(titleState.pendingShare.scenario), status: translateText(titleState.pendingShare.status) })
    : '';
  titlePreviews.reset();
  const titleOverlay = buildTitleOverlay({
    state: titleState, tacticalPreset,
    titleOpen: screens.titleOpen && !shareDialogOpen, replayMode, campaignMenuOpen: screens.campaignMenuOpen, editorOpen: screens.editorOpen,
    scenarios: () => availableScenarios().map(map => tacticalPreset && !isDailyScenarioId(map.id) && map.id !== 'training' ? tacticalScenario(map) : map),
    selectedMapId: selectedMap.id,
    canResumeMultiplayer: fourArmyScreen?.canReturnFromTitle ?? false,
    multiplayerPreview: (map, count) => titlePreviews.placeholder(multiplayerCardId(map), () => drawMultiplayerPreview(map, count)),
    multiplayerCards: () => multiplayerOnlyMaps.map(map => ({
      id: multiplayerCardId(map), name: multiplayerName(map), ...multiplayerSize(map),
      category: 'battle', formats: [multiplayerCatalogFormat(map, count => titlePreviews.placeholder(multiplayerCardId(map), () => drawMultiplayerPreview(map, count)))], clear: 'untracked',
      theme: coastalFourSource(map) ? (getLocale() === 'en' ? 'Coastal' : '沿岸') : (getLocale() === 'en' ? 'Temperate' : '温帯'), startingGold: isFixedFourArmySource(map) ? startingSiteResources(map, 0).gold : map === 'strait' ? 6000 : 10000,
      ...(isFixedFourArmySource(map) ? { startingGoldLabel: getLocale() === 'en' ? 'Starting funds vary by site' : '初期資金は地点別' } : {}),
      timing: map === 'wide' ? (getLocale() === 'en' ? 'No round limit' : '期限なし') : (getLocale() === 'en' ? 'Short or unlimited' : '短期戦／期限なし'),
      victory: map === 'canal-crossroads' ? (getLocale() === 'en' ? 'Hold the crossing for four rounds' : '要衝都市4ラウンド保持') : map === 'encirclement' ? (getLocale() === 'en' ? 'Fixed 1 vs 3 · last team standing wins' : '固定1対3・最後の生存チームが勝利') : map === 'crown' || map === 'four-homelands' ? (getLocale() === 'en' ? 'Last army standing' : '最後の生存軍が勝利') : fixedTeamFormat(map) ?? (getLocale() === 'en' ? 'Last army or team standing' : '最後の生存軍・チームが勝利'),
      custom: false, selected: false, preview: '',
    })),
    mapPreview: map => titlePreviews.placeholder(map.id, () => mapPreviews.get(map) ?? (() => {
      const preview = renderMapPreview(map.board, map.initialUnits, map.theme, true);
      mapPreviews.set(map, preview);
      return preview;
    })()),
    operationCatalog, operationNotice,
    dailyCatalog, dailyNotice, dailyClock,
    savePicker: () => `<section aria-labelledby="title-saves-heading"><h2 id="title-saves-heading" tabindex="-1">${getLocale() === 'en' ? 'Saved matches' : '保存した対局'}</h2>` + renderPendingRecord() + (localStorage.conflicted ? `<p role="alert">${getLocale() === 'en' ? 'Another tab changed the data. Export your match before reloading.' : '別タブで変更されました。現在の対局を書き出してから再読み込みしてください。'}<button id="storage-session-export">${getLocale() === 'en' ? 'Export current match' : '現在の対局を書き出す'}</button><button id="storage-reload">${getLocale() === 'en' ? 'Reload' : '再読み込み'}</button></p>` : '') + renderSaveSlotManager(listSaveSlots(localStorage), getStorageUsage(localStorage), false, matchMode === 'spectate') + renderMultiplayerSaves() + renderResearchSaves(localStorage) + '</section>',
    cpuSpeed: titlePresentation.speed,
    boardZoom: { index: titlePresentation.zoom === 'auto' ? boardZoomIndex : titlePresentation.zoom, automatic: titlePresentation.zoom === 'auto' },
    musicSettings: musicPreferences.current, multiplayerPreferences, battleScenesEnabled: battleSceneSettings.twoArmy, actionScenesEnabled: actionSceneSettings.twoArmy,
    canContinue: hasSave() || screens.titleOpen && hasOtherMatchSaves(),
    storagePersistent: localStorage.persistent,
    hasStoredSave,
  });
  const deployment = screens.briefingOpen ? plannedDeployment() : undefined;
  const briefingVariant = !campaignRun && !fixedMatchLocked() ? multiplayerVariant(renderedMap.id) : undefined;
  const showBriefing = !screens.campaignMenuOpen && !screens.titleOpen && !replayMode && screens.briefingOpen;
  const briefingContent = app.querySelector<HTMLElement>('.briefing-content');
  const briefingScroll = briefingContent?.scrollTop ?? 0;
  const briefingSide = matchMode === 'cpu' ? humanPlayer : 'red';
  const briefingFoe = otherPlayer(briefingSide);
  const briefingMap = deployment?.ok ? deployment.value : renderedMap;
  const opening = showBriefing ? createOperationOpening(briefingMap) : undefined;
  const briefing = renderBriefingOverlay({
    preview: opening ? renderScenarioBriefingMap(briefingMap, matchMode === 'cpu', briefingContent?.querySelector('.briefing-preview')?.getAttribute('data-zoomed') === 'true', humanPlayer, opening) : undefined,
    advancedOpen: !!briefingContent?.querySelector('#briefing-advanced[open]') || !!deployment && !deployment.ok,
    variants: briefingVariant ? renderMatchVariants(briefingVariant, 'standard', 'briefing-match-variants') : undefined,
    visible: showBriefing,
    notice: deployment && !deployment.ok ? deployment.error : showBriefing && message === featureLoadError() ? message :
      opening ? assist?.review.rematchNote(rematchConditions(opening), getLocale() === 'en') : undefined,
    backToTitle: true,
    favorite: showBriefing && comparable() && [...maps, ...operationScenarios].some(map => map === selectedMap || (map.id === selectedMap.id && tacticalScenario(map) === selectedMap)),
    finiteSupplies,
    seaAirSupplies: usesSeaAirRules(game),
    ...(usesSeaAirRules(game) && !campaignRun && !fixedMatchLocked() && selectedMap.id !== SEA_AIR_TRAINING_ID && selectedMap.id !== 'training' ? { transportTrial: game.transportTrial } : {}),
    deploymentTrial: !campaignRun && !fixedMatchLocked() && usesFreePlayUnitLimit(game) ? usesDeploymentTrial(game) : undefined,
    requiresStrategy: !usesSeaAirRules(game) && game.units.some(unit => unit.callsign !== undefined),
    requiresTactics: !!game.tactics,
    requiresAirlift: !usesSeaAirRules(game) && [...deploymentChoices.red, ...deploymentChoices.blue].includes('transportHelicopter'),
    fixedConditions: fixedMatchLocked(),
    mapName: scenarioDisplayName(renderedMap),
    deployment: ((game.ruleVersion ?? 0) >= 12 && !fixedMatchLocked() && matchMode !== 'hotseat' ? renderArmyPolicies(cpuPolicies, matchMode === 'spectate', otherPlayer(humanPlayer)) : '') + (deploymentBase && deploymentBase.id !== 'training' && screens.briefingOpen ? renderDeployment(deploymentBase, deploymentChoices, matchMode === 'cpu' ? [humanPlayer] : ['red', 'blue'], deploymentOpen, deploymentNotice, { catalog: presetCatalog, notice: presetNotice, draftNames: presetDraftNames }, canPositionDeployment() ? { placements: deploymentPlacements } : undefined, game.ruleVersion) + renderOperationChallenges(renderedMap.id) : ''),
    dailyNote: (fixedMatchLocked() && isDailyScenarioId(selectedMap.id) && screens.briefingOpen ? renderDailyBriefingNote({ conditions: dailyBriefingConditions(), standard: !!deployment?.ok && isStandardDailyDefinition(deployment.value), goal: dailyGoalSummary(localStorage) }) : ''),
    beginDisabled: deployment !== undefined && !deployment.ok,
    briefing: scenarioDisplayBriefing(renderedMap),
    victoryConditions: [...(briefingSide === 'red' ? renderedMap.victoryConditions : renderedMap.defeatConditions).map(condition => scenarioConditionDescription(renderedMap, condition, briefingSide)), ...(renderedDecisionRound === undefined ? [] : [uiText.decisionRule(renderedDecisionRound)])],
    matchMode: campaignRun ? undefined : matchMode,
    humanPlayer: canChooseHumanPlayer() ? humanPlayer : undefined,
    conditionHeadings: campaignRun ? { victory: '勝利条件（いずれか達成）', defeat: '敗北条件（いずれか成立）' }
      : matchMode === 'cpu' ? undefined : { victory: '赤軍の勝利条件', defeat: '青軍の勝利条件' },
    spectateDifficulties: { red: redDifficulty, blue: difficulty, levels: cpuDifficulties.map(level => ({ value: level, label: difficultyNames[level] })) },
    spectatorPresentation: briefingPresentation ?? titlePresentation,
    defeatConditions: (briefingFoe === 'blue' ? renderedMap.defeatConditions : renderedMap.victoryConditions).map(condition => scenarioConditionDescription(renderedMap, condition, briefingFoe, matchMode === 'cpu' ? briefingSide : briefingFoe)),
    startingGold: (opening ?? initialState).players[briefingSide].gold,
    unitLimit: opening && usesDecisionRules(opening) ? unitLimit(opening.board, opening.ruleVersion) : undefined,
    timing: campaignRun ? campaignTimingSummary((campaignRun.attemptId ? northCorridorStages : campaignStages).find(stage => stage.scenarioId === campaignRun?.scenarioId)?.recommendedTurns ?? 0, renderedTiming) : timingSummary(renderedTiming),
    difficultyName: matchDifficultyName(),
    campaignRun: campaignRun !== undefined,
    campaignPreparation: campaignRun ? {
      support: initialState.scenarioSnapshot?.firstPlayerBonus ?? 0,
      veterans: deployment?.ok ? deployment.value.initialUnits.filter(unit => unit.owner === 'red' && (unit.experience ?? 0) > 0).length : initialState.units.filter(unit => unit.owner === 'red' && (unit.experience ?? 0) > 0).length,
    } : undefined,
  });
  const titleButton = `<button id="open-title" class="save-action" ${replayMode ? 'disabled' : ''}>${uiText.titleOpen}</button>`;
  const matchOptions = `<label class="map-picker">戦域<select id="map" aria-label="戦域マップを選択" ${replayMode || campaignRun ? 'disabled' : ''}>${!availableScenarios().some(map => map.id === renderedMap.id) ? `<option data-user-content value="${escapeHtml(renderedMap.id)}" selected>${escapeHtml(scenarioDisplayName(renderedMap))}</option>` : ''}<optgroup label="組み込み">${[...maps, ...operationScenarios].map(map => `<option data-user-content value="${escapeHtml(map.id)}" ${map.id === renderedMap.id ? 'selected' : ''}>${escapeHtml(scenarioDisplayName(map))}</option>`).join('')}</optgroup>${availableScenarios().filter(map => ![...maps, ...operationScenarios].some(builtIn => builtIn.id === map.id)).length ? `<optgroup label="カスタム">${availableScenarios().filter(map => ![...maps, ...operationScenarios].some(builtIn => builtIn.id === map.id)).map(map => `<option data-user-content value="${escapeHtml(map.id)}" ${map.id === renderedMap.id ? 'selected' : ''}>${escapeHtml(scenarioDisplayName(map))}</option>`).join('')}</optgroup>` : ''}</select></label>${renderedRedDifficulty ? `<label class="map-picker">${uiText.spectateRedDifficulty}<select id="red-difficulty" aria-label="赤軍CPUの難易度を選択" ${replayMode || fixedMatchLocked() ? 'disabled' : ''}>${difficultyOptions(renderedRedDifficulty)}</select></label>` : ''}<label class="map-picker">${spectateDifficulties ? uiText.spectateBlueDifficulty : '難易度'}<select id="difficulty" aria-label="${spectateDifficulties ? '青軍CPU' : 'CPU'}の難易度を選択" ${replayMode || fixedMatchLocked() ? 'disabled' : ''}>${difficultyOptions(renderedDifficulty)}</select></label>${compactSpectating ? '' : renderCpuSpeedControl(cpuSpeed, 'cpu-speed', replayMode)}<div class="save-controls">${titleButton}<button id="open-editor" class="save-action" ${replayMode ? 'disabled' : ''}>マップ編集</button><button id="open-campaign" class="save-action" ${replayMode ? 'disabled' : ''}>キャンペーン</button><button id="continue" class="save-action" ${replayMode || !hasSave() ? 'disabled' : ''}>続きから</button><button id="save" class="save-action" ${replayMode ? 'disabled' : ''}>${research ? (getLocale() === 'en' ? 'Save research' : '研究を手動保存') : manualSaveTarget(matchMode) === 'slot' ? uiText.spectateSaveToSlot : '手動セーブ'}</button><button id="delete-save" class="save-action" ${matchSaveDeletionAllowed(matchMode) ? '' : `title="${escapeHtml(uiText.spectateNoSaveDeletion)}"`} ${research || replayMode || !hasStoredSave() || !matchSaveDeletionAllowed(matchMode) ? 'disabled' : ''}>対局セーブ削除</button><button id="undo" class="save-action" ${canAct && undoAllowed(matchMode) && undoStack.length > 0 ? '' : 'disabled'}>1手戻す</button><button id="import-replay" class="save-action" ${replayMode ? 'disabled' : ''}>JSON取込</button><input id="replay-file" class="visually-hidden" type="file" accept=".json,application/json" aria-label="リプレイ・研究JSONファイルを選択"></div>`;
  const soundControls = `<section class="sound-controls" aria-label="音量設定"><label><input id="sound-muted" type="checkbox" ${!soundSettings.muted ? 'checked' : ''}> 効果音</label><label>音量 <input id="sound-volume" type="range" min="0" max="100" value="${Math.round(soundSettings.volume * 100)}" aria-label="効果音の音量"></label>${renderMusicControls(musicPreferences.current)}${renderBattleSceneSetting('twoArmy', battleSceneSettings.twoArmy)}${renderActionSceneSetting('twoArmy', actionSceneSettings.twoArmy)}</section>`;
  const reconControl = !replayMode ? renderReconControl(renderedGame, me, canAct, reconTargeting) : '';
  const battlefieldTools = `${renderFrontlineControls(renderedGame, me, selected, canAct && !replayMode, showSupplyRange, fortifyPending)}${renderBridgeControls(renderedGame, me, selected, canAct && !replayMode, bridgePending)}${renderTacticalControls(renderedGame, me, selected, canAct && !replayMode)}`;
  const armyPolicySummary = !asyncBattle && !replayMode && (renderedGame.ruleVersion ?? 0) >= 12 && matchMode !== 'hotseat'
    ? renderArmyPolicySummary(fixedMatchLocked() ? defaultArmyPolicies() : cpuPolicies, matchMode === 'spectate', otherPlayer(humanPlayer)) : '';

  const hudState = readContextPanel(app, boardCovered);
  const cargoSheet = !boardCovered && readCargoSheet(app) || undefined;
  const hudPanel = concealed ? '' : renderContextPanel('classic',
    `${unitBriefPanel}${selectedUnitActions}${transportAction}${forecastCard}${evacuationAction}${tileInspectorPanel}`,
    {
      objectives: `${objectivePanel}${renderControlObjective(renderedGame, renderedMap)}${armyPolicySummary}`,
      units: `${unitQueuePanel}${renderLogisticsRoster(renderedGame, me, canAct && !replayMode, selected)}${reconControl}${battlefieldTools}`,
      production: `<div class="board-production-controls">${productionLauncher}</div>${renderProductionCard(productionTargetLine, productionSummary, production)}`,
      info: `${turnStatus}<div class="map-legend" aria-label="マップ凡例"><span><i class="legend-dot reachable-dot" aria-hidden="true">移</i>移動可能</span><span><i class="legend-dot danger-dot" aria-hidden="true">危</i>敵の攻撃危険域</span><span><i class="legend-dot enemy-move-dot" aria-hidden="true">敵移</i>選択敵の移動範囲</span>${wholeBoardShown ? '' : '<span><i class="legend-dot fog-dot" aria-hidden="true">?</i>未索敵</span>'}<span><i class="legend-unit ${me}-dot" aria-hidden="true">自</i>自軍${matchMode === 'cpu' ? '' : `（${sideName(matchMode, me)}）`}</span><span><i class="legend-unit ${foe}-dot" aria-hidden="true">敵</i>敵軍${matchMode === 'cpu' ? '' : `（${sideName(matchMode, foe)}）`}</span><span><i class="legend-facility" aria-hidden="true">拠</i>拠点（市・工・空・港・司・補）</span><span><i class="legend-dot facility-ready-dot" aria-hidden="true">産</i>生産可能</span></div>${renderTerrainLegend(renderedMap.theme, terrainLegendOpen)}${reconPanel}${analysisPanel}${cpuActivityPanel}<section class="intel-card"><p class="card-kicker">RESOURCES</p><div class="resource-row"><span>自軍資金</span><strong>${Number(renderedGame.players[me].gold)}<small>G</small></strong></div><div class="resource-row enemy"><span>敵軍資金</span><strong>${wholeBoardShown ? Number(renderedGame.players[foe].gold) : '不明'}<small>G</small></strong></div></section><section class="intel-card"><p class="card-kicker">RECON</p><div class="recon-count"><strong>${renderedGame.units.filter(unit => unit.owner === foe && isDeployedUnit(unit) && visible.has(key(unit.position)) && (wholeBoardShown || detectedContact(renderedGame, me, unit))).length}</strong><span>確認済み敵部隊</span></div></section><section class="commander-card ${escapeHtml(renderedGame.activePlayer)}"><img src="${commander.image}" alt="${commander.alt}" width="512" height="768" loading="lazy" decoding="async"><div><p>COMMANDER</p><h2>${commander.title}</h2><span>${commander.label}</span></div></section>${renderLearning(renderedGame, me, learning?.ok ? learning.value : emptyLearningProgress(), learningOpen)}<p class="command-tip">歩兵は中立・敵軍の都市、工場、空港、港湾、司令部で<strong>${getLocale() === 'en' ? 'capture' : '占領'}</strong>できます。生産先は盤面の空き「産」マスを選び、工場・空港・港湾から対応する部隊を生産します。輸送艦は歩兵を1部隊搭載し、別の島へ上陸させられます。</p>`,
      menu: asyncBattle ? soundControls : `<div class="build-info">${renderLocalePicker()}v${escapeHtml(buildInfo.version)} · ${escapeHtml(buildInfo.sha.slice(0, 12))} <button id="diagnostics-export">診断情報を保存</button></div><section id="match-options" class="match-options command-bar" aria-label="${getLocale() === 'en' ? 'Match settings and saves' : '対局設定と保存'}" tabindex="-1">${matchOptions}</section>${soundControls}${turnSetting}${saveSlotManager}`,
    }, { transport: seaAirCargo, selection: selectedUnit && isDeployedUnit(selectedUnit) && (selectedUnit.owner === me || visible.has(key(selectedUnit.position)) && detectedContact(renderedGame, me, selectedUnit))
      ? `${unitNames[selectedUnit.kind]} · HP ${selectedUnit.hp}` : undefined });
  const restoreSpectatorControls = retainControls(app, ['#spectate-toggle', '#spectate-follow', '#spectate-whole-board']);
  updateScreen(app, `<main class="game-shell${spectating ? ' game-spectator' : ''}">
    ${localStorage.conflicted && !screens.titleOpen ? `<p role="alert">別のタブでデータが変更されました。書き込みを停止しています。バックアップ後に再読み込みしてください。<button id="storage-session-export">${getLocale() === 'en' ? 'Export current match' : '現在の対局を書き出す'}</button><button id="storage-reload">再読み込み</button></p>` : ''}
    ${!localStorage.persistent ? '<p class="storage-warning" role="alert">ブラウザーの保存領域を利用できません。このタブを閉じるとデータが失われます。バックアップをダウンロードしてください。</p>' : ''}
    <header class="command-bar match-command-bar hud-status">
    <div class="turn-indicator ${escapeHtml(renderedGame.activePlayer)}"><span>${replayMode ? 'REPLAY' : cpuInProgress ? 'CPU THINKING' : campaignRun ? 'CAMPAIGN' : matchMode === 'spectate' ? 'SPECTATE' : (getLocale() === 'en' ? 'Round' : 'ラウンド')} ${Number(renderedGame.turn)}</span><strong>${cpuInProgress ? (matchMode === 'spectate' ? `${activeLabel} CPU 行動中` : 'CPU 行動中') : concealed ? `${activeLabel}の番` : activeLabel}</strong></div>${concealed ? '' : `<span class="hud-funds">${Number(renderedGame.players[me].gold)}G</span>${compactSpectating ? '' : `<span class="hud-deadline">${deadline}</span>`}`}<button id="match-options-link" class="save-action" data-hud-menu aria-controls="classic-hud-menu">${getLocale() === 'en' ? 'Menu' : 'メニュー'}</button>${cpuInProgress ? `<button id="skip-cpu" class="save-action" ${cpuSkipAllowed(matchContext()) ? '' : 'disabled'} title="${matchMode === 'spectate' ? 'CPU観戦中はスキップできません。CPU速度を変更できます。' : 'CPUの残りの行動を高速に進める'}">CPU をスキップ</button>` : ''}${spectateControl}${compactSpectating ? renderCpuSpeedControl(cpuSpeed, 'cpu-speed') : ''}${compactSpectating ? '' : wholeBoardControl}<button id="end" class="end-turn" title="現在のターンを終了" aria-label="ターンを終了する" ${!canAct ? 'disabled' : ''}>ターン終了 <span aria-hidden="true">→</span></button></header>
    ${asyncBattle?.banner() ?? ''}
    ${scenarioLoadError ? `<p class="scenario-warning">組み込みシナリオの読み込みに失敗したため、緊急スカーミッシュで起動しています。${escapeHtml(scenarioLoadError)}</p>` : ''}
    ${!hasSave() && hasStoredSave() ? `<p class="scenario-warning" role="status">${matchSaveDeletionAllowed(matchMode) ? uiText.invalidSaveWarning : uiText.invalidSaveWarningSpectating}</p>` : ''}
    ${research && !replayMode && !screens.titleOpen && !game.winner && !game.draw ? renderResearchStatus(research, false, menuAllowed(matchContext())) + renderResearchSaves(localStorage) : ''}
    ${replay?.highlight ? `<section class="replay-toolbar"><strong aria-live="polite">${getLocale() === 'en' ? 'Highlight' : 'ハイライト'} · ${replay.index} / ${replay.highlight.end}</strong><button id="return-to-report" class="save-action">${getLocale() === 'en' ? 'Back to report' : '戦績レポートに戻る'}</button></section>` : replay ? `<section class="replay-toolbar" aria-label="リプレイ再生コントロール"><div><p class="card-kicker">REPLAY</p><strong aria-live="polite">${Number(replay.index)} / ${replay.file.commands.length} 手</strong></div><button id="replay-toggle" class="end-turn" aria-label="${replay.playing ? 'リプレイを一時停止' : replay.index >= replay.file.commands.length ? 'リプレイを最初から再生' : 'リプレイを再生'}" ${replay.file.commands.length === 0 ? 'disabled' : ''}>${replay.playing ? '一時停止' : replay.index >= replay.file.commands.length ? 'もう一度再生' : '再生'}</button><button id="replay-step" class="save-action" ${replay.playing || replay.index >= replay.file.commands.length ? 'disabled' : ''}>1手送り</button><label class="replay-speed">速度<select id="replay-speed" aria-label="リプレイ再生速度">${COMMAND_SPEEDS.map(speed => `<option value="${speed}" ${speed === replay!.speed ? 'selected' : ''}>${speed}x</option>`).join('')}</select></label>${renderReplayNavigation(replay.index, replay.file.commands.length, replay.viewpoint, replay.timeline)}${renderResearchFork(replay, researchPolicy, researchForkPending)}<button id="replay-exit" class="save-action">リプレイを終了</button></section>` : ''}
    ${concealed ? '' : `<section class="battle-layout hud-layout"><div class="battlefield-wrap ${escapeHtml(mapTheme)}"><div class="battlefield-heading"><div><h2 data-user-content>${escapeHtml(scenarioDisplayName(renderedMap))}</h2></div><p class="status-message" aria-live="polite">${escapeHtml(message)}</p></div><div class="hud-board-tools">${boardZoomControls}${boardUnitActions}${cancelUnloading}<button type="button" class="save-action" data-hud-open aria-controls="command-panel">${getLocale() === 'en' ? 'Info' : '作戦情報'}</button><details class="hud-help"><summary aria-label="${getLocale() === 'en' ? 'Keyboard controls' : 'キー操作'}">?</summary><p id="board-instructions" class="board-instructions">盤面では矢印キーでマスを移動し、Enter または Space で選択・行動、Esc で選択を解除できます。敵部隊を選択またはフォーカスすると、移動範囲と攻撃危険域を確認できます。N キーで次の未行動部隊へ移動します。</p></details></div>${spectateCameraControls}<div class="battlefield-stage"><div id="board-viewport" class="board-viewport" tabindex="0" aria-label="盤面スクロール領域" style="max-height:min(70vh, ${Number(boardViewportHeight)}px)"><div data-zoom="${boardZoomPercent(boardZoomIndex)}" class="board ${reconTargeting ? 'recon-targeting' : ''}" role="group" data-user-attributes="aria-label" aria-label="${escapeHtml(translateText(`${scenarioDisplayName(renderedMap)}の戦術マップ`))}" aria-describedby="board-instructions" style="grid-template-columns:repeat(${Number(renderedGame.board.width)},${Number(tileSize)}px);grid-template-rows:repeat(${Number(renderedGame.board.height)},${Number(tileSize)}px);aspect-ratio:${Number(renderedGame.board.width)} / ${Number(renderedGame.board.height)}"></div></div></div><div id="classic-assist"></div>${spectating && !boardCovered && !renderedGame.winner && !renderedGame.draw ? '<div id="classic-live"></div>' : ''}</div><aside id="command-panel" class="command-panel hud-panel" aria-label="作戦情報" tabindex="-1">${hudPanel}</aside>
  </section>${mobileActionBar}`}</main>`, !concealed);
  bindContextPanel(app, hudState);
  // Keep each complete overlay at its own HTML boundary instead of mixing
  // independent markup into the main screen's large template.
  if (boardCovered) {
    if (!boardView.cover(app.querySelector<HTMLElement>('.board'), boardIdentity, renderedGame)) tileMarkupCache.clear();
  } else boardView.update(app.querySelector<HTMLElement>('.board'), board, boardIdentity, localizeControls, renderedGame);
  syncFocusedTile();
  app.insertAdjacentHTML('beforeend', gameOverOverlay);
  app.insertAdjacentHTML('beforeend', briefing);
  if (briefing && briefingScroll) app.querySelector<HTMLElement>('.briefing-content')!.scrollTop = briefingScroll;
  app.insertAdjacentHTML('beforeend', titleOverlay);
  titlePreviews.connect(app, titleState.catalogFilters.open);
  app.insertAdjacentHTML('beforeend', shareDialog);
  app.insertAdjacentHTML('beforeend', campaignOverlay);
  app.insertAdjacentHTML('beforeend', editorOverlay);
  app.insertAdjacentHTML('beforeend', concealed ? renderHandoffOverlay(sideName('hotseat', renderedGame.activePlayer)) : '');
  app.insertAdjacentHTML('beforeend', activeTacticalScene ? ('attacker' in activeTacticalScene ? renderBattleScene(activeTacticalScene, matchMode === 'spectate' && !replay) : renderActionScene(activeTacticalScene, matchMode === 'spectate' && !replay)) : '');
  if (activeTacticalScene && 'attacker' in activeTacticalScene) app.querySelector('.battle-scene')?.insertAdjacentHTML('beforeend', renderBattleSceneSetting('twoArmy', battleSceneSettings.twoArmy, 'overlay'));
  else if (activeTacticalScene) app.querySelector('.action-scene')?.insertAdjacentHTML('beforeend', renderActionSceneSetting('twoArmy', actionSceneSettings.twoArmy, 'overlay'));
  app.insertAdjacentHTML('beforeend', productionOverlay);
  app.insertAdjacentHTML('beforeend', loadingOverlay);
  if (localStorage.persistent) {
    const notice = renderStorageWriterNotice(storageWriter.state);
    if (notice) {
      const dialog = [...app.querySelectorAll('[role="dialog"]')].at(-1);
      (dialog?.querySelector(':scope > section, :scope > div') ?? dialog ?? app).insertAdjacentHTML('afterbegin', notice);
    }
  }
  if (asyncBattle) app.querySelectorAll('#storage-session-export, [data-storage-write-export]').forEach(button => {
    button.textContent = getLocale() === 'en' ? 'Full backup for your own use' : 'ゲーム全体のバックアップを保存（自分用）';
  });
  app.querySelector('[data-storage-write-retry]')?.addEventListener('click', () => storageWriter.acquire(storageWriterChanged));
  app.querySelector('[data-storage-write-export]')?.addEventListener('click', exportCurrentMatch);
  app.querySelector('[data-storage-write-reload]')?.addEventListener('click', () => {
    if (window.confirm(translateText('進行中の未保存の操作を破棄して再読み込みしますか？'))) window.location.reload();
  });
  restoreSpectatorControls();
  document.body.classList.toggle('production-menu-open', Boolean(productionOverlay));
  if (gameOverOverlay || briefing || titleOverlay || campaignOverlay || editorOverlay || concealed || activeTacticalScene || productionOverlay || shareDialog) app.querySelector('main')?.setAttribute('inert', '');
  // Finish text/attribute writes before restoring scroll or measuring effects.
  localizeControls(app, app.querySelector<HTMLElement>('.board'));
  const dailyCard = app.querySelector<HTMLElement>('.daily-card');
  if (dailyCard) void import('./ui/weeklyChallenge').then(m => {
    if (dailyCard.isConnected) m.bindChallenges(dailyCard, localStorage, dailyClock, confirmReplaceMatch, startChallenge);
  }, () => { dailyCard.append(featureLoadError()); });
  const recordsHost = app.querySelector<HTMLElement>('#title-battlefields');
  if (recordsHost) void import('./ui/battlefieldRecords').then(m => {
    if (recordsHost.isConnected) recordsHost.innerHTML = m.renderBattlefieldRecords(localStorage, getLocale() === 'en', scenarioDisplayName, multiplayerName, operationCatalog);
  }, () => { recordsHost.textContent = featureLoadError(); });
  if (replay && !replay.highlight && replay.viewpoint === 'all' && replay.index === replay.file.commands.length && (renderedGame.winner || renderedGame.draw) && !activeTacticalScene && !boardCovered)
    app.querySelector('.replay-toolbar')?.insertAdjacentHTML('afterend', '<div id="classic-post-match"></div>');
  const live = app.querySelector<HTMLElement>('#classic-live');
  if (live) assist?.review.renderSpectator(live, initialState, game, commandHistory.length, wholeBoardShown, army => sideName('spectate', army), getLocale() === 'en', cpuSpeed);
  const review = app.querySelector<HTMLElement>('#classic-post-match');
  if (review && assist && (analysis?.ok || recordedContacts?.ok)) {
    assist.review.show(review, renderedGame, army => sideName('hotseat', army), getLocale() === 'en', (start, end, position) => {
      if (!review.isConnected || activeTacticalScene) return;
      const clip = assist?.review.clip(replay, start, end, initialState, commandHistory, game, selectedMap.id, difficulty, summary);
      if (!clip) { message = featureLoadError(); render(); return; }
      replay = clip; selected = undefined; pendingPresentationEffects = [];
      message = getLocale() === 'en' ? 'Playing highlight.' : 'ハイライトを再生中です。';
      render();
      app.querySelector('#board-viewport')?.scrollIntoView?.({ block: 'center' });
      if (position) centerBoardOnPosition(app, position);
      scheduleReplay();
    }, publicBattlefieldName(renderedMap));
    if (comparable() && assist.review.comparison.active) {
      review.insertAdjacentHTML('afterbegin', assist.review.comparison.render(assist.review.finish(game, commandHistory.length), army => sideName('hotseat', army), getLocale() === 'en'));
    }
  }
  app.querySelector('#return-to-report')?.addEventListener('click', () => {
    if (!replay?.highlight) return;
    commandScheduler.cancel(); dismissTacticalScene(false); pendingPresentationEffects = [];
    replay = replay.highlight.previous;
    message = getLocale() === 'en' ? 'Back to report.' : '戦績レポートに戻りました。';
    render();
    const panel = app.querySelector<HTMLDetailsElement>('#classic-post-match .post-match');
    if (panel) {
      panel.open = true;
      panel.querySelector('summary')?.focus({ preventScroll: true });
      panel.querySelector('.post-highlights')?.scrollIntoView?.({ block: 'center' });
    }
  });
  restoreScroll();
  bindSeaAirCargo(app, app.querySelector('main[inert]') ? undefined : cargoSheet);
  const loadingDialog = app.querySelector<HTMLDialogElement>('#transport-load-confirmation');
  if (loadingDialog && activeLoading && !app.querySelector('main[inert]')) {
    const cancel = () => { loadingConfirmation = undefined; if (selectedUnit?.position) focusedPosition = selectedUnit.position; focusSelector = boardTileSelector(focusedPosition); render(); };
    loadingDialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
    loadingDialog.querySelector('[data-transport-cancel]')?.addEventListener('click', cancel);
    loadingDialog.querySelector('[data-select-transport]')?.addEventListener('click', () => {
      if (!loadTransport?.position) return;
      loadingConfirmation = undefined;
      selected = loadTransport.id;
      message = `${unitNames[loadTransport.kind]}を選択しました。`;
      focusBoardPosition(loadTransport.position);
    });
    loadingDialog.querySelector('form')?.addEventListener('submit', event => {
      event.preventDefault();
      const companion = loadingCompanion(event.currentTarget as HTMLFormElement);
      confirmClassicLoading({ ...activeLoading, command: withLoadingCompanion(activeLoading.command, companion) });
    });
    loadingDialog.showModal();
    loadingDialog.querySelector<HTMLButtonElement>('[data-transport-cancel]')?.focus({ preventScroll: true });
  }
  if (!boardCovered && coveredBoardScroll) {
    const viewport = app.querySelector<HTMLElement>('#board-viewport');
    if (viewport && (!coveredScrollRetained || viewport !== coveredBoardScroll.viewport)) {
      viewport.scrollLeft = coveredBoardScroll.left;
      viewport.scrollTop = coveredBoardScroll.top;
    }
    coveredBoardScroll = undefined;
  }
  if (pendingBoardCenter && spectateCameraControls) {
    centerBoardOnPosition(app, pendingBoardCenter);
    pendingBoardCenter = undefined;
  }
  const effects = pendingPresentationEffects;
  pendingPresentationEffects = [];
  if (effects.length) {
    const interval = cpuInProgress ? CPU_STEP_DELAY_MS / cpuSpeed : replay?.playing ? 1000 / replay.speed : undefined;
    renderPresentationEffects(app, effects, interval === undefined ? 280 : Math.max(40, Math.min(280, interval - 15)));
    for (const effect of effects) {
      if (activeTacticalScene && 'attacker' in activeTacticalScene && ['attack', 'hit', 'destroy'].includes(effect.sound)) continue;
      soundPlayer.play(effect.sound);
    }
  }
  app.querySelector<HTMLButtonElement>('#battle-scene-skip, #tactical-scene-skip')?.addEventListener('click', () => {
    // The CPU waits out the scene's full length; closing it early must not leave the CPU idle.
    if (dismissTacticalScene() && cpuInProgress) resumeCpuStep?.();
  });
  app.querySelector('#spectate-scene-pause')?.addEventListener('click', () => pauseSpectate());
  app.querySelector('#spectate-scene-menu')?.addEventListener('click', () => {
    pauseSpectate(false);
    titleState.openFromMatch();
    render();
  });
  if (gameOverOverlay || briefing || titleOverlay || campaignOverlay || editorOverlay || concealed || activeTacticalScene || productionOverlay || shareDialog) {
    // A briefing control the player just changed keeps focus, so a following
    // Enter or Space does not land on the start button.
    const briefingFocus = briefing && !gameOverOverlay && !editorOverlay && !campaignOverlay && !concealed && focusSelector?.startsWith('#briefing-') ? focusSelector : undefined;
    // On the title, a redraw keeps focus on the control in use (a failed load's
    // notice is announced by its status role).
    const titleFocus = titleOverlay && !gameOverOverlay && !editorOverlay && !campaignOverlay
      && (focusSelector?.startsWith('#title-') || focusSelector?.startsWith('.title-map-card') || focusSelector === '#daily-start' || focusSelector === '#daily-practice' || focusSelector === '.title-menu [data-locale]') && focusSelector && app.querySelector('.title-screen')?.querySelector(focusSelector) ? focusSelector : undefined;
    // Overlays place focus themselves, so the remembered control is always used
    // up here. A stale one (say, the title card just chosen) would otherwise stop
    // the next redraw from remembering the control actually in use.
    const previousProductionFocus = focusSelector;
    focusSelector = undefined;
    const focusTicket = focusRestoreGuard.capture(generation);
    if (productionOverlay) {
      const selector = previousProductionFocus?.startsWith('#production-') ? previousProductionFocus : '#production-facility';
      window.requestAnimationFrame(() => {
        if (!focusRestoreGuard.isCurrent(focusTicket, renderGeneration)) return;
        const target = app.querySelector<HTMLElement>(selector);
        const fallback = app.querySelector<HTMLElement>('#production-facility:not(:disabled), #production-menu-close');
        (target && !('disabled' in target && target.disabled) ? target : fallback)?.focus({ preventScroll: true });
      });
    } else window.setTimeout(() => {
      if (!focusRestoreGuard.isCurrent(focusTicket, renderGeneration)) return;
      const editorFocus = editorOverlay && previousProductionFocus ? app.querySelector('.editor-screen')?.querySelector<HTMLElement>(previousProductionFocus) : null;
      const target = editorFocus ?? document.querySelector<HTMLElement>(activeTacticalScene ? (matchMode === 'spectate' && !replay ? '#spectate-scene-pause' : 'attacker' in activeTacticalScene ? '#battle-scene-skip' : '#tactical-scene-skip') : gameOverOverlay ? '#result-title' : editorOverlay ? '#editor-close' : campaignOverlay ? '#campaign-close' : titleOverlay ? titleFocus ?? (titleState.panel === 'home' ? '#title-heading' : '#title-panel-heading') : concealed ? '#handoff-start' : shareDialog ? (previousProductionFocus?.startsWith('#share-link-') ? previousProductionFocus : '#share-link-cancel') : briefingFocus ?? '#briefing-title');
      // Focusing Skip must not scroll the firing line out of a short battle dialog.
      target?.focus({ preventScroll: !!briefing || !!editorOverlay || target.id === 'battle-scene-skip' });
    }, 0);
  }
  else if (focusSelector) {
    const previousSelector = focusSelector;
    focusSelector = undefined;
    const focusTicket = focusRestoreGuard.capture(generation);
    window.requestAnimationFrame(() => {
      if (!focusRestoreGuard.isCurrent(focusTicket, renderGeneration) || unitActionMenu.ownsFocus) return;
      const target = app.querySelector<HTMLElement>(previousSelector);
      const focusTarget = target && !('disabled' in target && target.disabled) ? target : app.querySelector<HTMLElement>('#command-panel');
      if (allowBoardFocusScroll && focusTarget?.matches('.tile')) focusTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      focusIfChanged(focusTarget, { preventScroll: true });
    });
  }
  // Board commands need the side on the device to be active; menus and the result
  // screen stay usable after the match ends, whoever's turn it was.
  app.querySelector<HTMLButtonElement>('#supply-range')?.addEventListener('click', () => { showSupplyRange = !showSupplyRange; focusSelector = '#supply-range'; render(); });
  app.querySelector<HTMLButtonElement>('#fortify-unit')?.addEventListener('click', () => {
    if (!canCommand() || !selected || fortificationError(game, selected)) return;
    bridgePending = undefined; fortifyPending = selected; focusSelector = '#fortify-confirm'; render();
  });
  app.querySelector<HTMLButtonElement>('#fortify-cancel')?.addEventListener('click', () => { fortifyPending = undefined; focusSelector = '#fortify-unit'; render(); });
  app.querySelector<HTMLButtonElement>('#fortify-confirm')?.addEventListener('click', () => {
    if (!canCommand() || !selected || selected !== fortifyPending) return;
    if (dispatch({ type: 'fortify', unitId: selected }, true)) message = '防御陣地を設営しました。地上部隊の防御★+1。';
    fortifyPending = undefined; render();
  });
  app.querySelectorAll<HTMLButtonElement>('.bridge-destroy').forEach(button => button.addEventListener('click', () => {
    if (!canCommand() || !selected) return;
    const destination = { x: Number(button.dataset.x), y: Number(button.dataset.y) };
    if (!window.confirm(getLocale() === 'en' ? 'Destroy this bridge? The engineer will finish its turn.' : 'この橋を破壊しますか？工兵の行動が終了します。')) return;
    dispatch({ type: 'destroyBridge', unitId: selected, destination }, true);
    render();
  }));
  app.querySelector<HTMLButtonElement>('#bridge-unit')?.addEventListener('click', () => {
    if (!canCommand() || !selected || !bridgeDestinations(game, selected).length) return;
    fortifyPending = undefined; reconTargeting = false; bridgePending = { unitId: selected };
    message = '光る水域を選択して架橋地点を確認します。Escで中止できます。';
    focusBoardPosition(bridgeDestinations(game, selected)[0]!);
  });
  app.querySelector<HTMLButtonElement>('#bridge-cancel')?.addEventListener('click', () => { bridgePending = undefined; focusSelector = '#bridge-unit'; render(); });
  app.querySelector<HTMLButtonElement>('#bridge-confirm')?.addEventListener('click', () => {
    if (!canCommand() || !bridgePending?.destination || selected !== bridgePending.unitId) return;
    if (dispatch({ type: 'bridge', unitId: selected, destination: bridgePending.destination }, true)) message = '仮設橋が完成しました。両軍が利用でき、完成位置は公開されます。';
    bridgePending = undefined; render();
  });
  app.querySelector<HTMLButtonElement>('#recon-target')?.addEventListener('click', () => {
    if (!canCommand() || remainingRecon(game, viewer()) <= 0) return;
    reconTargeting = !reconTargeting; selected = undefined;
    message = reconTargeting ? '偵察地点を選択してください。Escで中止できます。' : '偵察を中止しました。';
    render();
    if (reconTargeting) focusBoardPosition(focusedPosition);
  });
  app.querySelector<HTMLButtonElement>('#recon-cancel')?.addEventListener('click', () => { reconTargeting = false; message = '偵察を中止しました。'; focusSelector = '#recon-target'; render(); });
  app.querySelector<HTMLButtonElement>('#daily-copy-id')?.addEventListener('click', () => { void copyDailyCode(app.querySelector('#daily-code')?.textContent ?? ''); });
  app.querySelector<HTMLButtonElement>('#result-title-menu')?.addEventListener('click', () => { app.querySelector<HTMLButtonElement>('#open-title')?.click(); });
  app.querySelectorAll<HTMLButtonElement>('[data-control-x]').forEach(button => button.addEventListener('click', () => {
    centerBoardOnPosition(app, { x: Number(button.dataset.controlX), y: Number(button.dataset.controlY) });
  }));
  app.querySelector<HTMLDetailsElement>('#recon-history')?.addEventListener('toggle', event => { reconOpen = (event.currentTarget as HTMLDetailsElement).open; });
  app.querySelector<HTMLDetailsElement>('#battle-analysis')?.addEventListener('toggle', event => { analysisOpen = (event.currentTarget as HTMLDetailsElement).open; });
  app.querySelector<HTMLInputElement>('#recon-markers')?.addEventListener('change', event => { showReconMarkers = (event.currentTarget as HTMLInputElement).checked; reconOpen = true; focusSelector = '#recon-markers'; render(); });
  app.querySelector<HTMLSelectElement>('#analysis-metric')?.addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    const metric = ANALYSIS_METRICS.find(candidate => candidate === value);
    if (!metric) return;
    analysisMetric = metric; analysisOpen = true; focusSelector = '#analysis-metric'; render();
  });
  app.querySelectorAll<HTMLButtonElement>('[data-recon-x]').forEach(button => button.addEventListener('click', () => {
    const position = { x: Number(button.dataset.reconX), y: Number(button.dataset.reconY) };
    if (!Number.isInteger(position.x) || !Number.isInteger(position.y) || position.x < 0 || position.y < 0 || position.x >= renderedGame.board.width || position.y >= renderedGame.board.height) return;
    focusedPosition = position; centerBoardOnPosition(app, position); refreshFocusedTileViews();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-preset-action]').forEach(button => button.addEventListener('click', () => {
    if (!screens.briefingOpen || !deploymentBase) return;
    const player = button.dataset.presetPlayer;
    const slot = Number(button.dataset.presetSlot);
    if ((player !== 'red' && player !== 'blue') || (player !== humanPlayer && matchMode === 'cpu') || !Number.isInteger(slot) || slot < 0 || slot > 2) return;
    const action = button.dataset.presetAction;
    const loaded = loadDeploymentPresets(localStorage);
    if (!loaded.ok) { presetCatalog = undefined; presetNotice = loaded.error; deploymentOpen = true; focusSelector = `#briefing-presets-${player}-reset`; render(); return; }
    presetCatalog = loaded.value;
    if (action === 'apply') {
      const preset = presetCatalog.presets.find(entry => entry.scenarioId === deploymentBase!.id && entry.player === player && entry.slot === slot);
      if (!preset) return;
      const result = applyDeploymentPreset(deploymentBase, player, preset);
      if (result.ok) { deploymentChoices[player] = result.value; if (canPositionDeployment()) deploymentPlacements[player] = defaultDeploymentPlacements(deploymentBase)[player]; presetNotice = `「${preset.name}」を適用しました。`; deploymentNotice = ''; }
      else presetNotice = result.error;
    } else if (action === 'save' || action === 'delete') {
      const name = app.querySelector<HTMLInputElement>(`#briefing-preset-${player}-${slot}-name`)?.value ?? '';
      const result = action === 'save' ? saveDeploymentPreset(localStorage, deploymentBase, player, slot, name, deploymentChoices[player]) : deleteDeploymentPreset(localStorage, deploymentBase.id, player, slot);
      if (result.ok) { presetCatalog = result.value; presetNotice = action === 'save' ? '編成プリセットを保存しました。' : '編成プリセットを削除しました。'; delete presetDraftNames[presetNameKey(player, slot)]; }
      else presetNotice = result.error;
    }
    deploymentOpen = true; focusSelector = action === 'delete' ? `#briefing-preset-${player}-${slot}-save` : `#${button.id}`; render();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-presets-reset]').forEach(button => button.addEventListener('click', () => {
    if (!window.confirm(translateText('編成プリセットの保存データを初期化しますか？必要なら先にバックアップしてください。'))) return;
    const result = resetDeploymentPresets(localStorage);
    if (result.ok) { presetCatalog = result.value; presetNotice = '編成プリセットを初期化しました。'; presetDraftNames = {}; }
    else presetNotice = result.error;
    deploymentOpen = true; focusSelector = '#briefing-deployment-reset'; render();
  }));
  app.querySelector<HTMLDetailsElement>('#learning-panel')?.addEventListener('toggle', event => {
    const next = (event.currentTarget as HTMLDetailsElement).open;
    if (learningOpen === next) return;
    learningOpen = next;
    focusSelector = '#learning-panel > summary';
    render();
  });
  app.querySelector('#open-field-menu')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    try {
      const { openFieldMenu } = await import('./ui/fieldMenu');
      if (!button.isConnected || !screens.titleOpen || fourArmyScreen?.active || document.getElementById('field-menu')) return;
      openFieldMenu(button, getLocale() === 'en', confirmReplaceMatch, map => {
        titleState.leaveTitle(); campaignRun = undefined; campaignOutcome = undefined;
        resetGame(map.id, map, 'red', { ruleVersion: SEA_AIR_RULE_VERSION });
        message = '作戦ブリーフィングを確認してください。';
        render();
      });
    } catch {
      if (button.isConnected) { titleState.setNotice(featureLoadError()); render(); }
    }
  });
  app.querySelector('#open-async')?.addEventListener('click', openExchange);
  app.querySelector('#async-leave')?.addEventListener('click', leaveExchangeBoard);
  app.querySelector('#open-cpu-league')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    try {
      const { openLeague } = await import('./ui/leagueView');
      if (button.isConnected && screens.titleOpen && !fourArmyScreen?.active && !document.getElementById('cpu-league')) openLeague();
    } catch {
      if (button.isConnected) { titleState.setNotice(featureLoadError()); render(); }
    }
  });
  app.querySelector('#open-unit-comparison')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    try {
      const { openUnitComparison } = await import('./ui/unitComparison');
      if (button.isConnected && screens.titleOpen && !fourArmyScreen?.active && !document.getElementById('unit-comparison')) openUnitComparison();
    } catch {
      if (button.isConnected) { titleState.setNotice(featureLoadError()); render(); }
    }
  });
  app.querySelector('#open-tactical-puzzles')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const puzzles = await import('./ui/tacticalPuzzles');
      if (button.isConnected && screens.titleOpen && !fourArmyScreen?.active) puzzles.openTacticalPuzzles(getLocale() === 'en', () => button.focus());
    } catch {
      if (button.isConnected) { titleState.setNotice(featureLoadError()); render(); }
    } finally { button.disabled = false; }
  });
  app.querySelector('#title-training')?.addEventListener('click', () => {
    if (!confirmReplaceMatch()) return;
    titleState.leaveTitle(); campaignRun = undefined; campaignOutcome = undefined; restoreUserSettings(); matchMode = 'cpu'; difficulty = 'easy'; learningOpen = true;
    resetGame('training'); render();
  });
  app.querySelector('#title-sea-air-training')?.addEventListener('click', () => {
    if (!confirmReplaceMatch()) return;
    titleState.leaveTitle(); campaignRun = undefined; campaignOutcome = undefined; restoreUserSettings();
    matchMode = 'cpu'; difficulty = 'easy';
    resetGame(SEA_AIR_TRAINING_ID, seaAirTrainingScenario, 'red', { ruleVersion: SEA_AIR_RULE_VERSION });
    render();
  });
  app.querySelector('#research-fork')?.addEventListener('click', () => { void startResearchFromReplay(); });
  app.querySelector<HTMLSelectElement>('#research-policy')?.addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (replay && isArmyPolicy(value) && ((replay.file.initialState.ruleVersion ?? 0) >= 12 || value === 'balanced')) researchPolicy = value;
  });
  app.querySelectorAll('[data-research-save]').forEach(button => button.addEventListener('click', saveResearchManually));
  app.querySelectorAll('[data-research-retry]').forEach(button => button.addEventListener('click', retryCurrentResearch));
  app.querySelectorAll('[data-research-export]').forEach(button => button.addEventListener('click', exportResearchMatch));
  app.querySelectorAll<HTMLButtonElement>('[data-research-resume]').forEach(button => button.addEventListener('click', () => resumeResearch(button.dataset.researchResume ?? '')));
  app.querySelectorAll<HTMLButtonElement>('[data-research-raw]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.researchRaw ?? '';
    if (!isResearchKey(key)) return;
    const raw = localStorage.getItem(key);
    if (raw !== null) downloadJson(key + '-raw.json', raw);
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-research-delete]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.researchDelete ?? '';
    if (!isResearchKey(key) || (!screens.titleOpen && !menuAllowed(matchContext())) || !window.confirm(getLocale() === 'en' ? 'Delete this research save? Export its raw data first if needed.' : 'この研究用セーブを削除しますか？必要なら先に元データを書き出してください。')) return;
    try { localStorage.removeItem(key); message = getLocale() === 'en' ? 'Research save deleted.' : '研究用セーブを削除しました。'; }
    catch { message = getLocale() === 'en' ? 'Research save could not be deleted.' : '研究用セーブを削除できませんでした。'; }
    titleState.setNotice(message); render();
  }));
  app.querySelector('#diagnostics-export')?.addEventListener('click', exportDiagnostics);
  app.querySelector('#storage-session-export')?.addEventListener('click', exportCurrentMatch);
  app.querySelector('#storage-reload')?.addEventListener('click', () => { if (window.confirm(translateText('進行中の未保存の操作を破棄して再読み込みしますか？'))) window.location.reload(); });
  app.querySelectorAll<HTMLButtonElement>('.export-save-slot').forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.saveSlot ?? '';
    const key = id === 'manual' ? MANUAL_SAVE_KEY : id === 'auto' ? AUTO_SAVE_KEY : /^[a-z0-9][a-z0-9-]{0,47}$/.test(id) ? `ministr.save.slot.${id}` : undefined;
    const raw = key ? localStorage.getItem(key) : null;
    if (raw !== null) downloadJson(`ministr-save-${id}.json`, raw);
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-save-file]').forEach(button => {
    button.addEventListener('click', () => app.querySelector<HTMLInputElement>(`#${button.dataset.saveFile}`)?.click());
  });
  app.querySelector<HTMLInputElement>('#save-recovery-import')?.addEventListener('change', async event => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    const request = fileReadGate.begin();
    const expectedRevision = screens.revision; const expectedGame = game;
    const current = () => fileReadGate.isCurrent(request) && expectedRevision === screens.revision && expectedGame === game && !localStorage.conflicted;
    const notify = (text: string) => { message = text; titleState.setNotice(text); render(); };
    if (file.size > MAX_BACKUP_BYTES) { notify(translateText('バックアップが大きすぎます。')); return; }
    let text: string;
    try { text = await file.text(); } catch { if (current()) notify(getLocale() === 'en' ? 'Could not read recovery file.' : '救出ファイルを読み込めませんでした。'); return; }
    if (!current()) return;
    const preview = previewSaveRecovery(text);
    if (!preview.ok) { notify(getLocale() === 'en' ? preview.error : '救出できる対局がありません。元のファイルを保持してください。'); return; }
    const prompt = getLocale() === 'en' ? `Add ${preview.value.recovered} valid matches as new slots? ${preview.value.rejected} damaged matches skipped. Existing data will be retained.` : `正常な対局${preview.value.recovered}件を新しいスロットへ追加しますか？破損した対局${preview.value.rejected}件は除外します。既存データは保持します。`;
    if (!window.confirm(prompt) || !current()) return;
    const restored = restoreRecoveredSaves(localStorage, preview.value, () => `recovered-${crypto.randomUUID().slice(0, 20)}`);
    notify(restored.ok ? (getLocale() === 'en' ? 'Recovered matches added. Original data retained.' : '対局を救出しました。元のデータは保持しています。') : (getLocale() === 'en' ? restored.error : '救出できませんでした。スロットの空き容量と保存領域を確認してください。'));
  });
  app.querySelector('#backup-export')?.addEventListener('click', () => {
    const backup = exportBackup(localStorage);
    if (backup.ok) downloadJson('ministr-backup.json', backup.value); else { message = backup.error; titleState.setNotice(message); render(); }
  });
  app.querySelector<HTMLInputElement>('#backup-import')?.addEventListener('change', async event => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    const request = fileReadGate.begin();
    const expectedGame = game; const expectedRevision = screens.revision;
    const isCurrent = () => fileReadGate.isCurrent(request) && screens.revision === expectedRevision && game === expectedGame;
    if (file.size > MAX_BACKUP_BYTES) { message = 'バックアップが大きすぎます。'; titleState.setNotice(message); render(); return; }
    let text: string;
    try { text = await file.text(); } catch { if (!isCurrent()) return; message = 'バックアップファイルを読み込めませんでした。'; titleState.setNotice(message); render(); return; }
    if (!isCurrent()) return;
    message = getLocale() === 'en' ? 'Verifying backup history…' : 'バックアップの履歴を検証しています…';
    titleState.setNotice(message); render();
    const backup = await import('./game/backupValidation').catch(() => undefined);
    if (!isCurrent()) return;
    if (!backup) { message = featureLoadError(); titleState.setNotice(message); render(); return; }
    const preview = await backup.previewBackupAsync(localStorage, text, isCurrent);
    if (!preview || !isCurrent()) return;
    if (!preview.ok) { message = preview.error; titleState.setNotice(message); render(); return; }
    if (preview.value.replacesAsync && !window.confirm(getLocale() === 'en'
      ? 'This will replace or remove your asynchronous match, including unsent orders. Older backups cannot detect turns sent later. Continue?'
      : '非同期対戦の専用枠と未送信の命令が上書きまたは削除されます。古いバックアップではその後に送った手番を検出できません。続けますか？')) return;
    const details = `${preview.value.entryCount}件の項目、${preview.value.saveCount}件のセーブ`
      + `${preview.value.hasScenarios ? '、カスタムシナリオあり' : ''}${preview.value.hasCampaign ? '、キャンペーン記録あり' : ''}${preview.value.hasDaily ? '、日替わりチャレンジ記録あり（旧版では復元できません）' : ''}`
      + `。復元により現在のアプリ項目${preview.value.removedEntryCount}件が削除されます。内容を完全検証してから書き込みます。`;
    if (!window.confirm(translateText(`バックアップ内容を確認してください。\n\n${translateGameText(details)}\n\n現在のデータを先にバックアップしてください。復元しますか？`))) return;
    if (!isCurrent()) return;
    const restored = backup.restorePreparedBackup(localStorage, preview.value);
    let localeLoaded = true;
    if (restored.ok) {
      loadCustomScenarios(localStorage);
      const restoredRecords = loadOperationRecords(localStorage);
      operationCatalog = restoredRecords.ok ? restoredRecords.value : undefined;
      operationNotice = restoredRecords.ok ? '' : restoredRecords.error;
      operationResultGame = undefined;
      const restoredDaily = loadDailyRecords(localStorage);
      dailyCatalog = restoredDaily.ok ? restoredDaily.value : undefined;
      dailyNotice = restoredDaily.ok ? '' : restoredDaily.error;
      dailyOutcome = undefined; dailyResultGame = game; dailyCopyNotice = '';
      const restoredPresets = loadDeploymentPresets(localStorage);
      presetCatalog = restoredPresets.ok ? restoredPresets.value : undefined;
      presetNotice = restoredPresets.ok ? '' : restoredPresets.error;
      presetDraftNames = {};
      legacyCampaign = loadCampaignProgress(localStorage);
      const progress = loadCampaignProgress(localStorage, NORTH_CORRIDOR_ID);
      if (progress.ok) campaignProgress = progress.value;
      battleSceneSettings = loadBattleSceneSettings(localStorage);
      actionSceneSettings = loadActionSceneSettings(localStorage);
      soundSettings = loadSoundSettings(localStorage); soundPlayer.setSettings(soundSettings); musicPreferences.reload(); musicPlayer.setSettings(musicPreferences.current);
      multiplayerPreferences.refresh(true);
      confirmEndTurnWithUnacted = localStorage.getItem(END_TURN_CONFIRM_KEY) !== 'false';
      localeLoaded = await changeLocale(localStorage.getItem('ministr.locale'), isCurrent).catch(() => false);
      if (!isCurrent()) return;
    }
    message = restored.ok ? 'バックアップを復元しました。保存一覧から再開できます。' : restored.error;
    if (!localeLoaded) message = translateText(message) + ' ' + featureLoadError();
    titleState.setNotice(message); render();
  });
  app.querySelectorAll<HTMLSelectElement>('[data-locale]').forEach(select => select.addEventListener('change', async () => {
    const revision = screens.revision;
    const panel = titleState.panel;
    const current = () => revision === screens.revision && panel === titleState.panel && !fourArmyScreen?.active;
    const selector = select.closest('.title-menu') ? '.title-menu [data-locale]' : '[data-locale]';
    const locale = select.value === 'en' ? 'en' : 'ja';
    const stored = rememberLocale(locale);
    try { if (!await changeLocale(locale)) return; }
    catch {
      if (!current()) return;
      message = featureLoadError(); titleState.setNotice(message); focusSelector = selector; render(); return;
    }
    if (!current()) {
      if (fourArmyScreen?.active) fourArmyScreen.refreshLocale();
      else render();
      return;
    }
    message = stored ? uiText.defaultInstruction : locale === 'en' ? 'Language applies to this tab only.' : '言語はこのタブだけに適用します。';
    focusSelector = selector;
    render();
  }));
  const guardCommand = (action: () => void) => () => { if (canCommand()) action(); };
  const guardMenu = (action: () => void) => () => { if (menuAllowed(matchContext())) action(); };
  // The header is redrawn after every CPU command, so a pointer press may land on
  // a button that is replaced before release and never becomes a click. Acting on
  // pointerdown keeps pause reliable at 4x; keyboard activation arrives as a
  // click with detail 0, and the redraw keeps focus on the button by its id.
  const onRedrawnButton = (selector: string, action: () => void) => {
    const button = app.querySelector<HTMLButtonElement>(selector);
    if (button) button.onpointerdown = event => { if (event.button === 0) { event.preventDefault(); action(); } };
    if (button) button.onclick = event => { if (event.detail === 0) action(); };
  };
  onRedrawnButton('#spectate-toggle', () => { if (spectatePaused) resumeSpectate(); else pauseSpectate(); });
  onRedrawnButton('#spectate-follow', () => {
    if (matchMode !== 'spectate' || replay) return;
    spectateFollow = !spectateFollow;
    pendingBoardCenter = undefined;
    if (spectateFollow) {
      spectateLocatedUnitId = undefined;
      const visible = new Set(shownPositions(game).map(key));
      const position = spectateLastAction && visible.has(key(spectateLastAction)) ? spectateLastAction
        : spectatorUnits(game, visible).find(unit => unit.owner === game.activePlayer)?.position;
      if (position) centerSpectatorOn(position);
    }
    message = spectateFollow ? uiText.spectateFollowOn : uiText.spectateFollowOff;
    render();
  });
  app.querySelector<HTMLSelectElement>('#spectate-locate-unit')?.addEventListener('change', event => {
    if (matchMode !== 'spectate' || replay) return;
    const id = (event.currentTarget as HTMLSelectElement).value;
    const unit = spectatorUnits(game, new Set(shownPositions(game).map(key)), showsWholeBoard(matchMode, spectateWholeBoard, false)).find(unit => unit.id === id);
    if (!unit) return;
    spectateFollow = false;
    spectateLocatedUnitId = unit.id;
    centerSpectatorOn(unit.position);
    message = uiText.spectateLocated(`${sideName('spectate', unit.owner)} ${escapeHtml(unitNames[unit.kind])}`);
    render();
  });
  onRedrawnButton('#spectate-whole-board', () => {
    if (matchMode !== 'spectate' || replay) return;
    spectateWholeBoard = !spectateWholeBoard;
    message = spectateWholeBoard ? uiText.spectateWholeBoardOn : uiText.spectateWholeBoardOff;
    render();
  });
  app.querySelector<HTMLButtonElement>('#skip-cpu')?.addEventListener('click', () => {
    if (!cpuSkipAllowed(matchContext())) return;
    cpuSkipRequested = true;
    pendingPresentationEffects = [];
    skipCpuImmediately?.();
  });
  app.querySelector('#open-production')?.addEventListener('click', () => openProductionMenu());
  app.querySelector('#mobile-production')?.addEventListener('click', () => openProductionMenu(undefined, '#mobile-production'));
  app.querySelector('#production-menu-close')?.addEventListener('click', closeProductionMenu);
  app.querySelector('#production-menu-backdrop')?.addEventListener('click', event => {
    if (event.target === event.currentTarget) closeProductionMenu();
  });
  app.querySelector<HTMLSelectElement>('#production-facility')?.addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    const facility = idleProductionFacilities(game, viewer(), selectedMap.productionRules).find(candidate => key(candidate.position) === value);
    if (!facility) return;
    selectedFacility = { ...facility.position };
    focusSelector = '#production-facility';
    render();
  });
  const multiSettings = app.querySelector('#title-settings');
  const tabOnly = getLocale() === 'en' ? 'Changes apply to this tab only.' : '設定はこのタブだけに適用します。';
  multiSettings?.querySelectorAll<HTMLInputElement>('[data-battle-scenes="multiArmy"], [data-action-scenes="multiArmy"]').forEach(input => {
    input.addEventListener('change', () => {
      const key = input.dataset.battleScenes ? 'battleScenes' : 'actionScenes';
      multiSettings.querySelector('#title-multi-scene-status')!.textContent = multiplayerPreferences.setScene(key, input.checked) ? '' : tabOnly;
    });
  });
  multiSettings?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-four-music]').forEach(input => {
    input.addEventListener(input.dataset.fourMusic === 'volume' ? 'input' : 'change', () => {
      const next = editFourArmyMusic(multiplayerPreferences.music, input);
      if (!next) return;
      multiSettings.querySelector('#title-four-music-status')!.textContent = multiplayerPreferences.setMusic(next) ? '' : tabOnly;
      multiSettings.querySelectorAll<HTMLSelectElement>('[data-four-music-army]').forEach(select => { select.disabled = !next.armyTracks; });
    });
  });
  app.querySelectorAll<HTMLInputElement>('[data-action-scenes="twoArmy"]').forEach(input => input.addEventListener('change', () => {
    actionSceneSettings = { ...actionSceneSettings, twoArmy: input.checked };
    if (!saveActionSceneSetting(localStorage, 'twoArmy', input.checked)) message = getLocale() === 'en' ? 'Capture and supply preference applies to this tab only.' : '占領・補給演出の設定はこのタブだけに適用します。';
    if (!input.checked) pendingHandoffActionScene = undefined;
    const close = !input.checked && activeTacticalScene && !('attacker' in activeTacticalScene);
    if (close) dismissTacticalScene(false);
    focusSelector = close ? '#action-scenes-twoArmy' : '#' + input.id;
    render();
    if (close && cpuInProgress) resumeCpuStep?.();
    else if (close && replay?.playing) scheduleReplay();
  }));
  app.querySelectorAll<HTMLInputElement>('[data-battle-scenes="twoArmy"]').forEach(input => input.addEventListener('change', () => {
    battleSceneSettings = { ...battleSceneSettings, twoArmy: input.checked };
    if (!saveBattleSceneSetting(localStorage, 'twoArmy', input.checked)) message = getLocale() === 'en' ? 'Battle scene preference applies to this tab only.' : 'バトルシーン設定はこのタブだけに適用します。';
    const close = !input.checked && activeTacticalScene && 'attacker' in activeTacticalScene;
    if (close) dismissTacticalScene(false);
    focusSelector = close ? '#battle-scenes-twoArmy' : '#' + input.id;
    render();
    if (close && cpuInProgress) resumeCpuStep?.();
    else if (close && replay?.playing) scheduleReplay();
  }));
  const updateSoundSettings = (next: SoundSettings) => {
    soundSettings = next;
    soundPlayer.setSettings(next);
    if (!saveSoundSettings(localStorage, next)) message = '効果音設定を保存できませんでした。';
  };
  app.querySelector<HTMLInputElement>('#sound-muted')?.addEventListener('change', event => {
    updateSoundSettings({ ...soundSettings, muted: !(event.currentTarget as HTMLInputElement).checked });
  });
  app.querySelector<HTMLInputElement>('#sound-volume')?.addEventListener('input', event => {
    updateSoundSettings({ ...soundSettings, volume: Number((event.currentTarget as HTMLInputElement).value) / 100 });
  });
  const updateMusicSettings = (change: Partial<MusicSettings>) => {
    const saved = musicPreferences.update(change);
    musicPlayer.setSettings(musicPreferences.current);
    syncMusicControls(app, musicPreferences.current);
    const notice = saved ? '' : translateText('BGM設定を保存できませんでした。');
    app.querySelectorAll<HTMLElement>('.music-settings-notice').forEach(element => { element.textContent = notice; });
    if (!saved) message = notice;
    return saved;
  };
  app.querySelectorAll<HTMLSelectElement>('[data-music-arrangement]').forEach(select => select.addEventListener('change', () => {
    if (!isMusicArrangement(select.value)) return;
    const saved = updateMusicSettings({ arrangement: select.value });
    if (select.id === 'title-four-music-arrangement') multiSettings!.querySelector('#title-four-music-status')!.textContent = saved ? '' : tabOnly;
  }));
  for (const prefix of ['music', 'title-music']) {
    app.querySelector<HTMLInputElement>(`#${prefix}-muted`)?.addEventListener('change', event => {
      updateMusicSettings({ muted: !(event.currentTarget as HTMLInputElement).checked });
    });
    app.querySelector<HTMLInputElement>(`#${prefix}-army-tracks`)?.addEventListener('change', event => {
      updateMusicSettings({ armyTracks: (event.currentTarget as HTMLInputElement).checked });
    });
    for (const suffix of ['track', 'blue-track']) app.querySelector<HTMLSelectElement>(`#${prefix}-${suffix}`)?.addEventListener('change', event => {
      const value = (event.currentTarget as HTMLSelectElement).value;
      const track = FIELD_TRACKS.find(candidate => candidate === value);
      if (track) updateMusicSettings({ [suffix === 'track' ? 'fieldTrack' : 'blueFieldTrack']: track });
    });
    app.querySelector<HTMLInputElement>(`#${prefix}-volume`)?.addEventListener('input', event => {
      updateMusicSettings({ volume: Number((event.currentTarget as HTMLInputElement).value) / 100 });
    });
  }
  app.querySelector<HTMLDetailsElement>('#terrain-legend')?.addEventListener('toggle', event => { terrainLegendOpen = (event.currentTarget as HTMLDetailsElement).open; });
  const changeBoardZoom = (step: number) => () => {
    const next = boardZoomIndex + step;
    if (next < 0 || next >= BOARD_ZOOM_LEVELS.length) return;
    boardZoomIndex = next;
    boardZoomAuto = false;
    titlePresentation.zoom = next;
    const state = replay?.state ?? game;
    if (!updateBoardZoomView(app, state.board.width, state.board.height, boardZoomIndex)) {
      focusSelector = boardTileSelector(focusedPosition);
      render();
      return;
    }
    if (matchMode === 'spectate' && !replay) {
      centerBoardOnPosition(app, focusedPosition);
      pendingBoardCenter = undefined;
      preventBoardFocusScroll = true;
    }
    // Match the full render's focus policy and invalidate its old focus tickets.
    renderGeneration++;
    focusSelector = undefined;
    const tile = app.querySelector<HTMLButtonElement>(boardTileSelector(focusedPosition));
    const target = tile && !tile.disabled ? tile : app.querySelector<HTMLElement>('#command-panel');
    if (!preventBoardFocusScroll && target === tile) tile?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    preventBoardFocusScroll = false;
    focusIfChanged(target, { preventScroll: true });
  };
  app.querySelector<HTMLButtonElement>('#board-zoom-out')?.addEventListener('click', changeBoardZoom(-1));
  app.querySelector<HTMLButtonElement>('#board-zoom-in')?.addEventListener('click', changeBoardZoom(1));
  app.querySelector<HTMLSelectElement>('#title-board-zoom')?.addEventListener('change', event => {
    if (!screens.titleOpen || replayMode) return;
    const zoom = parseMatchZoom((event.currentTarget as HTMLSelectElement).value);
    if (zoom !== undefined) {
      titlePresentation.zoom = zoom;
      setMatchZoom(zoom);
    }
    focusSelector = '#title-board-zoom';
    render();
  });
  app.querySelector<HTMLSelectElement>('#map')?.addEventListener('change', guardMenu(() => {
    if (!confirmReplaceMatch()) { render(); return; }
    campaignRun = undefined; campaignOutcome = undefined;
    resetGame(document.querySelector<HTMLSelectElement>('#map')!.value);
    message = '作戦ブリーフィングを確認してください。'; render();
  }));
  // Red's CPU is set from the header while paused, or on the briefing before the CPUs start.
  const bindDifficulty = (selector: string, apply: (level: CpuDifficulty) => void, allowed: () => boolean) => {
    const select = app.querySelector<HTMLSelectElement>(selector);
    if (select) select.onchange = () => {
      const level = parseCpuDifficulty(select.value);
      if (level && allowed()) apply(level);
      render();
    };
  };
  const menuOpen = () => menuAllowed(matchContext()) && !fixedMatchLocked();
  bindDifficulty('#difficulty', level => { difficulty = level; }, menuOpen);
  bindDifficulty('#red-difficulty', level => { redDifficulty = level; }, menuOpen);
  bindDifficulty('#briefing-red-difficulty', level => { redDifficulty = level; }, () => screens.briefingOpen && !fixedMatchLocked());
  bindDifficulty('#briefing-blue-difficulty', level => { difficulty = level; }, () => screens.briefingOpen && !fixedMatchLocked());
  for (const selector of ['#cpu-speed', '#title-cpu-speed']) {
    app.querySelector<HTMLSelectElement>(selector)?.addEventListener('change', event => {
      if (replayMode || (selector === '#title-cpu-speed' && !screens.titleOpen)) return;
      const next = parseCommandSpeed((event.currentTarget as HTMLSelectElement).value);
      if (next !== undefined) {
        cpuSpeed = next;
        titlePresentation.speed = next;
        message = `CPUの行動速度を ${cpuSpeed}x にしました。`;
      }
      focusSelector = selector;
      render();
    });
  }
  app.querySelector<HTMLSelectElement>('#briefing-board-zoom')?.addEventListener('change', event => {
    if (!screens.briefingOpen || matchMode !== 'spectate') return;
    const zoom = parseMatchZoom((event.currentTarget as HTMLSelectElement).value);
    if (zoom === undefined) { render(); return; }
    briefingPresentation = { ...(briefingPresentation ?? titlePresentation), zoom };
  });
  app.querySelector<HTMLSelectElement>('#briefing-cpu-speed')?.addEventListener('change', event => {
    if (!screens.briefingOpen || matchMode !== 'spectate') return;
    const speed = parseCommandSpeed((event.currentTarget as HTMLSelectElement).value);
    if (speed === undefined) { render(); return; }
    briefingPresentation = { ...(briefingPresentation ?? titlePresentation), speed };
  });
  document.querySelector<HTMLButtonElement>('#end')!.onclick = guardCommand(endPlayerTurn);
  app.querySelector<HTMLButtonElement>('#continue')?.addEventListener('click', guardMenu(() => { continueSavedGame(); render(); }));
  app.querySelector<HTMLButtonElement>('#save')?.addEventListener('click', guardMenu(() => {
    if (research) { saveResearchManually(); return; } else if (manualSaveTarget(matchMode) === 'slot') saveNamedSlot(); else if (!localStorage.getItem(MANUAL_SAVE_KEY) || window.confirm(translateText('手動セーブを上書きしますか？'))) persist(MANUAL_SAVE_KEY);
    render();
  }));
  app.querySelector<HTMLButtonElement>('#delete-save')?.addEventListener('click', guardMenu(() => { if (research || !matchSaveDeletionAllowed(matchMode) || !window.confirm(translateText('手動セーブとオートセーブを削除しますか？'))) return; const result = deleteSaves(localStorage); message = result.ok ? 'セーブデータを削除しました。' : result.error; render(); }));
  document.querySelector<HTMLButtonElement>('#save-new-slot')?.addEventListener('click', guardMenu(() => { saveNamedSlot(); render(); }));
  app.querySelectorAll<HTMLButtonElement>('.load-save-slot').forEach(button => button.addEventListener('click', () => {
    if (!screens.titleOpen && !menuAllowed(matchContext())) return;
    if (continueSavedGame(button.dataset.saveSlot)) titleState.leaveTitle(); else titleState.setNotice(message);
    render();
  }));
  app.querySelectorAll<HTMLButtonElement>('.delete-save-slot').forEach(button => button.addEventListener('click', () => {
    if ((!screens.titleOpen && !menuAllowed(matchContext())) || !window.confirm(translateText('このセーブを削除しますか？'))) return;
    const id = button.dataset.saveSlot ?? '';
    if (['manual', 'auto'].includes(id) && !matchSaveDeletionAllowed(matchMode)) return;
    const result = deleteSaveSlot(localStorage, id);
    message = result.ok ? 'セーブスロットを削除しました。' : result.error;
    render();
  }));
  app.querySelector<HTMLButtonElement>('#undo')?.addEventListener('click', guardCommand(() => {
    if (asyncBattle || !undoAllowed(matchMode)) return; const checkpoint = undoStack.pop(); if (checkpoint) { game = checkpoint.state; commandHistory.length = checkpoint.commandCount; selected = undefined; message = '1手戻しました。'; } render(); }));
  document.querySelector<HTMLButtonElement>('#open-editor')?.addEventListener('click', guardMenu(openEditorView));
  document.querySelector<HTMLButtonElement>('#editor-close')?.addEventListener('click', () => { screens.editorOpen = false; titleState.backToTitleIfOpenedThere(); render(); });
  document.querySelector<HTMLButtonElement>('#open-title')?.addEventListener('click', guardMenu(() => {
    titleState.openFromMatch(); render();
  }));
  bindTitleEvents(app, titleEventDeps);
  const favorites = app.querySelector<HTMLDetailsElement>('#title-favorites');
  favorites?.addEventListener('toggle', () => {
    if (!favorites.open) return;
    const host = favorites.querySelector<HTMLElement>('#title-presets')!;
    void import('./ui/matchPresetUi').then(m => {
      if (host.isConnected && favorites.open) m.showMatchPresets(host, multiplayerDependencies, openMatchPreset);
    }, () => { host.textContent = featureLoadError(); });
  });
  const favorite = app.querySelector<HTMLButtonElement>('#save-match-preset');
  favorite?.addEventListener('click', () => {
    const status = favorite.nextElementSibling!;
    if (deployment && !deployment.ok) { status.textContent = deployment.error; return; }
    void import('./ui/matchPresetUi').then(m => {
      if (!favorite.isConnected || !screens.briefingOpen || !comparable()) return;
      status.textContent = m.saveMatchPreset(multiplayerDependencies, {
        format: 'classic', map: selectedMap.id, mode: matchMode, human: humanPlayer, difficulty, redDifficulty, policies: cpuPolicies,
        finiteSupplies, tactics: !!game.tactics, deploymentTrial: usesDeploymentTrial(game), transportTrial: game.transportTrial,
        presentation: matchMode === 'spectate' ? briefingPresentation ?? titlePresentation : undefined,
        choices: deploymentChoices, placements: canPositionDeployment() ? deploymentPlacements : undefined,
      });
    }, () => { status.textContent = featureLoadError(); });
  });
  const briefingZoom = app.querySelector<HTMLButtonElement>('[data-briefing-zoom]');
  briefingZoom?.addEventListener('click', () => toggleBriefingPreview(briefingZoom));
  app.querySelectorAll<HTMLInputElement>('input[name="briefing-match-variants"]').forEach(input => input.addEventListener('change', () => {
    if (!screens.briefingOpen || campaignRun || fixedMatchLocked()) return;
    const map = multiplayerVariant(selectedMap.id);
    const count = map && armyCountOptions(map).find(value => String(value) === input.value);
    if (!map || !count) return;
    const mode = matchMode;
    void showMultiplayer(screen => {
      screen.open({ map, count, mode, presentation: briefingPresentation, ending: briefingEnding });
      screen.root.querySelector<HTMLElement>('#four-variants input:checked')?.focus({ preventScroll: true });
    }, '#briefing-match-variants input:checked');
  }));
  app.querySelector<HTMLButtonElement>('#title-resume-multiplayer')?.addEventListener('click', () => {
    if (screens.titleOpen) fourArmyScreen?.resumeFromTitle();
  });
  app.querySelectorAll<HTMLButtonElement>('[data-multiplayer-save]').forEach(button => button.addEventListener('click', () => {
    void resumeMultiplayerSlot(button.dataset.multiplayerSave ?? '');
  }));
  for (const mode of ['resume', 'replay'] as const) {
    app.querySelector<HTMLButtonElement>(`#title-record-${mode}`)?.addEventListener('click', () => {
      if (!screens.titleOpen || !pendingMultiplayerRecord || localStorage.conflicted) return;
      const record = pendingMultiplayerRecord;
      void showMultiplayer(screen => {
        if (record !== pendingMultiplayerRecord || localStorage.conflicted) return;
        const error = screen.openVerifiedRecord(record, mode);
        if (!error) { pendingMultiplayerRecord = undefined; return; }
        titleState.setNotice(error); focusSelector = `#title-record-${mode}`; render();
      }, `#title-record-${mode}`);
    });
  }
  app.querySelector<HTMLButtonElement>('#title-record-cancel')?.addEventListener('click', () => {
    pendingMultiplayerRecord = undefined; titleState.setNotice(''); focusSelector = '#title-import-replay'; render();
  });
  if (screens.editorOpen && renderEditorView) {
    app.querySelector('#editor-go-board')?.addEventListener('click', () => {
      const board = app.querySelector<HTMLElement>('#editor-board-viewport');
      board?.scrollIntoView({ block: 'start', inline: 'nearest' });
      board?.focus({ preventScroll: true });
    });
    // Keep the existing compact editor markup while adding the production rule
    // as a real form control. The value is part of the exported scenario data.
    const editorFields = app.querySelector<HTMLElement>('.editor-fields');
    if (editorFields && !editorFields.querySelector('#editor-production-rule')) {
      const label = document.createElement('label');
      label.textContent = translateText('生産ルール');
      const select = document.createElement('select');
      select.id = 'editor-production-rule';
      for (const rule of productionRules) {
        const option = document.createElement('option');
        option.value = rule;
        option.textContent = translateText(rule === 'facility-v2' ? '工場・空港・港湾を分離' : '旧形式（工場で航空機を生産）');
        option.selected = rule === editor.data.productionRules;
        select.append(option);
      }
      label.append(select);
      const victory = editorFields.querySelector('#editor-victory')?.parentElement;
      if (victory) editorFields.insertBefore(label, victory);
      else editorFields.append(label);
    }
    const field = <T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector: string) => app.querySelector<T>(selector)!;
    app.querySelector('#editor-undo')?.addEventListener('click', () => { editor = editorHistory.undo(editor); render(); });
    app.querySelector('#editor-redo')?.addEventListener('click', () => { editor = editorHistory.redo(editor); render(); });
    app.querySelector('#editor-paint')?.addEventListener('change', () => { paintMode = field<HTMLSelectElement>('#editor-paint').value as PaintMode; });
    app.querySelector('#editor-resize')?.addEventListener('click', () => {
      const width = Number(field<HTMLInputElement>('#editor-width').value);
      const height = Number(field<HTMLInputElement>('#editor-height').value);
      if (![width, height].every(value => Number.isSafeInteger(value) && value >= 2 && value <= 32)) {
        editorNotice = '幅・高さは2〜32の整数で入力してください。';
        render();
        return;
      }
      const currentWidth = editor.data.board.width;
      const currentHeight = editor.data.board.height;
      if (width === currentWidth && height === currentHeight) {
        editorNotice = '盤面サイズに変更はありません。';
        render();
        return;
      }
      const shrinking = width < currentWidth || height < currentHeight;
      if (shrinking && !window.confirm(translateText('範囲外の地形と部隊を削除してサイズを変更しますか？元に戻せます。'))) return;
      const cropped = editor.data.victoryConditions.flatMap(condition => condition.type === 'hold' || condition.type === 'control' || isEvacuationCondition(condition)
        ? condition.positions.filter(position => position.x >= width || position.y >= height).map(position => `(${Number(position.x) + 1}, ${Number(position.y) + 1})`)
        : []);
      commitEditor(resizeEditor(editor, width, height));
      editorNotice = cropped.length ? `盤面外になる保持目標があります: ${cropped.join('、')}。勝利条件を修正してください。` : shrinking ? '盤面を縮小しました。範囲外の地形と部隊は削除されました。' : '盤面サイズを変更しました。';
      render();
    });
    app.querySelector('#editor-theme')?.addEventListener('change', () => { commitEditor({ ...editor, data: { ...editor.data, theme: field<HTMLSelectElement>('#editor-theme').value as ScenarioTheme } }); });
    app.querySelector('#editor-load')?.addEventListener('click', () => {
      const map = scenarioById(field<HTMLSelectElement>('#editor-catalog').value);
      if (map) { commitEditor({ ...editor, data: scenarioDefinitionToData(map) }); render(); }
    });
    app.querySelector('#editor-duplicate')?.addEventListener('click', () => {
      commitEditor({ ...editor, data: { ...structuredClone(editor.data), id: 'copy-' + Date.now().toString(36), name: editor.data.name + ' 複製' } }); render();
    });
    app.querySelector('#editor-delete')?.addEventListener('click', () => {
      const id = field<HTMLSelectElement>('#editor-catalog').value;
      const result = deleteCustomMapWithConfirmation(id);
      if (!result) return;
      editorNotice = result.ok ? 'マップを削除しました。' : result.error; render();
    });
    app.querySelector('#editor-save')?.addEventListener('click', () => {
      if (scenarioById(editor.data.id) && !window.confirm(translateText('同じIDのマップを更新しますか？以前の対局は旧定義で再現されます。'))) return;
      const result = saveCustomScenario(localStorage, editor.data);
      editorNotice = result.ok ? '下書きを保存しました。開始前にプレイ可能性を検証してください。' : result.error; render();
    });
    app.querySelector('#editor-add-objective')?.addEventListener('click', () => {
      if (editor.data.victoryConditions.length >= 32) return;
      commitEditor({ ...editor, data: { ...editor.data, victoryConditions: [...editor.data.victoryConditions, structuredClone(editor.data.victoryConditions[0]!)] } }); render();
    });
    app.querySelector('#editor-remove-objective')?.addEventListener('click', () => {
      if (editor.data.victoryConditions.length <= 1) return;
      commitEditor({ ...editor, data: { ...editor.data, victoryConditions: editor.data.victoryConditions.slice(0, -1) } }); render();
    });
    field<HTMLSelectElement>('#editor-tool').onchange = () => {
      const tool = field<HTMLSelectElement>('#editor-tool').value;
      if (tool !== 'terrain' && tool !== 'unit' && tool !== 'eraseUnit') return;
      editor = { ...editor, tool };
      app.querySelector<HTMLElement>('.editor-workspace')!.dataset.editorTool = tool;
    };
    field<HTMLSelectElement>('#editor-terrain').onchange = () => { editor = { ...editor, terrain: field<HTMLSelectElement>('#editor-terrain').value as TerrainKind }; };
    field<HTMLSelectElement>('#editor-owner').onchange = () => { const value = field<HTMLSelectElement>('#editor-owner').value; editor = { ...editor, owner: value === '' ? undefined : value as PlayerId }; };
    field<HTMLSelectElement>('#editor-unit-kind').onchange = () => { editor = { ...editor, unitKind: field<HTMLSelectElement>('#editor-unit-kind').value as UnitKind }; };
    field<HTMLSelectElement>('#editor-unit-owner').onchange = () => { editor = { ...editor, unitOwner: field<HTMLSelectElement>('#editor-unit-owner').value as PlayerId }; };
    for (const selector of ['#editor-id', '#editor-name', '#editor-briefing', '#editor-gold'])
      field<HTMLInputElement | HTMLTextAreaElement>(selector).addEventListener('blur', () => editorHistory.finishGroup());
    field<HTMLInputElement>('#editor-id').oninput = () => { commitEditor({ ...editor, data: { ...editor.data, id: field<HTMLInputElement>('#editor-id').value } }, 'field:id'); };
    field<HTMLInputElement>('#editor-name').oninput = () => { commitEditor({ ...editor, data: { ...editor.data, name: field<HTMLInputElement>('#editor-name').value } }, 'field:name'); };
    field<HTMLTextAreaElement>('#editor-briefing').oninput = () => { commitEditor({ ...editor, data: { ...editor.data, briefing: field<HTMLTextAreaElement>('#editor-briefing').value } }, 'field:briefing'); };
    field<HTMLInputElement>('#editor-gold').oninput = () => { commitEditor({ ...editor, data: { ...editor.data, startingGold: Number(field<HTMLInputElement>('#editor-gold').value) } }, 'field:gold'); };
    field<HTMLSelectElement>('#editor-production-rule').onchange = () => { commitEditor({ ...editor, data: { ...editor.data, productionRules: field<HTMLSelectElement>('#editor-production-rule').value as ProductionRule } }); };
    const updateVictory = () => setEditorVictory(field<HTMLSelectElement>('#editor-victory').value as VictoryCondition['type'], Number(field<HTMLInputElement>('#editor-victory-target').value));
    field<HTMLSelectElement>('#editor-victory').onchange = () => { updateVictory(); render(); };
    app.querySelector<HTMLInputElement>('#editor-victory-units')?.addEventListener('change', updateVictory);
    app.querySelector<HTMLButtonElement>('#editor-use-exit')?.addEventListener('click', () => {
      const condition = editor.data.victoryConditions[0];
      if (condition && isEvacuationCondition(condition)) commitEditor({ ...editor, data: { ...editor.data, victoryConditions: [{ ...condition, positions: [{ ...editor.selected }] }, ...editor.data.victoryConditions.slice(1)] } });
      render();
    });
    field<HTMLInputElement>('#editor-victory-target').oninput = updateVictory;
    app.querySelectorAll<HTMLButtonElement>('.editor-tile').forEach(tile => tile.addEventListener('click', () => {
      commitEditor(paintEditor(editor, { x: Number(tile.dataset.editorX), y: Number(tile.dataset.editorY) }, paintMode));
      focusSelector = `.editor-tile[data-editor-x="${tile.dataset.editorX}"][data-editor-y="${tile.dataset.editorY}"]`;
      editorNotice = '盤面を更新しました。'; render();
    }));
    document.querySelector<HTMLButtonElement>('#editor-export')?.addEventListener('click', () => {
      field<HTMLTextAreaElement>('#editor-json').value = exportScenarioEditorJson(editor);
      editorNotice = 'JSONを書き出しました。';
      const notice = app.querySelector<HTMLElement>('#editor-notice');
      if (notice) { notice.hidden = false; notice.textContent = editorNotice; }
    });
    document.querySelector<HTMLButtonElement>('#editor-import')?.addEventListener('click', () => {
      const imported = importScenarioEditorJson(field<HTMLTextAreaElement>('#editor-json').value, editor);
      if (imported.ok) { commitEditor(imported.value); editorNotice = 'JSONを反映しました。'; }
      else editorNotice = imported.error;
      render();
    });
    document.querySelector<HTMLButtonElement>('#editor-validate')?.addEventListener('click', () => {
      const issues = inspectEditorScenario(editor);
      editorNotice = issues.length ? issues.map(issue => `${issue.severity === 'error' ? 'エラー' : '注意'}: ${translateText(issue.message)}`).join('\n') : '形式とプレイ可能性の検査に成功しました。';
      render();
    });
    document.querySelector<HTMLButtonElement>('#editor-start')?.addEventListener('click', () => {
      const issues = inspectEditorScenario(editor);
      if (issues.some(issue => issue.severity === 'error')) { editorNotice = issues.map(issue => issue.message).join('\n'); render(); return; }
      if (!confirmReplaceMatch()) return;
      if (scenarioById(editor.data.id) && !window.confirm(translateText('保存済みマップを更新して開始しますか？'))) return;
      const saved = saveCustomScenario(localStorage, editor.data);
      if (!saved.ok) { editorNotice = saved.error; render(); return; }
      campaignRun = undefined;
      campaignOutcome = undefined;
      screens.editorOpen = false;
      titleState.clearReturn();
      resetGame(saved.value.id);
      message = 'カスタムシナリオを保存して開始しました。';
      render();
    });
  }
  boardInput.update(app.querySelector<HTMLElement>('.board'), replayMode || boardCovered ? undefined : {
    click(position, event) {
      if (assist?.intercept(position) || assist?.isPlanning) return;
      // In confirmation mode, an invalid destination must never issue an attack or a move.
      if (assist?.isPreviewing && !game.units.some(unit => unit.owner === me && unit.position && key(unit.position) === key(position))) return;
      focusedPosition = position;
      focusSelector = boardTileSelector(position);
      // Focus the connected tile before redraws invalidate layout. A replaced
      // board still uses the existing post-render fallback below.
      focusIfChanged(app.querySelector<HTMLElement>(boardTileSelector(position)), { preventScroll: true });
      act(position, isTouchBoardClick(event));
      if (!unitActionMenu.ownsFocus && !bridgePending?.destination && !productionMenuOpen) {
        focusIfChanged(app.querySelector<HTMLElement>(boardTileSelector(focusedPosition)), { preventScroll: true });
      }
    },
    key: handleBoardKey,
    focus(position) {
      if (focusedPosition.x === position.x && focusedPosition.y === position.y) return;
      focusedPosition = position;
      refreshFocusedTileViews();
    },
  });
  const assistBoard = app.querySelector<HTMLElement>('.board');
  const assistViewport = app.querySelector<HTMLElement>('#board-viewport');
  const readOnly = replay ? !replay.playing : spectating && spectatePaused;
  if (!readOnly || inspected?.state !== renderedGame || inspected.viewer !== me) inspected = undefined;
  if (!assist || !assistBoard || !assistViewport || concealed || boardCovered || wholeBoardShown || editorOverlay || gameOverOverlay || activeTacticalScene ||
      renderedGame.winner || renderedGame.draw || (!canAct && !readOnly)) {
    inspected = undefined;
    assist?.clear();
  } else {
    const en = getLocale() === 'en';
    const locked = !!(bridgePending || reconTargeting || fortifyPending || unloadingTarget || activeLoading || productionMenuOpen);
    const id = readOnly ? inspected?.id : selected;
    if (canAct && confirmEndTurnWithUnacted && !unactedUnits.length) {
      const available = assist.production(renderedGame, me);
      if (available) app.querySelector('.hud-funds')?.append(en ? ` · Production sites ${available}` : ` · 生産可能施設 ${available}`);
    }
    const { units, preview } = assist.options(renderedGame, me, id, readOnly, unactedUnits, loadingOrders, en);
    const choose = (unitId: string) => {
      const target = units.find(u => u.id === unitId);
      if (!target) return;
      if (readOnly) {
        inspected = { state: renderedGame, viewer: me, id: target.id };
        render();
        centerBoardOnPosition(app, target.position);
      } else if (canCommand()) {
        selected = target.id;
        selectedFacility = undefined;
        message = `${unitNames[target.kind]}を選択しました。`;
        focusBoardPosition(target.position);
      }
    };
    assist.update({
      root: app, board: assistBoard, viewport: assistViewport, storage: localStorage, en, label: sideName('hotseat', me),
      report: recordedContacts?.ok ? assist.reports.get(me,en) : { round: renderedGame.turn, partial: true, items: [] },
      miniMap: assist.miniMap(renderedGame, me),
      organizer: canAct && !readOnly && !locked ? assist.roster(initialState, renderedGame, me, productionRule, commandHistory.length,
        unit => {
          if (game !== renderedGame || !canCommand() || !unit.position) return;
          unitActionMenu.close();
          selected = unit.hasActed ? undefined : unit.id;
          selectedFacility = undefined;
          focusBoardPosition(unit.position);
          centerBoardOnPosition(app, unit.position);
        },
        ({factory, kind}) => {
          if (game !== renderedGame || !canCommand()) return;
          if (localStorage.checkForChanges()) { pauseForStorageConflict(); return; }
          if (dispatch({type:'produce', factory, kind}, true)) {
            selected = selectedFacility = undefined;
            unitActionMenu.close();
            message = en ? 'Queued unit produced.' : '予約した部隊を生産しました。';
          }
          render();
        }) : undefined,
      commander: canAct && !readOnly && !locked && !campaignRun && !research && !fixedMatchLocked() && selectedMap.id !== 'training' && selectedMap.id !== SEA_AIR_TRAINING_ID
        ? () => assist?.commander(initialState, me, en, sideName('hotseat', me), app, cpuPlanner,
          () => screens.current === 'battle' && canCommand() && !localStorage.conflicted ? game : undefined,
          command => {
            if (localStorage.checkForChanges()) { pauseForStorageConflict(); return false; }
            if (!dispatch(command, true)) return false;
            selected = selectedFacility = undefined;
            unitActionMenu.close();
            message = en ? 'Delegated order issued.' : '委任した命令を実行しました。';
            render();
            return true;
          }, () => !!activeTacticalScene)
        : undefined,
      planning: !readOnly && canAct && !locked ? assist.planning(initialState, renderedGame, me) : undefined,
      auto: canAct && reportPending, locked, key: renderedGame, selection: id, readonly: readOnly,
      zoom: { get value() { return boardZoomIndex; }, restore: zoom => {
        boardZoomIndex = zoom; titlePresentation.zoom = zoom;
        updateBoardZoomView(app, renderedGame.board.width, renderedGame.board.height, zoom);
      } },
      batchWait: canAct && !readOnly && !locked ? ids => {
        if (game !== renderedGame || !canCommand() || activeTacticalScene || !ids.length) return;
        if (localStorage.checkForChanges()) { pauseForStorageConflict(); return; }
        if (!withinInteractiveMatchBudget(initialState, game, commandHistory.length + ids.length)) {
          message = en ? 'Command limit exceeded.' : '命令数の上限を超えます。';
          render();
          return;
        }
        const steps: { command: GameCommand; state: GameState }[] = [];
        let state = game;
        for (const unitId of ids) {
          const command: GameCommand = { type: 'wait', unitId };
          const result = applyGameCommand(state, command);
          if (!result.ok) { message = commandErrorMessage(result.error); render(); return; }
          state = result.value;
          steps.push({ command, state });
        }
        if (asyncBattle && !commitOrders(steps.map(step => step.command))) { render(); return; }
        checkpointUndo();
        for (const step of steps) publishCommand(step.command, step.state);
        selected = selectedFacility = undefined;
        unitActionMenu.close();
        message = en ? ids.length + ' units waited.' : ids.length + '部隊が待機しました。';
        render();
      } : undefined,
      nav: {
        units: units.map(u => ({ id: u.id, kind: u.kind, position: u.position, label: `${unitNames[u.kind]} (${u.position.x + 1}, ${u.position.y + 1}) · HP ${u.hp}` })),
        select: choose,
        next: () => { if (units.length) choose(units[(units.findIndex(u => u.id === id) + 1) % units.length]!.id); },
      },
      preview: !locked && preview ? {
        ...preview,
        commit: readOnly ? undefined : p => {
          if (game !== renderedGame || !canCommand() || selected !== id) return;
          focusedPosition = p;
          focusSelector = boardTileSelector(p);
          act(p, false);
        },
      } : undefined,
    });
    if (canAct) reportPending = false;
  }
  bindLogisticsRoster(app, render, command => { if (canAct && !replayMode) { focusSelector = document.activeElement?.id ? `#${CSS.escape(document.activeElement.id)}` : undefined; dispatch(command, true); render(); } }, id => {
    const unit = renderedGame.units.find(u => u.id === id && u.owner === me);
    const deployed = unit && (isDeployedUnit(unit) ? unit : renderedGame.units.find(u => u.id === unit.embarkedIn));
    if (deployed && isDeployedUnit(deployed)) { selected = deployed.id; focusBoardPosition(deployed.position); }
  });
  if (!replayMode) {
    app.querySelectorAll<HTMLButtonElement>('.unit-queue-item').forEach(button => button.addEventListener('click', guardCommand(() => {
      const unit = game.units.find(candidate => candidate.id === button.dataset.unitId);
      if (!unit || !isDeployedUnit(unit) || unit.owner !== viewer() || unit.hasActed) return;
      selected = unit.id;
      message = `${escapeHtml(unitNames[unit.kind])}を選択しました。`;
      focusedPosition = { ...unit.position };
      focusSelector = `.tile[data-x="${unit.position.x}"][data-y="${unit.position.y}"]`;
      render();
    })));
    document.querySelector<HTMLButtonElement>('#next-unit')?.addEventListener('click', guardCommand(selectNextUnactedUnit));
    document.querySelector<HTMLInputElement>('#confirm-end-turn')?.addEventListener('change', event => {
      confirmEndTurnWithUnacted = (event.currentTarget as HTMLInputElement).checked;
      try { localStorage.setItem(END_TURN_CONFIRM_KEY, String(confirmEndTurnWithUnacted)); }
      catch { message = '設定を保存できませんでした。'; render(); return; }
      message = confirmEndTurnWithUnacted ? 'ターン終了時の未行動部隊確認を有効にしました。' : 'ターン終了時の未行動部隊確認を無効にしました。';
      render();
    });
    app.querySelectorAll<HTMLButtonElement>('.produce').forEach(button => button.onclick = guardCommand(() => {
      const kind = button.dataset.kind as UnitKind;
      const facilities = idleProductionFacilities(game, viewer(), selectedMap.productionRules);
      const chosen = selectedFacility && facilities.find(facility => key(facility.position) === key(selectedFacility!));
      const facility = chosen ?? facilities.find(candidate => candidate.kinds.includes(kind));
      if (!facility || !facility.kinds.includes(kind)) {
        message = chosen
          ? `${escapeHtml(terrainNames[chosen.kind])} (${Number(chosen.position.x) + 1}, ${Number(chosen.position.y) + 1}) では${escapeHtml(unitNames[kind])}を生産できません。`
          : '生産可能な空き施設がありません。';
        render();
        return;
      }
      if (!productionMenuOpen) {
        openProductionMenu(facility.position, `.produce-${kind}`);
        return;
      }
      if (dispatch({ type: 'produce', factory: { ...facility.position }, kind }, true)) {
        message = `${escapeHtml(terrainNames[facility.kind])} (${Number(facility.position.x) + 1}, ${Number(facility.position.y) + 1}) で${escapeHtml(unitNames[kind])}を生産しました。`;
        // The new unit occupies the facility, so the chosen target is spent.
        const remaining = idleProductionFacilities(game, viewer(), selectedMap.productionRules);
        const next = remaining.find(candidate => candidate.kinds.includes(kind)) ?? remaining[0];
        selectedFacility = productionMenuOpen && next ? { ...next.position } : undefined;
      }
      if (productionMenuOpen) productionNotice = message;
      render();
    }));
    document.querySelector<HTMLButtonElement>('#clear-production-facility')?.addEventListener('click', guardCommand(() => {
      selectedFacility = undefined;
      message = '生産先を自動選択に戻しました。';
      render();
    }));
    const captureSelected = guardCommand(captureClassicUnit);
    document.querySelector<HTMLButtonElement>('#capture')?.addEventListener('click', captureSelected);
    const waitSelected = guardCommand(waitClassicUnit);
    document.querySelector<HTMLButtonElement>('#wait')?.addEventListener('click', waitSelected);
    document.querySelector<HTMLButtonElement>('#evacuate-unit')?.addEventListener('click', guardCommand(() => {
      if (selected && dispatch({ type: 'evacuate', unitId: selected }, true)) { message = '部隊が脱出地点から撤退しました。'; selected = undefined; }
      render();
    }));
    document.querySelector<HTMLButtonElement>('#mobile-wait')?.addEventListener('click', waitSelected);
    // The fixed bar mirrors existing controls rather than owning any new rule.
    document.querySelector<HTMLButtonElement>('#mobile-capture')?.addEventListener('click', captureSelected);
    document.querySelector<HTMLButtonElement>('#mobile-next-unit')?.addEventListener('click', guardCommand(selectNextUnactedUnit));
    document.querySelector<HTMLButtonElement>('#mobile-end')?.addEventListener('click', guardCommand(() => endPlayerTurn(true)));
    document.querySelector<HTMLButtonElement>('#mobile-panel')?.addEventListener('click', () => {
      const panel = app.querySelector<HTMLElement>('#command-panel');
      openContextSheet(panel);
    });
    app.querySelectorAll<HTMLButtonElement>('.merge').forEach(button => button.addEventListener('click', guardCommand(() => {
      if (selected && dispatch({ type: 'merge', unitId: selected, targetId: button.dataset.targetId! }, true)) {
        message = 'ユニットが合流しました。';
        selected = undefined;
      }
      render();
    })));
    document.querySelector<HTMLButtonElement>('#tactical-ambush')?.addEventListener('click', guardCommand(() => {
      const slot = Number(document.querySelector<HTMLButtonElement>('#tactical-ambush')?.dataset.slot);
      if (selected) dispatch({ type: 'ambush', unitId: selected, weaponSlot: slot === 1 ? 1 : 0 }, true);
      render();
    }));
    document.querySelector<HTMLButtonElement>('#tactical-dive')?.addEventListener('click', guardCommand(() => { if (selected) dispatch({ type: 'dive', unitId: selected }, true); render(); }));
    app.querySelectorAll<HTMLButtonElement>('.embark').forEach(button => button.addEventListener('click', guardCommand(() => {
      const order = loadingByTransport.get(button.dataset.transportId ?? '');
      if (!order) return;
      if (order.move) offerClassicLoading(order);
      else confirmClassicLoading(order);
    })));
    app.querySelectorAll<HTMLFormElement>('[data-cargo-action]').forEach(form => form.addEventListener('submit', event => {
      event.preventDefault();
      if (!canCommand()) return;
      const command = readTransportCargo(form);
      if (!command || command.transportId !== selected) return;
      const before = game.units;
      if (!dispatch(command, true)) { showCargoError(form, translateText(message)); return; }
      finishSeaAirCargo(form);
      finishClassicCargo(command.transportId, cargoResultMessage(command, before, game.units));
      render();
    }));
    app.querySelectorAll<HTMLButtonElement>('[data-cargo-board-unload]').forEach(button => button.addEventListener('click',
      guardCommand(() => beginClassicUnloading(button.dataset.cargoBoardUnload ?? '', button.closest('form') ?? undefined))));
    app.querySelector<HTMLButtonElement>('#cancel-cargo-unload')?.addEventListener('click', cancelClassicUnloading);
  }
  document.querySelector<HTMLInputElement>('#title-tactical-preset')?.addEventListener('change', event => { tacticalPreset = (event.currentTarget as HTMLInputElement).checked; render(); });
  document.querySelector<HTMLButtonElement>('#restart')?.addEventListener('click', guardMenu(() => {
    if (research) { retryCurrentResearch(); return; }
    if (!confirmReplaceMatch()) return;
    const prior = comparable() ? { conditions: rematchConditions(), game, count: commandHistory.length } : undefined;
    resetGame(selectedMap.id, restartDefinition(), humanPlayer, initialState);
    if (prior) prepareComparison(review => review.comparison.begin(prior.conditions, review.finish(prior.game, prior.count)));
    message = 'ユニットを選択して行動してください。'; render();
  }));
  document.querySelector<HTMLButtonElement>('#open-campaign')?.addEventListener('click', guardMenu(openCampaignMenu));
  document.querySelector<HTMLButtonElement>('#open-campaign-briefing')?.addEventListener('click', guardMenu(openCampaignMenu));
  document.querySelector<HTMLButtonElement>('#campaign-close')?.addEventListener('click', () => {
    screens.campaignMenuOpen = false;
    screens.briefingOpen = campaignReturnToBriefing;
    campaignReturnToBriefing = false;
    titleState.backToTitleIfOpenedThere();
    render();
  });
  document.querySelector<HTMLButtonElement>('#campaign-skirmish')?.addEventListener('click', () => {
    if (campaignRun && !confirmReplaceMatch()) return;
    const campaignScenarioId = campaignRun?.scenarioId;
    campaignRun = undefined; campaignOutcome = undefined; screens.campaignMenuOpen = false;
    if (campaignScenarioId) resetGame(maps[0]!.id);
    screens.briefingOpen = campaignScenarioId !== undefined || campaignReturnToBriefing; campaignReturnToBriefing = false;
    message = '単体戦モードに戻りました。戦域を自由に選択できます。';
    titleState.backToTitleIfOpenedThere();
    render();
  });
  app.querySelectorAll<HTMLButtonElement>('.campaign-start, [data-campaign-sea-air]').forEach(button => {
    button.addEventListener('click', () => startCampaignScenario(button.dataset.campaignId ?? '', undefined, button.hasAttribute('data-campaign-sea-air')));
  });
  document.querySelector<HTMLButtonElement>('#campaign-retry')?.addEventListener('click', () => {
    if (campaignRun?.attemptId) startCampaignScenario(campaignRun.scenarioId, selectedMap);
  });
  document.querySelector<HTMLButtonElement>('#campaign-next')?.addEventListener('click', () => {
    if (campaignOutcome?.nextScenarioId) startCampaignScenario(campaignOutcome.nextScenarioId);
  });
  document.querySelector<HTMLButtonElement>('#campaign-back')?.addEventListener('click', () => {
    screens.campaignMenuOpen = true;
    campaignReturnToBriefing = false;
    render();
  });
  document.querySelector<HTMLButtonElement>('#view-replay')?.addEventListener('click', guardMenu(() => {
    const created = completedReplay();
    if (!created.ok) { message = created.error; render(); return; }
    beginReplay(created.value);
  }));
  document.querySelector<HTMLButtonElement>('#export-replay')?.addEventListener('click', guardMenu(downloadReplay));
  app.querySelector<HTMLButtonElement>('#import-replay')?.addEventListener('click', guardMenu(() => document.querySelector<HTMLInputElement>('#replay-file')!.click()));
  app.querySelector<HTMLInputElement>('#replay-file')?.addEventListener('change', chooseReplayFile);
  document.querySelector<HTMLButtonElement>('#replay-toggle')?.addEventListener('click', () => {
    if (!replay) return;
    if (replay.playing) {
      replay.playing = false;
      commandScheduler.cancel();
    } else if (replay.file.commands.length > 0) {
      if (replay.index >= replay.file.commands.length) {
        replay.state = { ...structuredClone(replay.file.initialState), scenarioId: replay.file.mapId };
        replay.index = 0;
        message = 'リプレイを最初から再生します。';
      }
      replay.playing = true;
      scheduleReplay();
    }
    render();
  });
  const seekReplay = (index: number) => {
    if (!replay) return;
    const result = replay.timeline.seek(index);
    if (!result.ok) { message = result.error; render(); return; }
    commandScheduler.cancel(); dismissTacticalScene(false); pendingPresentationEffects = [];
    replay.playing = false; replay.state = result.value; replay.index = index; render();
  };
  app.querySelector('#replay-back')?.addEventListener('click', () => { if (replay) seekReplay(replay.index - 1); });
  app.querySelector<HTMLInputElement>('#replay-seek')?.addEventListener('change', event => seekReplay(Number((event.currentTarget as HTMLInputElement).value)));
  app.querySelectorAll<HTMLButtonElement>('.replay-event').forEach(button => button.addEventListener('click', () => seekReplay(Number(button.dataset.index))));
  app.querySelector<HTMLSelectElement>('#replay-viewpoint')?.addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (replay && (value === 'red' || value === 'blue' || value === 'all')) { replay.viewpoint = value; render(); }
  });
  document.querySelector<HTMLButtonElement>('#replay-step')?.addEventListener('click', () => { if (replay && !replay.playing) advanceReplay(); });
  document.querySelector<HTMLSelectElement>('#replay-speed')?.addEventListener('change', event => {
    if (!replay) return;
    replay.speed = Number((event.currentTarget as HTMLSelectElement).value) as ReplayRuntime['speed'];
    if (replay.playing) scheduleReplay();
    render();
  });
  document.querySelector<HTMLButtonElement>('#replay-exit')?.addEventListener('click', leaveReplay);
  app.querySelectorAll<HTMLInputElement>('input[name="human-player"]').forEach(input => input.addEventListener('change', () => {
    if (!screens.briefingOpen || commandHistory.length || matchMode !== 'cpu' || !canChooseHumanPlayer() || (input.value !== 'red' && input.value !== 'blue')) return;
    humanPlayer = input.value;
    focusSelector = `#${input.id}`;
    render();
  }));

  app.querySelectorAll<HTMLInputElement>('input[name="match-mode"]').forEach(input => input.addEventListener('change', () => {
    // The format can only change on the briefing, before any command is played.
    if (screens.briefingOpen && commandHistory.length === 0 && !campaignRun && !fixedMatchLocked()) matchMode = parseMatchMode(input.value);
    render();
  }));
  app.querySelectorAll<HTMLButtonElement>('.campaign-veteran-rename').forEach(button => button.addEventListener('click', () => {
    if (!screens.campaignMenuOpen) return;
    const stageId = button.dataset.veteranStage!;
    const index = Number(button.dataset.veteranIndex);
    const input = [...app.querySelectorAll<HTMLInputElement>('input[data-veteran-stage]')].find(control => control.dataset.veteranStage === stageId && Number(control.dataset.veteranIndex) === index);
    const renamed = renameCampaignVeteran(campaignProgress, stageId, index, input?.value.trim() ?? '');
    if (!renamed.ok) { campaignNotice = getLocale() === 'en' ? 'Invalid or duplicate callsign.' : '名前が不正か、同じ名前の部隊があります。'; render(); return; }
    const saved = saveCampaignProgress(localStorage, renamed.value);
    if (saved.ok) campaignProgress = renamed.value;
    campaignNotice = saved.ok ? (getLocale() === 'en' ? 'Callsign saved.' : '部隊名を保存しました。') : saved.error;
    render();
  }));
  app.querySelectorAll<HTMLSelectElement>('[data-army-policy]').forEach(control => control.addEventListener('change', () => {
    const side = control.dataset.armyPolicy;
    if (!screens.briefingOpen || commandHistory.length || fixedMatchLocked() || (game.ruleVersion ?? 0) < 12 || (side !== 'red' && side !== 'blue') || !isArmyPolicy(control.value)) return;
    cpuPolicies = { ...cpuPolicies, [side]: control.value };
    render();
  }));
  app.querySelector<HTMLSelectElement>('#briefing-supply-mode')?.addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (!screens.briefingOpen || commandHistory.length > 0 || campaignRun || fixedMatchLocked() || game.tactics || (value !== 'finite' && value !== 'unlimited')) return;
    finiteSupplies = value === 'finite';
    game = {
      ...game,
      ruleVersion: selectedMap.id === 'training'
        ? finiteSupplies ? TACTICAL_RULE_VERSION : BRIDGE_RULE_VERSION
        : standaloneSeaAirRules(usesFreePlayUnitLimit(game), usesDeploymentTrial(game)),
    };
    initialState = structuredClone(game);
    focusSelector = '#briefing-supply-mode';
    render();
  });
  app.querySelector<HTMLSelectElement>('#briefing-transport-trial')?.addEventListener('change', event => {
    if (!screens.briefingOpen || commandHistory.length || campaignRun || fixedMatchLocked() || !usesSeaAirRules(game)) return;
    const trial = (event.currentTarget as HTMLSelectElement).value;
    if (trial && !isTransportTrial(trial)) return;
    const fresh = { ...game, board: createScenarioInitialState(selectedMap).board };
    delete fresh.transportTrial;
    game = withTransportTrial(fresh, isTransportTrial(trial) ? trial : undefined);
    initialState = structuredClone(game);
    focusSelector = '#briefing-transport-trial';
    render();
  });
  app.querySelector<HTMLInputElement>('#briefing-deployment-trial')?.addEventListener('change', event => {
    if (!screens.briefingOpen || commandHistory.length || campaignRun || fixedMatchLocked() || !usesFreePlayUnitLimit(game)) return;
    game = { ...game, ruleVersion: standaloneSeaAirRules(true, (event.currentTarget as HTMLInputElement).checked) };
    initialState = structuredClone(game);
    focusSelector = '#briefing-deployment-trial';
    render();
  });
  app.querySelector<HTMLDetailsElement>('#briefing-deployment')?.addEventListener('toggle', event => { deploymentOpen = (event.currentTarget as HTMLDetailsElement).open; });
  app.querySelectorAll<HTMLSelectElement>('[data-deployment-player]').forEach(control => control.addEventListener('change', () => {
    const player = control.dataset.deploymentPlayer;
    if ((player !== 'red' && player !== 'blue') || !positionDeploymentPlayers().includes(player)) return;
    const slot = Number(control.dataset.deploymentSlot);
    if (!deploymentBase || !Number.isInteger(slot) || slot < 0 || slot >= deploymentChoices[player].length) return;
    const definition = deploymentSlots(deploymentBase, player, game.ruleVersion)[slot];
    if (!definition?.choices.includes(control.value as UnitKind)) return;
    deploymentChoices[player][slot] = control.value as UnitKind;
    deploymentNotice = ''; deploymentOpen = true; focusSelector = `#${control.id}`; render();
  }));
  app.querySelectorAll<HTMLSelectElement>('[data-position-player]').forEach(control => control.addEventListener('change', () => {
    const player = control.dataset.positionPlayer;
    const index = Number(control.dataset.positionSlot);
    if (!deploymentBase || !canPositionDeployment() || (player !== 'red' && player !== 'blue') || !positionDeploymentPlayers().includes(player) || !Number.isInteger(index)) return;
    const kind = deploymentChoices[player][index];
    if (!kind) return;
    const position = deploymentPositionOptions(deploymentBase, player, index, deploymentPlacements, kind).find(p => `${p.x},${p.y}` === control.value);
    if (!position) return;
    deploymentPlacements[player][index] = { ...position };
    deploymentNotice = ''; deploymentOpen = true; focusSelector = `#${control.id}`; render();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-position-reset]').forEach(button => button.addEventListener('click', () => {
    const player = button.dataset.positionReset;
    if (!deploymentBase || !canPositionDeployment() || (player !== 'red' && player !== 'blue') || !positionDeploymentPlayers().includes(player)) return;
    deploymentPlacements[player] = defaultDeploymentPlacements(deploymentBase)[player];
    deploymentNotice = ''; deploymentOpen = true; focusSelector = `#briefing-position-${player}-0`; render();
  }));
  app.querySelector<HTMLButtonElement>('#briefing-deployment-reset')?.addEventListener('click', () => {
    if (!deploymentBase) return;
    deploymentChoices = { red: deploymentSlots(deploymentBase, 'red').map(slot => slot.kind), blue: deploymentSlots(deploymentBase, 'blue').map(slot => slot.kind) };
    deploymentPlacements = defaultDeploymentPlacements(deploymentBase);
    deploymentNotice = ''; deploymentOpen = true; focusSelector = '#briefing-deployment-reset'; render();
  });
  document.querySelector<HTMLButtonElement>('#begin-operation')?.addEventListener('click', () => {
    if (!screens.briefingOpen) return;
    const planned = plannedDeployment();
    if (!planned.ok) { deploymentNotice = planned.error; deploymentOpen = true; render(); return; }
    selectedMap = planned.value;
    game = createOperationOpening(selectedMap);
    reportPending = true;
    const presentation = matchMode === 'spectate' ? (briefingPresentation ?? titlePresentation) : titlePresentation;
    cpuSpeed = presentation.speed;
    setMatchZoom(presentation.zoom);
    initialState = structuredClone(game);
    assist?.review.comparison.check(rematchConditions());
    screens.briefingOpen = false;
    message = matchMode === 'hotseat' ? `2人対戦を開始しました。${sideName('hotseat', game.activePlayer)}から操作してください。`
      : matchMode === 'spectate' ? uiText.spectateStarted : game.activePlayer !== humanPlayer ? uiText.enemyTurnTitle : '作戦を開始しました。ユニットを選択してください。';
    const playerMatch = matchMode !== 'spectate';
    if (playerMatch) focusSelector = '#board-viewport';
    else {
      spectatePaused = false;
      spectatePauseAtTurn = SPECTATE_TURN_LIMIT;
    }
    if (cpuShouldRun(matchContext())) runCpu(matchMode === 'spectate' ? CPU_STEP_DELAY_MS / cpuSpeed : 0);
    render();
    if (matchMode === 'cpu' && humanPlayer === 'blue') {
      const ownUnit = game.units.find(unit => unit.owner === humanPlayer && isDeployedUnit(unit));
      if (ownUnit && isDeployedUnit(ownUnit)) centerBoardOnPosition(app, ownUnit.position);
    }
    if (playerMatch && window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
  });
  document.querySelector<HTMLButtonElement>('#handoff-start')?.addEventListener('click', beginHandoffTurn);
  app.querySelector<HTMLButtonElement>('#open-unit-actions')?.addEventListener('click', guardCommand(() => {
    if (!selectedUnit || !canWait) return;
    unitActionMenu.open(selectedUnit.id);
    render();
  }));
  if (unitActionMenu.unitId) {
    if (!canAct || localStorage.conflicted || boardCovered || editorOverlay || shareDialog || productionMenuOpen || reconTargeting || bridgePending || fortifyPending
      || !canWait || unloadingPassenger || activeLoading || !selectedUnit || !isDeployedUnit(selectedUnit)) unitActionMenu.close();
    else {
      if (window.matchMedia?.('(max-width: 760px)').matches) closeContextSheet(app.querySelector<HTMLElement>('#command-panel'));
      const view = renderedGame;
      const capture = canCapture && selectedTerrain ? propertyCaptureProgress(selectedTerrain, selectedUnit) : undefined;
      const loadout = weaponsForUnit(selectedUnit.kind, view);
      unitActionMenu.update({
        id: selectedUnit.id,
        name: selectedUnit.callsign ?? unitNames[selectedUnit.kind],
        position: selectedUnit.position,
        wait: waitClassicUnit,
        capture: capture && selectedTerrain ? {
          ...captureActionCopy(terrainNames[selectedTerrain.kind], capture.before, Math.max(0, capture.remaining)), run: captureClassicUnit,
        } : undefined,
        targets: attacks.map(({ enemy, forecasts }) => ({
          position: enemy.position,
          label: `${unitNames[enemy.kind]} · HP ${enemy.hp}`,
          weapons: [...forecasts].sort((a, b) => Number(b.attackWeapon === weapon) - Number(a.attackWeapon === weapon)).map(forecast => ({
            weapon: weaponNames[loadout[forecast.attackWeapon]!.kind],
            damage: forecast.outgoing,
            counter: forecast.possibleCounter ? forecast.incoming : undefined,
            run: () => { attackClassicUnit(enemy.id, forecast.attackWeapon); render(); },
          })),
        })),
        cargo: [...unitHudActions(app, '.embark:enabled, .cargo-entry-buttons [data-cargo-board-unload]:enabled'), ...unitCargoActions(app)],
        other: [
          ...unitHudActions(app, '.merge:enabled, #tactical-ambush:enabled, #tactical-dive:enabled, #bridge-unit:enabled, .bridge-destroy:enabled, #evacuate-unit:enabled'),
          ...unitHudActions(app, '#fortify-unit:enabled', control => {
            app.querySelector<HTMLButtonElement>('[data-hud-open]')?.click();
            control.click();
          }),
        ],
      }, !!activeTacticalScene);
    }
  }
}

function focusBoardPosition(position: Position): void {
  if (productionMenuOpen) return;
  focusedPosition = position;
  focusSelector = boardTileSelector(position);
  focusIfChanged(app.querySelector<HTMLElement>(boardTileSelector(position)), { preventScroll: true });
  render();
  // Focus before the next keydown, including engines that delay animation frames.
  focusIfChanged(app.querySelector<HTMLElement>(boardTileSelector(position)), { preventScroll: true });
}

function handleBoardKey(event: KeyboardEvent, position: Position): void {
  const next = nextBoardPosition(position, game.board.width, game.board.height, event.key);
  if (next) {
    event.preventDefault();
    focusBoardPosition(next);
    return;
  }
  if (event.key === 'Escape' && bridgePending) { event.preventDefault(); event.stopPropagation(); bridgePending = undefined; focusSelector = '#bridge-unit'; render(); return; }
  if (event.key === 'Escape' && unloadingTarget?.state === game) { event.preventDefault(); event.stopPropagation(); cancelClassicUnloading(); return; }
  if (event.key === 'Escape' && selected) {
    event.preventDefault();
    selected = undefined;
    message = 'ユニットの選択を解除しました。';
    focusBoardPosition(position);
  }
}

function selectNextUnactedUnit(): void {
  const units = unactedOwnUnits(game, viewer());
  if (!units.length) {
    message = '未行動の自軍ユニットはありません。';
    render();
    return;
  }
  const currentIndex = units.findIndex(unit => unit.id === selected);
  const next = units[(currentIndex + 1 + units.length) % units.length]!;
  selected = next.id;
  message = `${escapeHtml(unitNames[next.kind])}を選択しました。未行動部隊は残り ${units.length} 部隊です。`;
  focusedPosition = { ...next.position };
  focusSelector = boardTileSelector(next.position);
  render();
}

function endPlayerTurn(mobile = false): void {
  const remaining = unactedOwnUnits(game, viewer());
  if (asyncBattle || confirmEndTurnWithUnacted && remaining.length > 0) {
    const summary = [assist?.summary(game, viewer(), getLocale() === 'en'), asyncBattle && (getLocale() === 'en' ? 'You cannot change a confirmed turn.' : '確定した手番は変更できません。')].filter(Boolean).join(' ');
    if (mobile) {
      const turnState = game;
      confirmMobileEndTurn(app, remaining.length, () => { if (game === turnState && canCommand()) finishPlayerTurn(); }, summary);
      return;
    }
    if (!window.confirm(translateText(`未行動の自軍ユニットが ${remaining.length} 部隊あります。ターンを終了しますか？`) + "\n" + summary)) return;
  }
  finishPlayerTurn();
}

function finishPlayerTurn(): void {
  if (dispatch({ type: 'endTurn' })) {
    selected = undefined;
    selectedFacility = undefined;
    undoStack = new UndoHistory(() => initialState, () => commandHistory);
    if (handoffAfterEndTurn(matchMode, game)) {
      // Hide the previous side's view before anything else is drawn.
      handoffPending = true;
      message = '';
    } else if (!asyncBattle && cpuShouldRun(matchContext())) runCpu();
  }
  render();
}

/** The next hotseat player has the device: reveal their view, starting at their headquarters. */
function beginHandoffTurn(): void {
  if (!handoffPending) return;
  handoffPending = false;
  selected = undefined;
  selectedFacility = undefined;
  const me = viewer();
  const headquarters = game.board.terrain.flatMap((row, y) => row.map((tile, x) => ({ tile, x, y })))
    .find(({ tile }) => tile.kind === 'capital' && tile.owner === me);
  const firstUnit = game.units.find(unit => unit.owner === me && isDeployedUnit(unit));
  focusedPosition = headquarters ? { x: headquarters.x, y: headquarters.y } : firstUnit?.position ? { ...firstUnit.position } : { x: 0, y: 0 };
  focusSelector = boardTileSelector(focusedPosition);
  message = `${sideName('hotseat', me)}の番です。${turnStartNotice}`;
  turnStartNotice = '';
  if (pendingHandoffActionScene) {
    const scene = pendingHandoffActionScene;
    pendingHandoffActionScene = undefined;
    showTacticalScene(scene);
  }
  render();
}

function act(position: Position, touch: boolean): void {
  if (!canCommand()) return;
  if (unloadingTarget?.state === game && unloadingTarget.transportId === selected) {
    const transport = game.units.find(unit => unit.id === unloadingTarget?.transportId);
    const passenger = game.units.find(unit => unit.id === unloadingTarget?.passengerId);
    const order = transport && passenger && transportUnloadingOrders(game, transport, passenger).find(candidate => key(candidate.position) === key(position));
    if (order) unloadClassicCargo(order.command);
    return;
  }
  if (bridgePending) {
    const error = bridgeError(game, bridgePending.unitId, position);
    if (error) message = error;
    else { bridgePending = { ...bridgePending, destination: position }; focusSelector = '#bridge-confirm'; }
    render(); return;
  }
  if (reconTargeting) {
    const applied = dispatch({ type: 'recon', center: position }, true);
    if (applied) { reconTargeting = false; message = `(${Number(position.x) + 1}, ${Number(position.y) + 1}) の周辺を、この手番中だけ偵察します。`; }
    render(); return;
  }
  const me = viewer();
  const foe = otherPlayer(me);
  const target = game.units.find(unit => isDeployedUnit(unit) && key(unit.position) === key(position) && (unit.owner === me || visibleEnemies(game, me).some(enemy => enemy.id === unit.id)));
  const visible = new Set(visiblePositions(game, me).map(key));
  const facility = idleProductionFacilities(game, me, selectedMap.productionRules).find(candidate => key(candidate.position) === key(position));
  // Any other tap drops a pending production target, so a stale one is never
  // carried into the next order.
  const hadFacilityTarget = selectedFacility !== undefined;
  selectedFacility = undefined;
  if (target?.owner === foe && (!visible.has(key(position)) || !detectedContact(game, me, target))) {
    if (!moveSelectedUnit(position)) message = 'その地点へは移動できません。';
  } else if (target?.owner === game.activePlayer) {
    const passenger = game.units.find(unit => unit.id === selected);
    const order = passenger && renderMemo.get(game, `loading:${passenger.id}`, () => transportLoadingOrders(game, passenger)).find(candidate => candidate.command.transportId === target.id);
    if (order) { offerClassicLoading(order); return; }
    if (selected === target.id && !target.hasActed) unitActionMenu.open(target.id);
    selected = target.id;
    message = `${escapeHtml(unitNames[target.kind])}を選択しました。`;
  } else if (target?.owner === foe && selected && selectedUnitIsOwn()) {
    if (!touch) attackClassicUnit(target.id);
    else {
      const attacker = game.units.find(unit => unit.id === selected);
      const attacks = renderMemo.get(game, `action-attacks:${selected}`, () => classicUnitAttacks(game, attacker));
      if (attacks.some(({ enemy }) => enemy.id === target.id)) unitActionMenu.open(selected, position);
      else message = getLocale() === 'en' ? 'This unit cannot attack that target.' : 'この部隊はその敵を攻撃できません。';
    }
  } else if (target?.owner === foe) {
    selected = target.id;
    message = `${escapeHtml(unitNames[target.kind])}の移動範囲と攻撃危険域を表示しています。`;
  } else if (selected && selectedUnitIsOwn() && moveSelectedUnit(position)) {
    // A reachable facility is a normal movement destination. Production target
    // selection is intentionally available only while no unit is selected.
  } else if (facility && !selected) {
    openProductionMenu(position, boardTileSelector(position));
    return;
  } else if (moveSelectedUnit(position)) {
    // The helper sets either the normal movement message or the encounter notice.
  } else if (selected && !selectedUnitIsOwn()) {
    selected = undefined;
    message = '敵ユニットの危険域表示を解除しました。';
  } else if (hadFacilityTarget) {
    message = '生産先の指定を解除しました。';
  }
  render();
}

function offerClassicLoading(order: TransportLoadingOrder): void {
  if (!selected) return;
  unitActionMenu.close();
  loadingConfirmation = { state: game, order, passengerId: selected };
  render();
}

function confirmClassicLoading(order: TransportLoadingOrder): void {
  if (!canCommand()) return;
  loadingConfirmation = undefined;
  const before = game.units;
  const result = resolveTransportLoading(game, order);
  if (!result.ok) { message = commandErrorMessage(result.error); render(); return; }
  if (asyncBattle && !commitOrders(result.value.steps.map(step => step.command))) { render(); return; }
  checkpointUndo();
  for (const { command, after } of result.value.steps) publishCommand(command, after);
  if (result.value.loaded) finishClassicCargo(order.command.transportId, cargoResultMessage(order.command, before, game.units));
  else {
    const passenger = game.units.find(unit => unit.id === selected);
    if (passenger && isDeployedUnit(passenger)) {
      focusedPosition = passenger.position;
      focusSelector = boardTileSelector(focusedPosition);
    } else selected = undefined;
    message = getLocale() === 'en' ? 'Enemy contact interrupted the move. The unit did not board.' : '敵部隊との接触で移動が中断され、搭載できませんでした。';
  }
  render();
}

function beginClassicUnloading(passengerId: string, form?: HTMLFormElement): void {
  const transport = game.units.find(unit => unit.id === selected);
  const passenger = transport && game.units.find(unit => unit.id === passengerId && unit.embarkedIn === transport.id);
  if (!transport || !passenger || !transportUnloadingOrders(game, transport, passenger).length) return;
  closeContextSheet(app.querySelector<HTMLElement>('#command-panel'));
  unitActionMenu.close();
  if (form) finishSeaAirCargo(form);
  unloadingTarget = { state: game, transportId: transport.id, passengerId: passenger.id };
  message = getLocale() === 'en' ? 'Choose a highlighted destination on the board.' : '盤面で縁取りされた展開先を選んでください。';
  if (transport.position) focusSelector = boardTileSelector(transport.position);
  render();
}

function cancelClassicUnloading(): void {
  unloadingTarget = undefined;
  message = getLocale() === 'en' ? 'Deployment canceled.' : '展開先の選択を取り消しました。';
  focusSelector = boardTileSelector(focusedPosition);
  render();
}

function unloadClassicCargo(command: UnloadingCommand): void {
  const before = game.units;
  unloadingTarget = undefined;
  if (dispatch(command, true)) finishClassicCargo(command.transportId, cargoResultMessage(command, before, game.units));
  render();
}

function finishClassicCargo(transportId: string, notice: string): void {
  closeContextSheet(app.querySelector<HTMLElement>('#command-panel'));
  unitActionMenu.close();
  selected = transportId;
  message = notice;
  const transport = game.units.find(unit => unit.id === transportId);
  if (transport && isDeployedUnit(transport)) {
    focusedPosition = transport.position;
    focusSelector = boardTileSelector(focusedPosition);
    preventBoardFocusScroll = true;
  }
}

function selectedUnitIsOwn(): boolean {
  return game.units.some(unit => unit.id === selected && unit.owner === viewer());
}
function attackClassicUnit(targetId: string, slot = selectedWeaponSlot()): void {
  if (!selected || !canCommand() || activeTacticalScene) return;
  if (dispatch({ type: 'attack', unitId: selected, targetId, ...(slot === undefined ? {} : { weaponSlot: slot }) }, true)) {
    message = '攻撃しました。';
    selected = undefined;
    weaponSelection = undefined;
  }
}

function captureClassicUnit(): void {
  const unit = game.units.find(candidate => candidate.id === selected);
  if (unit && isDeployedUnit(unit) && canCommand() && !activeTacticalScene && dispatch({ type: 'capture', unitId: unit.id }, true)) {
    const tile = game.board.terrain[unit.position.y]![unit.position.x]!;
    message = captureResultCopy(terrainNames[tile.kind], tile.owner === unit.owner, tile.capturePoints ?? 20);
  }
  render();
}

function waitClassicUnit(): void {
  if (selected && canCommand() && !activeTacticalScene && dispatch({ type: 'wait', unitId: selected }, true)) {
    message = 'ユニットの行動を終了しました。';
    selected = undefined;
  }
  render();
}

function moveSelectedUnit(destination: Position): boolean {
  if (!selected || !selectedUnitIsOwn()) return false;
  const unitId = selected;
  if (!dispatch({ type: 'move', unitId, destination }, true)) return false;
  const finalPosition = game.units.find(unit => unit.id === unitId);
  message = !!finalPosition && isDeployedUnit(finalPosition)
    && (finalPosition.position.x !== destination.x || finalPosition.position.y !== destination.y)
    ? '敵部隊を発見し、移動を中断しました。'
    : '移動しました。';
  if (finalPosition && isDeployedUnit(finalPosition)) {
    focusedPosition = finalPosition.position;
    focusSelector = boardTileSelector(focusedPosition);
    if (!finalPosition.hasActed) unitActionMenu.open(finalPosition.id);
  }
  return true;
}
function finishCpuTurn(side: PlayerId, reachedLimit = false): void {
  // Release the CPU first so a failing endTurn cannot leave it "in progress".
  cpuInProgress = false;
  skipCpuImmediately = undefined;
  resumeCpuStep = undefined;
  commandScheduler.cancel();
  try {
    if (game.activePlayer === side && !game.winner) dispatch({ type: 'endTurn' });
  } finally {
    cpuSkipRequested = false;
  }
  undoStack = new UndoHistory(() => initialState, () => commandHistory);
  if (matchMode === 'spectate') {
    message = reachedLimit ? 'CPU の行動上限に達したため、ターンを終了しました。' : uiText.spectateTurnEnded(sideName(matchMode, side));
    turnStartNotice = '';
    if (cpuShouldRun(matchContext()) && !spectatePaused) {
      // A short gap between sides keeps the turn change readable.
      if (spectateContinues(game, spectatePauseAtTurn)) runCpu(CPU_STEP_DELAY_MS * 2 / cpuSpeed);
      else { spectatePaused = true; message = uiText.spectateTurnLimit(game.turn); }
    }
    render();
    return;
  }
  message = reachedLimit ? 'CPU の行動上限に達したため、ターンを終了しました。'
    : cpuActivity.length ? uiText.enemyTurnComplete : uiText.enemyTurnUnseen;
  if (turnStartNotice) message += ` ${turnStartNotice}`;
  turnStartNotice = '';
  if (persist(AUTO_SAVE_KEY)) message += ' オートセーブしました。';
  render();
}

/** Stops the spectated CPU loop mid-turn; the unfinished turn resumes from the same board. */
function pauseSpectate(redraw = true): void {
  if (matchMode !== 'spectate' || replay) return;
  cpuRunGeneration += 1;
  commandScheduler.cancel();
  cpuInProgress = false;
  cpuSkipRequested = false;
  skipCpuImmediately = undefined;
  assist?.review.live?.resetPace();
  spectatePaused = true;
  resumeCpuStep = undefined;
  dismissTacticalScene(false);
  focusSelector = '#spectate-toggle';
  message = uiText.spectatePaused;
  if (redraw) render();
}
function resumeSpectate(): void {
  if (matchMode !== 'spectate' || !spectatePaused) return;
  spectatePaused = false;
  if (!spectateContinues(game, spectatePauseAtTurn)) spectatePauseAtTurn = game.turn + SPECTATE_TURN_LIMIT;
  message = uiText.spectateResumed;
  if (cpuShouldRun(matchContext())) runCpu();
  render();
}

/** Advance one CPU command per scheduler step so the board remains observable. */
function runCpu(initialDelayMs = 0): void {
  if (asyncBattle) return;
  if (cpuInProgress || screens.current !== 'battle' || localStorage.conflicted || !cpuShouldRun(matchContext())) return;
  const side = game.activePlayer;
  const runRevision = screens.revision;
  const runGeneration = ++cpuRunGeneration;
  cpuInProgress = true;
  if (matchMode === 'cpu') cpuActivity = [];
  const maximumSteps = Math.max(30, game.units.filter(unit => isDeployedUnit(unit) && unit.owner === side).length * 3 + 5);
  let steps = 0;
  const advance = async (): Promise<boolean> => {
    try { return await advanceStep(); } catch (error) {
      if (!document?.body || !app.isConnected || screens.revision !== runRevision || !cpuInProgress || runGeneration !== cpuRunGeneration) return false;
      // An unexpected failure must not leave the CPU permanently "in progress".
      console.error(error);
      finishCpuTurn(side);
      message = 'CPU の行動を安全に終了しました。';
      render();
      return false;
    }
  };
  const advanceStep = async (): Promise<boolean> => {
    if (runGeneration !== cpuRunGeneration) return false;
    if (localStorage.checkForChanges()) { pauseForStorageConflict(); return false; }
    if (replay || screens.current !== 'battle' || game.activePlayer !== side || game.winner) { finishCpuTurn(side); return false; }
    if (steps >= maximumSteps) { finishCpuTurn(side, true); return false; }
    steps += 1;
    const expectedGame = game; const revision = screens.revision;
    let decision: CpuDecision | undefined;
    const explain = matchMode === 'spectate' && spectateWholeBoard && assist?.review.live?.explain;
    const action = await cpuPlanner.plan({ state: game, difficulty: cpuDifficultyFor(matchMode, side, { red: redDifficulty, blue: difficulty }), side, policy: fixedMatchLocked() ? 'balanced' : cpuPolicies[side] }, explain ? value => { decision = value; } : undefined);
    if (!action || runGeneration !== cpuRunGeneration || game !== expectedGame || screens.revision !== revision || !cpuInProgress || replay || spectatePaused && matchMode === 'spectate') return false;
    if (localStorage.checkForChanges()) { pauseForStorageConflict(); return false; }
    if (action.type === 'endTurn') { dispatch(action, false, decision); finishCpuTurn(side); return false; }
    const before = game;
    if (!dispatch(action, false, decision)) {
      const unitId = action.type === 'bridge' || action.type === 'fortify' || action.type === 'move' || action.type === 'wait' || action.type === 'evacuate' || action.type === 'attack' || action.type === 'merge' || action.type === 'capture' || action.type === 'embark'
        ? action.unitId : action.type === 'disembark' ? action.transportId : undefined;
      if (!unitId || !dispatch({ type: 'wait', unitId })) {
        message = 'CPU の行動を安全に終了しました。';
        finishCpuTurn(side);
        return false;
      }
    }
    if (matchMode === 'cpu') recordVisibleCpuAction(before, action);
    message = matchMode === 'spectate' ? `${sideName(matchMode, side)}のCPUが行動中です。` : 'CPU が行動中です。';
    if (!cpuSkipRequested) render();
    return true;
  };
  skipCpuImmediately = () => {
    if (!cpuSkipAllowed(matchContext())) return;
    // A scene still on screen would hold the CPU for its whole length; drop it first.
    if (activeTacticalScene) { dismissTacticalScene(false); render(); }
    commandScheduler.start({ initialDelayMs: 0, step: advance, nextDelayMs: () => 0 });
  };
  const nextDelayMs = () => {
    if (cpuSkipRequested) return 0;
    const pace = matchMode === 'spectate' && spectateWholeBoard ? assist?.review.live?.speed(cpuSpeed) ?? cpuSpeed : cpuSpeed;
    const scene = activeTacticalScene ? activeTacticalSceneDurationMs + 50 : 0;
    return scene && pace === cpuSpeed ? scene : scene + CPU_STEP_DELAY_MS / pace;
  };
  resumeCpuStep = () => {
    commandScheduler.start({
      initialDelayMs: cpuSkipRequested ? 0 : CPU_STEP_DELAY_MS / cpuSpeed,
      step: advance,
      nextDelayMs,
    });
  };
  commandScheduler.start({
    initialDelayMs,
    step: advance,
    nextDelayMs,
  });
}
// Orientation changes and window resizes re-derive the default zoom, but never
// overrule a rate the player set with the zoom controls.
function pauseForStorageConflict(): void {
  commandScheduler.cancel(); cpuInProgress = false; spectatePaused = matchMode === 'spectate';
  fileReadGate.invalidate();
  message = '別タブの変更を検知しました。バックアップ後に再読み込みしてください。'; titleState.setNotice(message); render();
}
window.addEventListener('storage', event => {
  if (event.storageArea !== window.localStorage || (event.key !== null && !event.key.startsWith('ministr.'))) return;
  if (localStorage.checkForChanges()) pauseForStorageConflict();
});
window.addEventListener('pagehide', () => { commandScheduler.cancel(); fileReadGate.invalidate(); cpuInProgress = false; storageWriter.release(); });
window.addEventListener('pageshow', () => { if (localStorage.persistent && storageWriter.state === 'released') storageWriter.acquire(storageWriterChanged); });
window.addEventListener('focus', () => { if (localStorage.checkForChanges()) pauseForStorageConflict(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && localStorage.checkForChanges()) pauseForStorageConflict();
});
window.addEventListener('resize', () => {
  if (!boardZoomAuto) return;
  const previous = boardZoomIndex;
  syncBoardZoom((replay?.state ?? game).board.width);
  if (boardZoomIndex !== previous) render();
});
compactHudViewport?.addEventListener('change', () => {
  if (!fourArmyScreen?.active && !replay && matchMode === 'spectate' && screens.current === 'battle') render();
});
window.addEventListener('keydown', event => {
  if (fourArmyScreen?.active) return;
  if (event.key === 'Escape' && screens.titleOpen && !titleState.pendingShare && titleState.panel !== 'home') {
    const back = app.querySelector<HTMLButtonElement>('#title-home-back');
    if (back) { event.preventDefault(); back.click(); return; }
  }
  if (event.key === 'Escape' && bridgePending) { event.preventDefault(); bridgePending = undefined; focusSelector = '#bridge-unit'; render(); return; }
  if (event.key === 'Escape' && fortifyPending) { event.preventDefault(); fortifyPending = undefined; focusSelector = '#fortify-unit'; render(); return; }
  if (event.key === 'Escape' && reconTargeting) { event.preventDefault(); reconTargeting = false; message = '偵察を中止しました。'; focusSelector = '#recon-target'; render(); return; }
  if (productionMenuOpen) {
    if (event.key === 'Escape') { event.preventDefault(); closeProductionMenu(); }
    return;
  }
  if (event.key === 'Escape') {
    const close = app.querySelector<HTMLButtonElement>('#editor-close, #campaign-close, #briefing-back-to-title, #share-link-cancel, #return-to-report');
    if (close) { event.preventDefault(); close.click(); return; }
    if (replay) { event.preventDefault(); leaveReplay(); return; }
  }
  const target = event.target;
  const editingText = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);
  if (assist?.isPlanning || editingText || event.ctrlKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'n') return;
  if (screens.titleOpen || screens.briefingOpen || screens.campaignMenuOpen || screens.editorOpen || !canCommand()) return;
  event.preventDefault();
  selectNextUnactedUnit();
});

installShareLink(titleState, {
  readHash: () => window.location.hash,
  clearHash: clearShareHash,
  onHashChange: listener => window.addEventListener('hashchange', listener),
}, () => render());
if (localeStarting) {
  void changeLocale(initialLocale)
    .catch(() => { titleState.setNotice(featureLoadError()); })
    .finally(() => { localeStarting = false; render(); });
} else {
  render();
}


function exportCurrentMatch(): void {
  if (asyncBattle) {
    const backup = exportBackup(localStorage);
    if (backup.ok) downloadJson('ministr-backup.json', backup.value);
    else { message = backup.error; render(); }
    return;
  }
  if (research) { exportResearchMatch(); return; }
  const target = { getItem: () => null, removeItem: () => {}, setItem: (_key: string, value: string) => downloadJson('ministr-current-match.json', value) };
  const result = saveGame(target, 'export', savedMatch());
  if (!result.ok) { message = result.error; titleState.setNotice(message); render(); }
}
function storageWriterChanged(): void {
  if (storageWriter.state === 'released') return;
  if (storageWriter.writable && localStorage.checkForChanges()) { pauseForStorageConflict(); return; }
  render();
}
if (localStorage.persistent) storageWriter.acquire(storageWriterChanged);
