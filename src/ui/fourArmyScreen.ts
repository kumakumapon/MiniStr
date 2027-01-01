import { noteOrder, type OrderEffects } from '../game/battlefieldActivity';
import { missionOrder } from './commander';
import { AllyRequests } from './allyRequests';
import { dailyGoalSummary } from './dailyChallenge';
import { dailyMultiCpu, dailyMultiMap, dailyMultiOrigin, dailyMultiRecord, dailyPracticeConditions } from '../game/dailyMultiBattle';
import type { DailyMultiConditions, DailyRecord } from '../game/dailyChallenge';
import { authoredArrival, fourArmyArrival, type FourArmyArrival } from '../game/fourArmyArrival';
import { fourArmyUnentered, waitingFourArmyReservations, type FourArmyReservation } from '../game/fourArmyMobilization';
import { fourArmyArchiveRuleset } from '../game/fourArmyArchive';
import {
  defendingFourArmy,
  expandedBattleDeadline,
  fourArmyRoster,
  hasDefenseDeadline,
  hasFixedAlliance,
  isExpandedBattle,
  supportsAllianceSetup,
  supportsOpenBattle,
  type ExpandedBattle,
} from '../game/smallBattle';
import { fourArmyObjective, type FourArmyHoldObjective } from '../game/fourArmyObjective';
import { authoredBattlefield, authoredFourSources, isAuthoredFourSource, supportsAuthoredReservations } from '../game/asymmetricFourSites';
import { armyEmblem, armyShapes } from './fourArmyEmblems';
import { isAsymmetricSource, isFixedFourArmySource, siteTeam } from '../game/asymmetricBattlefield';
import {
  allowsManualFourArmyHandicap,
  fourArmyTeamGroups,
  MANUAL_HANDICAP_GOLD_LIMIT,
  unevenFourArmyTeams,
  type FourArmyHandicap,
  type HandicapAmount,
} from '../game/fourArmyHandicap';
import {
  COASTAL_AIR_SETUP,
  FOUR_ARMY_UNIT_CEILING,
  latestFourArmySetup,
  OUTPOST_DUEL_CAPACITY_SETUP,
  REINFORCED_SETUP,
  setupSupportsArmyCount,
  supportsBattlefieldReinforcements,
  supportsCoastalAirSetup,
  type FourArmySetup,
} from '../game/fourArmySetup';
import { battlefieldTheme, renderStartingSites } from './startingSites';
import { renderFourArmyHandicap } from './fourArmyHandicap';
import { confirmMobileEndTurn, renderMatchActionBar, renderTurnProgress } from './matchHud';
import { closeContextSheet, compactHudViewport, openContextSheet, readContextPanel } from './contextPanel';
import { arrangeFourArmyHud } from './fourArmyHud';
import type { FourArmyFileResult } from '../game/fourArmySpectatorProtocol';
import {
  armyCountOptions,
  classicVariant,
  fixedTeamFormat,
  fourArmyTeamLabel,
  teamLetters,
  multiplayerBriefing,
  multiplayerMaps,
  multiplayerName,
  multiplayerSize,
  renderMatchVariants,
  type ArmyCount,
  type MultiplayerMap,
} from './matchVariants';
import { fourArmyBattleIsVisible } from './fourArmyBattleScene';
import { FourArmyTacticalScene } from './fourArmyTacticalScene';
import { fourArmyActionSceneForCommand, fourArmyActionSceneForViewer } from './fourArmyActionScene';
import type { ActionScene } from './actionScene';
import { renderActionSceneSetting } from './actionSceneSettings';
import { renderBattleSceneSetting } from './battleSceneSettings';
import type { BattleScene } from './battleScene';
import type { CombatSummary } from '../game/combatSummary';
import { createExpandedBattleMap, latestExpandedBattleLayout, type ExpandedBattleOptions } from '../game/expandedBattleMap';
import type { FourArmyControlHistory } from '../game/fourArmyControlHistory';
import { alliedArmies, battleWinners, fourArmyParticipants, fourArmyUnitLimit } from '../game/smallBattle';
import { renderLogisticsRoster, bindLogisticsRoster } from './logisticsRoster';
import { supplyRange } from './frontline';
import { weatherAt } from '../game/tactics';
import { fourArmyControllers, fourArmyHumanArmies, normalizeFourArmyControllers, type FourArmyControllers } from '../game/fourArmyControl';
import { productionSites, type OrganizerSource } from './armyOrganizer';
import { fourArmyProductionFacilities, fourArmyProductionOptions, fourArmyReadyUnits } from './fourArmyUiModel';
import { BoardInput } from './boardInput';
import { BoardView } from './boardView';
import { nextBoardPosition } from './boardNavigation';
import { BOARD_ZOOM_LEVELS, boardAreaWidth, boardTileSize, boardZoomPercent, clampBoardZoomIndex, defaultBoardZoomIndex } from './boardZoom';
import { fourArmyBoardCells, fourArmyUnitNames } from './fourArmyBattleView';
import { fourArmyPlanningView } from '../ai/fourArmyObservation';
import type { ThreatPreview } from '../game/threat';
import { fourArmyMovementKind, fourArmyThreats, renderFourArmyTileInfo } from './fourArmyIntel';
import { syncTrackLabels } from './musicControls';
import { editFourArmyMusic, fourArmyMusicPlayback, renderFourArmyMusic } from './fourArmyMusic';
import { isMusicArrangement, type FourArmyMusicSettings, type MusicArrangement } from '../game/musicSettings';
import { MusicPreferences } from './musicPreferences';
import { FourArmyPreferences } from './fourArmyPreferences';
import type { MusicSettings } from './music';
import { renderTerrainLegend } from './terrainLegend';
import { forecastCombat } from '../game/combat';
import type { WeaponSlot } from '../game/units';
import { renderUnitBrief } from './unitBrief';
import { renderProductionCard, renderUnitActionCluster } from './overlays';
import { fourArmyHumanChoices, type FourArmyHumanChoice, type FourArmyHumanAction } from './fourArmyHuman';
import { withLoadingCompanion } from '../game/transportOrders';
import { fourArmyLoadingCompanions, fourArmyLoadingOrders, type FourArmyLoadingOrder } from './fourArmyTransport';
import { unitCost, unitStats } from '../game/units';
import { isTransportTrial, transportTrialBoard } from '../game/transportTrial';
import type { TransportTrial } from '../game/types';
import { renderTransportTrialControl } from './transportTrialControl';
import { fourArmyRuleVersion } from '../game/fourArmyRules';
import {
  bindSeaAirCargo,
  cargoResultMessage,
  finishSeaAirCargo,
  loadingCompanion,
  readCargoSheet,
  readTransportCargo,
  renderSeaAirCargo,
  renderTransportLoadingConfirmation,
  showCargoError,
} from './seaAirCargo';
import { FOUR_ARMY_CPU_VERSION, FOUR_ARMY_LATEST_CPU_VERSION, isFourArmyCpuCompatible, type FourArmyCpuVersion } from '../ai/fourArmyCpuVersion';
import type { FourArmyCheckpoint } from '../game/fourArmyArchive';
import { FOUR_ARMY_IDS, type FourArmyId } from '../game/fourArmyFoundation';
import { createLatestFourArmyMap32 } from '../game/fourArmyMap32';
import { createFourArmyState, observeFourArmy, type FourArmyMap, type FourArmyCommand, type FourArmyState, type FourArmyObservation } from '../game/fourArmyEngine';
import { defaultFourArmyCpuSettings, isFourArmyCpuSettings, type FourArmyCpuSettings } from '../ai/fourArmyCpu';
import {
  encodeFourArmySpectatorSave,
  FOUR_ARMY_COMMAND_LIMIT,
  FOUR_ARMY_CHECKPOINT_INTERVAL,
  FOUR_ARMY_FILE_BYTES,
  FOUR_ARMY_SAVE_KEYS,
  fourArmySlotName,
  savedFourArmyControllers,
  isFourArmyView,
  type FourArmySpectatorSave,
  type FourArmyView,
} from '../game/fourArmySpectatorSave';
import { exportBackup } from '../game/backupExport';
import type { StorageLike } from '../game/session';
import type { GameResult, Position, GameState } from '../game/types';
import { FourArmyCpuSession } from './fourArmyCpuSession';
import { createFourArmyCpuSession } from './fourArmyCpuBrowser';
import { FourArmyFileCodec } from './fourArmyFileCodec';
import { researchBanner, researchForkControls, researchSlotTools } from './fourArmyResearchView';
import { FourArmyReplay } from './fourArmyReplay';
import { LiveCommentary, liveHint } from './liveCommentary';
import { fourArmyPostMatch } from './fourArmyPostMatch';
import { finish, RematchComparison } from './rematchComparison';
import { bindPostMatch, bindResultCard, renderPostMatch } from './postMatchView';
import type { PostMatch } from '../game/postMatch';
import { playClock } from './playClock';
import { recordMultiVictory } from '../game/multiBattlefieldRecords';
import { battlefieldReceipt } from './medals';
import { multiReports } from './turnReportMulti';
import { opportunityText, TurnAssist } from './turnAssist';
import { multiForecast, multiOpportunities } from './moveForecastMulti';
import { openCommander } from './commander';
import { multiPlanning } from './multiPlanning';
import { inspectFourArmyMoves } from './fourArmyInspection';
import { CommandScheduler, COMMAND_SPEEDS, parseCommandSpeed, type CommandSpeed } from './commandScheduler';
import { fourArmyDisplay, observedFourArmyDisplay, type FourArmyDisplay } from './fourArmyBoard';
import { featureLoadError, getLocale } from './locale';
import { escapeHtml, uiText } from './strings';
import type { MultiPreset } from '../game/matchPresets';
import { saveMatchPreset } from './matchPresetUi';
import { renderBriefingShell, renderBriefingPreview, toggleBriefingPreview } from './briefingShell';
import { parseMatchZoom, renderBriefingPresentation, type MatchPresentation } from './briefingPresentation';
import type { MatchMode } from './matchControl';
import { terrainNames, unitNames, weaponNames } from './labels';
import { weaponsForUnit } from '../game/weapons';
import { propertyCaptureProgress } from '../game/commands';
import { isDeployedUnit } from '../game/types';
import { captureActionCopy, captureResultCopy, UnitActionMenu, unitCargoActions, unitHudActions, type UnitMenuTarget } from './unitActionMenu';
import { downloadJson } from './download';
import { renderStorageWriterNotice, type StorageWriterState } from './storageWriter';
import {
  advanceFourArmyExperience,
  emptyFourArmyExperience,
  initialFourArmyExperience,
  fourArmyExperienceManifest,
  observedFourArmyEvent,
  type FourArmyExperience,
  type FourArmyObservedEvent,
} from '../game/fourArmyExperience';
import { FOUR_ARMY_AUTO_SAVE_KEY, FOUR_RESEARCH_KEY, canReplayFourArmySave } from '../game/fourArmySaveMetadata';
import { encodeFourResearch, fourResearchActor, previousResearchTurn, verifyFourResearchAsync, type FourResearchOrigin } from '../game/fourArmyResearch';
export { canReplayFourArmySave } from '../game/fourArmySaveMetadata';
import { FourArmyUndoHistory, canUndoFourArmyCommand } from './fourArmyUndo';
import { FourArmyAutosave } from './fourArmyAutosave';
import { fourArmyEventText, fourArmyEventSound, renderFourArmyHistory, renderFourArmyResult } from './fourArmyExperienceView';
import type { SoundEvent } from './presentationEffects';

const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);
const armyName = (a: FourArmyId) => text(`第${a.slice(-1)}軍`, `Army ${a.slice(-1)}`);
const options = (values: readonly string[], current: string, names: readonly string[]) =>
  values.map((v, i) => `<option value="${v}" ${v === current ? 'selected' : ''}>${escapeHtml(names[i]!)}</option>`).join('');
interface Dependencies {
  storage: StorageLike;
  preferences?: FourArmyPreferences;
  musicPreferences?: MusicPreferences;
  persistent: () => boolean;
  writable: () => boolean;
  conflicted: () => boolean;
  writerState: () => StorageWriterState;
  retrySaving: () => void;
  onOpen: () => void;
  onDailyVictory?: (record: DailyRecord) => string;
  allowClassicMap?: (map: string) => boolean;
  onClose: (classicMap?: string, setup?: { mode: MatchMode; presentation?: MatchPresentation; ending?: ExpandedBattle['ending'] }) => void;
  onTitle?: () => void;
  exportDiagnostics?: () => void;
  onLocale: (locale: 'ja' | 'en') => void | Promise<void>;
  onGesture: () => void;
  onMusic?: (settings: MusicSettings) => void;
  titlePresentation?: () => MatchPresentation;
  onSound?: (sound: SoundEvent) => void;
  onBattleSound?: (scene: BattleScene) => (() => void) | undefined;
  createSession?: (state: FourArmyState, settings: FourArmyCpuSettings, cpuVersion: FourArmyCpuVersion, humanArmy?: FourArmyId | FourArmyControllers) => FourArmyCpuSession;
  codec?: FourArmyFileCodec;
  autosaveCodec?: FourArmyFileCodec;
}

interface BoardIntel {
  key: string;
  observation: FourArmyObservation;
  projection: GameState;
  display: FourArmyDisplay;
  visible: ReadonlySet<string>;
  supply?: ReadonlySet<string>;
  productionCount?: number;
  inspection?: ReturnType<typeof inspectFourArmyMoves>;
}

/** Separate state owner and DOM surface: no four-army state reaches legacy scores, saves or commands. */
export class FourArmyScreen {
  readonly root = document.createElement('div');
  private allyRequests = new AllyRequests();
  private session?: FourArmyCpuSession;
  private map?: FourArmyMap;
  private daily?: DailyMultiConditions;
  private dailyResult = '';
  private prefix: FourArmyCommand[] = [];
  private replay?: FourArmyReplay;
  private research?: FourResearchOrigin;
  private commentary?: LiveCommentary<FourArmyId>;
  private get liveCommentary(): LiveCommentary<FourArmyId> | undefined {
    return !this.replay && this.phase === 'watch' && this.view === 'all' ? this.commentary : undefined;
  }
  private review?: PostMatch<FourArmyId>;
  private reviewTask?: AbortController;
  private highlight?: { end: number; view: FourArmyView; selected: Position; fromReplay: boolean };
  private recordReceipt?: ReturnType<typeof recordMultiVictory>;
  private readonly assist = new TurnAssist('four');
  private readonly reports = multiReports();
  private replayReports = multiReports();
  private autoReport = false;
  private effects: OrderEffects = new Map();
  private checkpoints: FourArmyCheckpoint[] = [];
  private phase: 'menu' | 'watch' = 'menu';
  private setupMode: 'spectator' | 'human' | 'custom' = 'human';
  private setupPresentation?: MatchPresentation;
  private expandedRules = true;
  private tacticalRules = true;
  private deploymentTrial = false;
  private transportTrial?: TransportTrial;
  private setupControllers = fourArmyControllers(['army1', 'army2']);
  private controllers = fourArmyControllers();
  private controlHistory: FourArmyControlHistory = { initial: fourArmyControllers(), events: [] };
  private handoff = false;
  private concealedRendered = false;
  private setupHuman: FourArmyId = 'army1';
  // Session and replay getters both clone the entire board. Share the defensive
  // copies only during a synchronous paint, never across a command or await.
  private frame?: { live: FourArmyState; shown: FourArmyState };
  private get liveState(): FourArmyState | undefined {
    return this.frame?.live ?? this.session?.state;
  }
  private get shownState(): FourArmyState | undefined {
    return this.frame?.shown ?? this.replay?.state ?? this.session?.state;
  }
  private get humanArmy(): FourArmyId | undefined {
    const humans = fourArmyHumanArmies(this.controllers);
    if (humans.length < 2) return humans[0];
    const state = this.shownState;
    const actor = state?.round.order[state.round.index];
    return actor && humans.includes(actor) ? actor : (humans.find((a) => state?.alive.includes(a)) ?? humans[0]);
  }
  private awaitingArrival(state: FourArmyState, army: FourArmyId | undefined): boolean {
    return army !== undefined && state.outcome.type === 'ongoing' && waitingFourArmyReservations(state).includes(army);
  }
  private get rawHumanTurn(): boolean {
    if (this.replay) return false;
    const state = this.liveState;
    return !!state && !state.paused && state.outcome.type === 'ongoing' && this.controllers[state.round.order[state.round.index]!] === 'human';
  }
  private get concealed(): boolean {
    if (this.phase !== 'watch' || this.replay) return false;
    const humans = fourArmyHumanArmies(this.controllers);
    if (!this.handoff && humans.length < 2) return false;
    const state = this.liveState;
    return !!state && state.outcome.type === 'ongoing' && humans.some((a) => state.alive.includes(a)) && (this.handoff || !this.rawHumanTurn);
  }
  private prepareHandoff(): void {
    this.handoff = fourArmyHumanArmies(this.controllers).length > 1 && this.rawHumanTurn;
    if (this.humanArmy) this.view = this.humanArmy;
  }

  private humanSource?: Position;
  private humanAction?: FourArmyHumanAction;
  private deployPassengerId?: string;
  private loadingOrders: FourArmyLoadingOrder[] = [];
  private weaponSlot?: WeaponSlot;
  private production?: Position;
  private choicesKey = '';
  private observationCache?: BoardIntel;
  private threat?: ThreatPreview;
  private threatKey = '';
  private showThreats = false;
  private showSupply = true;
  private preferences: FourArmyPreferences;
  private musicPreferences: MusicPreferences;
  private musicApplied?: { settings: FourArmyMusicSettings; actor?: FourArmyId; arrangement: MusicArrangement };
  private boardPointerPending = false;
  private boardModelKey = '';
  private boardView = new BoardView();
  private boardInput = new BoardInput();
  private unitActionMenu = new UnitActionMenu(this.root, '.four-map-viewport', (position) => {
    this.selected = { ...position };
    this.paint();
    this.focusTile();
  });
  private humanChoices: FourArmyHumanChoice[] = [];
  private settings = defaultFourArmyCpuSettings();
  // Reviewing a favorite must not reconfigure the CPU in a suspended match.
  private presetCpu?: MultiPreset['cpu'];
  private get displayedCpu(): MultiPreset['cpu'] {
    return this.phase === 'menu' && this.presetCpu ? this.presetCpu : this.settings;
  }
  private cpuVersion: FourArmyCpuVersion = FOUR_ARMY_CPU_VERSION;
  private order: FourArmyId[] = [...FOUR_ARMY_IDS];
  private setupMap: MultiplayerMap = 'compact';
  private siteArmies: FourArmyId[] = [...FOUR_ARMY_IDS];
  private setupCount: 2 | 3 | 4 = 4;
  private setupParticipants: FourArmyId[] = [...FOUR_ARMY_IDS];
  private setupReservations?: Partial<Record<FourArmyId, number>>;
  private setupTeamMode = false;
  private setupTeams: Record<FourArmyId, FourArmyId> = { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' };
  private setupEnding?: ExpandedBattle['ending'];
  private openBattle = false;
  private fixedCoordination = false;
  private setupVersionChoice?: FourArmySetup['version'];
  private setupHandicap: 'none' | FourArmyHandicap['mode'] = 'none';
  private handicapAmounts: Partial<Record<FourArmyId, HandicapAmount>> = {};
  private deadlineScoring?: 'gains';
  private setupDailyPractice?: DailyMultiConditions;
  private get setupSource(): ExpandedBattle['sourceMapId'] {
    return this.setupMap === 'compact' ? 'skirmish' : this.setupMap;
  }
  private get setupChoices(): FourArmySetup['version'][] {
    if (this.setupDailyPractice) return [this.setupDailyPractice.generation === 'd4' ? COASTAL_AIR_SETUP : 2];
    const choices = [latestFourArmySetup(this.setupSource, this.setupArmies.length)];
    if (setupSupportsArmyCount(this.setupSource, this.setupArmies.length, OUTPOST_DUEL_CAPACITY_SETUP)) choices.push(OUTPOST_DUEL_CAPACITY_SETUP);
    if (this.setupArmies.length >= 3) {
      if (supportsBattlefieldReinforcements(this.setupSource) && (this.setupMap !== 'wide' || this.openBattle)) choices.push(REINFORCED_SETUP);
      if (this.expandedRules && supportsCoastalAirSetup(this.setupSource)) choices.push(COASTAL_AIR_SETUP);
    }
    return choices;
  }
  private get setupDefense(): boolean {
    return !this.openBattle && hasDefenseDeadline(this.setupSource);
  }
  private get setupArmies(): readonly FourArmyId[] {
    return this.setupMap === 'wide' ? FOUR_ARMY_IDS : this.setupParticipants;
  }
  private get setupVersion(): FourArmySetup['version'] {
    return this.setupVersionChoice !== undefined && this.setupChoices.includes(this.setupVersionChoice) ? this.setupVersionChoice : this.setupChoices[0]!;
  }
  private get ending(): ExpandedBattle['ending'] {
    if (this.setupMap === 'wide' && !this.openBattle) return 'unlimited';
    if (this.setupDefense) return 'short';
    if (this.setupEnding && (this.setupEnding === 'unlimited' || this.deadline(this.setupEnding) !== undefined)) return this.setupEnding;
    if (this.setupMap === 'delayed-power' && !this.openBattle) return 'short';
    if (this.deadline('standard') !== undefined) return 'standard';
    return this.setupMap === 'canal-crossroads' || this.setupMap === 'wide-homelands' ? 'unlimited' : 'short';
  }
  private get roundLimit(): ExpandedBattle['roundLimit'] {
    return this.deadline(this.ending);
  }
  private deadline(ending: ExpandedBattle['ending']): ExpandedBattle['roundLimit'] {
    const armies = this.setupArmies;
    const teams = this.setupMap === 'strait' && this.setupIsAlliance ? new Set(armies.map((army) => this.setupTeams[army])).size : armies.length;
    const extendedTeamMatch = hasFixedAlliance(this.setupSource) || (teams >= 2 && teams < armies.length);
    return expandedBattleDeadline(this.setupSource, armies.length, ending, extendedTeamMatch, this.openBattle);
  }
  private get titlePresentation(): MatchPresentation {
    return this.deps.titlePresentation?.() ?? { speed: 1, zoom: 2 };
  }
  private get displayedArmies(): readonly FourArmyId[] {
    return this.phase === 'watch' && this.map ? fourArmyParticipants(this.map) : this.setupArmies;
  }
  private get heading(): string {
    const count = this.displayedArmies.length;
    if (this.phase === 'menu') {
      return fourArmyHumanArmies(this.setupMatchControllers()).length
        ? text(`${count}軍対局の準備`, `${count}-army match setup`)
        : text(`${count}軍観戦の準備`, `${count}-army observation setup`);
    }
    if (this.research) return this.replay ? text('研究対局リプレイ', 'Research replay') : text(`${count}軍研究対局`, `${count}-army research`);
    if (this.replay) return text(`${count}軍リプレイ`, `${count}-army replay`);
    const humans = fourArmyHumanArmies(this.controllers);
    const observing = !humans.length || (this.view === 'all' && humans.every((army) => !this.liveState?.alive.includes(army)));
    return observing ? text(`${count}軍観戦`, `${count}-army observation`) : text(`${count}軍対局`, `${count}-army match`);
  }
  private get terrainTheme() {
    return battlefieldTheme(this.map?.match?.sourceMapId);
  }
  private get mapTitle(): string {
    const match = this.map?.match;
    const format = isExpandedBattle(match) && match.variant === 'open' ? text('自由対局', 'Open match') : undefined;
    const practice = this.map && dailyPracticeConditions(this.map);
    return [this.mapName(match?.sourceMapId ?? 'wide'), format, this.daily?.code ?? (practice ? `${text('練習', 'Practice')} ${practice.code}` : undefined)]
      .filter(Boolean)
      .join(' · ');
  }
  private mapName(source: MultiplayerMap | 'skirmish'): string {
    return multiplayerName(source === 'skirmish' ? 'compact' : source);
  }
  private seed = '1512';
  private name = '';
  private view: FourArmyView = 'all';
  private speed: CommandSpeed = 1;
  private selected: Position = { x: 3, y: 3 };
  private zoomIndex = 2;
  private automaticZoom = false;
  private cell = boardTileSize(this.zoomIndex);
  private confirmEndTurn = true;
  private mobileMarkup = '';
  private briefMarkup = '';
  private humanMarkup = '';
  private cargoMarkup = '';
  private rosterMarkup = '';
  private saveButtons: HTMLButtonElement[] = [];
  private settingInputs: HTMLSelectElement[] = [];
  private generation = 0;
  private running = false;
  private busy = false;
  private notice = '';
  private savedSignature = '';
  private verifiedRecord?: { signature: string; text?: string; savedAt?: string };
  private readonly comparison = new RematchComparison<FourArmyId>('multi');
  private scheduler = new CommandScheduler();
  private codec: FourArmyFileCodec;
  private importMode: 'resume' | 'replay' | 'research' = 'resume';
  private experience = emptyFourArmyExperience();
  private experienceRevision = 0;
  private recordRevision = 0;
  private historyMarkupKey = '';
  private resultMarkup = '';
  private undoHistory = new FourArmyUndoHistory();
  private autosave: FourArmyAutosave;
  private autoTurn?: string;
  private autoSnapshot?: FourArmySpectatorSave;
  private tacticalScene: FourArmyTacticalScene;
  private queuedAction?: ActionScene;
  private handoffAction?: ActionScene;
  private feedback?: FourArmyObservedEvent;
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  constructor(private deps: Dependencies) {
    this.preferences = deps.preferences ?? new FourArmyPreferences(deps.storage);
    this.musicPreferences = deps.musicPreferences ?? new MusicPreferences(deps.storage);
    window.addEventListener('resize', () => this.resizeBoard());
    this.tacticalScene = new FourArmyTacticalScene(this.root, {
      pause: () => this.pause(text('一時停止しました。', 'Paused.')),
      menu: () => {
        this.pause(undefined, false);
        this.phase = 'menu';
        this.shell();
      },
      disable: (kind) => (kind === 'battle' ? this.setBattleScenes(false) : this.setActionScenes(false)),
      sound: deps.onBattleSound,
    });
    this.codec = deps.codec ?? new FourArmyFileCodec();
    this.autosave = new FourArmyAutosave(
      deps.storage,
      () => deps.writable() && !deps.conflicted(),
      () => {
        const save = this.autoSnapshot;
        if (save && this.autosave.status === 'saved') this.comparison.link(save.savedAt, save.archive.payload.commands.length, true);
        this.paintAutosave();
      },
      deps.autosaveCodec,
    );
    this.root.className = 'four-screen';
    this.root.id = 'four-army-screen';
    this.root.setAttribute('role', 'main');
    this.root.setAttribute('aria-labelledby', 'four-heading');
    this.root.hidden = true;
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button');
      if (button && !button.disabled) {
        this.deps.onGesture();
        void this.click(button);
      }
    });
    this.root.addEventListener('change', (e) => {
      void this.change(e.target as HTMLInputElement);
    });
    this.root.addEventListener('submit', (event) => {
      if (!(event.target instanceof HTMLFormElement) || !event.target.matches('[data-cargo-action]')) return;
      event.preventDefault();
      const order = readTransportCargo(event.target);
      if (order && this.humanArmy) void this.applyHuman({ action: order.type, command: { ...order, actor: this.humanArmy } }, event.target);
    });
    this.root.addEventListener('input', (e) => {
      const v = e.target as HTMLInputElement;
      if (this.editHandicapAmount(v)) return;
      if (v.id === 'four-music-volume') {
        this.changeMusic(v);
        return;
      }
      if (v.id === 'four-confirm-end') return;
      if (v.id === 'four-name') this.name = v.value;
      else if (v.id === 'four-seed') this.seed = v.value;
    });
    this.root.addEventListener('keydown', (e) => this.key(e));
    this.root.addEventListener(
      'pointerdown',
      (e) => {
        this.boardPointerPending = !!(e.target as Element).closest('#four-board > button.tile');
      },
      true,
    );
    this.root.addEventListener('pointerup', () => {
      this.boardPointerPending = false;
    });
    this.root.addEventListener('pointercancel', () => {
      this.boardPointerPending = false;
      this.paint();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.pause(text('画面を離れたため一時停止しました。', 'Paused while the page is in the background.'));
    });
    window.addEventListener('pagehide', () => {
      if (this.active) this.pause();
    });
    window.addEventListener('beforeunload', (e) => {
      if (this.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }
  private query<T extends Element = HTMLElement>(selector: string): T | null {
    if (/^#[a-zA-Z0-9-]+$/.test(selector)) {
      const element = document.getElementById(selector.slice(1));
      if (element && this.root.contains(element)) return element as unknown as T;
    }
    return this.root.querySelector<T>(selector);
  }
  get active(): boolean {
    return !this.root.hidden;
  }
  private get count(): number {
    return this.prefix.length + (this.session?.commandCount ?? 0);
  }
  private matchPlans() {
    return this.session && this.map ? this.assist.plans.save(this.map, this.session.state) : [];
  }
  private signature(): string {
    return [
      this.recordRevision,
      this.count,
      this.name,
      JSON.stringify(this.matchPlans()),
      JSON.stringify(this.allyRequests.save(this.controllers)),
      JSON.stringify(this.settings),
      JSON.stringify(this.controllers),
      this.highlight?.view ?? this.view,
      this.speed,
    ].join('|');
  }
  private get dirty(): boolean {
    return !!this.session && this.signature() !== this.savedSignature;
  }
  open(setup?: {
    map: MultiplayerMap;
    count: ArmyCount;
    mode?: MatchMode;
    presentation?: MatchPresentation;
    ending?: ExpandedBattle['ending'];
    practice?: DailyMultiConditions;
    preset?: MultiPreset;
  }): void {
    this.presetCpu = undefined;
    if (setup) {
      this.deploymentTrial = false;
      this.transportTrial = undefined;
      this.setupDailyPractice = setup.practice;
      this.setupMap = setup.map;
      this.openBattle = false;
      this.fixedCoordination = false;
      this.setupVersionChoice = undefined;
      this.setupReservations = undefined;
      this.setupEnding = setup.ending;
      this.setupPresentation = setup.presentation;
      const counts = armyCountOptions(setup.map);
      this.setArmyCount(counts.includes(setup.count) ? setup.count : counts[0]!);
      if (setup.practice) {
        const map = dailyMultiMap(setup.practice);
        if (map.ok && isExpandedBattle(map.value.match) && map.value.match.siteArmies) this.siteArmies = [...map.value.match.siteArmies];
        this.setupTeamMode = false;
      }
      if (setup.mode) {
        this.setupMode = setup.mode === 'spectate' ? 'spectator' : setup.mode === 'hotseat' ? 'custom' : 'human';
        if (setup.mode === 'hotseat') this.setupControllers = fourArmyControllers(['army1', 'army2']);
      }
      if (setup.preset && !setup.practice) this.applyPreset(setup.preset);
    }
    this.preferences.refresh();
    this.deps.onOpen();
    this.root.hidden = false;
    this.phase = 'menu';
    this.notice = '';
    this.shell();
  }
  openDaily(day: DailyMultiConditions, stillCurrent: () => boolean = () => true): void {
    const map = dailyMultiMap(day);
    if (!map.ok) throw Error(map.error);
    const state = createFourArmyState(map.value);
    if (!state.ok) throw Error(state.error);
    if (!this.replaceAllowed() || !stillCurrent()) return;
    this.setupDailyPractice = undefined;
    this.setupMap = day.source;
    this.openBattle = false;
    this.fixedCoordination = false;
    this.setupTeamMode = false;
    this.setupVersionChoice = map.value.setup?.version;
    this.setArmyCount(day.count);
    this.setupEnding = 'short';
    this.siteArmies = isExpandedBattle(map.value.match) && map.value.match.siteArmies ? [...map.value.match.siteArmies] : [...this.setupArmies];
    this.settings = defaultFourArmyCpuSettings();
    this.install(map.value, state.value, [], [], dailyMultiCpu(day), 'army1');
    this.view = 'army1';
    this.name = day.code;
    this.savedSignature = '';
    this.autoTurn = undefined;
    this.applyPresentation(this.titlePresentation, state.value.board.width);
    this.notice = day.code;
    this.openMatch();
    this.locate();
  }
  private recordDaily(state: FourArmyState): void {
    if (
      this.research ||
      !this.daily ||
      !this.map ||
      !this.session ||
      !this.deps.onDailyVictory ||
      this.replay ||
      state.outcome.type !== 'victory' ||
      state.outcome.winner !== 'army1'
    )
      return;
    if (
      this.controlHistory.events.length ||
      this.cpuVersion !== dailyMultiCpu(this.daily) ||
      !FOUR_ARMY_IDS.every((a) => this.controllers[a] === (a === 'army1' ? 'human' : 'cpu') && this.settings[a].difficulty === 'normal' && this.settings[a].policy === 'balanced')
    ) {
      this.dailyResult = text('固定条件と異なるため記録対象外です。', 'The match settings do not qualify for a daily record.');
      return;
    }
    const record = dailyMultiRecord(this.daily, this.map, state, [...this.prefix, ...this.session.commands], new Date());
    if (record) this.dailyResult = this.deps.onDailyVictory(record);
  }
  refreshLocale(): void {
    if (this.active) this.shell();
  }

  refreshStorage(): void {
    if (this.deps.conflicted())
      this.pause(text('別タブで保存が変更されました。書き出してから再読み込みしてください。', 'Saved data changed in another tab. Export before reloading.'));
    else this.paint();
  }
  private get humanTurn(): boolean {
    return this.rawHumanTurn && !this.handoff && !this.tacticalScene.active;
  }
  private get lockedView(): boolean {
    const state = this.liveState;
    return !!state && state.outcome.type === 'ongoing' && fourArmyHumanArmies(this.controllers).some((a) => state.alive.includes(a) || this.awaitingArrival(state, a));
  }
  private clearHuman(): void {
    if (this.observationCache) this.observationCache.inspection = undefined;
    this.closeTransportConfirmation();
    this.unitActionMenu.close();
    this.humanSource = undefined;
    this.humanAction = undefined;
    this.deployPassengerId = undefined;
    this.humanChoices = [];
    this.loadingOrders = [];
    this.choicesKey = '';
    this.threat = undefined;
    this.threatKey = '';
    this.weaponSlot = undefined;
    this.closeProduction(false);
  }
  private pause(message?: string, redraw = true, keepHandoff = false): void {
    this.commentary?.resetPace();
    this.reviewTask?.abort();
    this.reviewTask = undefined;
    this.queuedAction = undefined;
    if (!keepHandoff) this.handoffAction = undefined;
    this.tacticalScene.dismiss(false);
    this.clearFeedback();
    this.clearHuman();
    this.generation++;
    this.scheduler.cancel();
    this.codec.cancel();
    this.replay?.cancel();
    this.session?.pause();
    this.running = false;
    this.busy = false;
    if (message !== undefined) this.notice = message;
    if (this.active && redraw) this.paint();
  }
  private replaceAllowed(): boolean {
    return (
      !this.dirty ||
      window.confirm(text('未保存の4軍対局を置き換えますか？必要な記録は先に保存・書き出ししてください。', 'Replace the unsaved four-army match? Save or export the record first.'))
    );
  }
  private leave(): void {
    this.pause();
    if (!this.replaceAllowed()) return;
    this.autosave.cancel();
    this.autoSnapshot = undefined;
    this.undoHistory.clear();
    this.experience = emptyFourArmyExperience();
    this.session?.stop();
    this.session = undefined;
    this.research = undefined;
    this.commentary = undefined;
    this.replay = undefined;
    this.review = undefined;
    this.highlight = undefined;
    this.map = undefined;
    this.daily = undefined;
    this.observationCache = undefined;
    this.prefix = [];
    this.checkpoints = [];
    this.verifiedRecord = undefined;
    this.assist.clear();
    this.boardInput.update(null);
    this.boardView.update(null, [], 'four-army');
    this.root.replaceChildren();
    this.savedSignature = '';
    this.autoTurn = undefined;
    this.root.hidden = true;
    this.musicApplied = undefined;
    this.deps.onClose();
  }
  private defenseObjective(round: number): string {
    if (round !== 15)
      return text(
        `第${round}ラウンド終了まで守備チームの1軍以上が残れば守備側が勝利。強襲側は期限までに守備軍をすべて脱落させる。`,
        `The defenders win if at least one defending army remains after round ${round}. The assault forces must eliminate all defending armies before then.`,
      );
    return text(
      '北の守備軍は第15ラウンド終了まで司令部と1部隊以上を維持すれば勝利。西・東の攻撃軍はそれまでに北を脱落させればチーム勝利。攻撃2軍が先に脱落すれば守備軍の勝利。',
      'The northern defender wins by holding headquarters with at least one unit through round 15, or by eliminating both attackers. The western and eastern attackers win together by eliminating the defender before then.',
    );
  }

  private participantForm(): string {
    if (isFixedFourArmySource(this.setupMap)) return this.openBattle ? '' : this.reservationsForm();
    if (this.setupMap === 'tundra') {
      const reserve = FOUR_ARMY_IDS.find((a) => !this.setupArmies.includes(a))!;
      return `<label>${text('不参加の軍', 'Inactive army')}<select id="four-reserve">${options(FOUR_ARMY_IDS, reserve, FOUR_ARMY_IDS.map(armyName))}</select></label>`;
    }
    return `<fieldset><legend>${isAsymmetricSource(this.setupMap) ? text('参加軍（3〜4軍）', 'Participants (3–4)') : text('参加軍（2〜4軍）', 'Participants (2–4)')}</legend>${FOUR_ARMY_IDS.map((a) => `<label><input type="checkbox" id="four-active-${a}" data-active-army="${a}" ${this.setupArmies.includes(a) ? 'checked' : ''}>${armyName(a)}</label>`).join('')}<p class="four-hint">${text('不参加軍は配置・手番・収入なし。', 'Inactive armies have no units, turns or income.')}</p></fieldset>`;
  }

  private get canSetAlliances(): boolean {
    return this.setupArmies.length >= 3 && supportsAllianceSetup(this.setupSource, this.openBattle);
  }

  private get setupIsAlliance(): boolean {
    return this.canSetAlliances && this.setupTeamMode;
  }

  private get canCoordinateFixedTeams(): boolean {
    const source = this.setupSource;
    return (
      !this.openBattle &&
      this.setupArmies.length >= 3 &&
      isAsymmetricSource(source) &&
      hasFixedAlliance(source) &&
      new Set(this.setupArmies.map((army) => siteTeam(source, this.siteArmies, army))).size < this.setupArmies.length
    );
  }

  private get allianceError(): string | undefined {
    if (!this.setupIsAlliance) return;
    const count = new Set(this.setupArmies.map((army) => this.setupTeams[army])).size;
    if (count < 2) return text('参加軍を2組以上のチームに分けてください。', 'Assign participating armies to at least two teams.');
  }

  private get alliancePresets(): ReadonlyArray<{ label: string; teams: readonly FourArmyId[] }> {
    return this.setupArmies.length === 3
      ? [{ label: text('2対1', '2 vs 1'), teams: ['army1', 'army2', 'army1'] }]
      : [
          { label: text('2対2', '2 vs 2'), teams: ['army1', 'army2', 'army1', 'army2'] },
          { label: text('2対1対1', '2 vs 1 vs 1'), teams: ['army1', 'army2', 'army1', 'army3'] },
          { label: text('3対1', '3 vs 1'), teams: ['army1', 'army1', 'army1', 'army2'] },
        ];
  }

  private allianceSetup(match?: ExpandedBattle): string {
    const armies = this.setupArmies;
    const teams = this.setupIsAlliance ? this.setupTeams : match?.teams;
    const teamIds = teams ? FOUR_ARMY_IDS.filter((id) => armies.some((army) => teams[army] === id)) : [];
    const groups =
      teams && (this.setupIsAlliance || teamIds.length < armies.length)
        ? `<p id="four-team-groups" class="four-team-groups">${teamIds
            .map((team) => {
              const members = armies.filter((army) => teams[army] === team);
              const label = match && !this.setupIsAlliance ? fourArmyTeamLabel(match, members[0]!) : '';
              return `<span><b>${teamLetters[team]}</b> ${label ? label + ' · ' : ''}${members.map(armyName).join(' + ')}</span>`;
            })
            .join(text(' 対 ', ' vs '))}</p>`
        : '';
    if (!this.canSetAlliances) return groups;
    const mode = `<fieldset class="match-variants"><legend>${text('勝利方式', 'Victory format')}</legend><label><input id="four-free-for-all" type="radio" name="four-team-format" ${this.setupIsAlliance ? '' : 'checked'}><span>${text('個人戦', 'Free-for-all')}</span></label><label><input id="four-team-mode" type="radio" name="four-team-format" ${this.setupIsAlliance ? 'checked' : ''}><span>${text('同盟戦', 'Alliance match')}</span></label></fieldset>`;
    if (!this.setupIsAlliance) return mode;
    const presets = this.alliancePresets;
    const preset = presets.findIndex(({ teams }) => armies.every((army, i) => teams[i] === this.setupTeams[army]));
    const error = this.allianceError;
    const assignments = `<label>${text('同盟プリセット', 'Alliance preset')}<select id="four-team-preset">${options(
      ['custom', ...presets.map((_, i) => String(i))],
      preset < 0 ? 'custom' : String(preset),
      [text('手動設定', 'Custom'), ...presets.map(({ label }) => label)],
    )}</select></label><div class="four-team-assignments" role="group" aria-label="${text('軍別チーム', 'Teams by army')}" ${error ? 'aria-describedby="four-alliance-error"' : ''}>${armies
      .map(
        (army) =>
          `<label>${armyName(army)}<select id="four-team-${army}" data-team="${army}">${options(FOUR_ARMY_IDS, this.setupTeams[army], Object.values(teamLetters))}</select></label>`,
      )
      .join(
        '',
      )}</div><p class="four-hint">${text('視界は同盟内で共有します。資金・補給・部隊操作は軍別です。', 'Allies share vision. Funds, supplies and unit control stay army-specific.')}</p>`;
    return `<div class="four-alliance-setup">${mode}${groups}${error ? `<p id="four-alliance-error" role="alert">${error}</p>` : ''}${this.setupDisclosure('four-alliance-options', text('同盟の編成', 'Alliance assignments'), text(`${teamIds.length}チーム`, `${teamIds.length} teams`), assignments, true)}</div>`;
  }

  private reservationsForm(): string {
    if (!supportsAuthoredReservations(this.setupMap)) return '';
    const setup = this.setupReservations;
    const toggle = `<label><input type="checkbox" id="four-manage-arrival" ${setup ? 'checked' : ''}>${text('途中参入・降伏を設定', 'Configure arrivals and surrender')}</label>`;
    if (!setup) return toggle;
    const battlefield = authoredBattlefield(this.setupMap);
    const rows = this.siteArmies.map((army, index) => {
      const round = setup[army];
      const status = !this.setupArmies.includes(army) ? 'out' : round === undefined ? 'start' : 'reserve';
      const region = battlefield.regions[index]!;
      const site = battlefield.sites[index]!;
      return `<div><label>${escapeHtml(text(...region))} · ${armyName(army)}<select id="four-arrival-${army}" data-reservation="${army}">${options(
        ['start', 'reserve', 'out'],
        status,
        [text('開始時から参加', 'Start in play'), text('途中参入', 'Reserved arrival'), text('不参加', 'Inactive')],
      )}</select></label>${round === undefined ? '' : `<label>${text('参入可能ラウンド', 'Earliest arrival round')}<input type="number" min="2" max="${this.roundLimit ?? 100}" value="${round}" data-reservation-round="${army}"></label>`}<p class="four-hint">${text(`${site.units.length}部隊・${site.gold.toLocaleString()}G`, `${site.units.length} units · ${site.gold.toLocaleString()} gold`)}</p></div>`;
    });
    return `${toggle}<fieldset><legend>${text('地点ごとの参入条件', 'Arrival by site')}</legend><p class="four-hint">${text('開戦時に敵対する2チーム以上が必要です。予約軍は指定ラウンド以降、開始区域が空いた境界で参入します。', 'Start with at least two opposing teams. Reserved armies enter once their starting area is clear, from their scheduled round.')}</p>${rows.join('')}</fieldset>`;
  }
  private liveControllerForm(): string {
    if (!this.session || this.daily || this.research || this.replay || this.session.state.outcome.type !== 'ongoing') return '';
    return `<details><summary>${text('操作担当を変更', 'Change controllers')}</summary><p>${text('変更時にCPUを停止します。残り行動を引き継ぎ、変更履歴を保存します。', 'Changing pauses CPUs. Remaining actions and the switch history are preserved.')}</p>${fourArmyParticipants(
      this.session.state,
    )
      .filter((a) => this.session!.state.alive.includes(a))
      .map(
        (a) =>
          `<label>${armyName(a)}<select data-live-controller="${a}" ${this.deps.conflicted() || this.controlHistory.events.length >= 256 ? 'disabled' : ''}>${options(['human', 'cpu'], this.controllers[a], [text('人間', 'Human'), 'CPU'])}</select></label>`,
      )
      .join('')}</details>`;
  }
  private switchController(army: FourArmyId, value: string): void {
    if (this.daily || this.research) return;
    if (
      !this.session ||
      !this.map ||
      this.replay ||
      this.deps.conflicted() ||
      !this.session.state.alive.includes(army) ||
      this.session.state.outcome.type !== 'ongoing' ||
      !['human', 'cpu'].includes(value) ||
      value === this.controllers[army] ||
      this.controlHistory.events.length >= 256
    )
      return;
    this.pause();
    const controls = { ...this.controllers, [army]: value } as FourArmyControllers;
    const history = structuredClone(this.controlHistory);
    history.events.push({ at: this.count, army, from: this.controllers[army], to: value as 'human' | 'cpu' });
    this.install(this.map, this.session.state, [...this.prefix, ...this.session.commands], this.checkpoints, this.cpuVersion, controls, {
      experience: this.experience,
      keepReports: true,
      controlHistory: history,
    });
    this.clearHuman();
    this.view = this.humanArmy ?? 'all';
    this.handoff = !!this.humanArmy && this.rawHumanTurn;
    this.notice = text('操作担当を変更しました。残り行動を引き継ぎます。', 'Controller changed. Remaining actions are preserved.');
    this.autoTurn = undefined;
    this.shell();
    this.autoSnapshot = this.snapshot();
    void this.autosave.write(this.autoSnapshot);
  }
  get canReturnFromTitle(): boolean {
    return !this.active && !!this.session;
  }

  resumeFromTitle(): void {
    if (!this.canReturnFromTitle) return;
    this.openMatch();
  }

  private openMatch(): void {
    if (!this.active) {
      this.deps.onOpen();
      this.root.hidden = false;
    }
    this.phase = 'watch';
    this.presetCpu = undefined;
    this.shell(this.replay ? 'replay' : 'preserve');
  }

  private suspend(): void {
    playClock.sync();
    this.pause(undefined, false);
    this.assist.clear();
    this.concealedRendered = false;
    this.boardInput.update(null);
    this.boardView.update(null, [], 'four-army');
    this.root.replaceChildren();
    this.root.hidden = true;
    this.musicApplied = undefined;
  }

  private returnToTitle(): void {
    if (!this.deps.onTitle) return;
    this.suspend();
    this.deps.onTitle();
  }

  private setArmyCount(count: ArmyCount): void {
    this.setupReservations = undefined;
    this.resetHandicap();
    this.setupCount = count;
    if (!supportsAllianceSetup(this.setupSource, this.openBattle)) this.setupTeamMode = false;
    this.setupParticipants = FOUR_ARMY_IDS.slice(0, count);
    this.order = [...this.setupArmies];
    this.siteArmies = [...this.setupArmies];
    if (!this.setupArmies.includes(this.setupHuman)) this.setupHuman = this.setupArmies[0]!;
  }

  private assignSite(army: FourArmyId, to: number): void {
    const from = this.siteArmies.indexOf(army);
    if (from >= 0 && Number.isInteger(to) && this.siteArmies[to]) {
      [this.siteArmies[from], this.siteArmies[to]] = [this.siteArmies[to]!, army];
    }
  }

  private setupMatchControllers(): FourArmyControllers {
    if (this.setupMode === 'custom') return fourArmyControllers(this.setupArmies.filter((army) => this.setupControllers[army] === 'human'));
    return fourArmyControllers(this.setupMode === 'human' ? [this.setupHuman] : []);
  }
  private resetHandicap(): void {
    this.setupHandicap = 'none';
    this.handicapAmounts = {};
    this.deadlineScoring = undefined;
  }
  private get setupTeamRoster(): Pick<ExpandedBattle, 'participants' | 'teams'> {
    const participants = [...this.setupArmies];
    const teams = this.setupIsAlliance ? this.setupTeams : fourArmyRoster(participants, (army) => (this.openBattle ? army : siteTeam(this.setupSource, this.siteArmies, army)));
    return { participants, teams };
  }
  private rejectSetup(message: string): void {
    this.notice = message;
    const details = this.query<HTMLDetailsElement>('#four-setup-options');
    if (details) details.open = true;
    this.paint();
  }
  private applyPreset(p: MultiPreset): void {
    this.setupCount = p.count;
    this.setupParticipants = p.participants;
    this.siteArmies = p.sites;
    this.order = p.order;
    this.setupReservations = p.reservations;
    this.setupTeamMode = !!p.teams;
    if (p.teams) this.setupTeams = p.teams;
    this.setupMode = p.mode;
    this.setupHuman = p.human;
    this.setupControllers = p.controllers;
    this.setupPresentation = p.presentation;
    this.presetCpu = p.cpu;
    this.seed = p.seed;
    this.setupEnding = p.ending;
    this.openBattle = p.open;
    this.fixedCoordination = p.coordination;
    this.setupVersionChoice = p.version;
    this.expandedRules = p.expanded;
    this.tacticalRules = p.tactics;
    this.deploymentTrial = p.deploymentTrial;
    this.transportTrial = p.transportTrial;
    this.setupHandicap = p.handicap;
    this.handicapAmounts = p.amounts;
    this.deadlineScoring = p.scoring;
  }
  private savePreset(): string {
    const made = this.setupOpening();
    if (!made.ok) return made.error;
    const controllers = this.setupMatchControllers();
    return saveMatchPreset(this.deps, {
      format: 'multi',
      map: this.setupMap,
      count: this.setupArmies.length as ArmyCount,
      participants: [...this.setupArmies],
      sites: this.siteArmies,
      order: this.order,
      reservations: this.setupReservations,
      teams: this.setupIsAlliance ? this.setupTeams : undefined,
      mode: this.setupMode,
      human: this.setupArmies.includes(this.setupHuman) ? this.setupHuman : this.setupArmies[0]!,
      controllers,
      presentation: fourArmyHumanArmies(controllers).length ? undefined : (this.setupPresentation ?? this.titlePresentation),
      cpu: this.displayedCpu,
      seed: this.seed,
      ending: this.ending,
      open: this.openBattle,
      coordination: this.canCoordinateFixedTeams && this.fixedCoordination,
      version: this.setupVersion,
      expanded: this.expandedRules,
      tactics: this.tacticalRules,
      deploymentTrial: this.expandedRules && this.deploymentTrial,
      transportTrial: this.expandedRules ? this.transportTrial : undefined,
      handicap: this.setupHandicap,
      amounts: this.setupHandicap === 'manual' ? this.handicapAmounts : {},
      scoring: this.deadlineScoring,
    });
  }
  private setupOpening(withHandicap = true): GameResult<FourArmyMap> {
    if (!this.setupDailyPractice && (!/^\d{1,10}$/.test(this.seed) || Number(this.seed) > 0xffffffff))
      return { ok: false, error: text('seedは0〜4294967295の整数を入力してください。', 'Enter an integer seed from 0 to 4294967295.') };
    const teams = this.setupIsAlliance ? this.setupTeams : undefined;
    const allianceError = this.allianceError;
    if (allianceError) return { ok: false, error: allianceError };
    const rules = this.expandedRules
      ? {
          version: 2 as const,
          tactics: this.tacticalRules,
          ...(this.deploymentTrial && !this.setupDailyPractice ? { deploymentMove: 1 as const } : {}),
          ...(this.transportTrial && !this.setupDailyPractice ? { transportTrial: this.transportTrial } : {}),
        }
      : undefined;
    const reservations: FourArmyReservation[] | undefined = this.setupReservations
      ? this.setupArmies.flatMap((army) => (this.setupReservations![army] === undefined ? [] : [{ army, round: this.setupReservations![army]! }]))
      : undefined;
    const roster = this.setupTeamRoster;
    const uneven = unevenFourArmyTeams(roster);
    let handicap: FourArmyHandicap | undefined;
    if (withHandicap && this.setupHandicap === 'auto' && uneven) handicap = { version: 1, mode: 'auto' };
    if (withHandicap && this.setupHandicap === 'manual' && allowsManualFourArmyHandicap(roster)) {
      handicap = {
        version: 2,
        mode: 'manual',
        teams: Object.fromEntries(fourArmyTeamGroups(roster).flatMap(({ team }) => (this.handicapAmounts[team] ? [[team, this.handicapAmounts[team]!]] : []))),
      };
    }
    const options: ExpandedBattleOptions = {
      sourceMapId: this.setupSource,
      layoutVersion: latestExpandedBattleLayout(this.setupSource, this.setupArmies.length, rules?.transportTrial),
      participants: this.setupArmies,
      setupVersion: this.setupVersion,
      ...(isAsymmetricSource(this.setupMap) ? { siteArmies: this.siteArmies } : {}),
      ...(reservations ? { reservations } : {}),
      seed: Number(this.seed),
      order: this.order,
      ending: this.ending,
      variant: this.openBattle ? 'open' : undefined,
      rules,
      teams,
      allianceRules: teams ? 1 : this.canCoordinateFixedTeams && this.fixedCoordination ? 2 : undefined,
      handicap,
      deadlineScoring: uneven && !this.setupDefense && this.roundLimit !== undefined ? this.deadlineScoring : undefined,
    };
    const made = this.setupDailyPractice
      ? dailyMultiMap(this.setupDailyPractice, options)
      : this.setupMap === 'wide' && !this.openBattle
        ? createLatestFourArmyMap32(Number(this.seed), this.order, rules, this.setupVersion)
        : createExpandedBattleMap(options);
    if (!made.ok) {
      return {
        ok: false,
        error: reservations
          ? text(
              '開戦時に敵対する2チーム以上を選び、参入可能ラウンドと手番順を確認してください。',
              'Choose at least two opposing starting teams and check arrival rounds and turn order.',
            )
          : text(`手番には参加${this.setupArmies.length}軍を1回ずつ指定してください。`, 'Use each army exactly once in the turn order.'),
      };
    }
    return made;
  }
  private start(): void {
    if (this.allianceError) {
      this.query<HTMLSelectElement>(`#four-team-${this.setupArmies[0]}`)?.focus();
      return;
    }
    const made = this.setupOpening();
    if (!made.ok) {
      this.rejectSetup(made.error);
      return;
    }
    if (!this.replaceAllowed()) return;
    const state = createFourArmyState(made.value);
    if (!state.ok) {
      this.notice = state.error;
      this.paint();
      return;
    }
    this.settings = this.displayedCpu;
    this.install(made.value, state.value, [], [], FOUR_ARMY_LATEST_CPU_VERSION, this.setupMatchControllers());
    this.view = this.humanArmy ?? 'all';
    this.applyPresentation(this.humanArmy ? this.titlePresentation : (this.setupPresentation ?? this.titlePresentation), state.value.board.width);
    const recordName = this.setupDailyPractice ? `${text('練習', 'Practice')} ${this.setupDailyPractice.code}` : this.mapTitle;
    this.name = recordName.slice(0, 40).trim();
    this.savedSignature = '';
    this.autoTurn = undefined;
    this.notice = this.humanTurn
      ? text('あなたの手番です。自軍の部隊または施設を選択してください。', 'Your turn. Select your unit or facility.')
      : text('CPUは停止中です。CPU進行または1手進めるを選んでください。', 'CPUs are paused. Choose Run CPUs or Step.');
    this.shell();
    if (fourArmyArrival(state.value.match) || state.value.mobilization) this.ensureAutosave();
    if (fourArmyHumanArmies(this.controllers).length > 0 && !this.rawHumanTurn) void this.play();
  }
  private install(
    map: FourArmyMap,
    state: FourArmyState,
    commands: readonly FourArmyCommand[],
    checkpoints: FourArmyCheckpoint[] = [],
    cpuVersion: FourArmyCpuVersion = FOUR_ARMY_CPU_VERSION,
    humanArmy?: FourArmyId | FourArmyControllers,
    support?: {
      research?: FourResearchOrigin;
      controlHistory?: FourArmyControlHistory;
      experience?: FourArmyExperience;
      keepUndo?: boolean;
      keepAutosave?: boolean;
      keepReports?: boolean;
    },
  ): void {
    this.pause(undefined, false);
    this.assist.clear();
    if (support?.keepUndo) this.reports.rewind(state);
    else if (!support?.keepReports) this.reports.reset(state, commands.length > 0);
    this.autoReport = !support && commands.length === 0;
    this.boardModelKey = '';
    this.session?.stop();
    if (!support?.keepUndo) this.undoHistory.clear();
    if (!support?.keepAutosave) {
      this.autosave.cancel();
      this.autoSnapshot = undefined;
    }
    // Plans are keyed by the private map instance. Retain it for undo and a
    // CPU upgrade, but never across a change in who controls an army.
    const upgrading = support?.keepReports && this.cpuVersion !== cpuVersion;
    if (!support?.keepUndo && !support?.keepReports) this.comparison.clear();
    if (!support?.keepUndo && !upgrading) this.effects.clear();
    this.map = support?.keepUndo || upgrading ? map : structuredClone(map);
    if (!support?.keepUndo && !upgrading) this.allyRequests = new AllyRequests();
    this.research = support?.research;
    this.daily = this.research ? undefined : dailyMultiOrigin(map);
    this.dailyResult = '';
    this.observationCache = undefined;
    this.prefix = structuredClone([...commands]);
    this.checkpoints = checkpoints;
    this.verifiedRecord = undefined;
    this.replay = undefined;
    this.review = undefined;
    this.highlight = undefined;
    this.recordReceipt = undefined;
    this.cpuVersion = cpuVersion;
    this.controllers = normalizeFourArmyControllers(humanArmy);
    // Human games never acquire an omniscient event log, even after elimination.
    if (!upgrading) this.commentary = undefined;
    if (!this.commentary && !fourArmyHumanArmies(this.controllers).length) {
      this.commentary = new LiveCommentary<FourArmyId>(
        fourArmyParticipants(map),
        (kind) => unitCost(kind, fourArmyRuleVersion(map.rules)),
        (a, b) => alliedArmies(map.match, a, b),
      );
      this.commentary.start(state, state.decision?.round ?? state.round.round, commands.length > 0);
    }
    this.controlHistory = structuredClone(support?.controlHistory ?? { initial: this.controllers, events: [] });
    this.session = this.deps.createSession?.(state, this.settings, cpuVersion, humanArmy) ?? createFourArmyCpuSession(state, this.settings, cpuVersion, humanArmy);
    this.recordRevision++;
    this.experience = structuredClone(support?.experience ?? initialFourArmyExperience(state, this.count));
    if (support?.experience) {
      const current = initialFourArmyExperience(state, this.count);
      for (const army of FOUR_ARMY_IDS) {
        const contacts = new Map(this.experience.sightings[army].map((r) => [r.unitId, r]));
        for (const r of current.sightings[army]) contacts.set(r.unitId, r);
        this.experience.sightings[army] = [...contacts.values()].sort((a, b) => b.at - a.at || (a.unitId < b.unitId ? -1 : 1)).slice(0, 128);
      }
    }
    this.experienceRevision++;
    this.historyMarkupKey = '';
    this.resultMarkup = '';
    if (!support?.keepAutosave) this.autoTurn = this.turnKey(state);
    const session = this.session;
    session.requests = (actor) => this.allyRequests.forCpu(actor, session.state);
    session.onCommit = (before, command, after, combat, decision) => {
      if (this.session !== session) return;
      noteOrder(this.effects, this.count, before, command, after);
      this.allyRequests.advance(command, after, before.round.round);
      this.commentary?.observe(before, after, command, command.actor, before.round.round, after.decision?.round ?? after.round.round, decision);
      if (!this.running) this.commentary?.resetPace();
      this.reports.advance(before, after);
      if (this.turnKey(before) !== this.turnKey(after) || command.type === 'resume') this.autoReport = true;
      this.recordRevision++;
      this.recordDaily(after);
      if (!this.research && before.outcome.type === 'ongoing' && after.outcome.type !== 'ongoing' && this.map && this.deps.writable() && !this.deps.conflicted()) {
        const levels = new Set(
          fourArmyParticipants(after)
            .filter((a) => this.controllers[a] === 'cpu')
            .map((a) => this.settings[a].difficulty),
        );
        this.recordReceipt = recordMultiVictory(this.deps.storage, {
          play: { effects: this.effects, ...playClock.finish(this.map), difficulty: levels.size === 1 ? [...levels][0] : 'mixed' },
          map: this.map,
          state: after,
          controllers: this.controllers,
          history: this.controlHistory,
          commands: [...this.prefix, ...session.commands],
          replay: !!this.replay,
        });
      }
      this.experience = advanceFourArmyExperience(this.experience, before, command, after, this.count);
      this.experienceRevision++;
      if (this.controllers[command.actor] === 'cpu' || command.type === 'endTurn' || command.type === 'resume') this.undoHistory.clear();
      const actor = after.round.order[after.round.index]!;
      if (
        after.outcome.type === 'ongoing' &&
        fourArmyHumanArmies(this.controllers).length > 1 &&
        this.controllers[actor] === 'human' &&
        (actor !== command.actor || before.round.round !== after.round.round)
      ) {
        this.handoff = true;
        this.view = actor;
        this.clearHuman();
      }
      this.presentScenes(combat, before, command, after);
      const event = observedFourArmyEvent(before, command, after, this.view, this.count);
      if (event) this.presentFeedback(event);
      if (
        after.mobilization &&
        (command.type === 'cancelReservation' || command.type === 'surrender' || JSON.stringify(before.mobilization) !== JSON.stringify(after.mobilization))
      ) {
        this.undoHistory.clear();
        if (fourArmyHumanArmies(this.controllers).length) this.ensureAutosave(true);
      }
    };
    this.phase = 'watch';
    this.presetCpu = undefined;
    this.selected = { ...map.capitals[this.humanArmy ?? fourArmyParticipants(map)[0]!] };
    this.prepareHandoff();
  }
  private async play(): Promise<void> {
    if (!this.session || this.deps.conflicted()) return;
    if (this.running || this.busy) {
      this.pause(text('一時停止しました。', 'Paused.'));
      return;
    }
    if (this.replay?.position === this.replay?.commands.length && this.replay) return;
    if (!this.replay && (this.rawHumanTurn || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.session.state.outcome.type !== 'ongoing')) return;
    this.pause(undefined, false);
    const generation = this.generation;
    this.running = true;
    this.notice = '';
    if (!this.replay) {
      this.session.resume();
      this.captureCheckpoint();
    }
    if (this.tacticalScene.active) {
      this.paint();
      while (this.tacticalScene.active) {
        await this.tacticalScene.finished();
        if (generation !== this.generation) return;
      }
    }
    if (this.rawHumanTurn) {
      this.prepareHandoff();
      this.pause(undefined, true, true);
      return;
    }
    // Short clips stay legible even for a record watched at 4×.
    const speed = this.highlight ? 1 : this.speed;
    this.scheduler.start({
      initialDelayMs: 450 / speed,
      nextDelayMs: () => 450 / (this.liveCommentary?.speed(speed) ?? speed),
      step: () => this.advance(generation),
    });
    this.paint();
  }
  private async advance(generation: number): Promise<boolean> {
    if (generation !== this.generation || !this.session) return false;
    const humanWasAlive = !this.replay && fourArmyHumanArmies(this.controllers).some((a) => this.session!.state.alive.includes(a));
    this.busy = true;
    this.paintControls();
    try {
      if (this.replay) {
        const before = this.replay.state,
          command = this.replay.commands[this.replay.position];
        const after = await this.replay.seek(this.replay.position + 1);
        if (generation === this.generation && command && after) {
          this.replayReports.advance(before, after);
          this.presentScenes(this.replay.lastCombat, before, command, after);
          const event = observedFourArmyEvent(before, command, after, this.view, this.replay.position);
          if (event) this.presentFeedback(event);
        }
      } else if (this.count < FOUR_ARMY_COMMAND_LIMIT) {
        this.session.explain = this.liveCommentary?.explain ?? false;
        await this.session.step();
      }
      if (generation !== this.generation) return false;
      if (!this.replay) this.captureCheckpoint();
      this.busy = false;
      while (this.tacticalScene.active) {
        this.paint();
        await this.tacticalScene.finished();
        if (generation !== this.generation) return false;
      }
      const state = this.replay?.state ?? this.session.state;
      if (!this.replay && humanWasAlive && !fourArmyHumanArmies(this.controllers).some((a) => state.alive.includes(a)))
        this.pause(text('自軍が脱落しました。残りの対局を観戦できます。', 'Your army was eliminated. You can watch the remaining match.'));
      else if (this.rawHumanTurn) {
        this.prepareHandoff();
        this.pause(undefined, true, true);
      } else if (this.replay && this.highlight && this.replay.position === this.highlight.end) {
        this.pause(text('ハイライトの再生が終了しました。', 'End of highlight.'));
        this.query('#four-replay-close')?.focus({ preventScroll: true });
      } else if (this.replay && this.replay.position === this.replay.commands.length) this.pause(text('リプレイの終端です。', 'End of replay.'));
      else if (!this.replay && state.paused)
        this.pause(text('100ラウンドの区切りで停止しました。CPU進行で次の手番を開始します。', 'Paused at the 100-round boundary. Run CPUs starts the next turn.'));
      else if (!this.replay && state.outcome.type !== 'ongoing')
        this.pause(text('対局は終了しました。記録を保存・再生できます。', 'The match has ended. You can save or replay the record.'));
      else if (!this.replay && this.count >= FOUR_ARMY_COMMAND_LIMIT)
        this.pause(text('記録の上限に達しました。保存・書き出しで記録を保持できます。', 'The record limit was reached. Save or export to keep the record.'));
      else this.paint();
      return this.running;
    } catch {
      if (generation === this.generation)
        this.pause(text('CPUの処理に失敗したため停止しました。CPU進行で再試行できます。', 'CPU processing failed. Paused; choose Run CPUs to retry.'));
      return false;
    }
  }
  private async step(): Promise<void> {
    if (!this.session || this.deps.conflicted()) return;
    this.pause();
    if (this.replay) {
      if (this.replay.position < this.replay.commands.length) await this.seek(this.replay.position + 1);
      return;
    }
    if (this.count >= FOUR_ARMY_COMMAND_LIMIT || this.session.state.outcome.type !== 'ongoing') return;
    this.session.resume();
    this.captureCheckpoint();
    if (this.rawHumanTurn) {
      this.prepareHandoff();
      this.pause();
      return;
    }
    const generation = this.generation;
    await this.advance(generation);
    if (generation === this.generation) this.session.pause();
  }
  private createReplay(): FourArmyReplay {
    if (!this.map || !this.session) throw Error('No four-army match');
    const commands = [...this.prefix, ...this.session.commands];
    // Imported prefixes are fully verified; the live suffix has already been applied by this session.
    const checkpoints = this.checkpoints.filter((point) => point.position < commands.length);
    if (commands.length) checkpoints.push({ position: commands.length, state: this.session.state });
    const replay = new FourArmyReplay(this.map, commands, checkpoints);
    this.replayReports.reset(replay.state);
    return replay;
  }
  private async seek(position: number, animate = true): Promise<boolean> {
    if (!this.replay) return false;
    const previous = this.replay.position;
    const command = animate && position === previous + 1 ? this.replay.commands[previous] : undefined;
    const before = command && this.replay.state;
    this.pause(undefined, false);
    const generation = this.generation;
    this.busy = true;
    this.paintControls();
    try {
      // A cancelled seek must not publish its provisional observations.
      const reports = !before && position !== previous ? multiReports() : undefined;
      const after = await this.replay.seek(position, reports);
      if (generation === this.generation) {
        this.busy = false;
        if (after && reports) this.replayReports = reports;
        if (before && command && after) {
          this.replayReports.advance(before, after);
          this.presentScenes(this.replay.lastCombat, before, command, after);
          const event = observedFourArmyEvent(before, command, after, this.view, position);
          if (event) this.presentFeedback(event);
        }
        this.paint();
        return !!after;
      }
    } catch {
      if (generation === this.generation) this.pause(text('リプレイを再現できませんでした。', 'The replay could not be reconstructed.'));
    }
    return false;
  }
  private snapshot(): FourArmySpectatorSave {
    if (!this.session || !this.map) throw Error('No four-army match');
    const state = this.session.state;
    const engine = state.engineVersion;
    const joint = this.allyRequests.save(this.controllers);
    const plans = this.matchPlans();
    const recordsControlHistory = engine >= 6 || isFourArmyCpuCompatible(this.cpuVersion, 2) || this.controlHistory.events.length > 0;
    return {
      format: 'ministr-four-army-configurable',
      ...(joint.length ? { joint } : {}),
      ...(plans.length ? { plans } : {}),
      controllers: structuredClone(this.controllers),
      schemaVersion: engine >= 6 ? engine + 1 : recordsControlHistory ? 6 : this.map.match ? 5 : 4,
      ...(recordsControlHistory ? { controlHistory: structuredClone(this.controlHistory) } : {}),
      experience: fourArmyExperienceManifest(this.experience),
      cpuVersion: this.cpuVersion,
      name: this.name.trim() || text('四方の前線', 'Four Fronts'),
      savedAt: new Date().toISOString(),
      settings: structuredClone(this.settings),
      view: this.highlight?.view ?? this.view,
      speed: this.speed,
      archive: {
        format: 'ministr-four-army-save',
        schemaVersion: engine,
        ruleset: fourArmyArchiveRuleset(engine),
        payload: { map: this.map, commands: [...this.prefix, ...this.session.commands], state },
      },
    } as FourArmySpectatorSave;
  }
  private captureCheckpoint(position = this.count, state?: FourArmyState): void {
    if (this.session && position > 0 && position % FOUR_ARMY_CHECKPOINT_INTERVAL === 0 && this.checkpoints.at(-1)?.position !== position)
      this.checkpoints.push({ position, state: state ?? this.session.state });
  }
  private turnKey(state: FourArmyState): string {
    return `${state.round.round}:${state.round.index}:${state.round.order[state.round.index]}`;
  }
  private ensureAutosave(lifecycle = false): void {
    if (this.research || !this.active || this.phase !== 'watch' || this.replay || !this.session) return;
    const state = this.frame?.live ?? this.session.state;
    const waiting = waitingFourArmyReservations(state).some((army) => this.controllers[army] === 'human') && state.outcome.type === 'ongoing';
    if (!this.rawHumanTurn && !waiting && !lifecycle) return;
    const turn = lifecycle ? 'lifecycle:' + this.count : waiting ? 'arrival:' + state.round.round : this.turnKey(state);
    if (turn === this.autoTurn) return;
    this.autoTurn = turn;
    this.autoSnapshot = this.snapshot();
    void this.autosave.write(this.autoSnapshot);
  }
  private paintAutosave(): void {
    const root = this.query('#four-auto-status');
    if (!root) return;
    let raw: string | null;
    try {
      raw = this.deps.storage.getItem(FOUR_ARMY_AUTO_SAVE_KEY);
    } catch {
      root.textContent = text('自動保存領域を読み出せません。', 'Autosave storage is unavailable.');
      return;
    }
    const messages = {
      idle: raw === null ? text('自動保存はまだありません。', 'No autosave yet.') : text('自動保存あり（読込時に検証）。', 'Autosave available; verified when loaded.'),
      saving: text('手番開始の状態を自動保存中…操作は続けられます。', 'Saving the turn-start position… You may continue playing.'),
      saved: raw === null ? text('自動保存は削除済みです。', 'Autosave deleted.') : text('人間軍の手番開始を自動保存しました。', 'Human turn-start position autosaved.'),
      'blocked-original': text(
        '元の自動保存を確認できず、上書きを止めています。原本を書き出して確認してください。',
        'Existing autosave could not be verified and was kept. Export its original before reviewing it.',
      ),
      'blocked-writer': text('このタブでは自動保存できません。書込権を確認するかJSONを書き出してください。', 'This tab cannot autosave. Check write access or export JSON.'),
      conflict: text('自動保存が別の場所で更新されたため、上書きを止めました。', 'Autosave changed elsewhere and was not overwritten.'),
      failed: text(
        '自動保存できませんでした。既存の保存は保持しています。容量・書込権を確認してください。',
        'Autosave failed; existing saves are unchanged. Check capacity and write access.',
      ),
    };
    root.textContent = messages[this.autosave.status];
    for (const id of ['four-auto-load', 'four-auto-export', 'four-auto-delete']) {
      const button = this.query<HTMLButtonElement>('#' + id);
      if (button) button.disabled = raw === null || (id === 'four-auto-delete' && (!this.deps.writable() || this.deps.conflicted()));
    }
    const retry = this.query<HTMLButtonElement>('#four-auto-retry');
    if (retry) {
      retry.hidden = !this.autoSnapshot || ['idle', 'saving', 'saved', 'blocked-original'].includes(this.autosave.status);
      retry.disabled = !this.deps.writable() || this.deps.conflicted();
    }
  }
  private setBattleScenes(enabled: boolean): void {
    const saved = this.preferences.setScene('battleScenes', enabled);
    if (!enabled && this.tacticalScene.kind === 'battle') this.tacticalScene.dismiss();
    if (!saved) {
      this.notice = text('バトルシーン設定はこの画面だけに適用します。保存領域を確認してください。', 'Battle scene preference applies to this screen only. Check storage.');
      const notice = this.query('#four-notice');
      if (notice) notice.textContent = this.notice;
    }
    this.root.querySelectorAll<HTMLInputElement>('[data-battle-scenes="multiArmy"]').forEach((input) => {
      input.checked = enabled;
    });
  }
  private setActionScenes(enabled: boolean): void {
    const saved = this.preferences.setScene('actionScenes', enabled);
    if (!enabled) {
      this.queuedAction = undefined;
      this.handoffAction = undefined;
      if (this.tacticalScene.kind === 'action') this.tacticalScene.dismiss();
    }
    if (!saved) {
      this.notice = text(
        '占領・補給演出の設定はこの画面だけに適用します。保存領域を確認してください。',
        'Capture and supply preference applies to this screen only. Check storage.',
      );
      const notice = this.query('#four-notice');
      if (notice) notice.textContent = this.notice;
    }
    this.root.querySelectorAll<HTMLInputElement>('[data-action-scenes="multiArmy"]').forEach((input) => {
      input.checked = enabled;
    });
  }
  private showAction(scene: ActionScene): void {
    if (this.preferences.actionScenes && this.active && this.phase === 'watch' && !this.concealed && !document.hidden) this.tacticalScene.show(scene, this.running);
  }
  private presentScenes(combat: CombatSummary<FourArmyId> | undefined, before: FourArmyState, command: FourArmyCommand, after: FourArmyState): void {
    if (!this.active || this.phase !== 'watch' || document.hidden) return;
    const resolved = this.preferences.actionScenes ? fourArmyActionSceneForCommand(before, command, after) : undefined;
    const action = resolved ? fourArmyActionSceneForViewer(resolved, before, after, this.view) : undefined;
    if (this.concealed) {
      if (this.handoff && action?.kind === 'logistics') this.handoffAction = action;
      return;
    }
    this.presentBattle(combat, before, after);
    if (!action) return;
    if (!this.tacticalScene.active) this.showAction(action);
    else {
      const generation = this.generation;
      this.queuedAction = action;
      void this.tacticalScene.finished().then(() => {
        if (generation !== this.generation) return;
        const next = this.queuedAction;
        this.queuedAction = undefined;
        if (next) this.showAction(next);
      });
    }
  }
  private presentBattle(combat: CombatSummary<FourArmyId> | undefined, before: FourArmyState, after: FourArmyState): void {
    if (
      !combat ||
      !this.preferences.battleScenes ||
      !this.active ||
      this.phase !== 'watch' ||
      this.concealed ||
      document.hidden ||
      !fourArmyBattleIsVisible(combat, before, after, this.view)
    )
      return;
    this.tacticalScene.show(combat, this.running);
  }
  private clearFeedback(): void {
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = undefined;
    this.feedback = undefined;
    this.root.querySelectorAll('.four-action-focus').forEach((tile) => tile.classList.remove('four-action-focus'));
    const status = this.query('#four-action-feedback');
    if (status) status.textContent = '';
  }
  private presentFeedback(event: FourArmyObservedEvent): void {
    const sound = fourArmyEventSound(event);
    if (!sound || !this.active || this.phase !== 'watch' || this.concealed || document.hidden) return;
    this.clearFeedback();
    this.feedback = event;
    if (this.tacticalScene.kind !== 'battle') this.deps.onSound?.(sound);
    this.feedbackTimer = setTimeout(() => this.clearFeedback(), 650);
  }
  private paintSupport(state: FourArmyState): void {
    const position = this.replay?.position ?? this.count;
    const key = `${this.experienceRevision}:${this.view}:${getLocale()}:${position}`;
    if (this.historyMarkupKey !== key) {
      const markup = renderFourArmyHistory(this.experience, this.view, position);
      const contacts = this.query('#four-sightings'),
        events = this.query('#four-events');
      if (contacts) contacts.innerHTML = markup.contacts;
      if (events) events.innerHTML = markup.events;
      this.historyMarkupKey = key;
    }
    const fork = this.query<HTMLButtonElement>('#four-research-start');
    if (fork) {
      const previous = this.query<HTMLButtonElement>('#four-research-previous');
      if (previous) previous.disabled = position === 0 || this.busy;
      const army = this.researchActor(state);
      fork.disabled = !army;
      fork.textContent = army ? text(`${armyName(army)}で研究を開始`, `Play as ${armyName(army)}`) : text('手番開始で分岐', 'Fork at turn start');
    }
    const undo = this.query<HTMLButtonElement>('#four-undo');
    const undoHost = this.query<HTMLElement>('#four-undo-controls');
    if (undoHost)
      undoHost.hidden =
        !!this.replay || fourArmyHumanArmies(this.controllers).length !== 1 || state.outcome.type !== 'ongoing' || !this.humanArmy || !state.alive.includes(this.humanArmy);
    if (undo) {
      undo.disabled = !this.humanTurn || this.busy || !this.undoHistory.length || this.deps.conflicted();
      undo.textContent = text('1手戻す', 'Undo one action') + ` (${this.undoHistory.length})`;
    }
    const terminal = !this.highlight && position === this.count && state.outcome.type !== 'ongoing' && this.frame?.live.outcome.type !== 'ongoing';
    const goal = this.daily && !this.replay ? this.query<HTMLElement>('#four-daily-goal') : undefined;
    if (goal) goal.hidden = terminal;
    const retry = this.query<HTMLButtonElement>('#four-research-retry');
    if (retry) retry.hidden = terminal;
    const canReview = terminal && (!this.replay || this.view === 'all');
    const receipt = battlefieldReceipt(this.recordReceipt, getLocale() === 'en');
    const result = terminal
      ? renderFourArmyResult(state, this.controllers, position, !!this.replay, this.deps.conflicted(), !!this.research) +
        (this.comparison.active && !this.replay ? this.comparison.render(this.finish(state), armyName, getLocale() === 'en') : '') +
        (this.dailyResult && !this.replay ? `<p role="status">${escapeHtml(this.dailyResult)}</p>` : '') +
        (receipt && !this.replay ? `<p role="status">${receipt}</p>` : '') +
        (canReview ? '<div id="four-review"></div>' : `<p class="four-hint">${text('戦績レポートは全体表示で確認できます。', 'Select Whole board for the match report.')}</p>`)
      : '';
    const resultRoot = this.query('#four-result-host');
    if (resultRoot && result !== this.resultMarkup) {
      resultRoot.innerHTML = result;
      this.resultMarkup = result;
      if (result && !this.replay) this.query<HTMLElement>('#four-result-title')?.focus({ preventScroll: true });
    }
    if (canReview) this.paintReview();
    const status = this.query('#four-action-feedback');
    if (status) status.textContent = this.feedback ? fourArmyEventText(this.feedback) : '';
    const target = this.feedback?.to ?? this.feedback?.from;
    if (target) this.query(`#four-board > button[data-x="${target.x}"][data-y="${target.y}"]`)?.classList.add('four-action-focus');
    this.ensureAutosave();
  }
  private paintReview(): void {
    const host = this.query('#four-review');
    if (!host || host.querySelector('.post-match')) return;
    if (this.review && this.session) {
      const state = this.session.state;
      host.innerHTML = renderPostMatch(this.review, armyName, getLocale() === 'en');
      bindResultCard(host, this.review, {
        title: this.mapTitle,
        name: armyName,
        en: getLocale() === 'en',
        round: state.decision?.round ?? state.round.round,
        winners: battleWinners(state),
      });
      bindPostMatch(host, (index, end, position) => {
        if (this.root.contains(host)) void this.playHighlight(index, end, position);
      });
      return;
    }
    if (this.reviewTask) {
      if (!host.querySelector('#four-review-cancel'))
        host.innerHTML = `<span role="status">${text('対局を集計中…', 'Analysing the match…')} <output id="four-review-progress"></output></span><button id="four-review-cancel">${text('取消', 'Cancel')}</button>`;
    } else if (!host.querySelector('#four-review-open')) {
      host.innerHTML = `<button id="four-review-open" class="save-action">${text('戦績レポート・戦力推移・ハイライト・表彰', 'Match report · Trends · Highlights · Awards')}</button>`;
    }
  }
  private openReview(): void {
    const panel = this.query<HTMLDetailsElement>('#four-review .post-match');
    if (!panel) return;
    panel.open = true;
    panel.querySelector('summary')?.focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: 'start' });
  }
  private async analyseMatch(): Promise<void> {
    if (!this.session || !this.map || this.running || this.busy || this.reviewTask || this.highlight || !this.query('#four-review')) return;
    if (this.session.state.outcome.type === 'ongoing' || (this.replay && this.replay.position !== this.count)) return;
    const task = new AbortController();
    this.reviewTask = task;
    this.paintReview();
    this.query('#four-review-cancel')?.focus({ preventScroll: true });
    try {
      const commands = [...this.prefix, ...this.session.commands];
      const stats = await fourArmyPostMatch(this.map, commands, task.signal, (processed) => {
        const progress = this.query('#four-review-progress');
        if (progress) progress.textContent = `${processed} / ${commands.length}`;
      });
      if (task.signal.aborted) return;
      if (!stats) throw Error('Incomplete match');
      this.review = stats;
      this.reviewTask = undefined;
      this.paintReview();
      this.openReview();
    } catch {
      if (task.signal.aborted) return;
      this.reviewTask = undefined;
      this.paintReview();
      this.query('#four-review')?.insertAdjacentHTML('beforeend', `<span role="status">${text('記録を集計できませんでした。', 'Could not analyse this record.')}</span>`);
    }
  }
  private async playHighlight(index: number, end: number, position?: Position): Promise<void> {
    if (!this.review || !this.session || this.highlight || this.running || this.busy || this.session.state.outcome.type === 'ongoing') return;
    if (!Number.isInteger(index) || !Number.isInteger(end) || index < 0 || index >= end || end > this.count) return;
    this.pause(undefined, false);
    this.highlight = { end, view: this.view, selected: this.selected, fromReplay: !!this.replay };
    this.replay ??= this.createReplay();
    this.view = 'all';
    if (position) this.selected = { ...position };
    this.shell('replay');
    if (!(await this.seek(index, false))) return;
    this.locate();
    this.query('.four-map-viewport')?.scrollIntoView?.({ block: 'center' });
    await this.play();
  }
  private restoreHighlightView(): void {
    if (!this.highlight) return;
    this.view = this.highlight.view;
    this.selected = this.highlight.selected;
    this.highlight = undefined;
  }
  private undo(): void {
    if (!this.humanTurn || this.replay || !this.session || !this.map || this.busy || this.deps.conflicted() || fourArmyHumanArmies(this.controllers).length !== 1) return;
    const entry = this.undoHistory.pop();
    if (!entry) return;
    const commands = [...this.prefix, ...this.session.commands];
    const command = commands[entry.position];
    const unitId = command && 'unitId' in command ? command.unitId : undefined;
    const unit = entry.state.units.find((u) => u.id === unitId);
    const selected = unit?.position ?? this.selected,
      zoom = this.zoomIndex;
    this.install(
      this.map,
      entry.state,
      commands.slice(0, entry.position),
      this.checkpoints.filter((p) => p.position <= entry.position),
      this.cpuVersion,
      this.controllers,
      { research: this.research, experience: entry.experience, keepUndo: true, controlHistory: this.controlHistory, keepAutosave: true },
    );
    this.zoomIndex = zoom;
    this.cell = boardTileSize(zoom);
    this.selected = { ...selected };
    if (unit?.position) this.humanSource = { ...unit.position };
    this.notice = text('1手戻しました。情報取得・戦闘・CPU進行をまたいでは戻せません。', 'Last action undone. Undo cannot cross discoveries, combat or CPU progress.');
    this.shell('board');
  }
  private finish(state: FourArmyState) {
    return finish(state, fourArmyParticipants(state), battleWinners(state), state.decision?.round ?? state.round.round, this.count);
  }
  private rematchConditions() {
    return { map: this.map, controllers: this.controlHistory.initial, settings: this.settings, version: this.cpuVersion };
  }
  private rematch(): void {
    if (this.research) return this.retryResearch();
    if (!this.session || !this.map || this.replay || this.session.state.outcome.type === 'ongoing' || this.deps.conflicted() || !this.replaceAllowed()) return;
    const made = createFourArmyState(this.map);
    if (!made.ok) {
      this.notice = made.error;
      this.paint();
      return;
    }
    const previous = !this.daily ? this.finish(this.session.state) : undefined;
    this.install(this.map, made.value, [], [], this.cpuVersion, this.controlHistory.initial);
    this.comparison.begin(this.rematchConditions(), previous);
    this.view = this.humanArmy ?? 'all';
    this.savedSignature = '';
    this.autoTurn = undefined;
    this.notice =
      text('同じ条件で新しい対局を開始しました。', 'Started a new match with the same conditions.') +
      (previous ? text('終局時に前回と比較できます。', ' Compare results at the end.') : '');
    this.shell();
    if (fourArmyHumanArmies(this.controllers).length && !this.rawHumanTurn) void this.play();
  }
  private verificationProgress(done: number, total: number): void {
    this.notice = text('履歴を検証中', 'Verifying history') + ` ${done.toLocaleString()}/${total.toLocaleString()}`;
    const notice = this.query('#four-notice');
    if (notice) notice.textContent = this.notice;
  }
  private async save(slot?: number): Promise<void> {
    if (!this.session) return;
    if (this.research) {
      if (slot === undefined) await this.writeResearch(true);
      return;
    }
    this.pause(undefined, false);
    if (slot !== undefined && (!this.deps.writable() || this.deps.conflicted())) {
      this.notice = text('このタブでは保存できません。JSONを書き出してください。', 'Saving is unavailable in this tab. Export JSON instead.');
      this.paint();
      return;
    }
    if (slot !== undefined) {
      try {
        if (this.deps.storage.getItem(FOUR_ARMY_SAVE_KEYS[slot]!) !== null && !window.confirm(text('この4軍保存を上書きしますか？', 'Overwrite this four-army save?'))) {
          this.paint();
          return;
        }
      } catch {
        this.notice = text('保存領域を読み出せません。', 'Saved data could not be read.');
        this.paint();
        return;
      }
    }
    const generation = this.generation;
    this.busy = true;
    this.notice = text('保存内容を確認しています…', 'Checking the saved record…');
    this.paint();
    const signature = this.signature();
    const cached = this.verifiedRecord?.signature === signature ? this.verifiedRecord : undefined;
    let encoded = cached?.text;
    if (encoded === undefined) {
      // A newly imported configurable record has already replayed every command. Its visible
      // end-state sightings were derived during install; encode them and a fresh save date.
      const snapshot = this.snapshot();
      const result = cached ? encodeFourArmySpectatorSave(snapshot) : await this.codec.run(snapshot, (done, total) => this.verificationProgress(done, total));
      if (generation !== this.generation || !result) return;
      if (!result.ok) {
        this.busy = false;
        this.notice = text('保存できませんでした。記録と既存の保存は保持しています。', 'Could not save. The record and existing saves are unchanged.') + ' ' + result.error;
        this.paint();
        return;
      }
      if (typeof result.value === 'string') encoded = result.value;
      else {
        encoded = result.value.text;
        this.checkpoints = result.value.checkpoints;
      }
      this.verifiedRecord = { signature, text: encoded, savedAt: snapshot.savedAt };
    }
    this.busy = false;
    try {
      if (slot === undefined) downloadJson('ministr-four-army.json', encoded);
      else {
        if (!this.deps.writable() || this.deps.conflicted()) throw Error('Four-army writer ownership changed');
        this.deps.storage.setItem(FOUR_ARMY_SAVE_KEYS[slot]!, encoded);
        if (this.verifiedRecord?.savedAt) this.comparison.link(this.verifiedRecord.savedAt, this.count, false);
        this.savedSignature = this.signature();
      }
      this.notice = slot === undefined ? text('JSONを書き出しました。', 'JSON exported.') : text('4軍専用枠へ保存しました。', 'Saved to the four-army slot.');
    } catch {
      this.notice = text('保存容量または書込権限を確認してください。既存の保存は保持しています。', 'Check storage capacity or write access. Existing saves are unchanged.');
    }
    this.paint();
    this.slots();
  }
  private async load(textValue: string, mode: 'resume' | 'replay' | 'research'): Promise<void> {
    this.pause(undefined, false);
    const generation = this.generation;
    this.busy = true;
    this.notice = text('記録を検証しています…', 'Verifying the record…');
    this.paint();
    if (mode === 'research') {
      const current = () => generation === this.generation && this.active;
      try {
        const error = await this.openResearch(textValue, current);
        if (error && current()) this.notice = error;
      } finally {
        if (current()) {
          this.busy = false;
          this.paint();
        }
      }
      return;
    }
    const result = await this.codec.run(textValue, (done, total) => this.verificationProgress(done, total));
    if (generation !== this.generation || !result) return;
    this.busy = false;
    if (!result.ok) {
      this.notice = text('読み込めませんでした。現在の対局と保存は保持しています。', 'Could not load. The current match and saved data are unchanged.') + ' ' + result.error;
      this.paint();
      return;
    }
    const error = this.openVerifiedRecord(result.value, mode);
    if (error) {
      this.notice = error;
      this.paint();
    }
  }

  /** The caller has verified the record with FourArmyFileCodec. An error leaves the live match intact. */
  openVerifiedRecord(record: FourArmyFileResult, mode: 'resume' | 'replay'): string | undefined {
    return this.restoreRecord(record, mode);
  }
  private restoreRecord(record: Omit<FourArmyFileResult, 'text'>, mode: 'resume' | 'replay', research?: FourResearchOrigin): string | undefined {
    const saved = record.save;
    if (mode === 'replay' && !canReplayFourArmySave(saved)) {
      return text(
        '進行中の複数人対局は再生できません。「対局を読込」で再開してください。現在の対局と保存は保持しています。',
        'An ongoing local multiplayer match cannot be replayed. Import as a match to resume. The current match and saves are unchanged.',
      );
    }
    if (!this.replaceAllowed()) return text('読み込みをキャンセルしました。', 'Loading cancelled.');
    this.pause(undefined, false);
    const incomingControllers = savedFourArmyControllers(saved);
    this.settings = structuredClone(saved.settings);
    this.speed = saved.speed;
    this.automaticZoom = false;
    this.setZoom(2);
    this.name = saved.name;
    this.seed = String(saved.archive.payload.map.seed);
    this.order = [...saved.archive.payload.map.order];
    const match = saved.archive.payload.map.match;
    this.setupParticipants = [...fourArmyParticipants(saved.archive.payload.map)];
    this.setupCount = this.setupParticipants.length as 2 | 3 | 4;
    this.setupMap = isExpandedBattle(match) ? (match.sourceMapId === 'skirmish' ? 'compact' : match.sourceMapId) : match ? 'compact' : 'wide';
    this.setupDailyPractice = dailyPracticeConditions(saved.archive.payload.map);
    const handicap = isExpandedBattle(match) ? match.handicap : undefined;
    this.setupHandicap = handicap?.mode ?? 'none';
    this.handicapAmounts = handicap?.mode === 'manual' ? structuredClone(handicap.teams) : {};
    this.deadlineScoring = isExpandedBattle(match) ? match.deadlineScoring : undefined;
    this.openBattle = isExpandedBattle(match) && match.variant === 'open';
    this.fixedCoordination = isExpandedBattle(match) && match.allianceRules === 2;
    this.setupVersionChoice = saved.archive.payload.map.setup?.version;
    this.setupReservations = match?.version === 4 ? Object.fromEntries(match.reservations!.map(({ army, round }) => [army, round])) : undefined;
    this.siteArmies = isExpandedBattle(match) && match.siteArmies ? [...match.siteArmies] : [...this.setupArmies];
    this.setupEnding = match?.ending ?? 'unlimited';
    this.setupTeamMode = isExpandedBattle(match) && this.canSetAlliances && (match.allianceRules === 1 || new Set(Object.values(match.teams)).size < match.participants.length);
    if (isExpandedBattle(match)) this.setupTeams = { ...this.setupTeams, ...match.teams };

    this.expandedRules = !!saved.archive.payload.map.rules;
    this.tacticalRules = saved.archive.payload.map.rules?.tactics ?? false;
    this.deploymentTrial = saved.archive.payload.map.rules?.deploymentMove === 1;
    this.transportTrial = saved.archive.payload.map.rules?.transportTrial;
    this.setupPresentation = undefined;
    this.install(saved.archive.payload.map, saved.archive.payload.state, saved.archive.payload.commands, record.checkpoints, saved.cpuVersion, incomingControllers, {
      research,
      experience: record.experience,
      controlHistory:
        saved.format === 'ministr-four-army-configurable' && (saved.schemaVersion === 6 || saved.schemaVersion === 7 || saved.schemaVersion === 8)
          ? saved.controlHistory
          : undefined,
    });
    if (!research) this.allyRequests.restore(saved.joint);
    this.effects = new Map(record.effects);
    if (this.map) this.assist.plans.restore(this.map, saved.plans);
    this.view = saved.view;
    this.prepareHandoff();
    this.setupMode = 'custom';
    this.setupControllers = structuredClone(this.controllers);
    this.setupHuman = this.humanArmy ?? 'army1';
    this.savedSignature = this.signature();
    if (saved.format === 'ministr-four-army-configurable' && (saved.schemaVersion === 6 || saved.schemaVersion === 7 || saved.schemaVersion === 8)) {
      this.verifiedRecord = { signature: this.savedSignature };
    }
    if (!research && mode === 'resume') {
      this.recordDaily(saved.archive.payload.state);
      if (!this.daily) this.comparison.restore(this.rematchConditions(), fourArmyParticipants(saved.archive.payload.map), saved.savedAt, this.count);
    }
    if (mode === 'replay') this.replay = this.createReplay();
    this.notice = research
      ? text('研究対局を再開しました。戦績には反映しません。', 'Research resumed. Results are excluded.')
      : text('停止状態で読み込みました。', 'Loaded and paused.');
    this.openMatch();
    return undefined;
  }
  /** Title and in-game imports both require an independently verified research envelope. */
  async openResearch(raw: string, current: () => boolean): Promise<string | undefined> {
    const verified = await verifyFourResearchAsync(raw, current, (done, total) => {
      if (this.active) this.verificationProgress(done, total);
    });
    if (!verified || !current()) return;
    if (!verified.ok) return text('研究記録を確認できません。現在の対局と保存は保持しています。', 'Invalid research record. The current match and saves are unchanged.');
    return this.restoreRecord(verified.value, 'resume', verified.value.origin);
  }
  private researchActor(state: FourArmyState) {
    if (!this.replay || this.highlight || this.research || this.running || this.busy || this.tacticalScene.active || this.deps.conflicted()) return;
    const actor = fourResearchActor(state, this.replay.commands, this.replay.position);
    return this.view === 'all' || this.view === actor ? actor : undefined;
  }
  private forkResearch(): void {
    if (!this.replay || !this.map) return;
    const state = this.replay.state;
    const army = this.researchActor(state);
    if (!army || !this.replaceAllowed()) return;
    this.startResearch({ army, index: this.replay.position, state }, this.replay.commands);
  }
  private retryResearch(): void {
    if (!this.research || this.replay || this.busy || this.deps.conflicted() || !this.replaceAllowed()) return;
    this.startResearch(this.research, this.prefix);
  }
  private startResearch(origin: FourResearchOrigin, commands: readonly FourArmyCommand[]): void {
    if (!this.map) return;
    this.install(
      this.map,
      origin.state,
      commands.slice(0, origin.index),
      this.checkpoints.filter((c) => c.position <= origin.index),
      this.cpuVersion,
      origin.army,
      { research: origin },
    );
    this.savedSignature = '';
    this.notice = text('分岐時点から研究対局を開始しました。研究専用枠に手動で保存できます。', 'Research started at the fork. Use the separate manual research slot to save.');
    this.shell('board');
    this.locate();
  }
  private async writeResearch(exportFile: boolean): Promise<void> {
    if (!this.research || !this.session || this.busy) return;
    this.pause();
    const generation = this.generation;
    const current = () => this.active && this.generation === generation;
    const progress = (done: number, total: number) => this.verificationProgress(done, total);
    try {
      const storage = this.deps.storage;
      const previous = exportFile ? null : storage.getItem(FOUR_RESEARCH_KEY);
      if (previous !== null && !window.confirm(text('研究専用枠を上書きしますか？', 'Replace the separate research save?'))) return;
      this.busy = true;
      this.notice = text('研究記録を検証中…', 'Verifying research…');
      this.paint();
      const signature = this.signature();
      const encoded = encodeFourResearch(this.snapshot(), this.research.index);
      if (!encoded.ok) throw Error('Research size');
      if (previous !== null) {
        const original = await verifyFourResearchAsync(previous, current, progress);
        if (!original) return;
        if (!original.ok) {
          this.notice = text(
            '研究枠の原本を確認できません。原本を取り出してから削除してください。',
            'Could not verify the existing research save. Export its original before deleting it.',
          );
          return;
        }
      }
      const verified = await verifyFourResearchAsync(encoded.value, current, progress);
      if (!verified || !current()) return;
      if (!verified.ok || this.signature() !== signature) throw Error('Research verification');
      if (exportFile) downloadJson('ministr-four-army-research.json', encoded.value);
      else {
        if (!this.deps.writable() || this.deps.conflicted() || storage.getItem(FOUR_RESEARCH_KEY) !== previous) throw Error('Research writer changed');
        storage.setItem(FOUR_RESEARCH_KEY, encoded.value);
        this.savedSignature = signature;
      }
      this.notice = exportFile ? text('研究JSONを書き出しました。', 'Research JSON exported.') : text('研究専用枠に保存しました。', 'Saved to the research slot.');
    } catch {
      this.notice = text('研究記録を保存できませんでした。既存の保存は保持しています。', 'Could not save research. Existing saves are unchanged.');
    } finally {
      if (current()) {
        this.busy = false;
        this.paint();
      }
    }
  }
  private async researchSlot(action: string): Promise<void> {
    this.pause();
    try {
      const storage = this.deps.storage;
      const raw = storage.getItem(FOUR_RESEARCH_KEY);
      if (raw === null) {
        this.notice = text('研究専用枠は空です。', 'The research slot is empty.');
      } else if (action === 'four-research-load') {
        await this.load(raw, 'research');
        return;
      } else if (action === 'four-research-original') {
        downloadJson('ministr-four-army-research-original.json', raw);
        this.notice = text('研究枠の原本を書き出しました。', 'Original research file exported.');
      } else if (action === 'four-research-delete' && window.confirm(text('3・4軍研究専用枠を削除しますか？', 'Delete the multi-army research save?'))) {
        if (!this.deps.writable() || this.deps.conflicted() || storage.getItem(FOUR_RESEARCH_KEY) !== raw) throw Error('Research writer changed');
        storage.removeItem(FOUR_RESEARCH_KEY);
        if (this.research) this.savedSignature = '';
        this.notice = text('研究専用枠を削除しました。', 'Research save deleted.');
      }
    } catch {
      this.notice = text('研究専用枠を操作できませんでした。', 'Could not access the research slot.');
    }
    this.paint();
  }
  private async file(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.pause();
    const generation = this.generation,
      mode = this.importMode;
    if (file.size > FOUR_ARMY_FILE_BYTES) {
      this.notice = text('ファイルは8MB以内にしてください。', 'Choose a file no larger than 8MB.');
      this.paint();
      return;
    }
    try {
      const raw = await file.text();
      if (generation === this.generation && this.active) await this.load(raw, mode);
    } catch {
      if (generation === this.generation) {
        this.notice = text('ファイルを読み出せません。', 'The file could not be read.');
        this.paint();
      }
    }
  }
  private async click(button: HTMLButtonElement): Promise<void> {
    const id = button.id;
    if (id === 'four-research-previous' && this.replay && !this.busy && !this.highlight && !this.research) {
      await this.seek(previousResearchTurn(this.replay.commands, this.replay.position), false);
      return;
    }
    if (id === 'four-research-start') return this.forkResearch();
    if (id === 'four-research-retry') return this.retryResearch();
    if (id === 'four-research-save') return this.writeResearch(false);
    if (id === 'four-research-load' || id === 'four-research-delete' || id === 'four-research-original') return this.researchSlot(id);
    if (id === 'four-review-open') {
      await this.analyseMatch();
      return;
    }
    if (id === 'four-review-cancel') {
      this.reviewTask?.abort();
      this.reviewTask = undefined;
      this.paintReview();
      this.query('#four-review-open')?.focus();
      return;
    }
    if (button.hasAttribute('data-cargo-board-unload')) {
      const choice = this.humanChoices.find(
        ({ command }) => command.type === 'disembark' || (command.type === 'deployCargo' && command.deployments[0]?.unitId === button.dataset.cargoBoardUnload),
      );
      if (choice) {
        const form = button.closest('form');
        if (form) finishSeaAirCargo(form);
        await this.selectHumanAction(choice);
      }
      return;
    }
    if (id === 'four-cancel-transport-target') {
      this.cancelTransportTarget();
      return;
    }
    if (id === 'four-diagnostics') {
      this.deps.exportDiagnostics?.();
      return;
    }
    if (id === 'four-undo') {
      this.undo();
      return;
    }
    if (id === 'four-rematch') {
      this.rematch();
      return;
    }
    if (button.dataset.fourSighting) {
      const [x, y] = button.dataset.fourSighting.split(',').map(Number);
      if (Number.isInteger(x) && Number.isInteger(y) && x! >= 0 && y! >= 0 && x! < (this.map?.board.width ?? 0) && y! < (this.map?.board.height ?? 0)) {
        this.clearHuman();
        this.selected = { x: x!, y: y! };
        this.notice = text('最終目撃地点を表示しています。現在の敵位置とは限りません。', 'Showing the last sighting; this may not be the current enemy position.');
        this.paint();
        this.locate();
      }
      return;
    }
    if (id === 'four-auto-retry') {
      if (this.autoSnapshot) await this.autosave.write(this.autoSnapshot);
      return;
    }
    if (id === 'four-auto-load' || id === 'four-auto-export' || id === 'four-auto-delete') {
      this.pause();
      this.autosave.cancel();
      try {
        const raw = this.deps.storage.getItem(FOUR_ARMY_AUTO_SAVE_KEY);
        if (raw === null) return;
        if (id === 'four-auto-load') await this.load(raw, 'resume');
        else if (id === 'four-auto-export') downloadJson('ministr-four-army-autosave-original.json', raw);
        else if (
          this.deps.writable() &&
          !this.deps.conflicted() &&
          window.confirm(text('4軍の自動保存だけを削除しますか？手動保存2枠は保持します。', 'Delete only the four-army autosave? Both manual slots are kept.'))
        ) {
          if (!this.deps.writable() || this.deps.conflicted() || this.deps.storage.getItem(FOUR_ARMY_AUTO_SAVE_KEY) !== raw)
            this.notice = text('確認中に自動保存か書込権が変わったため、削除を止めました。', 'Autosave or write access changed during confirmation; deletion was cancelled.');
          else {
            this.deps.storage.removeItem(FOUR_ARMY_AUTO_SAVE_KEY);
            this.autosave.reset();
          }
        }
      } catch {
        this.notice = text('自動保存を読み出し・変更できません。原本は保持しています。', 'Autosave could not be read or changed. Its original is kept.');
      }
      this.paint();
      this.paintAutosave();
      return;
    }
    if (id === 'four-recon' && this.humanTurn) {
      this.clearHuman();
      this.humanAction = 'recon';
      this.notice = text('偵察地点を選択してください。Escで取消。', 'Choose a recon center. Esc cancels.');
      this.paint();
      this.focusTile();
      return;
    }
    if (id === 'four-handoff-start') {
      if (!this.rawHumanTurn || this.deps.conflicted()) return;
      this.handoff = false;
      this.concealedRendered = false;
      this.clearHuman();
      if (this.humanArmy && this.map) this.selected = { ...this.map.capitals[this.humanArmy] };
      this.shell();
      const action = this.handoffAction;
      this.handoffAction = undefined;
      if (action) this.showAction(action);
      return;
    }
    if (id === 'four-surrender' && this.humanArmy) {
      this.submitMobilization({ type: 'surrender', actor: this.humanArmy });
      return;
    }
    if (button.dataset.cancelReservation) {
      this.submitMobilization({ type: 'cancelReservation', actor: button.dataset.cancelReservation as FourArmyId });
      return;
    }
    if (button.dataset.forecastTarget && this.session && this.humanArmy) {
      const o = observeFourArmy(this.session.state, this.humanArmy);
      const target = o.ok ? o.value.units.find((u) => u.id === button.dataset.forecastTarget) : undefined;
      if (target?.position) {
        this.selected = { ...target.position };
        this.paint();
        this.focusTile();
      }
      return;
    }
    if (button.dataset.fourUnit && this.humanTurn && this.session) {
      this.nextUnit(button.dataset.fourUnit);
      return;
    }
    if (button.dataset.productionKind && this.production && this.session && this.humanArmy) {
      const observed = observeFourArmy(this.session.state, this.humanArmy);
      if (observed.ok) {
        const choice = fourArmyHumanChoices(observed.value, this.production).find((c) => c.command.type === 'produce' && c.command.kind === button.dataset.productionKind);
        if (choice) {
          const before = this.count;
          await this.applyHuman(choice);
          if (this.count > before && this.humanTurn) this.openProduction();
        }
      }
      return;
    }
    if (id === 'four-production-close') {
      this.closeProduction();
      return;
    }
    if (id === 'four-next-unit' || id === 'four-mobile-next') {
      this.nextUnit();
      return;
    }
    if (id === 'four-mobile-panel') {
      openContextSheet(this.query<HTMLElement>('#four-command-panel'));
      return;
    }
    if (id === 'four-open-production' || id === 'four-mobile-production') {
      this.openProduction();
      return;
    }
    if (button.dataset.quickAction) {
      const choice = this.humanChoices.find((c) => c.action === button.dataset.quickAction);
      if (choice) await this.applyHuman(choice, undefined, true);
      return;
    }
    if (id === 'four-unit-actions') {
      const unit = this.session?.state.units.find(
        (candidate) => candidate.owner === this.humanArmy && candidate.position?.x === this.humanSource?.x && candidate.position?.y === this.humanSource?.y,
      );
      if (this.humanTurn && unit && !unit.hasActed) {
        this.unitActionMenu.open(unit.id);
        this.paint();
      }
      return;
    }
    if (id === 'four-human-cancel') {
      this.clearHuman();
      this.paint();
      return;
    }
    if (id === 'four-human-watch') {
      if (this.lockedView) return;
      this.view = 'all';
      this.paint();
      await this.play();
      return;
    }
    if (button.dataset.humanChoice !== undefined) {
      if (!this.humanTurn || this.busy || this.deps.conflicted()) return;
      const choice = this.humanChoices[Number(button.dataset.humanChoice)];
      if (!choice) return;
      await this.selectHumanAction(choice);
      return;
    }
    if (id === 'four-title') {
      this.returnToTitle();
      return;
    }
    if (id === 'four-close') {
      this.leave();
      return;
    }
    if (button.hasAttribute('data-briefing-zoom')) {
      toggleBriefingPreview(button);
      return;
    }
    if (button.dataset.siteIndex !== undefined && this.phase === 'menu') {
      const index = Number(button.dataset.siteIndex);
      const army = this.siteArmies[index];
      if (!army) return;
      if (isAsymmetricSource(this.setupMap)) this.assignSite(this.setupHuman, index);
      else this.setupHuman = army;
      this.shell();
      return;
    }
    if (id === 'save-match-preset' && this.phase === 'menu' && !this.setupDailyPractice) {
      button.nextElementSibling!.textContent = this.savePreset();
      return;
    }
    if (id === 'four-start') {
      this.start();
      return;
    }
    if (id === 'four-setup-confirm') {
      this.query<HTMLDetailsElement>('#four-setup-options')!.open = false;
      this.query<HTMLButtonElement>('#four-start')?.focus();
      return;
    }
    if (id === 'four-return' && this.session) {
      this.pause(undefined, false);
      this.phase = 'watch';
      this.presetCpu = undefined;
      this.shell();
      return;
    }
    if (id === 'four-menu') {
      if (this.daily) return;
      this.pause(undefined, false);
      this.restoreHighlightView();
      this.replay = undefined;
      this.phase = 'menu';
      this.shell();
      return;
    }
    if (id === 'four-toggle' || id === 'four-mobile-toggle') {
      await this.play();
      return;
    }
    if (id === 'four-step') {
      await this.step();
      return;
    }
    if (id === 'four-upgrade-cpu' && !this.research && !this.daily && this.session && this.map && !this.replay && this.cpuVersion !== FOUR_ARMY_LATEST_CPU_VERSION) {
      this.pause();
      this.install(this.map, this.session.state, [...this.prefix, ...this.session.commands], this.checkpoints, FOUR_ARMY_LATEST_CPU_VERSION, this.controllers, {
        experience: this.experience,
        keepReports: true,
        controlHistory: this.controlHistory,
      });
      this.savedSignature = '';
      this.notice = text(
        '履歴を保持して改善版CPUへ切り替えました。停止状態です。保存すると切替後の判断を使います。',
        'Switched to the improved CPU, retaining the record. Paused; saving preserves the new CPU choice.',
      );
      this.shell();
      return;
    }
    if (id === 'four-replay' && this.session && this.map) {
      if ((fourArmyHumanArmies(this.controllers).length > 1 || this.controlHistory.events.length > 0) && this.session.state.outcome.type === 'ongoing') {
        this.notice = text('対局中の複数人操作では再生できません。', 'Replay is available after the local match ends.');
        this.paint();
        return;
      }
      this.pause(undefined, false);
      this.restoreHighlightView();
      // Applied live commands and imported prefixes are already verified. Reuse their snapshots.
      this.replay = this.createReplay();
      this.shell('replay');
      return;
    }
    if (id === 'four-replay-close') {
      this.pause(undefined, false);
      const clip = this.highlight;
      this.restoreHighlightView();
      if (clip?.fromReplay) {
        if (!(await this.seek(this.count, false))) return;
      } else this.replay = undefined;
      this.shell();
      if (clip) this.openReview();
      return;
    }
    if (id === 'four-previous' && this.replay) {
      await this.seek(Math.max(0, this.replay.position - 1));
      return;
    }
    if (id === 'four-replay-start') {
      await this.seek(0);
      return;
    }
    if (id === 'four-replay-end' && this.replay) {
      await this.seek(this.replay.commands.length);
      return;
    }
    if (id === 'four-export' || id === 'four-result-export' || button.hasAttribute('data-storage-write-export')) {
      await this.save();
      return;
    }
    if (id === 'four-import' || id === 'four-import-replay' || id === 'four-research-import') {
      this.pause();
      this.importMode = id === 'four-research-import' ? 'research' : id === 'four-import' ? 'resume' : 'replay';
      this.query<HTMLInputElement>('#four-file')!.click();
      return;
    }
    if (id === 'four-backup') {
      const backup = exportBackup(this.deps.storage);
      if (backup.ok) downloadJson('ministr-backup.json', backup.value);
      else {
        this.notice = backup.error;
        this.paint();
      }
      return;
    }
    if (button.hasAttribute('data-storage-write-retry')) {
      this.deps.retrySaving();
      return;
    }
    if (button.hasAttribute('data-storage-write-reload')) {
      window.location.reload();
      return;
    }
    if (button.dataset.saveSlot !== undefined) {
      await this.save(Number(button.dataset.saveSlot));
      return;
    }
    if (button.dataset.loadSlot !== undefined) {
      try {
        const raw = this.deps.storage.getItem(FOUR_ARMY_SAVE_KEYS[Number(button.dataset.loadSlot)]!);
        if (raw !== null) await this.load(raw, 'resume');
      } catch {
        this.notice = text('保存を読み出せません。', 'The save could not be read.');
        this.paint();
      }
      return;
    }
    if (button.dataset.deleteSlot !== undefined) {
      this.pause();
      if (!this.deps.writable() || !window.confirm(text('この4軍保存を削除しますか？', 'Delete this four-army save?'))) return;
      try {
        this.deps.storage.removeItem(FOUR_ARMY_SAVE_KEYS[Number(button.dataset.deleteSlot)]!);
        this.slots();
      } catch {
        this.notice = text('保存を削除できません。', 'The save could not be deleted.');
        this.paint();
      }
      return;
    }
    if (id === 'four-zoom-in' || id === 'four-zoom-out') {
      this.automaticZoom = false;
      this.setZoom(this.zoomIndex + (id === 'four-zoom-in' ? 1 : -1));
      this.paint();
      return;
    }
    if (id === 'four-fit') {
      this.fit();
      this.paint();
      return;
    }
    if (id === 'four-locate') {
      const select = this.query<HTMLSelectElement>('#four-unit');
      const state = this.replay?.state ?? this.session?.state;
      if (state && select) {
        const u = fourArmyDisplay(state, this.view).units.find((u) => u.id === select.value);
        if (u?.position) {
          this.selected = { ...u.position };
          this.paint();
          this.locate();
        }
      }
    }
  }
  private async change(input: HTMLInputElement): Promise<void> {
    if (input.hasAttribute('data-four-music') || input.hasAttribute('data-music-arrangement')) {
      if (input.id !== 'four-music-volume') this.changeMusic(input);
      return;
    }
    if (input.id === 'four-show-supply') {
      this.showSupply = input.checked;
      this.paint();
      return;
    }
    if (input.id === 'four-show-threats') {
      this.showThreats = input.checked;
      this.paint();
      return;
    }
    if (input.dataset.actionScenes === 'multiArmy') {
      this.setActionScenes(input.checked);
      return;
    }
    if (input.dataset.battleScenes === 'multiArmy') {
      this.setBattleScenes(input.checked);
      return;
    }
    if (input.id === 'four-rules') {
      this.expandedRules = input.value === 'expanded';
      this.shell();
      return;
    }
    if (input.id === 'four-transport-trial') {
      this.transportTrial = isTransportTrial(input.value) ? input.value : undefined;
      this.shell();
      return;
    }
    if (input.id === 'four-deployment-trial') {
      this.deploymentTrial = input.checked;
      // Only the rule description changes. Keep the map preview and the focused checkbox.
      const summary = this.query('#four-rule-summary');
      if (summary) summary.outerHTML = this.ruleSummary(this.setupOpening());
      return;
    }
    if (input.id === 'four-tactics') {
      this.tacticalRules = input.checked;
      this.shell();
      return;
    }
    if (input.id === 'four-map' && multiplayerMaps.some((map) => map === input.value)) {
      this.setupMap = input.value as typeof this.setupMap;
      this.setupDailyPractice = undefined;
      this.resetHandicap();
      this.openBattle = false;
      this.fixedCoordination = false;
      this.setupVersionChoice = undefined;
      this.setupReservations = undefined;
      this.setupEnding = undefined;
      this.setupPresentation = undefined;
      if (!supportsAllianceSetup(this.setupSource)) this.setupTeamMode = false;
      const counts = armyCountOptions(this.setupMap);
      if (!counts.includes(this.setupCount)) this.setArmyCount(counts[0]!);
      this.siteArmies = [...this.setupArmies];
      this.order = [...this.setupArmies];
      if (!this.setupArmies.includes(this.setupHuman)) this.setupHuman = this.setupArmies[0]!;
      this.shell();
      return;
    }
    if (input.id === 'four-battle-variant' && supportsOpenBattle(this.setupSource) && (input.value === 'open' || input.value === 'mission')) {
      this.openBattle = input.value === 'open';
      this.resetHandicap();
      this.setupEnding = undefined;
      this.setupTeamMode = false;
      this.fixedCoordination = false;
      if (this.setupReservations) this.setArmyCount(armyCountOptions(this.setupMap)[0]!);
      this.shell();
      return;
    }
    if (input.id === 'four-setup-profile') {
      this.setupVersionChoice = this.setupChoices.find((version) => String(version) === input.value);
      this.shell();
      return;
    }
    if (input.id === 'four-fixed-coordination' && this.canCoordinateFixedTeams) {
      this.fixedCoordination = input.checked;
      this.shell();
      return;
    }
    if (input.name === 'four-variants') {
      const classic = classicVariant(this.setupMap);
      if (input.value === 'standard' && classic) {
        if (this.deps.allowClassicMap?.(classic) === false) {
          this.shell();
          return;
        }
        const humans = fourArmyHumanArmies(this.setupMatchControllers()).length;
        const mode = humans === 0 ? 'spectate' : humans === 1 ? 'cpu' : 'hotseat';
        this.suspend();
        this.deps.onClose(classic, { mode, presentation: this.setupPresentation, ending: this.setupEnding });
        return;
      }
      const count = Number(input.value) as ArmyCount;
      if (armyCountOptions(this.setupMap).includes(count)) {
        this.setArmyCount(count);
        this.shell();
      }
      return;
    }
    if (input.id === 'four-manage-arrival' && supportsAuthoredReservations(this.setupMap)) {
      if (input.checked) {
        const reserve = authoredArrival(this.setupMap, this.siteArmies);
        this.setupReservations = reserve ? { [reserve.army]: reserve.round } : {};
      } else {
        this.setupReservations = undefined;
        this.setupParticipants = [...FOUR_ARMY_IDS];
        this.setupCount = 4;
        this.order = [...FOUR_ARMY_IDS];
      }
      this.shell();
      this.query<HTMLInputElement>('#four-manage-arrival')?.focus({ preventScroll: true });
      return;
    }
    if (this.setupReservations && input.dataset.reservation) {
      const army = input.dataset.reservation as FourArmyId;
      const include = input.value !== 'out';
      const ids = FOUR_ARMY_IDS.filter((a) => (a === army ? include : this.setupParticipants.includes(a)));
      if (ids.length >= 2) {
        this.setupParticipants = ids;
        this.setupCount = ids.length as ArmyCount;
        this.order = this.order.filter((a) => ids.includes(a));
        if (include && !this.order.includes(army)) this.order.push(army);
        if (!ids.includes(this.setupHuman)) this.setupHuman = ids[0]!;
        if (input.value === 'reserve') this.setupReservations[army] = 4;
        else delete this.setupReservations[army];
      }
      this.shell();
      this.query<HTMLElement>(`#four-arrival-${army}`)?.focus({ preventScroll: true });
      return;
    }
    if (this.setupReservations && input.dataset.reservationRound) {
      this.setupReservations[input.dataset.reservationRound as FourArmyId] = Number(input.value);
      return;
    }
    if (input.id === 'four-reserve' && this.setupMap === 'tundra') {
      const reserve = FOUR_ARMY_IDS.find((a) => !this.setupArmies.includes(a))!;
      const removed = this.setupArmies.find((a) => a === input.value);
      if (removed) {
        const replace = (a: FourArmyId) => (a === removed ? reserve : a);
        this.setupParticipants = FOUR_ARMY_IDS.filter((a) => a !== removed);
        this.siteArmies = this.siteArmies.map(replace);
        this.order = this.order.map(replace);
        this.setupHuman = replace(this.setupHuman);
        this.shell();
        this.query<HTMLElement>('#four-reserve')?.focus();
      }
      return;
    }
    if (input.dataset.activeArmy && this.setupMap !== 'wide') {
      const ids = FOUR_ARMY_IDS.filter((a) => (a === input.dataset.activeArmy ? input.checked : this.setupParticipants.includes(a)));
      if (armyCountOptions(this.setupMap).includes(ids.length as ArmyCount)) {
        this.siteArmies = [...ids];
        this.setupParticipants = ids;
        this.setupCount = ids.length as 2 | 3 | 4;
        this.order = [...ids];
        if (!ids.includes(this.setupHuman)) this.setupHuman = ids[0]!;
      }
      this.shell();
      return;
    }
    if (input.dataset.siteArmy && isAsymmetricSource(this.setupMap)) {
      const army = input.dataset.siteArmy as FourArmyId;
      this.assignSite(army, Number(input.value));
      this.shell();
      this.query<HTMLElement>(`#four-site-${army}`)?.focus({ preventScroll: true });
      return;
    }
    if ((input.id === 'four-team-mode' || input.id === 'four-free-for-all') && input.checked && this.canSetAlliances) {
      this.setupTeamMode = input.id === 'four-team-mode';
      this.shell();
      return;
    }
    if (input.id === 'four-team-preset' && this.setupIsAlliance) {
      const preset = this.alliancePresets[Number(input.value)];
      if (preset) this.setupArmies.forEach((army, index) => (this.setupTeams[army] = preset.teams[index]!));
      this.shell();
      return;
    }
    if (this.setupIsAlliance && input.dataset.team && this.setupArmies.includes(input.dataset.team as FourArmyId) && FOUR_ARMY_IDS.includes(input.value as FourArmyId)) {
      this.setupTeams[input.dataset.team as FourArmyId] = input.value as FourArmyId;
      this.shell();
      return;
    }
    if (input.id === 'four-handicap-mode' && (input.value === 'none' || input.value === 'auto' || input.value === 'manual')) {
      this.setupHandicap = input.value;
      this.shell();
      return;
    }
    if (this.editHandicapAmount(input, true)) return;
    if (input.id === 'four-deadline-scoring') {
      this.deadlineScoring = input.value === 'gains' ? 'gains' : undefined;
      this.shell();
      return;
    }
    if (input.dataset.liveController) {
      this.switchController(input.dataset.liveController as FourArmyId, input.value);
      return;
    }
    if (input.id === 'four-ending') {
      const ending = input.value;
      if (ending === 'unlimited' || ((ending === 'short' || ending === 'standard' || ending === 'extended') && this.deadline(ending) !== undefined)) this.setupEnding = ending;
      this.shell();
      return;
    }
    if (input.id === 'four-setup-board-zoom' || input.id === 'four-setup-cpu-speed') {
      const presentation = this.setupPresentation ?? this.titlePresentation;
      if (input.id === 'four-setup-board-zoom') {
        const zoom = parseMatchZoom(input.value);
        if (zoom !== undefined) this.setupPresentation = { ...presentation, zoom };
        else this.shell();
      } else {
        const speed = parseCommandSpeed(input.value);
        if (speed !== undefined) this.setupPresentation = { ...presentation, speed };
        else this.shell();
      }
      return;
    }
    if (input.dataset.controller && this.setupArmies.includes(input.dataset.controller as FourArmyId) && (input.value === 'human' || input.value === 'cpu')) {
      this.setupControllers[input.dataset.controller as FourArmyId] = input.value;
      this.shell();
      return;
    }
    if (input.id === 'four-production-facility') {
      const [x, y] = input.value.split(',').map(Number);
      this.closeProduction(false);
      if (x !== undefined && y !== undefined) this.openProduction({ x, y });
      this.query<HTMLElement>('#four-production-facility')?.focus();
      return;
    }
    if (input.id === 'four-confirm-end') {
      this.confirmEndTurn = input.checked;
      return;
    }
    if (input.id === 'four-attack-weapon') {
      this.weaponSlot = input.value === '0' ? 0 : input.value === '1' ? 1 : undefined;
      this.paint();
      this.query<HTMLElement>('#four-attack-weapon')?.focus({ preventScroll: true });
      return;
    }
    if (input.id === 'four-file') {
      await this.file(input);
      return;
    }
    if (input.id === 'four-locale' && (input.value === 'ja' || input.value === 'en')) {
      this.pause(undefined, false);
      try {
        await this.deps.onLocale(input.value);
      } catch {
        this.notice = featureLoadError();
      }
      if (this.active) this.shell();
      return;
    }
    if (input.id === 'four-mode' && (input.value === 'human' || input.value === 'spectator' || input.value === 'custom')) {
      this.setupMode = input.value;
      this.shell();
      return;
    }
    if (input.id === 'four-human-army' && this.setupArmies.some((a) => a === input.value)) {
      this.setupHuman = input.value as FourArmyId;
      this.shell();
      return;
    }
    if (input.id === 'four-view' && isFourArmyView(input.value) && (input.value === 'all' || this.displayedArmies.includes(input.value))) {
      if (this.lockedView) {
        input.value = this.humanArmy!;
        return;
      }
      this.view = input.value;
      this.pause();
      return;
    }
    if (input.id === 'four-speed') {
      const speed = parseCommandSpeed(input.value);
      if (speed) {
        this.pause(undefined, false);
        this.speed = speed;
        this.paint();
      }
      return;
    }
    if (input.id === 'four-position' && this.replay) {
      await this.seek(Number(input.value));
      return;
    }
    if (input.dataset.order !== undefined) {
      this.order[Number(input.dataset.order)] = input.value as FourArmyId;
      const summary = this.query('#four-order-options > summary span');
      if (summary) summary.textContent = this.order.map(armyName).join(' → ');
      return;
    }
    const army = input.dataset.army;
    if (this.daily && this.phase === 'watch' && army) return;
    if (army && FOUR_ARMY_IDS.some((a) => a === army)) {
      const next = structuredClone(this.displayedCpu),
        key = army as FourArmyId;
      if (input.dataset.setting === 'difficulty') next[key].difficulty = input.value as (typeof next)[typeof key]['difficulty'];
      if (input.dataset.setting === 'policy') next[key].policy = input.value as (typeof next)[typeof key]['policy'];
      if (isFourArmyCpuSettings(next)) {
        this.pause(undefined, false);
        if (this.phase === 'menu' && this.presetCpu) this.presetCpu = next;
        else {
          this.settings = next;
          if (!this.daily) this.session?.configure(next);
        }
        this.notice = text('設定を変更し、一時停止しました。', 'Settings changed. Paused.');
        this.paint();
      }
    }
  }
  private key(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.production) this.closeProduction();
      else if (this.humanAction === 'disembark' || this.humanAction === 'deployCargo') this.cancelTransportTarget();
      else if (this.humanTurn) {
        this.clearHuman();
        this.paint();
        this.focusTile();
      } else this.pause(text('一時停止しました。', 'Paused.'));
      return;
    }
    if (this.production || (e.target as Element).matches('input, select, textarea')) return;
    if (e.key.toLowerCase() === 'n' && this.humanTurn) {
      e.preventDefault();
      this.nextUnit();
      return;
    }
    if (!(e.target as Element).closest('#four-board')) return;
    const next = nextBoardPosition(this.selected, this.map!.board.width, this.map!.board.height, e.key);
    if (next) {
      e.preventDefault();
      this.selected = next;
      this.paint();
      this.locate();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void this.chooseHumanTile();
    }
  }
  private fit(): void {
    this.automaticZoom = false;
    this.setZoom(0);
  }
  private focusTile(): void {
    const tile = this.query('#four-board')?.children.item(this.selected.y * (this.map?.board.width ?? 32) + this.selected.x) as HTMLElement | null;
    tile?.focus({ preventScroll: true });
  }
  private locate(): void {
    const viewport = this.query<HTMLElement>('.four-map-viewport');
    if (!viewport) return;
    viewport.scrollLeft = Math.max(0, (this.selected.x + 0.5) * this.cell - viewport.clientWidth / 2);
    viewport.scrollTop = Math.max(0, (this.selected.y + 0.5) * this.cell - viewport.clientHeight / 2);
    this.focusTile();
  }
  private nextUnit(id?: string): void {
    const intel = this.observationCache;
    if (!intel || !this.humanTurn || !this.session || this.busy || this.deps.conflicted() || this.count >= FOUR_ARMY_COMMAND_LIMIT) return;
    const units = fourArmyReadyUnits(intel.observation);
    if (!units.length) return;
    const current = units.findIndex((u) => u.position?.x === this.humanSource?.x && u.position?.y === this.humanSource?.y);
    const unit = id ? units.find((u) => u.id === id) : units[(current + 1) % units.length];
    if (!unit?.position) return;
    this.clearHuman();
    closeContextSheet(this.query<HTMLElement>('#four-command-panel'));
    this.selected = { ...unit.position };
    this.humanSource = { ...this.selected };
    this.paint();
    this.locate();
  }
  private settingsForm(): string {
    return this.displayedArmies
      .map(
        (a) =>
          `<div class="four-setting-row"><strong class="four-army-label ${a}">${armyEmblem(a)} ${armyName(a)}</strong><label>${text('難易度', 'Difficulty')}<select id="four-difficulty-${a}" data-army="${a}" data-setting="difficulty">${options(['easy', 'normal', 'hard'], this.displayedCpu[a].difficulty, [text('易しい', 'Easy'), text('普通', 'Normal'), text('難しい', 'Hard')])}</select></label><label>${text('方針', 'Policy')}<select id="four-policy-${a}" data-army="${a}" data-setting="policy">${options(['balanced', 'offensive', 'defensive'], this.displayedCpu[a].policy, [text('均衡', 'Balanced'), text('攻勢', 'Offensive'), text('守勢', 'Defensive')])}</select></label></div>`,
      )
      .join('');
  }
  private fileTools(): string {
    if (this.research)
      return `<details class="four-tools"><summary>${text('保存・リプレイ', 'Saves & replay')}</summary><label>${text('記録名', 'Record name')}<input id="four-name" maxlength="40" value="${escapeHtml(this.name)}"></label><div class="four-buttons"><button id="four-export">${text('研究JSONを書き出す', 'Export research JSON')}</button><button id="four-backup">${text('全データをバックアップ', 'Back up all data')}</button></div>${researchSlotTools()}</details><input id="four-file" type="file" accept=".json,application/json" hidden>`;
    return `<details class="four-tools"><summary>${text('保存・リプレイ', 'Saves & replay')}</summary><label>${text('記録名', 'Record name')}<input id="four-name" maxlength="40" value="${escapeHtml(this.name)}"></label><div class="four-buttons">${FOUR_ARMY_SAVE_KEYS.map((_, i) => `<button data-save-slot="${i}">${text(`保存${i + 1}へ保存`, `Save to slot ${i + 1}`)}</button>`).join('')}<button id="four-export">${text('JSONを書き出す', 'Export JSON')}</button><button id="four-import">${text('JSONから再開', 'Import match')}</button><button id="four-import-replay">${text('JSONをリプレイ', 'Import replay')}</button><button id="four-backup">${text('全データをバックアップ', 'Back up all data')}</button></div><div id="four-slots"></div><section class="four-auto-tools"><h3>${text('手番開始の自動保存', 'Turn-start autosave')}</h3><p id="four-auto-status" role="status"></p><div class="four-buttons"><button id="four-auto-load">${text('自動保存から再開', 'Resume autosave')}</button><button id="four-auto-export">${text('自動保存の原本を書出し', 'Export autosave original')}</button><button id="four-auto-delete">${text('自動保存を削除', 'Delete autosave')}</button><button id="four-auto-retry" hidden>${text('自動保存を再試行', 'Retry autosave')}</button></div></section><p class="four-hint">${text('3・4軍専用の手動2枠と自動1枠です。自動保存は人間軍の手番開始時に更新し、手動枠・通常対局・研究保存を上書きしません。記録は65,536命令・8MBまで。ブラウザーの空き容量により保存できない場合はJSONを書き出してください。', 'Two manual slots and one turn-start autosave for multi-army play. Autosave never overwrites manual, normal or research saves. Records support up to 65,536 commands and 8MB. Export JSON if browser storage is full.')}</p>${researchSlotTools()}</details><input id="four-file" type="file" accept=".json,application/json" hidden>`;
  }
  private setZoom(index: number): void {
    this.zoomIndex = clampBoardZoomIndex(index);
    this.cell = boardTileSize(this.zoomIndex);
  }
  private applyPresentation(presentation: MatchPresentation, width: number): void {
    this.speed = presentation.speed;
    this.automaticZoom = presentation.zoom === 'auto';
    this.setZoom(presentation.zoom === 'auto' ? defaultBoardZoomIndex(boardAreaWidth(window.innerWidth), width) : presentation.zoom);
  }
  private resizeBoard(): void {
    if (!this.active || this.phase !== 'watch' || !this.automaticZoom || !this.map) return;
    const index = defaultBoardZoomIndex(boardAreaWidth(window.innerWidth), this.map.board.width);
    if (index === this.zoomIndex) return;
    this.setZoom(index);
    this.paint();
  }
  private changeMusic(input: HTMLInputElement | HTMLSelectElement): void {
    let saved: boolean;
    if (input.hasAttribute('data-music-arrangement')) {
      if (!isMusicArrangement(input.value)) return;
      saved = this.musicPreferences.update({ arrangement: input.value });
      syncTrackLabels(this.root, input.value);
    } else {
      const next = editFourArmyMusic(this.preferences.music, input);
      if (!next) return;
      saved = this.preferences.setMusic(next);
      if (input.id === 'four-music-by-army') {
        this.root.querySelectorAll<HTMLSelectElement>('[data-four-music-army]').forEach((select) => (select.disabled = !next.armyTracks));
      }
    }
    this.applyMusic();
    const status = this.query('#four-music-status');
    if (status) status.textContent = saved ? '' : text('BGM設定を保存できません。変更はこのタブだけに適用します。', 'Could not save BGM settings. Changes apply to this tab.');
  }
  private applyMusic(): void {
    if (!this.active || !this.deps.onMusic) return;
    const state = this.shownState;
    const actor = this.phase === 'watch' && !this.concealed && this.preferences.music.armyTracks ? state?.round.order[state.round.index] : undefined;
    const { arrangement } = this.musicPreferences.current;
    if (this.musicApplied?.settings === this.preferences.music && this.musicApplied.actor === actor && this.musicApplied.arrangement === arrangement) return;
    this.musicApplied = { settings: this.preferences.music, actor, arrangement };
    this.deps.onMusic(fourArmyMusicPlayback(this.preferences.music, actor, arrangement));
  }

  private setupBattlefieldPreview() {
    const openingMap = this.setupOpening();
    const baseMap = openingMap.ok && isExpandedBattle(openingMap.value.match) && openingMap.value.match.handicap ? this.setupOpening(false) : openingMap;
    const handicap = openingMap.ok && baseMap.ok ? renderFourArmyHandicap(baseMap.value, openingMap.value) : { controls: '', preview: '' };
    const baseUnits = new Set(baseMap.ok ? baseMap.value.units.map((unit) => unit.id) : []);
    const sites = renderStartingSites(
      this.setupMap,
      this.siteArmies,
      this.setupMatchControllers(),
      this.setupHuman,
      this.setupMode,
      this.setupIsAlliance ? this.setupTeams : undefined,
      this.setupReservations ? { armies: this.setupArmies, reservations: this.setupReservations } : undefined,
      openingMap.ok ? { ...openingMap.value, board: transportTrialBoard(openingMap.value.board, openingMap.value.rules?.transportTrial) } : undefined,
      openingMap.ok && baseMap.ok ? openingMap.value.units.filter((unit) => !baseUnits.has(unit.id)) : [],
    );
    const openingCounts = openingMap.ok ? this.setupArmies.map((army) => openingMap.value.units.filter((unit) => unit.owner === army).length) : [];
    const startingUnits = openingCounts.every((count) => count === openingCounts[0]) ? openingCounts[0] : undefined;
    const opening =
      isFixedFourArmySource(this.setupMap) || startingUnits === undefined
        ? text('資金・部隊・保有施設は出発地点によって決まります。', 'Starting funds, units and owned properties follow the site.')
        : multiplayerSize(this.setupMap).width !== 32
          ? text(
              `各軍${startingUnits}部隊・基本資金6,000。人間1軍で20〜30分を目指す小型対局です（実時間は操作速度等で変わります）。`,
              `Each army starts with ${startingUnits} units and 6,000 gold. This compact match targets 20–30 minutes.`,
            )
          : text(
              `各軍${startingUnits}部隊・基本資金10,000。100ラウンドごとに停止します。`,
              `Each army starts with ${startingUnits} units and 10,000 gold. Pauses every 100 rounds.`,
            );
    const zoomed = this.query('[data-briefing-zoom]')?.getAttribute('aria-pressed') === 'true';
    return { openingMap, opening, handicap, preview: renderBriefingPreview(sites.diagram + handicap.preview, zoomed), roster: sites.roster };
  }

  private editHandicapAmount(input: HTMLInputElement, normalize = false): boolean {
    const key = input.dataset.handicapAmount;
    if (this.phase !== 'menu' || (key !== 'gold' && key !== 'units')) return false;
    const team = FOUR_ARMY_IDS.find((army) => army === input.dataset.handicapTeam);
    if (!team) return false;
    const max = key === 'gold' ? MANUAL_HANDICAP_GOLD_LIMIT : FOUR_ARMY_UNIT_CEILING;
    const min = key === 'gold' ? 0 : -FOUR_ARMY_UNIT_CEILING;
    const amount = Math.max(min, Math.min(max, Math.trunc(input.valueAsNumber || 0)));
    if (normalize) input.value = String(amount);
    if ((this.handicapAmounts[team]?.[key] ?? 0) === amount) return true;
    this.handicapAmounts[team] = { gold: 0, units: 0, ...this.handicapAmounts[team], [key]: amount };
    const { preview, roster, opening } = this.setupBattlefieldPreview();
    const mapPanel = this.query('.briefing-preview'),
      sitePanel = this.query('.four-start-sites'),
      summary = this.query('#four-opening-copy');
    if (mapPanel) mapPanel.outerHTML = preview;
    if (sitePanel) sitePanel.outerHTML = roster;
    if (summary) summary.textContent = opening;
    return true;
  }

  private setupDisclosure(id: string, title: string, current: string, fields: string, initiallyOpen?: boolean): string {
    const open = this.query<HTMLDetailsElement>(`#${id}`)?.open ?? initiallyOpen ?? !compactHudViewport?.matches;
    return `<details id="${id}" class="four-setup-section" ${open ? 'open' : ''}><summary><strong>${escapeHtml(title)}</strong><span>${escapeHtml(current)}</span></summary><div class="four-setup-fields">${fields}</div></details>`;
  }

  private ruleSummary(openingMap: GameResult<FourArmyMap>): string {
    const practice = this.setupDailyPractice;
    const ruleLabel =
      practice?.generation === 'd3'
        ? text('拡張規則・統合戦術', 'Expanded rules · Combined tactics')
        : practice?.generation === 'd4'
          ? text('海空規則・統合戦術', 'Sea and air rules · Combined tactics')
          : !this.expandedRules
            ? text('従来の4軍規則', 'Original four-army rules')
            : this.tacticalRules
              ? text('海空規則・統合戦術', 'Sea and air rules · Combined tactics')
              : text('海空規則', 'Sea and air rules');
    return `<p id="four-rule-summary" class="four-hint" data-rule-version="${openingMap.ok ? fourArmyRuleVersion(openingMap.value.rules) : ''}">${ruleLabel}${openingMap.ok && openingMap.value.rules?.deploymentMove === 1 ? ' · ' + text('降車後の追加移動を試験', 'Deployment step trial') : ''}</p>`;
  }

  private setupMenu(music: string, locale: string, sceneSettings: string, titleAction: string, closeLabel: string): string {
    const open = this.query<HTMLDetailsElement>('#four-setup-options')?.open ?? false;
    const armies = this.setupArmies.length;
    const humans = fourArmyHumanArmies(this.setupMatchControllers());
    const cpuCount = armies - humans.length;
    const controls = !humans.length
      ? text(`CPU ${cpuCount}軍で観戦`, `Watch ${cpuCount} CPU${cpuCount === 1 ? '' : 's'}`)
      : humans.length === 1
        ? text(`${armyName(humans[0]!)}を操作・CPU ${cpuCount}軍`, `Play as ${armyName(humans[0]!)} · ${cpuCount} CPU${cpuCount === 1 ? '' : 's'}`)
        : text(`人間 ${humans.length}軍・CPU ${cpuCount}軍`, `${humans.length} human armies · ${cpuCount} CPU${cpuCount === 1 ? '' : 's'}`);
    const { width, height } = multiplayerSize(this.setupMap);
    const roundLimit = this.roundLimit;
    const ending = this.setupDefense
      ? text(`第${roundLimit}ラウンドまで防衛`, `Defend through round ${roundLimit}`)
      : roundLimit !== undefined
        ? text(`${roundLimit}ラウンド判定`, `${roundLimit}-round decision`)
        : text('期限なし', 'No round limit');
    const format = this.openBattle
      ? this.setupIsAlliance
        ? text('自由対局・同盟戦', 'Open match · Alliance')
        : text('自由対局・個人戦', 'Open match · Free-for-all')
      : this.setupMap === 'tundra'
        ? text('守備1軍・攻撃2軍', '1 defender vs 2 attackers')
        : (fixedTeamFormat(this.setupMap, armies) ?? (this.setupIsAlliance ? text('同盟戦', 'Alliance match') : text('個人戦', 'Free-for-all')));

    const { openingMap, opening, handicap, preview, roster } = this.setupBattlefieldPreview();
    const openingMatch = openingMap.ok ? openingMap.value.match : undefined;
    const practice = this.setupDailyPractice;
    const mapName = [this.mapName(this.setupMap), practice ? `${text('練習対局', 'Practice match')} · ${practice.code}` : ''].filter(Boolean).join(' · ');
    let capacity = '';
    if (openingMap.ok && openingMap.value.setup) {
      const { setup, match, order } = openingMap.value;
      const caps = [...new Set(order.map((army) => fourArmyUnitLimit(match, setup.unitLimitPerArmy, army, setup.version)))].sort((a, b) => b - a);
      capacity =
        caps.length === 1
          ? text(`各軍${caps[0]}部隊まで（搭載込み）`, `Up to ${caps[0]} units per army including cargo`)
          : text(`覇権国${caps[0]}部隊、同盟は各${caps[1]}部隊まで（搭載込み）`, `Unit limit including cargo: hegemon ${caps[0]}, each ally ${caps[1]}`);
    }
    const endingPicker = (!this.openBattle && this.setupMap === 'wide') || this.setupDefense ? '' : this.endingPicker();
    const variant = supportsOpenBattle(this.setupSource)
      ? `<label>${text('作戦形式', 'Battle type')}<select id="four-battle-variant">${options(['mission', 'open'], this.openBattle ? 'open' : 'mission', [text('所定の作戦', 'Original mission'), text('自由対局', 'Open match')])}</select></label>`
      : '';
    const profiles = this.setupChoices;
    const duelCapacity = profiles.includes(OUTPOST_DUEL_CAPACITY_SETUP);
    const deployment =
      profiles.length > 1
        ? `<label>${duelCapacity ? text('部隊上限', 'Unit limit') : text('初期編成', 'Starting forces')}<select id="four-setup-profile">${options(
            profiles.map(String),
            String(this.setupVersion),
            duelCapacity
              ? [text('標準（各軍8部隊）', 'Standard (8 per army)'), text('拡張（各軍12部隊）', 'Expanded (12 per army)')]
              : profiles.map((version) =>
                  version === REINFORCED_SETUP
                    ? text('増援編成', 'Reinforced')
                    : version === COASTAL_AIR_SETUP
                      ? text('海空編成（空港あり）', 'Coastal airfields')
                      : text('既定の編成', 'Default forces'),
                ),
          )}</select></label>`
        : '';
    const coordination = this.canCoordinateFixedTeams
      ? `<label><input id="four-fixed-coordination" type="checkbox" ${this.fixedCoordination ? 'checked' : ''}>${text('固定チームCPUの援護・狭路退避', 'Fixed-team CPU support and passage clearing')}</label>`
      : '';
    const presentation = this.setupPresentation ?? this.titlePresentation;
    const zoom = presentation.zoom === 'auto' ? text('自動倍率', 'Auto zoom') : `${boardZoomPercent(presentation.zoom)}%`;
    const overview = `<p id="four-start-summary" class="briefing-copy"><strong>${this.heading}</strong><br>${width} × ${height} · ${controls} · ${format} · ${ending} · <span id="four-unit-limit">${capacity}</span></p>
      <label class="four-mode-choice">${text('対局方式', 'Mode')}<select id="four-mode">${options(['spectator', 'human', 'custom'], this.setupMode, [text('CPU観戦', 'Watch CPUs'), text('対CPU', 'Play against CPUs'), text('交代プレイ・軍別設定', 'Local play / army setup')])}</select></label>
      ${variant}
      ${this.allianceSetup(isExpandedBattle(openingMatch) ? openingMatch : undefined)}
      ${humans.length ? '' : this.setupDisclosure('four-spectator-options', text('観戦設定', 'Spectator settings'), `${text('速度', 'Speed')} ${presentation.speed}× · ${zoom}`, renderBriefingPresentation(presentation, 'four-setup'))}
      ${armies >= 3 ? endingPicker : ''}
      ${handicap.controls}
      ${practice ? `<p class="four-hint">${text('練習対局の勝利は日替わりの成績に反映されません。', 'Practice wins are excluded from daily results.')}</p>` : ''}
      ${this.ruleSummary(openingMap)}
      <p class="four-map-description">${
        this.openBattle
          ? text(
              '同じ地形と出発地点を使い、司令部の保持・脱落とラウンド判定で勝敗を決めます。',
              'Use the same terrain and starting sites, with elimination and a round-limit decision.',
            )
          : this.setupMap === 'delayed-power' && this.setupReservations
            ? text('地点ごとの割当と参入条件で開戦します。', 'The match follows the selected sites and arrival schedule.')
            : multiplayerBriefing(this.setupMap, openingMatch?.layoutVersion)
      }</p>
      ${this.setupObjectives(humans.length > 0, openingMatch)}
      ${roster}`;
    const actions = `${titleAction}<button id="four-close" class="save-action">${closeLabel}</button>
      ${this.session ? `<button id="four-return" class="save-action">${text('進行中の対局へ戻る', 'Return to match')}</button>` : ''}
      <button id="four-start" class="end-turn briefing-start" aria-describedby="four-start-summary${this.allianceError ? ' four-alliance-error' : ''}">${uiText.beginOperation} <span aria-hidden="true">→</span></button>`;
    const forces = `<label>${text('マップ', 'Map')}<select id="four-map" ${practice ? 'disabled' : ''}>${options(multiplayerMaps, this.setupMap, [`${text('小型', 'Compact')} · ${this.mapName('compact')} 18×14`, `${text('小型', 'Compact')} · ${this.mapName('outpost')} 18×14`, this.mapName('canyon'), this.mapName('marsh'), this.mapName('river'), this.mapName('tundra'), text('水域：交差海峡 17×15', 'Water: Cross Strait 17×15'), text('広域：新・四方の前線 32×32', 'Wide: New Four Fronts 32×32'), text('四方の前線 32×32（固定4軍）', 'Four Fronts 32×32 (fixed 4 armies)'), this.mapName('crown'), this.mapName('encirclement'), ...authoredFourSources.map((map) => this.mapName(map))])}</select></label>${!practice && this.setupMap !== 'wide' ? this.participantForm() : ''}${armies === 2 ? endingPicker : ''}<label>${text('ゲーム規則', 'Rules')}<select id="four-rules" ${practice ? 'disabled' : ''}>${options(['expanded', 'classic'], this.expandedRules ? 'expanded' : 'classic', [text('偵察・設営・兵站指示', 'Recon, engineering and logistics'), text('従来の4軍規則', 'Original four-army rules')])}</select></label>${!practice && this.expandedRules ? `<label><input id="four-tactics" type="checkbox" ${this.tacticalRules ? 'checked' : ''}>${text('統合戦術：同時射撃・待伏せ・地形・天候・ZOC・潜航', 'Combined tactics: simultaneous fire, ambush, cover, weather, ZOC and diving')}</label>` : ''}<label>${text('seed', 'Seed')}<input id="four-seed" inputmode="numeric" maxlength="10" value="${escapeHtml(String(practice?.seed ?? this.seed))}" ${practice ? 'readonly' : ''}></label>${deployment || coordination ? `<div class="four-buttons">${deployment}${coordination}</div>` : ''}<p id="four-opening-copy">${opening}</p>`;
    const landingTrial =
      this.expandedRules && !practice
        ? `<label class="check"><input type="checkbox" id="four-deployment-trial" ${this.deploymentTrial ? 'checked' : ''}> ${text('試験規則：降車・上陸後に1マス移動', 'Trial rule: One step after ground deployment')}</label>`
        : '';
    const startOrder = `<fieldset><legend>${text('手番順', 'Turn order')}</legend><div class="four-order">${this.order.map((a, i) => `<label>${i + 1}<select id="four-order-${i}" data-order="${i}">${options(this.setupArmies, a, this.setupArmies.map(armyName))}</select></label>`).join('')}</div></fieldset>`;
    const armySettings = `${this.settingsForm()}<p class="four-hint">${text('各軍を人間／CPUに設定できます。複数人操作では交代時に視界を保護します。設定変更は一時停止します。', 'Configure each army as Human or CPU. Local handoffs protect each army’s view. Setting changes pause play.')}</p>`;
    const settings = `<div id="four-storage"></div><p id="four-notice" role="status"></p>
    <details id="four-setup-options" class="four-setup-options" ${open ? 'open' : ''}>
      <summary id="four-setup-summary">${text('詳細設定', 'Match setup')}</summary>
      <div class="four-setup">
        ${this.setupDisclosure('four-force-options', text('戦域・編成', 'Battlefield and forces'), text(`${armies}軍 · ${width} × ${height}`, `${armies} armies · ${width} × ${height}`), forces + landingTrial + (this.expandedRules && !practice ? renderTransportTrialControl('four-transport-trial', this.transportTrial) : ''), true)}
        ${this.setupDisclosure('four-order-options', text('手番順', 'Turn order'), this.order.map(armyName).join(' → '), startOrder)}
        ${this.setupDisclosure('four-controller-options', text('軍別CPU設定', 'Army CPU settings'), controls, armySettings)}
      </div>
      <div class="four-buttons">${locale}${sceneSettings}</div>
      <button id="four-setup-confirm">${text('開始ボタンへ', 'Go to start button')}</button>
    </details>
    <section class="four-setup-tools" aria-label="${text('BGM・保存・リプレイ', 'Music, saves and replay')}">${music}${this.fileTools()}</section>`;
    return renderBriefingShell({
      mapName,
      variants: practice ? '' : renderMatchVariants(this.setupMap, armies as ArmyCount, 'four-variants'),
      preview,
      overview,
      settings,
      actions,
      describedBy: 'four-start-summary',
      favorite: !practice,
    });
  }

  private get setupIsTeamBattle(): boolean {
    return (!this.openBattle && hasFixedAlliance(this.setupSource)) || this.setupIsAlliance;
  }

  private arrivalCopy(reserve: FourArmyArrival): string {
    const { x, y, width, height } = reserve.zone;
    const area = `(${x + 1}, ${y + 1})–(${x + width}, ${y + height})`;
    return text(
      `南の予約区域 ${area}。第${reserve.round}ラウンドから空き次第参入します。`,
      `Southern reserve area ${area}. The army may enter from round ${reserve.round} once it is clear.`,
    );
  }

  private endingPicker(): string {
    const rounds = this.roundLimit;
    const short = this.deadline('short');
    const standard = this.deadline('standard');
    const extended = this.deadline('extended');
    const modes: ExpandedBattle['ending'][] = ['short', 'unlimited'];
    const labels = [text(`短期：${short}ラウンド`, `Short · ${short} rounds`), text('期限なし', 'No round limit')];
    if (standard && this.setupMap === 'delayed-power' && !this.openBattle) {
      labels.splice(1, 0, text(`延長：${standard}ラウンド`, `Extended · ${standard} rounds`));
      modes.splice(1, 0, 'standard');
    } else if (standard) {
      labels.unshift(text(`標準：${standard}ラウンド`, `Standard · ${standard} rounds`));
      modes.unshift('standard');
    }
    if (extended) {
      labels.splice(-1, 0, text(`延長：${extended}ラウンド`, `Extended · ${extended} rounds`));
      modes.splice(-1, 0, 'extended');
    }
    const hint =
      rounds === undefined
        ? text('期限による判定はなく、長期化する場合があります。', 'No round-limit decision; this may take longer.')
        : this.deadlineScoring === 'gains' && unevenFourArmyTeams(this.setupTeamRoster)
          ? text(
              '期限に達したら、開始時からの拠点数、次に残存HPの増減をチームごとに比べます。同点は引き分けです。',
              'At the limit, compare each team’s changes in properties, then remaining HP. A tie is a draw.',
            )
          : text(
              this.setupIsTeamBattle
                ? '期限に達したら、生存軍の拠点数、次に残存HPをチームごとに合算します。同点は引き分けです。'
                : '参加中の全軍が1回ずつ行動すると1ラウンド。期限に達したら拠点数、次に残存HPで判定します。同点は引き分けです。',
              this.setupIsTeamBattle
                ? 'At the limit, total each team’s surviving armies’ properties, then HP. A tie is a draw.'
                : 'Each active army takes one turn per round. At the limit, compare properties, then remaining HP. A tie is a draw.',
            );
    return `<div class="briefing-round-limit"><label>${text('ラウンド制限', 'Round limit')}<select id="four-ending" aria-describedby="four-ending-hint">${options(modes, this.ending, labels)}</select></label><p id="four-ending-hint" class="four-hint">${hint}</p></div>`;
  }

  private holdObjectiveCopy(objective: FourArmyHoldObjective): string {
    const point = '(' + (objective.position.x + 1) + ', ' + (objective.position.y + 1) + ')';
    return text(
      `要衝都市 ${point} を占領し、ラウンド終了時に${objective.rounds}回連続で所有するか、最後の生存軍になると勝利します。`,
      `Capture the crossing city ${point} and own it at ${objective.rounds} consecutive round endings, or be the last surviving army to win.`,
    );
  }

  private setupObjectives(hasHuman: boolean, match?: FourArmyMap['match']): string {
    const objective = fourArmyObjective(match);
    const reserve = fourArmyArrival(match);
    const win = objective
      ? this.holdObjectiveCopy(objective)
      : this.setupDefense
        ? this.defenseObjective(this.roundLimit!)
        : this.setupIsTeamBattle
          ? text('最後まで残ったチームが勝利します。', 'The last team standing wins.')
          : text('最後まで残った軍が勝利します。', 'The last army standing wins.');
    const loss = hasHuman
      ? text('自軍の司令部を占領されるか、自軍の部隊が全滅すると脱落します。', 'Your army is eliminated if its headquarters is captured or all its units are lost.')
      : text('司令部を占領されるか、部隊が全滅した軍は脱落します。', 'An army is eliminated if its headquarters is captured or all its units are lost.');
    return `<div class="briefing-objectives"><section><h3>${uiText.victoryConditions}</h3><p>${win}</p>${reserve ? `<p>${this.arrivalCopy(reserve)}</p>` : ''}</section><section><h3>${uiText.defeatConditions}</h3><p>${loss}</p></section></div>`;
  }

  private renderObjectives(): string {
    const match = this.map?.match;
    const defender = defendingFourArmy(match);
    if (defender && isExpandedBattle(match))
      return `<details class="four-objectives"><summary>${text('作戦目標', 'Objectives')}</summary><p>${match.sourceMapId === 'tundra' ? armyName(defender) + ' · ' : ''}${this.defenseObjective(match.roundLimit!)}</p></details>`;
    const teams = isExpandedBattle(match) && new Set(match.participants.map((army) => match.teams[army])).size < match.participants.length;
    const objective = fourArmyObjective(match);
    const reserve = fourArmyArrival(match);
    const win = objective
      ? this.holdObjectiveCopy(objective)
      : teams
        ? text('最後の生存チームが勝利', 'The last team standing wins')
        : text('最後の生存軍が勝利', 'The last army standing wins');
    const decision =
      match?.roundLimit !== undefined
        ? isExpandedBattle(match) && match.deadlineScoring === 'gains'
          ? text(
              `${match.roundLimit}ラウンド終了時に、開始時からの拠点数と残存HPの増減をチーム別に比べます。`,
              `After round ${match.roundLimit}, compare each team’s changes in properties and remaining HP since deployment.`,
            )
          : text(
              `${match.roundLimit}ラウンド終了時に拠点数、残存HPで判定。同点は引き分け。`,
              `After round ${match.roundLimit}, compare properties, then remaining HP. A tie is a draw.`,
            )
        : '';
    return `<details class="four-objectives"><summary>${text('作戦目標', 'Objectives')}</summary><p>${win}</p>${objective ? '<p id="four-hold-progress"></p>' : ''}${reserve ? '<p id="four-arrival-status"></p>' : ''}<p>${text('司令部または全部隊を失うと脱落します。', 'An army is eliminated if it loses its headquarters or all of its units.')}</p>${decision ? `<p>${decision}</p>` : ''}</details>${match?.version === 4 ? `<details class="four-objectives" open><summary>${text('対局情報・参入予約', 'Match information and arrivals')}</summary><div class="four-reservation-status"></div></details>` : ''}`;
  }

  private shell(focusTarget: 'preserve' | 'replay' | 'board' = 'preserve'): void {
    if (this.phase === 'menu') playClock.sync();
    if (this.concealed) {
      this.renderConcealed();
      return;
    }
    this.concealedRendered = false;
    this.boardModelKey = '';
    this.briefMarkup = '';
    this.humanMarkup = '';
    this.cargoMarkup = '';
    this.rosterMarkup = '';
    this.historyMarkupKey = '';
    this.resultMarkup = '';
    const focus = focusTarget === 'replay' ? 'four-replay-start' : focusTarget === 'preserve' ? document.activeElement?.id : undefined;
    const music = renderFourArmyMusic(
      this.preferences.music,
      this.query<HTMLDetailsElement>('#four-music-settings')?.open ?? false,
      'four-music',
      this.musicPreferences.current.arrangement,
    );
    const legend = renderTerrainLegend(this.terrainTheme, this.query<HTMLDetailsElement>('#four-terrain-legend')?.open ?? false, 'four-terrain-legend');
    const sceneSettings = renderBattleSceneSetting('multiArmy', this.preferences.battleScenes) + renderActionSceneSetting('multiArmy', this.preferences.actionScenes);
    const titleAction = this.session && this.deps.onTitle ? `<button id="four-title">${text('タイトルへ', 'Title')}</button>` : '';
    const closeLabel = titleAction ? text('対局を閉じる', 'Close match') : text('タイトルへ', 'Title');
    const locale = `<label>${text('言語', 'Language')}<select id="four-locale"><option value="ja" ${getLocale() === 'ja' ? 'selected' : ''}>日本語</option><option value="en" ${getLocale() === 'en' ? 'selected' : ''}>English</option></select></label>`;
    const contextState = readContextPanel(this.root);
    if (focusTarget === 'replay') contextState.sheet = false;
    const head = `<header class="four-header command-bar"><div><p class="four-kicker">MINISTR / MULTI-ARMY</p><h1 id="four-heading" tabindex="-1">${this.heading}</h1></div>${locale}${titleAction}<button id="four-close">${closeLabel}</button></header><div id="four-storage"></div><p id="four-notice" role="status"></p>`;
    const replayControls = this.replay
      ? `<section class="four-replay-controls"><strong>${text('リプレイ', 'Replay')}</strong><button id="four-replay-start">|◀</button><button id="four-previous">◀</button><label>${text('命令位置', 'Command position')}<input id="four-position" type="range" min="0" max="${this.replay.commands.length}" value="${this.replay.position}"></label><output id="four-replay-count"></output><button id="four-replay-end">▶|</button><button id="four-replay-close">${text('対局へ戻る', 'Return to match')}</button></section>`
      : '';
    const scrollTop = this.query('.briefing-content')?.scrollTop ?? 0;
    this.root.setAttribute('aria-labelledby', this.phase === 'menu' ? 'briefing-title' : 'four-heading');
    if (this.phase === 'menu') this.root.innerHTML = this.setupMenu(music, locale, sceneSettings, titleAction, closeLabel);
    else
      this.root.innerHTML =
        head +
        `<div id="four-result-host"></div><div class="four-playback-row"><button id="four-toggle" class="four-primary"></button><details class="four-playback-options" ${this.humanArmy ? '' : 'open'}><summary>${text('対局設定・保存', 'Match settings & saves')}</summary><section class="four-toolbar" aria-label="${text('観戦操作', 'Spectator controls')}"><button id="four-step">${text('1手進める', 'Step')}</button><label>${text('速度', 'Speed')}<select id="four-speed">${options(
          COMMAND_SPEEDS.map(String),
          String(this.speed),
          COMMAND_SPEEDS.map((s) => s + '×'),
        )}</select></label><label>${text('視点', 'View')}<select id="four-view">${options(['all', ...this.displayedArmies], this.view, [text('全体表示', 'Whole board'), ...this.displayedArmies.map(armyName)])}</select></label><button id="four-menu" ${this.daily ? 'disabled' : ''}>${text('開始条件', 'Setup')}</button><button id="four-replay">${text('リプレイ再生', 'Replay record')}</button></section></details></div>${renderTurnProgress('', { id: 'four-turn', tone: 'four-turn' })}<p id="four-action-feedback" class="four-action-feedback" role="status" aria-live="polite"></p><section class="four-armies" aria-label="${text('軍別情報', 'Army information')}"><div id="four-army-info"></div></section>${replayControls}<div class="four-layout battle-layout"><section class="four-map-panel battlefield-wrap theme-${this.terrainTheme}"><div class="four-map-heading"><h2>${this.mapTitle}</h2><div class="four-buttons"><button id="four-unit-actions" aria-haspopup="dialog" hidden disabled>${text('行動', 'Actions')}</button><button id="four-zoom-out" aria-label="${text('盤面を縮小', 'Zoom out')}">−</button><button id="four-fit">${text('縮小', 'Overview')}</button><span id="four-zoom-label" aria-live="polite"></span><button id="four-zoom-in" aria-label="${text('盤面を拡大', 'Zoom in')}">＋</button></div><div class="four-display-controls" role="group" aria-label="${text('盤面表示', 'Map display')}"><label class="four-threat-control"><input id="four-show-threats" type="checkbox" ${this.showThreats ? 'checked' : ''}> ${text('敵の脅威範囲', 'Enemy threat range')}</label><label class="four-threat-control"><input id="four-show-supply" type="checkbox" ${this.showSupply ? 'checked' : ''}> ${text('補給範囲', 'Supply range')}</label>${legend}</div></div><div id="four-brief"></div><div class="four-map-viewport board-viewport"><div id="four-board" class="board" tabindex="-1" role="group" aria-label="${text(`${this.displayedArmies.length}軍対局盤面`, `${this.displayedArmies.length}-army board`)}" aria-describedby="four-selection"></div></div><p class="four-hint">${text('部隊→移動先・敵をタップして操作。矢印で移動、Enter／Spaceで操作、Nで次の未行動部隊、Escで選択取消。盤面は縦横にスクロールできます。', 'Select a unit, then tap a destination or enemy. Arrows navigate; Enter/Space act; N selects the next ready unit; Esc clears selection. Scroll to explore the board.')}</p><details id="four-tile-info"><summary>${text('マス情報', 'Tile information')}</summary><div id="four-tile-rows"></div></details><p id="four-threat-hint" class="four-hint" hidden>${text('視認済みの敵の移動と射程から計算した目安です。敵の残弾・燃料・未発見の部隊は使いません。', 'Estimate from the movement and range of visible enemies. Remaining enemy ammo, fuel and unseen units are excluded.')}</p></section><aside class="four-inspector command-panel" id="four-command-panel" tabindex="-1" aria-label="${text('作戦情報', 'Operation information')}">${this.renderObjectives()}<section id="four-human-panel" class="four-human" aria-label="${text('自軍操作', 'Your army controls')}" hidden></section><section id="four-undo-controls" class="four-undo-controls" hidden><button id="four-undo">${text('1手戻す', 'Undo one action')}</button><details><summary>${text('戻せる操作', 'Undo limits')}</summary><p class="four-hint">${text('単一人間軍の同じ手番内で、情報が増えない可逆操作を最大8手。戦闘・偵察・新しい視界の取得・CPU進行・読込より前には戻せません。', 'One human army: up to eight reversible actions in this turn. Undo cannot cross combat, reconnaissance, new visibility, CPU progress or loading.')}</p></details></section><section><h2>${text('選択情報', 'Selection')}</h2><output id="four-selection"></output><label>${text('表示中の部隊', 'Visible units')}<select id="four-unit"></select></label><button id="four-locate">${text('部隊へ移動', 'Locate unit')}</button></section><details class="four-history"><summary>${text('目撃履歴', 'Sighting history')}</summary><div id="four-sightings"></div></details><details class="four-history"><summary>${text('観測済みの行動', 'Observed actions')}</summary><div id="four-events"></div></details>${this.liveControllerForm()}<details><summary>${text('軍別CPU設定', 'Army CPU settings')}${this.replay ? text('（保存時）', ' (at save)') : ''}</summary>${this.settingsForm()}${!this.map?.pathVersion ? `<p class="four-hint">${text('この保存の移動・接触規則を維持しています。回転に対応した新規則は新しい対局で使います。', 'This record retains its movement and contact rules. New matches use the rotation-consistent rules.')}</p>` : ''}${!this.research && !this.daily && this.cpuVersion !== FOUR_ARMY_LATEST_CPU_VERSION ? `<p class="four-hint">${text('旧保存のCPU判断を維持しています。切り替えると、この先の判断に改善版を使います。元の保存は再保存するまで変わりません。', 'This record retains its original CPU. Switching changes future decisions; the saved original is kept until you save again.')}</p>${!this.replay ? `<button id="four-upgrade-cpu">${text('改善版CPUへ切り替え', 'Use improved CPU')}</button>` : ''}` : ''}</details>${music}${this.fileTools()}</aside></div>`;
    if (this.phase === 'watch') {
      this.mobileMarkup = '';
      if (this.research) this.query('#four-result-host')?.insertAdjacentHTML('beforebegin', researchBanner(this.research, !!this.replay));
      else if (this.replay && !this.highlight && this.displayedArmies.length >= 3) this.query('.four-replay-controls')?.insertAdjacentHTML('afterend', researchForkControls());
      if (this.highlight) {
        this.query('#four-replay-close')!.textContent = text('戦績レポートに戻る', 'Back to report');
        const speed = this.query<HTMLSelectElement>('#four-speed')!;
        speed.value = '1';
        speed.disabled = true;
      }
      if (this.daily && !this.replay) {
        const goal = dailyGoalSummary(this.deps.storage);
        if (goal) this.query('.four-map-heading h2')?.insertAdjacentHTML('afterend', `<small id="four-daily-goal">${escapeHtml(goal)}</small>`);
      }
      this.query('.four-map-viewport')?.insertAdjacentHTML('afterend', '<div id="four-assist"></div>');
      if (this.commentary && !this.replay) this.query('.four-map-viewport')?.insertAdjacentHTML('afterend', '<div id="four-live"></div>');
      this.query('.four-map-heading .four-buttons')?.insertAdjacentHTML(
        'beforeend',
        `<button type="button" id="four-cancel-transport-target" class="save-action" hidden>${text('展開を取り消す', 'Cancel deployment')}</button>`,
      );
      this.query('#four-command-panel')?.insertAdjacentHTML(
        'beforeend',
        `<section class="sound-controls" aria-label="${text('演出設定', 'Animation settings')}">${sceneSettings}</section>`,
      );
      this.root.insertAdjacentHTML('beforeend', '<div id="four-mobile-host"></div><div id="four-production-host"></div>');
    } else {
      this.assist.clear();
      this.boardInput.update(null);
    }
    if (this.phase === 'watch' && this.humanArmy) {
      const language = this.query('#four-locale')?.parentElement;
      if (language) this.query('.four-toolbar')?.append(language);
    }
    if (this.phase === 'watch') arrangeFourArmyHud(this.root, contextState, !this.humanArmy && !this.replay);
    this.saveButtons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-save-slot]')];
    this.settingInputs = [...this.root.querySelectorAll<HTMLSelectElement>('[data-setting]')];
    this.slots();
    this.paint();
    if (this.phase === 'watch') this.locate();
    (focus ? document.getElementById(focus) : null)?.focus({ preventScroll: true });
    if (!this.root.contains(document.activeElement)) this.query<HTMLElement>(this.phase === 'menu' ? '#briefing-title' : '#four-heading')?.focus({ preventScroll: true });
    const card = this.query('.briefing-content');
    if (card) card.scrollTop = scrollTop;
  }
  private slots(): void {
    const root = this.query('#four-slots');
    if (!root) return;
    root.innerHTML = FOUR_ARMY_SAVE_KEYS.map((key, i) => {
      try {
        const raw = this.deps.storage.getItem(key),
          name = fourArmySlotName(raw);
        return `<div class="four-slot"><strong>${text(`保存${i + 1}`, `Slot ${i + 1}`)}: ${escapeHtml(raw === null ? text('空き', 'Empty') : (name ?? text('読込時に検証', 'Checked on load')))}</strong><button data-load-slot="${i}" ${raw === null ? 'disabled' : ''}>${text('再開', 'Resume')}</button><button data-delete-slot="${i}" ${raw === null || !this.deps.writable() ? 'disabled' : ''}>${text('削除', 'Delete')}</button></div>`;
      } catch {
        return `<p>${text('保存領域を読み出せません。', 'Saved data could not be read.')}</p>`;
      }
    }).join('');
  }
  private paintControls(): void {
    if (this.busy || this.running) this.assist.clear();
    if (this.concealed) {
      this.renderConcealed();
      return;
    }
    const button = this.query<HTMLButtonElement>('#four-toggle');
    if (button) {
      // Keep the native button target stable between pointerdown and click during CPU updates.
      const label = this.running || this.busy ? text('一時停止', 'Pause') : this.replay ? text('リプレイ再生', 'Play replay') : text('CPU進行', 'Run CPUs');
      if (button.textContent !== label) button.textContent = label;
      const pressed = String(this.running || this.busy);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      button.hidden = !this.replay && (this.rawHumanTurn || this.liveState?.outcome.type !== 'ongoing');
      button.disabled =
        (!!this.replay && this.replay.position >= this.replay.commands.length) ||
        (!!this.session &&
          (this.deps.conflicted() || (!this.replay && (this.rawHumanTurn || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.liveState?.outcome.type !== 'ongoing'))));
    }
    const step = this.query<HTMLButtonElement>('#four-step');
    if (step)
      step.disabled =
        this.busy ||
        this.running ||
        this.deps.conflicted() ||
        (!this.replay && (this.rawHumanTurn || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.liveState?.outcome.type !== 'ongoing')) ||
        (!!this.replay && this.replay.position >= this.replay.commands.length);
    const researchSave = this.query<HTMLButtonElement>('#four-research-save');
    if (researchSave) researchSave.disabled = this.busy || !this.deps.writable() || this.deps.conflicted();
    const retry = this.query<HTMLButtonElement>('#four-research-retry');
    if (retry) retry.disabled = this.busy || this.deps.conflicted();
    const remove = this.query<HTMLButtonElement>('#four-research-delete');
    if (remove) remove.disabled = this.busy || !this.deps.writable() || this.deps.conflicted();
    this.saveButtons.forEach((b) => (b.disabled = !this.session || this.busy || !this.deps.writable()));
    const exp = this.query<HTMLButtonElement>('#four-export');
    if (exp) exp.disabled = !this.session || this.busy;
    const view = this.query<HTMLSelectElement>('#four-view');
    if (view) {
      view.disabled = this.lockedView;
      view.value = this.view;
    }
    this.settingInputs.forEach((s) => (s.disabled = !!this.replay || !!this.daily));
  }
  private paint(): void {
    const previous = this.frame;
    const live = this.session?.state;
    const playing =
      this.active &&
      this.phase === 'watch' &&
      live?.outcome.type === 'ongoing' &&
      !live.paused &&
      !this.replay &&
      !this.research &&
      fourArmyHumanArmies(this.controllers).length === 1 &&
      (this.rawHumanTurn || this.running);
    playClock.sync(playing ? this.map : undefined, this.count);
    this.frame = live && { live, shown: this.replay?.state ?? live };
    try {
      this.paintFrame();
    } finally {
      this.frame = previous;
    }
  }
  private paintFrame(): void {
    this.applyMusic();
    if (this.concealed) {
      this.renderConcealed();
      return;
    }
    if (this.concealedRendered) {
      this.concealedRendered = false;
      this.shell();
      return;
    }
    const heading = this.query('#four-heading');
    if (heading && heading.textContent !== this.heading) heading.textContent = this.heading;
    this.root.dataset.mode = this.humanArmy ? 'human' : 'spectator';
    this.root.dataset.recordCount = String(this.count);
    this.root.dataset.checkpoints = String(this.checkpoints.length);
    this.root.dataset.replayStates = String(this.replay?.cachedStates ?? 0);
    const notice = this.query('#four-notice');
    if (notice) notice.textContent = this.notice;
    const storage = this.query('#four-storage');
    if (storage)
      storage.innerHTML = this.deps.persistent()
        ? renderStorageWriterNotice(this.deps.writerState())
        : `<p class="four-hint">${text('このタブ内だけに保存します。終了前にJSONを書き出してください。', 'Saves last only in this tab. Export JSON before closing.')}</p>`;
    if (this.lockedView) this.view = this.humanArmy!;
    this.paintAutosave();
    this.paintControls();
    if (this.phase !== 'watch' || !this.frame) return;
    const state = this.frame.shown;
    this.paintMobilization(state);
    const reserve = fourArmyArrival(state.match);
    const arrivalStatus = this.query('#four-arrival-status');
    if (reserve && arrivalStatus) {
      const message =
        state.arrivedAt !== undefined
          ? text(`第${state.arrivedAt}ラウンドに参入しました`, `Entered in round ${state.arrivedAt}`)
          : state.outcome.type !== 'ongoing'
            ? text('終局までに参入しませんでした', 'Match ended before arrival')
            : state.round.round >= reserve.round
              ? text('予約区域が空くまで参入保留', 'Arrival postponed until the reserved area is clear')
              : text(`第${reserve.round}ラウンドから参入予定`, `Scheduled to enter from round ${reserve.round}`);
      arrivalStatus.textContent = `${armyName(reserve.army)} · ${message}`;
    }
    const hold = fourArmyObjective(state.match);
    const holdProgress = this.query('#four-hold-progress');
    if (holdProgress && hold && state.objectiveHold) {
      const owner = state.objectiveHold.army ? armyName(state.objectiveHold.army) : text('中立', 'Neutral');
      holdProgress.textContent = `${owner} · ${state.objectiveHold.rounds}/${hold.rounds}`;
    }
    const intel = this.boardIntel(state);
    const { display } = intel;
    const actor = state.round.order[state.round.index]!;
    const round = state.decision?.round ?? state.round.round;
    const limit = state.match?.roundLimit;
    const turnLabel = `${text('ラウンド', 'Round')} ${round} · ${armyName(actor)}`;
    const remaining = limit === undefined ? undefined : Math.max(0, limit - state.round.round + 1);
    const roundTimer =
      remaining === undefined
        ? ''
        : defendingFourArmy(state.match)
          ? text(`防衛期限まで残り${remaining}`, `${remaining} until the defense deadline`)
          : text(`判定まで残り${remaining}`, `${remaining} until decision`);
    this.query('#four-hud-current')!.textContent = roundTimer ? turnLabel + ' · ' + roundTimer : turnLabel;
    const funds = display.players[this.view === 'all' ? actor : this.view]?.gold;
    this.query('#four-hud-funds')!.textContent = funds === undefined ? '' : `${funds}G`;
    const turn = this.query('#four-turn')!;
    let status = `${text('ラウンド', 'Round')} ${state.decision?.round ?? state.round.round}${limit === undefined ? '' : '/' + limit} · ${armyName(actor)} · ${this.replay ? (this.running ? text('リプレイ再生中', 'Replaying') : text('リプレイ停止中', 'Replay paused')) : this.busy ? text('CPU処理中', 'CPU working') : this.running ? text('CPU進行中', 'CPUs running') : this.humanTurn ? text('操作待ち', 'Awaiting your orders') : text('CPU停止中', 'CPUs paused')} · ${this.replay ? this.replay.position : this.count} ${text('命令', 'commands')}${state.outcome.type === 'victory' ? ' · ' + battleWinners(state).map(armyName).join(' / ') + ' ' + text('勝利', 'wins') : state.outcome.type === 'draw' ? ' · ' + text('引き分け', 'Draw') : ''}`;
    if (this.humanArmy)
      status +=
        ' · ' +
        armyName(this.humanArmy) +
        (state.outcome.type === 'victory' && battleWinners(state).includes(this.humanArmy)
          ? text('（あなたの勝利）', ' (You win)')
          : this.awaitingArrival(state, this.humanArmy)
            ? text('（あなたの軍は参入待ち）', ' (Your army is awaiting arrival)')
            : !state.alive.includes(this.humanArmy)
              ? text('（あなたは敗北）', ' (You lost)')
              : this.humanTurn
                ? text('（あなたの手番）', ' (Your turn)')
                : text('（あなた）', ' (You)'));
    if (turn.dataset.status !== status) {
      turn.innerHTML = armyEmblem(actor);
      turn.append(' ' + status);
      turn.dataset.status = status;
    }
    const progress = turn.closest('.map-turn-status');
    if (progress) progress.className = 'map-turn-status four-turn ' + actor;
    const names = fourArmyUnitNames(display.units);
    this.paintHuman(state, intel, names);
    if (this.humanTurn && !this.deps.conflicted() && this.count < FOUR_ARMY_COMMAND_LIMIT && !fourArmyReadyUnits(intel.observation).length) {
      const available = (intel.productionCount ??= multiOpportunities(intel.observation).produce);
      if (available) this.query('#four-hud-funds')!.append(text(` · 生産可能施設 ${available}`, ` · Production sites ${available}`));
    }
    const facilities = { army1: 0, army2: 0, army3: 0, army4: 0 };
    display.board.terrain.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile.owner && (tile.owner === this.view || !display.visible || display.visible.has(`${x},${y}`))) facilities[tile.owner]++;
      }),
    );
    const participants = fourArmyParticipants(state);
    const info = this.query('#four-army-info')!;
    const armyRows = participants
      .map((army) => {
        const player = display.players[army];
        const restricted = !player;
        const name = fourArmyTeamLabel(state.match, army);
        const team = name ? ' · ' + name : '';
        const units = display.units.filter((unit) => unit.owner === army).length;
        const unitCount = restricted
          ? text('視認部隊', 'Seen units') + ' ' + units
          : text('部隊', 'Units') + ' ' + units + '/' + fourArmyUnitLimit(state.match, state.setup?.unitLimitPerArmy ?? 16, army, state.setup?.version);
        const facilitiesLabel = restricted ? text('視認施設', 'Visible facilities') : text('施設', 'Facilities');
        const unentered = fourArmyUnentered(state).includes(army);
        const life = state.alive.includes(army)
          ? text('生存', 'Active')
          : state.mobilization?.cancelled.includes(army)
            ? text('予約取消', 'Arrival cancelled')
            : unentered
              ? state.outcome.type === 'ongoing'
                ? text('参入待ち', 'Awaiting arrival')
                : text('未参入', 'Did not enter')
              : text('脱落', 'Eliminated');
        return `<div class="four-army-label ${army}"><span><strong>${armyEmblem(army)} ${armyName(army)}${team}${army === actor ? ' ◀' : ''}</strong> · ${life}</span>
        <span>${facilitiesLabel} ${facilities[army]} · ${unitCount}</span><span>${player ? `${player.gold.toLocaleString()} G · +${player.income.toLocaleString()}` : text('資金非公開', 'Funds hidden')}</span></div>`;
      })
      .join('');
    if (info.innerHTML !== armyRows) info.innerHTML = armyRows;
    const board = this.query<HTMLElement>('#four-board')!;
    this.query<HTMLButtonElement>('#four-cancel-transport-target')!.hidden = this.humanAction !== 'disembark' && this.humanAction !== 'deployCargo';
    const boardKey = [
      intel.key,
      intel.inspection?.id,
      getLocale(),
      this.selected.x,
      this.selected.y,
      this.humanSource?.x,
      this.humanSource?.y,
      this.humanAction,
      this.deployPassengerId,
      this.weaponSlot,
      this.threatKey,
      this.showSupply,
      this.cell,
    ].join(':');
    if (boardKey !== this.boardModelKey) {
      board.style.gridTemplateColumns = `repeat(${display.board.width}, ${this.cell}px)`;
      board.style.gridAutoRows = `${this.cell}px`;
      const choices =
        intel.inspection?.choices ??
        this.humanChoices.filter((c) => this.matchesDeployment(c) && (c.command.type !== 'attack' || this.weaponSlot === undefined || c.command.weaponSlot === this.weaponSlot));
      const supply = this.showSupply && this.view !== 'all' ? (intel.supply ??= supplyRange(intel.projection, 'red')) : undefined;
      const theme = this.map?.match?.sourceMapId === 'wide-homelands' ? (row: number) => (row >= 23 ? 'desert' : 'coastal') : this.terrainTheme;
      const loading = intel.inspection?.loading ?? this.loadingOrders;
      const boarding = this.humanAction ? undefined : new Set(loading.map(({ target }) => `${target.x},${target.y}`));
      const source = intel.inspection?.source ?? this.humanSource;
      this.boardView.update(board, fourArmyBoardCells(display, this.selected, source, choices, this.humanAction, this.threat, supply, theme, boarding), 'four-army');
      this.boardModelKey = boardKey;
    }
    // BoardView can replace the shell placeholder with its retained board.
    const activeBoard = this.query<HTMLElement>('#four-board')!;
    this.boardInput.update(activeBoard, {
      click: (p) => {
        this.selected = p;
        void this.chooseHumanTile();
      },
      key: (e) => {
        this.key(e);
        e.stopPropagation();
      },
      focus: (p) => {
        if (this.selected.x === p.x && this.selected.y === p.y) return;
        this.selected = p;
        // Opening a taller brief during pointerdown moves the tile before click.
        if (!this.boardPointerPending) this.paint();
      },
    });
    const zoom = this.query('#four-zoom-label');
    if (zoom) zoom.textContent = boardZoomPercent(this.zoomIndex) + '%';
    this.query<HTMLButtonElement>('#four-zoom-out')!.disabled = this.zoomIndex === 0;
    this.query<HTMLButtonElement>('#four-zoom-in')!.disabled = this.zoomIndex === BOARD_ZOOM_LEVELS.length - 1;
    this.selection(display, names);
    const kind = fourArmyMovementKind(intel.observation, intel.inspection?.source ?? this.humanSource ?? this.selected);
    const details = this.query('#four-tile-rows')!;
    const markup = renderFourArmyTileInfo(display, this.selected, intel.projection, kind);
    if (details.innerHTML !== markup) details.innerHTML = markup;
    const supplyControl = this.query<HTMLInputElement>('#four-show-supply')!;
    const threatControl = this.query<HTMLInputElement>('#four-show-threats')!;
    supplyControl.disabled = threatControl.disabled = this.view === 'all';
    supplyControl.checked = !supplyControl.disabled && this.showSupply;
    threatControl.checked = !threatControl.disabled && this.showThreats;
    this.query<HTMLElement>('#four-threat-hint')!.hidden = !this.showThreats || this.view === 'all';
    const select = this.query<HTMLSelectElement>('#four-unit')!,
      previous = select.value;
    const unitOptions = display.units
      .filter((u) => u.position)
      .map((u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(armyShapes[u.owner] + ' ' + armyName(u.owner) + ' ' + names.get(u.id)!)}</option>`)
      .join('');
    if (select.innerHTML !== unitOptions) select.innerHTML = unitOptions;
    if ([...select.options].some((o) => o.value === previous)) select.value = previous;
    const range = this.query<HTMLInputElement>('#four-position');
    if (range && this.replay) {
      range.value = String(this.replay.position);
      this.query('#four-replay-count')!.textContent = `${this.replay.position}/${this.replay.commands.length}`;
    }
    this.paintCommentary();
    this.paintSupport(state);
    this.paintUnitMenu(names);
    this.paintAssist(intel, names, activeBoard);
  }
  private paintCommentary(): void {
    const host = this.query('#four-live');
    if (!host) return;
    const commentary = this.liveCommentary;
    const en = getLocale() === 'en';
    if (commentary) commentary.render(host, armyName, en, this.speed);
    else if (!host.querySelector('.live-hint')) {
      const hint = document.createElement('small');
      hint.className = 'live-hint';
      hint.textContent = liveHint(en);
      host.replaceChildren(hint);
    }
  }
  private attackChoice(projection?: GameState): FourArmyHumanChoice | undefined {
    if (!this.session || !this.humanArmy || !this.humanSource) return;
    let view = projection;
    if (!view) {
      const observed = observeFourArmy(this.session.state, this.humanArmy);
      if (!observed.ok) return;
      view = fourArmyPlanningView(observed.value);
    }
    const attacker = view.units.find((u) => u.owner === 'red' && u.position?.x === this.humanSource?.x && u.position?.y === this.humanSource?.y);
    const target = view.units.find((u) => u.owner === 'blue' && u.position?.x === this.selected.x && u.position.y === this.selected.y);
    if (!attacker || !target) return;
    const forecast = forecastCombat(view, attacker, target, this.weaponSlot);
    if (!forecast.ok) return;
    return this.humanChoices.find((c) => c.command.type === 'attack' && c.command.targetId === target.id && c.command.weaponSlot === forecast.value.attackWeapon);
  }
  private matchesDeployment({ command }: FourArmyHumanChoice): boolean {
    return command.type !== 'deployCargo' || !this.deployPassengerId || command.deployments[0]?.unitId === this.deployPassengerId;
  }
  private async chooseHumanTile(): Promise<void> {
    if (this.assist.isPlanning) return;
    if (!this.humanTurn && this.observationCache && this.view !== 'all' && !this.concealed && !this.busy && !this.running && !this.tacticalScene.active) {
      if (!this.assist.intercept(this.selected)) {
        const intel = this.observationCache;
        intel.inspection = inspectFourArmyMoves(intel.observation, this.selected);
      }
      this.paint();
      return;
    }
    if (!this.humanTurn || !this.session || this.busy || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.deps.conflicted()) {
      this.paint();
      return;
    }
    if (this.humanAction === 'recon' && this.humanArmy) {
      await this.applyHuman({ action: 'recon', command: { actor: this.humanArmy, type: 'recon', center: { ...this.selected } } });
      return;
    }
    if (!this.humanAction && this.assist.intercept(this.selected)) {
      this.paint();
      return;
    }
    const at = (p: Position | undefined) => p?.x === this.selected.x && p.y === this.selected.y;
    const target = this.session.state.units.find((u) => at(u.position) && u.owner === this.humanArmy);
    const boarding = !this.humanAction && target ? this.loadingOrders.find((order) => order.command.transportId === target.id) : undefined;
    if (boarding) {
      this.offerTransportLoading(boarding);
      return;
    }
    const choice = this.humanAction
      ? this.humanChoices.find((c) => c.action === this.humanAction && this.matchesDeployment(c) && at(c.target))
      : (this.attackChoice() ?? this.humanChoices.find((c) => c.action === 'move' && at(c.target)));
    if (choice) {
      if (this.assist.isPreviewing && choice.command.type === 'attack') return;
      await this.applyHuman(choice);
      return;
    }
    if (this.humanAction) this.notice = text('枠で示した対象マスを選んでください。', 'Choose an outlined target tile.');
    else if (target) {
      const openActions = at(this.humanSource) && !target.hasActed;
      this.clearHuman();
      this.humanSource = { ...this.selected };
      if (openActions) this.unitActionMenu.open(target.id);
      this.notice = text('移動先または敵を選択してください。', 'Choose a destination or enemy.');
    } else if (!this.humanSource) {
      this.openProduction(this.selected);
    } else this.notice = text('このマスには命令できません。選択解除はEscです。', 'No action is available on this tile. Esc clears selection.');
    this.paint();
    if (!this.unitActionMenu.ownsFocus) this.focusTile();
  }

  private async selectHumanAction(choice: FourArmyHumanChoice): Promise<void> {
    if (choice.target) {
      if (choice.action === 'disembark' || choice.action === 'deployCargo') {
        if (!this.humanTurn || this.busy || this.deps.conflicted()) return;
        this.unitActionMenu.close();
        closeContextSheet(this.query<HTMLElement>('#four-command-panel'));
        if (this.humanSource) this.selected = { ...this.humanSource };
        this.notice = text('盤面に色が付いた展開先を選んでください。', 'Choose a highlighted destination on the board.');
      }
      this.humanAction = choice.action;
      this.deployPassengerId = choice.command.type === 'deployCargo' ? choice.command.deployments[0]?.unitId : undefined;
      this.paint();
      this.focusTile();
    } else await this.applyHuman(choice);
  }
  private cancelTransportTarget(): void {
    this.humanAction = undefined;
    this.deployPassengerId = undefined;
    if (this.humanSource) this.selected = { ...this.humanSource };
    this.notice = text('展開先の選択を取り消しました。', 'Deployment canceled.');
    this.paint();
    this.focusTile();
  }

  private closeTransportConfirmation(): void {
    const dialog = this.query<HTMLDialogElement>('#four-transport-confirmation');
    dialog?.close?.();
    dialog?.remove();
  }

  private offerTransportLoading(order: FourArmyLoadingOrder): void {
    const intel = this.observationCache;
    const session = this.session;
    const position = this.count;
    if (!intel || !session || !this.humanTurn || this.busy || this.deps.conflicted() || this.query('#four-transport-confirmation')) return;
    if (position + (order.move ? 2 : 1) > FOUR_ARMY_COMMAND_LIMIT) return;
    const view = intel.projection;
    const passengerId = order.command.type === 'embark' ? order.command.unitId : order.command.unitIds[0];
    const passenger = view.units.find((unit) => unit.id === passengerId);
    const transport = view.units.find((unit) => unit.id === order.command.transportId);
    if (!passenger?.position || !transport?.position) return;
    this.unitActionMenu.close();
    const companions = fourArmyLoadingCompanions(intel.observation, order, view);
    this.root.insertAdjacentHTML('beforeend', renderTransportLoadingConfirmation(view, passenger, transport, order.move?.destination, 'four-transport-confirmation', companions));
    const dialog = this.query<HTMLDialogElement>('#four-transport-confirmation')!;
    const select = (tile: Position) => {
      this.closeTransportConfirmation();
      this.selected = { ...tile };
      this.humanSource = { ...tile };
      this.weaponSlot = undefined;
      this.paint();
      this.focusTile();
    };
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      select(passenger.position!);
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') event.stopPropagation();
    });
    dialog.querySelector('[data-transport-cancel]')!.addEventListener('click', () => select(passenger.position!));
    dialog.querySelector('[data-select-transport]')!.addEventListener('click', () => select(transport.position!));
    dialog.querySelector('form')!.addEventListener('submit', (event) => {
      event.preventDefault();
      this.closeTransportConfirmation();
      const companion = loadingCompanion(event.currentTarget as HTMLFormElement);
      if (this.session === session && this.count === position) void this.applyTransportLoading({ ...order, command: withLoadingCompanion(order.command, companion) });
    });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.querySelector<HTMLButtonElement>('[data-transport-cancel]')?.focus({ preventScroll: true });
  }
  private actionName(action: FourArmyHumanAction): string {
    const names: Record<FourArmyHumanAction, [string, string]> = {
      bridge: ['架橋（1000G）', 'Build bridge (1,000 G)'],
      destroyBridge: ['橋を破壊', 'Demolish bridge'],
      fortify: ['陣地設営（500G）', 'Fortify (500 G)'],
      recon: ['広域偵察', 'Recon'],
      'ambush-primary': ['主武器で待伏せ', 'Prepare primary ambush'],
      'ambush-secondary': ['副武器で待伏せ', 'Prepare secondary ambush'],
      logistics: ['兵站指示', 'Logistics orders'],
      repairReserve: ['修理留保資金', 'Repair reserve'],
      move: ['移動', 'Move'],
      'attack-primary': ['主武器で攻撃', 'Primary attack'],
      'attack-secondary': ['副武器で攻撃', 'Secondary attack'],
      merge: ['合流', 'Merge'],
      embark: ['搭載', 'Embark'],
      disembark: ['降車', 'Disembark'],
      embarkCargo: ['搭載', 'Load cargo'],
      deployCargo: ['展開', 'Deploy cargo'],
      dive: ['潜航・浮上', 'Dive / surface'],
      wait: ['待機', 'Wait'],
      capture: ['占領', 'Capture'],
      produce: ['生産', 'Produce'],
      endTurn: ['手番を終了', 'End turn'],
    };
    return text(...names[action]);
  }
  private choiceName(choice: FourArmyHumanChoice): string {
    const command = choice.command;
    return (
      this.actionName(choice.action) +
      (command.type === 'produce' ? ' ' + unitNames[command.kind] + ' · ' + unitCost(command.kind, fourArmyRuleVersion(this.session?.state.rules)).toLocaleString() + ' G' : '') +
      (choice.counterDamage ? ' · ' + text('予測反撃 ', 'Estimated counter ') + choice.counterDamage.min + '–' + choice.counterDamage.max : '') +
      (choice.damage ? ' · ' + text('予測ダメージ ', 'Estimated damage ') + choice.damage.min + '–' + choice.damage.max : '')
    );
  }

  private paintUnitMenu(names: ReadonlyMap<string, string>): void {
    const button = this.query<HTMLButtonElement>('#four-unit-actions')!;
    const wait = this.humanChoices.find((choice) => choice.action === 'wait');
    button.hidden = !this.humanArmy || !!this.replay;
    button.disabled = !wait;
    if (!this.unitActionMenu.unitId) return;
    const observation = this.observationCache?.observation;
    const view = this.observationCache?.projection;
    const unit = view?.units.find((unit) => unit.id === this.unitActionMenu.unitId);
    if (
      this.assist.isPlanning ||
      !this.rawHumanTurn ||
      this.handoff ||
      !observation ||
      !view ||
      !unit ||
      !isDeployedUnit(unit) ||
      unit.hasActed ||
      !observation.units.some((candidate) => candidate.id === unit.id && candidate.owner === this.humanArmy)
    ) {
      this.unitActionMenu.close();
      return;
    }
    if (this.tacticalScene.active) {
      this.unitActionMenu.suspend();
      return;
    }
    if (!wait || this.humanSource?.x !== unit.position.x || this.humanSource.y !== unit.position.y) {
      this.unitActionMenu.close();
      return;
    }
    const capture = this.humanChoices.find((choice) => choice.action === 'capture');
    const tile = observation.board.terrain[unit.position.y]![unit.position.x]!;
    const { before, remaining } = propertyCaptureProgress(tile, unit);
    const weapons = weaponsForUnit(unit.kind, view);
    const targets = new Map<string, UnitMenuTarget & { weapons: UnitMenuTarget['weapons'][number][] }>();
    for (const choice of this.humanChoices) {
      if (choice.command.type !== 'attack' || !choice.target || !choice.damage) continue;
      const { targetId, weaponSlot = 0 } = choice.command;
      const target = observation.units.find((u) => u.id === targetId)!;
      let record = targets.get(targetId);
      if (!record) {
        record = { position: choice.target, label: `${armyName(target.owner)} · ${names.get(target.id) ?? unitNames[target.kind]} · HP ${target.hp}`, weapons: [] };
        targets.set(targetId, record);
      }
      const shot = {
        weapon: weaponNames[weapons[weaponSlot]!.kind],
        damage: choice.damage,
        counter: choice.counterDamage?.max ? choice.counterDamage : undefined,
        run: () => {
          void this.applyHuman(choice);
        },
      };
      const auto = forecastCombat(
        view,
        unit,
        view.units.find((candidate) => candidate.id === targetId)!,
      );
      if (weaponSlot === (this.weaponSlot ?? (auto.ok ? auto.value.attackWeapon : undefined))) record.weapons.unshift(shot);
      else record.weapons.push(shot);
    }
    const actions = new Map<FourArmyHumanAction, FourArmyHumanChoice>();
    for (const choice of this.humanChoices) {
      if (
        !['move', 'attack-primary', 'attack-secondary', 'produce', 'endTurn', 'wait', 'capture', 'embark', 'disembark', 'embarkCargo', 'deployCargo'].includes(choice.action) &&
        !actions.has(choice.action)
      )
        actions.set(choice.action, choice);
    }
    this.unitActionMenu.update({
      id: unit.id,
      name: names.get(unit.id) ?? unitNames[unit.kind],
      position: unit.position,
      wait: () => {
        void this.applyHuman(wait);
      },
      capture: capture
        ? {
            ...captureActionCopy(terrainNames[tile.kind], before, Math.max(0, remaining)),
            run: () => {
              void this.applyHuman(capture);
            },
          }
        : undefined,
      targets: [...targets.values()],
      cargo: [
        ...this.loadingOrders.map((order) => {
          const transport = view.units.find((candidate) => candidate.id === order.command.transportId)!;
          const name = names.get(transport.id) ?? unitNames[transport.kind];
          return {
            label: order.move ? text(`${name}へ移動して搭載`, `Move and load onto ${name}`) : text(`${name}に搭載`, `Load onto ${name}`),
            run: () => this.offerTransportLoading(order),
          };
        }),
        ...unitCargoActions(this.root),
        ...unitHudActions(this.root, '.cargo-entry-buttons [data-cargo-board-unload]:enabled'),
      ],
      other: [
        ...[...actions].map(([action, choice]) => ({
          label: action === 'dive' ? (unit.submerged ? text('浮上', 'Surface') : text('潜航', 'Submerge')) : this.actionName(action),
          run: () => {
            void this.selectHumanAction(choice);
          },
        })),
      ],
    });
  }
  private boardIntel(state: FourArmyState): BoardIntel {
    const viewer = this.view === 'all' ? (this.humanArmy ?? state.round.order[state.round.index]!) : this.view;
    const key = `${this.count}:${this.replay?.position ?? 'live'}:${this.view}:${viewer}`;
    if (this.observationCache?.key === key) return this.observationCache;
    const result = observeFourArmy(state, viewer);
    if (!result.ok) throw Error(result.error);
    const observation = result.value;
    const projection = fourArmyPlanningView(observation);
    if (this.view === 'all') projection.units = state.units.map((u) => ({ ...u, owner: u.owner === viewer ? 'red' : 'blue' }));
    const display = this.view === 'all' ? fourArmyDisplay(state, 'all') : observedFourArmyDisplay(observation);
    const visible = display.visible ?? new Set(state.board.terrain.flatMap((row, y) => row.map((_, x) => `${x},${y}`)));
    this.observationCache = { key, observation, projection, display, visible };
    return this.observationCache;
  }
  private roster(intel: BoardIntel, match: FourArmyMap): OrganizerSource {
    const o = intel.observation,
      army = o.viewer,
      units = o.units.filter((u) => u.owner === army);
    const version = fourArmyRuleVersion(o.rules);
    const current = () =>
      this.active &&
      this.phase === 'watch' &&
      this.observationCache === intel &&
      this.humanTurn &&
      this.humanArmy === army &&
      !this.busy &&
      !this.humanAction &&
      !this.deps.conflicted();
    return {
      match,
      army,
      round: o.round.round,
      count: this.count,
      units,
      funds: o.player.gold,
      version,
      full: units.length >= fourArmyUnitLimit(o.match, o.unitLimitPerArmy ?? 16, army, o.setupVersion),
      sites: () => productionSites(o.board.terrain, o.units, army, 'facility-v2', version, o.rules?.version === 2 && o.rules.tactics),
      visit: (unit) => {
        if (!current() || !unit.position) return;
        if (!unit.hasActed) return this.nextUnit(unit.id);
        this.clearHuman();
        closeContextSheet(this.query<HTMLElement>('#four-command-panel'));
        this.selected = { ...unit.position };
        this.paint();
        this.locate();
      },
      produce: ({ factory, kind }) => {
        if (!current()) return;
        const choice = fourArmyHumanChoices(o, factory).find((c) => c.command.type === 'produce' && c.command.kind === kind);
        if (choice) void this.applyHuman(choice);
      },
    };
  }
  private paintAssist(intel: BoardIntel, names: ReadonlyMap<string, string>, board: HTMLElement): void {
    const { viewer, alive, round, outcome } = intel.observation;
    if (this.running || this.busy || this.tacticalScene.active || this.view === 'all' || !alive.includes(viewer) || outcome.type !== 'ongoing') {
      this.assist.clear();
      return;
    }
    const en = getLocale() === 'en';
    const canAct = this.humanTurn && !this.deps.conflicted() && this.count < FOUR_ARMY_COMMAND_LIMIT;
    const observation = intel.inspection?.observation ?? intel.observation;
    const source = intel.inspection?.source ?? this.humanSource;
    const unit = source && observation.units.find((u) => u.owner === viewer && u.position?.x === source.x && u.position.y === source.y);
    const choices = intel.inspection?.choices ?? this.humanChoices;
    const loading = intel.inspection?.loading ?? this.loadingOrders;
    const moves = choices.flatMap((c) => (c.action === 'move' && c.target ? [c.target] : [])).concat(loading.map((order) => order.target));
    const auto = this.autoReport && this.humanTurn;
    if (auto) this.autoReport = false;
    const units =
      round.order[round.index] === viewer && round.phase === 'active'
        ? fourArmyReadyUnits(intel.observation)
        : intel.observation.units.filter((u) => u.owner === viewer && u.position);
    const select = (id?: string) => {
      if (this.observationCache !== intel || this.busy || this.running || this.concealed) return;
      if (canAct) return this.nextUnit(id);
      const current = units.findIndex((u) => u.id === intel.inspection?.id);
      const target = id ? units.find((u) => u.id === id) : units[(current + 1) % units.length];
      if (!target?.position) return;
      this.selected = { ...target.position };
      intel.inspection = inspectFourArmyMoves(intel.observation, this.selected);
      this.paint();
      this.locate();
    };
    const commit = (p: Position) => {
      if (this.observationCache !== intel || this.humanAction || !this.humanTurn || source !== this.humanSource) return;
      const at = (tile?: Position) => tile?.x === p.x && tile.y === p.y;
      const boarding = this.loadingOrders.find((order) => at(order.target));
      if (boarding) return this.offerTransportLoading(boarding);
      const choice = this.humanChoices.find((c) => c.action === 'move' && at(c.target));
      if (choice) void this.applyHuman(choice);
    };
    const automatic = this.automaticZoom;
    const report = (this.replay ? this.replayReports : this.reports).get(viewer, en);
    // An exact jump to the verified endpoint may skip every intervening command.
    const endpoint = report.partial && this.replay?.position === this.count ? this.reports.get(viewer, en) : undefined;
    this.assist.update({
      root: this.root,
      storage: this.deps.storage,
      board,
      viewport: this.query<HTMLElement>('.four-map-viewport')!,
      en,
      key: intel,
      selection: unit?.id,
      report: endpoint && !endpoint.partial ? endpoint : report,
      label: armyName(viewer),
      auto,
      locked: !!this.humanAction,
      readonly: !canAct,
      miniMap: this.assist.multiMiniMap(intel.observation, () => fourArmyThreats(intel.observation, intel.projection).attack, intel.projection),
      organizer: canAct && !this.humanAction && !this.production && this.map ? this.roster(intel, this.map) : undefined,
      commander: canAct && !this.humanAction && !this.daily && !this.research ? () => this.commander(viewer, units.length) : undefined,
      planning:
        canAct && !this.humanAction && this.map
          ? multiPlanning(
              this.map,
              intel.observation,
              this.daily || this.research
                ? undefined
                : this.allyRequests.planning(
                    intel.observation,
                    this.controllers,
                    () =>
                      this.active &&
                      this.phase === 'watch' &&
                      this.observationCache === intel &&
                      this.humanTurn &&
                      this.humanArmy === viewer &&
                      !this.busy &&
                      !this.humanAction &&
                      !this.deps.conflicted(),
                  ),
            )
          : undefined,
      zoom: {
        value: this.zoomIndex,
        restore: (index) => {
          this.automaticZoom = automatic;
          this.setZoom(index);
          this.paint();
        },
      },
      batchWait:
        canAct && !this.humanAction && !this.production
          ? (ids) => {
              if (this.observationCache !== intel || this.busy || !this.session || !this.humanTurn || this.humanArmy !== viewer || this.deps.conflicted()) return;
              const position = this.count;
              if (position + ids.length > FOUR_ARMY_COMMAND_LIMIT) {
                this.notice = text('命令数の上限を超えます。', 'Command limit exceeded.');
                this.paint();
                return;
              }
              const before = this.session.state,
                experience = this.experience;
              this.pause(undefined, false);
              this.reports.remember(before);
              const steps = this.session.submitWaits(viewer, ids);
              if (!steps) {
                this.notice = text('待機できません。盤面を確認してください。', 'Unable to wait. Check the board.');
                this.paint();
                return;
              }
              if (canUndoFourArmyCommand(before, steps[0]!.command, steps[steps.length - 1]!.after, this.controllers))
                this.undoHistory.pushSnapshot({ position, state: before, experience });
              else this.undoHistory.clear();
              steps.forEach((step, index) => this.captureCheckpoint(position + index + 1, step.after));
              this.notice = text(ids.length + '部隊が待機しました。', ids.length + ' units waited.');
              void this.finishHumanCommand(false);
            }
          : undefined,
      nav: {
        units: units.map((u) => ({ id: u.id, kind: u.kind, position: u.position!, label: `${names.get(u.id)} (${u.position!.x + 1}, ${u.position!.y + 1}) · HP ${u.hp}` })),
        select,
        next: () => select(),
      },
      preview:
        unit && !this.humanAction && moves.length
          ? {
              moves,
              inspect: (p) => multiForecast(observation, unit.id, p, en),
              commit: canAct ? commit : undefined,
            }
          : undefined,
    });
  }
  private paintHuman(state: FourArmyState, intel: BoardIntel, names: ReadonlyMap<string, string>): void {
    const panel = this.query<HTMLElement>('#four-human-panel');
    if (!panel || !this.session) return;
    panel.hidden = !this.humanArmy;
    const { key: observationKey, display, observation, projection } = intel;
    const viewer = observation.viewer;
    const source = this.humanSource;
    const unit = source && projection.units.find((u) => u.owner === 'red' && u.position?.x === source.x && u.position.y === source.y);
    const canAct = this.humanTurn && !this.busy && !this.deps.conflicted() && this.count < FOUR_ARMY_COMMAND_LIMIT;
    const inspected = !source && canAct ? projection.units.find((u) => u.owner === 'blue' && u.position?.x === this.selected.x && u.position.y === this.selected.y) : undefined;
    const union = this.showThreats && this.view !== 'all';
    const target = union ? (intel.inspection ? projection.units.find((u) => u.id === intel.inspection?.id) : unit) : undefined;
    const threatKey = union || inspected ? `${observationKey}:${union ? 'all' : inspected!.id}:${target?.id ?? ''}` : '';
    if (threatKey !== this.threatKey) {
      this.threatKey = threatKey;
      this.threat = threatKey ? fourArmyThreats(observation, projection, union ? undefined : inspected?.id, target?.kind, target?.submerged, target?.id) : undefined;
    }
    const cacheKey = canAct ? `${observationKey}:${source?.x},${source?.y}` : '';
    if (!cacheKey) {
      this.humanChoices = [];
      this.loadingOrders = [];
      this.choicesKey = '';
    } else if (cacheKey !== this.choicesKey) {
      // No selection means only the turn control is available; facilities have their own menu.
      this.humanChoices = fourArmyHumanChoices(observation, source ?? { x: -1, y: -1 });
      this.loadingOrders = unit ? fourArmyLoadingOrders(observation, unit.id, projection).filter((order) => !order.move || this.count + 2 <= FOUR_ARMY_COMMAND_LIMIT) : [];
      this.choicesKey = cacheKey;
    }
    const displayedUnit = display.units.find((u) => u.id === unit?.id) ?? display.units.find((u) => u.position?.x === this.selected.x && u.position.y === this.selected.y);
    this.query('.hud-selection-summary')!.textContent = displayedUnit ? `${armyName(displayedUnit.owner)} · ${names.get(displayedUnit.id)} · HP ${displayedUnit.hp}` : '';
    const brief = renderUnitBrief(projection, 'red', intel.visible, unit?.id, this.selected, this.weaponSlot, canAct, this.view === 'all', {
      heading: displayedUnit && `${armyName(displayedUnit.owner)} · ${names.get(displayedUnit.id)!}`,
      showCoordinates: false,
    })
      .replace('id="unit-brief"', 'id="four-unit-brief"')
      .replace('id="attack-weapon"', 'id="four-attack-weapon"');
    const briefRoot = this.query('#four-brief')!;
    briefRoot.className = displayedUnit?.owner ?? '';
    if (this.briefMarkup !== brief) {
      briefRoot.innerHTML = brief;
      this.briefMarkup = brief;
    }
    const end = this.query<HTMLButtonElement>('#four-hud-end')!;
    const productionButton = this.query<HTMLButtonElement>('#four-open-production')!;
    const endIndex = this.humanChoices.findIndex((choice) => choice.action === 'endTurn');
    end.hidden = !this.humanTurn || !!this.replay;
    end.disabled = !canAct || endIndex < 0;
    if (end.hidden) {
      delete end.dataset.humanAction;
      delete end.dataset.humanChoice;
    } else {
      end.dataset.humanAction = 'endTurn';
      end.dataset.humanChoice = String(endIndex);
    }
    productionButton.disabled = !canAct;
    const cargoHost = this.query<HTMLElement>('#four-cargo')!;
    const cargo =
      unit && this.humanArmy && observation.units.some((candidate) => candidate.id === unit.id && candidate.owner === this.humanArmy)
        ? renderSeaAirCargo(
            projection,
            unit,
            canAct,
            new Set(observation.units.filter((candidate) => candidate.owner === this.humanArmy).map((candidate) => candidate.id)),
            'four',
            true,
          )
        : '';
    if (this.cargoMarkup !== cargo) {
      const sheet = readCargoSheet(cargoHost);
      cargoHost.innerHTML = cargo;
      this.cargoMarkup = cargo;
      bindSeaAirCargo(this.root, sheet);
    }
    if (!this.humanArmy) {
      this.query('#four-ready-roster')!.replaceChildren();
      this.rosterMarkup = '';
      this.query('#four-mobile-host')!.innerHTML = '';
      return;
    }
    let roster = '';
    let html = `<p class="card-kicker">COMMAND</p><h2 tabindex="-1">${escapeHtml(armyName(this.humanArmy))} · ${text('あなた', 'You')}</h2>`;
    if (this.replay) html += `<p>${text('リプレイ中は命令できません。', 'Commands are disabled during replay.')}</p>`;
    else if (this.awaitingArrival(state, this.humanArmy)) {
      const reserve = fourArmyArrival(state.match);
      html += `<p>${reserve ? this.arrivalCopy(reserve) : text('参入予約の状況は対局情報に表示されます。', 'See match information for your scheduled arrival.')}</p>`;
    } else if (!state.alive.includes(this.humanArmy))
      html += `<p>${text('自軍は脱落しました。記録を保存するか、残りの対局を観戦できます。', 'Your army was eliminated. Save the record or watch the remaining match.')}</p>${state.outcome.type === 'ongoing' ? `<button id="four-human-watch">${text('残りを観戦', 'Watch the remaining match')}</button>` : ''}`;
    else if (state.outcome.type !== 'ongoing') html += `<p>${text('対局は終了しました。', 'The match has ended.')}</p>`;
    else if (state.paused) html += `<p>${text('100ラウンドの区切りです。CPU進行で次の手番を開始します。', 'Paused at a 100-round boundary. Run CPUs starts the next turn.')}</p>`;
    else if (!this.humanTurn) html += `<p>${text('敵CPUの手番です。停止中はCPU進行で続けられます。', 'Enemy CPU turn. Choose Run CPUs when paused.')}</p>`;
    else if (!canAct) html += `<p>${text('現在は命令できません。記録を書き出して保持してください。', 'Commands are unavailable. Export to keep the record.')}</p>`;
    else {
      html += `<p>${observation.player.gold.toLocaleString()} G · ${observation.units.filter((u) => u.owner === this.humanArmy).length}/${fourArmyUnitLimit(observation.match, observation.unitLimitPerArmy ?? 16, this.humanArmy, observation.setupVersion)}</p>`;
      html += `<p class="four-human-source">${unit ? escapeHtml(names.get(unit.id)!) : text('部隊を選択してください', 'Select a unit')}</p>`;
      if (observation.extensions)
        html += `<button id="four-recon" ${observation.extensions.recon.remaining > 0 ? '' : 'disabled'}>${text('広域偵察', 'Recon')} ${observation.extensions.recon.remaining}/2</button>`;
      if (projection.tactics)
        html += `<p>${text('陸戦統合戦術', 'Land tactics')} · ${weatherAt(projection) === 'rain' ? text('雨：視界−1', 'Rain: vision −1') : text('晴れ', 'Clear')} · ${text('同時射撃・ZOC', 'Simultaneous fire, ZOC')}${unit?.ambush !== undefined ? ' · ' + text('待伏せ準備中', 'Ambush prepared') : ''}</p>`;

      if (unit?.deploymentStep === true) html += `<p>${text('降車・上陸後の追加移動：隣接1マス', 'One adjacent step is available after deployment.')}</p>`;
      const actions = this.humanChoices.map((choice, i) => {
        if (['move', 'attack-primary', 'attack-secondary', 'produce', 'endTurn', 'disembark', 'deployCargo'].includes(choice.action)) return '';
        if (this.humanChoices.findIndex((c) => c.action === choice.action) !== i) return '';
        return `<button class="capture" data-human-choice="${i}" data-human-action="${choice.action}">${escapeHtml(this.actionName(choice.action))}</button>`;
      });
      html += renderUnitActionCluster(actions);
      if (source) html += `<button id="four-human-cancel" class="save-action">${text('選択解除', 'Clear selection')} <kbd>Esc</kbd></button>`;
      const attack = this.humanAction ? undefined : this.attackChoice(projection);
      const preview = this.humanAction
        ? this.actionName(this.humanAction) + ' · ' + text('枠で示した対象を選択', 'Choose an outlined target')
        : attack
          ? this.choiceName(attack)
          : text('部隊→移動先・敵を選択して操作', 'Select a unit, then a destination or enemy');
      html += `<p id="four-human-preview" class="four-hint" role="status">${escapeHtml(preview)}</p>`;
      const attacks = this.humanChoices.filter((c) => c.command.type === 'attack' && (this.weaponSlot === undefined || c.command.weaponSlot === this.weaponSlot));
      const targets = [...new Set(attacks.map((c) => (c.command.type === 'attack' ? c.command.targetId : '')))];
      if (targets.length)
        html += `<section class="forecast-card"><p class="card-kicker">${text('戦闘予測（確認だけでは攻撃しません）', 'Forecasts (inspect without attacking)')}</p>${targets
          .map((id) => {
            const choices = attacks.filter((c) => c.command.type === 'attack' && c.command.targetId === id);
            const predicted = unit
              ? forecastCombat(
                  projection,
                  unit,
                  projection.units.find((u) => u.id === id)!,
                  this.weaponSlot,
                )
              : undefined;
            const choice = choices.find((c) => c.command.type === 'attack' && predicted?.ok && c.command.weaponSlot === predicted.value.attackWeapon) ?? choices[0]!;
            const target = observation.units.find((u) => u.id === id)!;
            return `<button class="save-action four-forecast" data-forecast-target="${escapeHtml(id)}">${escapeHtml(armyName(target.owner) + ' ' + names.get(id)!)} · HP ${target.hp} · ${escapeHtml(this.choiceName(choice))}</button>`;
          })
          .join('')}</section>`;
    }
    if (observation.rules) {
      const ownView: GameState = isExpandedBattle(observation.match)
        ? {
            ...projection,
            units: observation.units.map((unit) => ({ ...unit, owner: unit.owner === viewer ? 'red' : 'blue' })),
            board: {
              ...projection.board,
              terrain: projection.board.terrain.map((row, y) =>
                row.map((t, x) => ({
                  ...t,
                  owner: observation.board.terrain[y]![x]!.owner === undefined ? undefined : observation.board.terrain[y]![x]!.owner === viewer ? 'red' : 'blue',
                })),
              ),
            },
          }
        : projection;
      roster += renderLogisticsRoster(ownView, 'red', canAct, unit?.id, 'four-', names);
    }
    const unacted = canAct ? fourArmyReadyUnits(observation) : [];
    if (canAct)
      roster += `<section class="unit-queue-card"><div><p class="card-kicker">UNIT STATUS</p><h2>${text('未行動部隊', 'Ready units')} <strong>${unacted.length}</strong></h2></div><ol>${unacted.map((u) => `<li><button class="unit-queue-item" data-four-unit="${escapeHtml(u.id)}"><span class="${u.owner}" aria-hidden="true">${u.owner.slice(-1)}</span>${escapeHtml(names.get(u.id)!)}<em>${u.hp}</em></button></li>`).join('')}</ol><button id="four-next-unit" class="save-action" ${unacted.length ? '' : 'disabled'}>${text('次の未行動部隊', 'Next ready unit')} <kbd>N</kbd></button></section>`;
    if (canAct)
      html += `<section class="turn-setting"><label><input type="checkbox" id="four-confirm-end" ${this.confirmEndTurn ? 'checked' : ''}>${text('未行動部隊がいる時にターン終了を確認する', 'Confirm end turn when ready units remain')}</label></section>`;
    if (this.humanMarkup !== html) {
      panel.innerHTML = html;
      this.humanMarkup = html;
    }
    const readyRoster = this.query<HTMLElement>('#four-ready-roster')!;
    if (this.rosterMarkup !== roster) {
      readyRoster.innerHTML = roster;
      this.rosterMarkup = roster;
    }
    if (observation.rules)
      bindLogisticsRoster(
        readyRoster,
        () => this.paint(),
        (command) => {
          if ((command.type === 'logistics' || command.type === 'repairReserve') && this.humanArmy)
            void this.applyHuman({ action: command.type, command: { ...command, actor: this.humanArmy } });
        },
        (id) => {
          const own = observation.units.find((u) => u.id === id && u.owner === this.humanArmy);
          const deployed = own?.position ? own : observation.units.find((u) => u.id === own?.embarkedIn && u.owner === this.humanArmy);
          if (deployed?.position) {
            this.clearHuman();
            this.selected = { ...deployed.position };
            this.humanSource = { ...deployed.position };
            this.paint();
            this.locate();
          }
        },
        'four-',
      );
    const showMobile = !this.replay && state.alive.includes(this.humanArmy) && state.outcome.type === 'ongoing';
    const mobile = showMobile
      ? renderMatchActionBar([
          { id: 'four-mobile-next', label: text('未行動', 'Ready'), icon: '▶', enabled: unacted.length > 0, count: unacted.length },
          { command: 'wait', label: text('行動終了', 'Wait'), icon: '✓', enabled: canAct && this.humanChoices.some((choice) => choice.action === 'wait') },
          { command: 'capture', label: text('占領', 'Capture'), icon: '⚑', enabled: canAct && this.humanChoices.some((choice) => choice.action === 'capture') },
          { id: 'four-mobile-production', label: text('生産', 'Build'), icon: '＋', enabled: canAct },
          { id: 'four-mobile-panel', label: text('作戦情報', 'Info'), icon: '☰' },
          canAct
            ? { command: 'endTurn', label: text('ターン終了', 'End turn'), icon: '→', primary: true, enabled: this.humanChoices.some((choice) => choice.action === 'endTurn') }
            : {
                id: 'four-mobile-toggle',
                label: this.running || this.busy ? text('一時停止', 'Pause') : text('CPU進行', 'Run CPUs'),
                primary: true,
                enabled: !this.deps.conflicted() && this.count < FOUR_ARMY_COMMAND_LIMIT,
              },
        ])
      : '';
    const mobileRoot = this.query('#four-mobile-host')!;
    if (this.mobileMarkup !== mobile) {
      mobileRoot.innerHTML = mobile;
      this.mobileMarkup = mobile;
    }
  }
  private openProduction(position?: Position): void {
    if (!this.humanTurn || !this.session || !this.humanArmy || this.busy || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.deps.conflicted()) return;
    const o = observeFourArmy(this.session.state, this.humanArmy);
    if (!o.ok) return;
    const candidates = fourArmyProductionFacilities(o.value);
    const target = position ? candidates.find((p) => p.x === position.x && p.y === position.y) : candidates[0];
    if (!target) {
      if (!position) {
        this.notice = text('生産可能な空き施設がありません。', 'No idle production facility is available.');
        this.paint();
      }
      return;
    }
    this.clearHuman();
    this.selected = { ...target };
    this.production = { ...target };
    this.paint();
    const buttons = fourArmyProductionOptions(o.value, target)
      .map(({ kind, cost, reason }) => {
        const why =
          reason === 'limit'
            ? text('部隊数が上限です', 'Unit limit reached')
            : reason === 'funds'
              ? text(`資金不足（あと ${cost - o.value.player.gold}G）`, `Need ${cost - o.value.player.gold} more gold`)
              : reason
                ? text('この施設では生産できません', 'Unavailable at this facility')
                : text('生産可能', 'Available');
        return `<button class="production-option" data-production-kind="${kind}" ${reason ? 'disabled' : ''}><span>${escapeHtml(unitNames[kind])}</span><strong>${cost.toLocaleString()} G</strong><small>${text('移動', 'Move')} ${unitStats[kind].movement} · ${text('射程', 'Range')} ${unitStats[kind].range.join('–')}</small><small>${escapeHtml(why)}</small></button>`;
      })
      .join('');
    const facilities = `<label>${text('生産先', 'Production facility')}<select id="four-production-facility">${candidates.map((p) => `<option value="${p.x},${p.y}" ${p.x === target.x && p.y === target.y ? 'selected' : ''}>${escapeHtml(terrainNames[o.value.board.terrain[p.y]![p.x]!.kind])} (${p.x + 1}, ${p.y + 1})</option>`).join('')}</select></label><p>${text('空き施設', 'Idle facilities')} ${candidates.length} · ${text('生産後は次の空き施設へ進みます', 'Continues at the next idle facility')}</p>`;
    const cap = (army: FourArmyId) => fourArmyUnitLimit(o.value.match, o.value.unitLimitPerArmy ?? 16, army, o.value.setupVersion);
    const limit = cap(this.humanArmy);
    const armyLimits = this.displayedArmies.some((army) => cap(army) !== limit)
      ? `<p>${text('軍別上限', 'Army limits')} ${this.displayedArmies.map((army) => `${escapeHtml(armyName(army))} ${cap(army)}`).join(' · ')}</p>`
      : '';
    const used = o.value.units.filter((unit) => unit.owner === this.humanArmy).length;
    const summary = `<p>${o.value.player.gold.toLocaleString()} G · ${text('部隊数（搭載込み）', 'Units including cargo')} <strong data-unit-count="${used}" data-unit-limit="${limit}">${used} / ${limit}</strong></p>${armyLimits}`;
    this.query('#four-production-host')!.innerHTML =
      `<dialog id="four-production-dialog" class="four-production-dialog" aria-modal="true" aria-labelledby="four-production-title"><h2 id="four-production-title">${text('生産メニュー', 'Production')}</h2>${renderProductionCard(facilities, summary, buttons)}<button id="four-production-close">${text('閉じる', 'Close')} <kbd>Esc</kbd></button></dialog>`;
    const dialog = this.query<HTMLDialogElement>('#four-production-dialog')!;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.closeProduction();
    });
    this.query<HTMLElement>('#four-production-close')?.focus();
  }
  private closeProduction(focus = true): void {
    const position = this.production;
    this.production = undefined;
    this.query<HTMLDialogElement>('#four-production-dialog')?.close?.();
    this.query('#four-production-host')?.replaceChildren();
    if (focus && position) {
      this.selected = position;
      this.paint();
      this.focusTile();
    }
  }
  private selectOwnedUnitTile(unitId: string): void {
    const unit = this.session?.state.units.find((candidate) => candidate.id === unitId && candidate.owner === this.humanArmy);
    if (!unit?.position) return;
    this.selected = { ...unit.position };
    this.humanSource = { ...unit.position };
  }

  private async applyTransportLoading(order: FourArmyLoadingOrder): Promise<void> {
    if (this.assist.isPlanning) return;
    if (!this.session || !this.humanTurn || this.busy || this.deps.conflicted() || this.count + (order.move ? 2 : 1) > FOUR_ARMY_COMMAND_LIMIT) return;
    const before = this.session.state;
    const experience = this.experience;
    const position = this.count;
    const source = this.humanSource;
    this.pause(undefined, false);
    this.reports.remember(before);
    const applied = this.session.submitTransportLoading(order);
    if (!applied) {
      this.humanSource = source;
      if (source) this.selected = { ...source };
      this.notice = text('搭載できません。盤面を確認してください。', 'Unable to load. Check the board.');
      this.paint();
      this.focusTile();
      return;
    }
    if (applied.steps.every((step) => canUndoFourArmyCommand(step.before, step.command, step.after, this.controllers)))
      this.undoHistory.pushSnapshot({ position, state: before, experience });
    else this.undoHistory.clear();
    applied.steps.forEach((step, index) => this.captureCheckpoint(position + index + 1, step.after));
    if (applied.loaded) {
      this.selectOwnedUnitTile(order.command.transportId);
      closeContextSheet(this.query<HTMLElement>('#four-command-panel'));
      this.notice = cargoResultMessage(order.command, before.units, this.session.state.units);
    } else {
      this.selectOwnedUnitTile(order.move!.unitId);
      this.notice = text('敵部隊との接触で移動が中断され、搭載できませんでした。', 'Enemy contact interrupted the move. The unit did not board.');
    }
    await this.finishHumanCommand(true);
  }
  private commander(army: FourArmyId, ready: number): void {
    const session = this.session;
    if (!session || !this.humanTurn || !this.map) return;
    let expected = this.count;
    openCommander<FourArmyCommand>(
      {
        match: this.map,
        army,
        ready,
        current: () =>
          this.active &&
          this.phase === 'watch' &&
          this.session === session &&
          this.count === expected &&
          this.humanTurn &&
          this.humanArmy === army &&
          !this.busy &&
          !this.deps.conflicted() &&
          expected < FOUR_ARMY_COMMAND_LIMIT,
        targets: this.assist.plans.targets(this.map, army),
        observe: () => {
          const o = observeFourArmy(session.state, army);
          return o.ok ? multiPlanning(this.map!, o.value).snapshot() : undefined;
        },
        advance: (line, members, mission) => {
          const o = observeFourArmy(session.state, army);
          if (!o.ok) return;
          const move = missionOrder(multiPlanning(this.map!, o.value).snapshot(), line, members, mission);
          return move ? { ...move, actor: army } : undefined;
        },
        groups: this.assist.organizer.matches.get(this.map)?.get(army)?.groups.list,
        plan: (policy, members) => session.planDelegated(policy, members),
        cancel: () => session.pause(),
        apply: async (command) => {
          await this.commitHumanOrder(command, undefined, true);
          return this.count === ++expected;
        },
      },
      getLocale() === 'en',
      armyName(army),
      this.root,
    );
  }
  private async applyHuman(choice: FourArmyHumanChoice, cargoForm?: HTMLFormElement, mobile = false): Promise<void> {
    const session = this.session;
    if (!choice || !session || this.assist.isPlanning || !this.humanTurn || this.busy || this.count >= FOUR_ARMY_COMMAND_LIMIT || this.deps.conflicted()) return;
    const command = choice.command;
    if (command.type === 'endTurn' && this.confirmEndTurn) {
      const { observation } = this.boardIntel(session.state);
      const ready = fourArmyReadyUnits(observation).length;
      if (ready) {
        const opportunities = opportunityText(multiOpportunities(observation), getLocale() === 'en');
        if (mobile) {
          const generation = this.generation;
          const position = this.count;
          confirmMobileEndTurn(
            this.root,
            ready,
            () => {
              if (!this.active || this.phase !== 'watch' || this.session !== session || this.generation !== generation || this.count !== position) return;
              if (!this.humanTurn || this.humanArmy !== command.actor || this.busy || this.assist.isPlanning || this.deps.conflicted()) return;
              void this.commitHumanOrder(command);
            },
            opportunities,
          );
          return;
        }
        const message = text(`未行動部隊が${ready}部隊残っています。`, `Ready units remaining: ${ready}`);
        if (!window.confirm([message, opportunities, text('ターンを終了しますか？', 'End your turn?')].filter(Boolean).join('\n'))) return;
      }
    }
    if (command.type === 'fortify' && !window.confirm(text('500Gで陣地を設営し、この部隊の行動を終了しますか？', 'Spend 500 gold to fortify and finish this unit’s action?')))
      return;
    await this.commitHumanOrder(command, cargoForm);
  }
  private async commitHumanOrder(command: FourArmyCommand, cargoForm?: HTMLFormElement, delegated = false): Promise<void> {
    if (!this.session) return;
    const weaponSlot = this.weaponSlot;
    const selectedSource = this.humanSource;
    const before = this.session.state,
      beforeExperience = this.experience,
      position = this.count;
    this.pause(undefined, false);
    this.reports.remember(before);
    if (!this.session.submit(command)) {
      this.notice = text('この命令は実行できません。盤面を確認してください。', 'This command could not be applied. Check the board.');
      if (cargoForm) {
        this.humanSource = selectedSource;
        showCargoError(cargoForm, this.notice);
      }
      this.paint();
      return;
    }
    if (command.type === 'produce' && this.map) this.assist.organizer.produced(this.map, command.actor, before.round.round, this.count, command.factory, command.kind);
    if (canUndoFourArmyCommand(before, command, this.session.state, this.controllers)) this.undoHistory.pushSnapshot({ position, state: before, experience: beforeExperience });
    else this.undoHistory.clear();
    if (!delegated && (command.type === 'move' || command.type === 'logistics')) {
      const moved = this.session.state.units.find((u) => u.id === command.unitId);
      if (moved?.position) {
        this.selected = { ...moved.position };
        this.humanSource = { ...moved.position };
        this.weaponSlot = weaponSlot;
        if (command.type === 'move' && !moved.hasActed) this.unitActionMenu.open(moved.id);
      }
    }
    if (command.type === 'repairReserve' || cargoForm) this.humanSource = selectedSource;
    this.captureCheckpoint();
    if (command.type === 'endTurn') this.prepareHandoff();
    this.notice =
      command.type === 'move'
        ? text('移動しました。未知の敵への接触時は途中で停止します。', 'Moved. Contact with an unseen enemy can stop movement early.')
        : text('命令を実行しました。', 'Command applied.');
    if (command.type === 'capture') {
      const capturer = before.units.find((u) => u.id === command.unitId);
      if (capturer?.position) {
        const { x, y } = capturer.position;
        const captured = this.session.state.board.terrain[y]![x]!;
        this.notice = captureResultCopy(terrainNames[captured.kind], captured.owner === command.actor, captured.capturePoints ?? 20);
      }
    }
    const transport = command.type === 'embark' || command.type === 'disembark' || command.type === 'embarkCargo' || command.type === 'deployCargo';
    if (transport && !delegated) {
      if (cargoForm) finishSeaAirCargo(cargoForm);
      closeContextSheet(this.query<HTMLElement>('#four-command-panel'));
      this.selectOwnedUnitTile(command.transportId);
      this.notice = cargoResultMessage(command, before.units, this.session.state.units);
    }
    await this.finishHumanCommand(transport && !delegated);
  }
  private async finishHumanCommand(focus: boolean): Promise<void> {
    this.paint();
    if (focus) this.focusTile();
    if (this.tacticalScene.active) {
      const generation = this.generation;
      while (this.tacticalScene.active) {
        await this.tacticalScene.finished();
        if (generation !== this.generation || !this.active || this.phase !== 'watch') return;
      }
      this.paint();
    }
    const state = this.session?.state;
    if (!state) return;
    if (fourArmyHumanArmies(this.controllers).length > 0 && !fourArmyHumanArmies(this.controllers).some((a) => state.alive.includes(a))) {
      this.notice = text('自軍が脱落しました。残りの対局を観戦できます。', 'Your army was eliminated. You can watch the remaining match.');
      this.paint();
      return;
    }
    if (!state.paused && state.outcome.type === 'ongoing' && !this.rawHumanTurn) await this.play();
  }
  private mayCancelReservation(state: FourArmyState, actor: FourArmyId): boolean {
    return (
      !this.replay &&
      state.outcome.type === 'ongoing' &&
      this.controllers[actor] === 'human' &&
      waitingFourArmyReservations(state).includes(actor) &&
      (this.concealed || this.humanArmy === actor)
    );
  }

  private paintMobilization(state: FourArmyState): void {
    const host = this.query('.four-reservation-status');
    if (!host || !state.mobilization || state.match?.version !== 4) return;
    const progress = state.mobilization;
    const match = state.match;
    const battlefield = isAuthoredFourSource(match.sourceMapId) ? authoredBattlefield(match.sourceMapId, match.layoutVersion) : undefined;
    const rows = match.reservations!.map(({ army, round }) => {
      const arrived = progress.arrived[army];
      const zone = state.setup!.startZones[army];
      const site = battlefield?.regions[match.siteArmies!.indexOf(army)];
      const status = progress.cancelled.includes(army)
        ? text('予約取消', 'Arrival cancelled')
        : arrived !== undefined
          ? text(`第${arrived}ラウンドに参入`, `Arrived in round ${arrived}`)
          : state.outcome.type !== 'ongoing'
            ? text('終局までに参入せず', 'Match ended before arrival')
            : state.round.round >= round
              ? text('予約区域が空くまで保留', 'Waiting for the starting area to clear')
              : text(`第${round}ラウンド以降`, `From round ${round}`);
      return `<li>${armyName(army)}${site ? ' · ' + escapeHtml(text(...site)) : ''} · (${zone.x + 1}, ${zone.y + 1}) ${zone.width} × ${zone.height} · ${status}
        ${this.mayCancelReservation(state, army) ? `<button data-cancel-reservation="${army}">${text(`${armyName(army)}の予約を取り消す`, `Cancel ${armyName(army)} arrival`)}</button>` : ''}</li>`;
    });
    const surrender = [
      ...progress.surrender.map((army) => `<li>${armyName(army)} · ${text('降伏を予約済み', 'Surrender scheduled')}</li>`),
      ...state.eliminations.flatMap(({ army, round, reason }) =>
        reason === 'surrender' ? [`<li>${armyName(army)} · ${text(`第${round}ラウンドの境界で降伏`, `Surrendered before round ${round}`)}</li>`] : [],
      ),
    ];
    const canSurrender = this.humanTurn && this.humanArmy && !progress.surrender.includes(this.humanArmy);
    const entries = rows.concat(surrender);
    const markup = `${entries.length ? `<ul>${entries.join('')}</ul>` : ''}${canSurrender ? `<button id="four-surrender">${text('降伏を予約', 'Schedule surrender')}</button>` : ''}`;
    if (host.innerHTML !== markup) host.innerHTML = markup;
  }

  private submitMobilization(command: Extract<FourArmyCommand, { type: 'cancelReservation' | 'surrender' }>): void {
    if (this.assist.isPlanning) return;
    const state = this.session?.state;
    if (!state?.mobilization || !this.session || this.replay || this.deps.conflicted() || this.count >= FOUR_ARMY_COMMAND_LIMIT) return;
    const cancel = command.type === 'cancelReservation';
    if (cancel ? !this.mayCancelReservation(state, command.actor) : !this.humanTurn || this.humanArmy !== command.actor || state.mobilization.surrender.includes(command.actor))
      return;
    this.pause(undefined, false, true);
    const message = cancel
      ? text(
          `${armyName(command.actor)}の担当者は参入予約を取り消しますか？ この対局中に再予約できません。`,
          `If you control ${armyName(command.actor)}, cancel its arrival? It cannot be reserved again in this match.`,
        )
      : text(
          '次のラウンド境界で自軍は降伏します。味方が残っていればチーム戦は続きます。予約しますか？',
          'Surrender at the next round boundary? The match continues if any allies remain.',
        );
    if (window.confirm(message) && this.session.submit(command)) {
      this.notice = cancel
        ? text('参入予約を取り消しました。', 'Arrival cancelled.')
        : text('降伏を予約しました。ターン終了で進めてください。', 'Surrender scheduled. End your turn to continue.');
      this.captureCheckpoint();
      this.ensureAutosave(true);
    }
    this.paint();
  }

  private renderConcealed(): void {
    this.root.setAttribute('aria-labelledby', 'four-heading');
    this.assist.clear();
    this.clearFeedback();
    this.clearHuman();
    this.boardInput.update(null);
    this.boardView.update(null, [], 'four-army');
    const actor = this.session?.state.round.order[this.session.state.round.index];
    if (!this.concealedRendered) {
      this.root.innerHTML = `<header class="four-header"><h1 id="four-heading" tabindex="-1">${this.heading}</h1>${this.deps.onTitle ? `<button id="four-title">${text('タイトルへ', 'Title')}</button>` : ''}<button id="four-close">${text('対局を閉じる', 'Close match')}</button></header><section class="four-handoff"><h2 id="four-handoff-title" tabindex="-1"></h2><p>${text('端末を交代してください。盤面は次の操作開始まで表示しません。', 'Pass the device. The board stays hidden until the next player starts.')}</p><button id="four-handoff-start" class="four-primary">${text('操作を開始', 'Start turn')}</button><button id="four-toggle" class="four-primary"></button><button id="four-menu" ${this.daily ? 'disabled' : ''}>${text('開始条件・保存', 'Setup and saves')}</button><div class="four-reservation-status"></div></section>`;
      this.concealedRendered = true;
      this.query<HTMLElement>('#four-handoff-title')?.focus();
    }
    this.query('#four-handoff-title')!.textContent = this.session?.state.paused
      ? text('100ラウンドの区切りです', 'Paused at a 100-round boundary')
      : this.rawHumanTurn && actor
        ? text(`${armyName(actor)}の番です`, `${armyName(actor)}'s turn`)
        : text('CPUの手番です', 'CPU turn');
    this.query<HTMLButtonElement>('#four-handoff-start')!.hidden = !this.rawHumanTurn;
    const play = this.query<HTMLButtonElement>('#four-toggle')!;
    play.hidden = this.rawHumanTurn;
    play.textContent = this.running || this.busy ? text('一時停止', 'Pause') : text('CPUを続ける', 'Continue CPUs');
    play.setAttribute('aria-pressed', String(this.running || this.busy));
    play.disabled = this.deps.conflicted();
    this.query<HTMLButtonElement>('#four-handoff-start')!.disabled = this.deps.conflicted();
    this.applyMusic();
    if (this.session) this.paintMobilization(this.session.state);
    this.ensureAutosave();
  }
  private selection(display: FourArmyDisplay, names: ReadonlyMap<string, string>): void {
    const p = this.selected,
      tile = display.board.terrain[p.y]![p.x]!,
      u = display.units.find((u) => u.position?.x === p.x && u.position.y === p.y),
      seen = !display.visible || display.visible.has(`${p.x},${p.y}`);
    let info = `${terrainNames[tile.kind]}${tile.owner ? ' · ' + armyName(tile.owner) : ''}`;
    if (!seen) info += ' · ' + text('未索敵', 'Unseen');
    if (u) {
      info += ` · ${armyName(u.owner)} ${names.get(u.id)!} · HP ${u.hp}`;
      if (this.view === 'all' || u.owner === this.view)
        info += ` · ${text('燃料', 'Fuel')} ${u.fuel ?? '—'} · ${text('弾薬', 'Ammo')} ${u.ammo ?? '—'}${u.supplyStock !== undefined ? ' · ' + text('物資', 'Stock') + ' ' + u.supplyStock : ''}`;
      else info += ' · ' + text('兵站情報非公開', 'Logistics hidden');
    }
    this.query('#four-selection')!.textContent = info;
  }
}
