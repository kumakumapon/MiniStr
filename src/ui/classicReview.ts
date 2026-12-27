import { unitCost } from '../game/units';
import { classicFinish, RematchComparison } from './rematchComparison';
import { LiveCommentary, liveHint } from './liveCommentary';
import { recordClassicVictory, type RecordChange } from '../game/battlefieldRecords';
import { classicPostMatch } from '../game/postMatchClassic';
import { REPLAY_SCHEMA_VERSION, type ReplayDifficulty, type ReplaySummary } from '../game/replay';
import type { GameCommand } from '../game/session';
import type { GameState, PlayerId, Position } from '../game/types';
import { bindPostMatch, bindResultCard, renderPostMatch } from './postMatchView';
import { createReplayRuntime, type ReplayRuntime } from './replayRuntime';
import { classicReports } from './turnReportClassic';
import { battlefieldReceipt } from './medals';

/** Both reports observe the same validated prefix, including rewinds after undo. */
export class ClassicReview {
  readonly reports = classicReports();
  readonly comparison = new RematchComparison<PlayerId>('classic');
  readonly finish = classicFinish;
  rematchNote(opening: object, en: boolean) {
    if (!this.comparison.active) return;
    return this.comparison.matches(opening)
      ? en
        ? 'Rematch · Compare both results at the end.'
        : '同条件で再戦します。終局時に前回の結果と比較できます。'
      : en
        ? 'Opening conditions changed. Results will not be compared.'
        : '開始条件を変更したため、前回との比較は行いません。';
  }
  private stats?: ReturnType<typeof classicPostMatch>;
  private receipt?: { final: GameState; result: RecordChange };
  private match?: GameState;
  live?: LiveCommentary<PlayerId>;

  spectator(initial: GameState, state: GameState, count: number) {
    if (initial !== this.match || !this.live) {
      this.match = initial;
      this.live = new LiveCommentary<PlayerId>(['red', 'blue'], (kind) => unitCost(kind, initial.ruleVersion));
      this.live.start(state, state.turn, count > 0);
    }
    return this.live;
  }
  renderSpectator(host: HTMLElement, initial: GameState, state: GameState, count: number, whole: boolean, name: (army: PlayerId) => string, en: boolean, speed: number) {
    const live = this.spectator(initial, state, count);
    if (!whole) {
      live.resetPace();
      const hint = document.createElement('small');
      hint.className = 'live-hint';
      hint.textContent = liveHint(en);
      host.replaceChildren(hint);
      return;
    }
    live.render(host, name, en, speed);
  }
  readonly observer = {
    reset: (state: GameState, partial: boolean) => {
      this.reports.reset(state, partial);
      if (this.stats) this.stats.reset(state);
      else this.stats = classicPostMatch(state);
    },
    advance: (before: GameState, after: GameState, command: GameCommand) => {
      this.reports.advance(before, after);
      this.stats?.advance(before, after, command);
    },
  };
  record(...args: Parameters<typeof recordClassicVictory>) {
    this.receipt = { final: args[1].final, result: recordClassicVictory(...args) };
  }
  show(host: HTMLElement, state: GameState, name: (army: PlayerId) => string, en: boolean, play: (index: number, end: number, position?: Position) => void, title: string) {
    if (!this.stats) return;
    const result = this.receipt?.final === state ? this.receipt.result : undefined;
    const note = battlefieldReceipt(result, en);
    const stats = this.stats.snapshot();
    host.innerHTML = (note ? `<small role="status">${note}</small>` : '') + renderPostMatch(stats, name, en);
    bindPostMatch(host, play);
    bindResultCard(host, stats, { title, name, en, round: state.turn, winners: state.winner ? [state.winner] : [] });
  }
  /** Ephemeral playback only. A research result must never become an exportable replay. */
  clip(
    previous: ReplayRuntime | undefined,
    start: number,
    end: number,
    initialState: GameState,
    commands: GameCommand[],
    finalState: GameState,
    mapId: string,
    difficulty: ReplayDifficulty,
    summary?: ReplaySummary,
  ): ReplayRuntime | undefined {
    const runtime = previous
      ? { ...previous }
      : summary &&
        createReplayRuntime({
          schemaVersion: REPLAY_SCHEMA_VERSION,
          createdAt: new Date().toISOString(),
          mapId,
          difficulty,
          initialState,
          commands,
          finalState,
          summary,
        });
    if (!runtime || start >= end || end > runtime.file.commands.length) return;
    const state = runtime.timeline.seek(start);
    if (!state.ok) return;
    return { ...runtime, index: start, state: state.value, speed: 1, playing: true, viewpoint: 'all', highlight: { end, previous } };
  }
}
