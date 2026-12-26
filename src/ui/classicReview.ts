import { unitCost } from '../game/units';
import { LiveCommentary, liveHint } from './liveCommentary';
import { recordClassicVictory, type RecordChange } from '../game/battlefieldRecords';
import { classicPostMatch } from '../game/postMatchClassic';
import { REPLAY_SCHEMA_VERSION, type ReplayDifficulty, type ReplaySummary } from '../game/replay';
import type { GameCommand } from '../game/session';
import type { GameState, PlayerId, Position } from '../game/types';
import { bindPostMatch, renderPostMatch } from './postMatchView';
import { createReplayRuntime, type ReplayRuntime } from './replayRuntime';
import { classicReports } from './turnReportClassic';

/** Both reports observe the same validated prefix, including rewinds after undo. */
export class ClassicReview {
  readonly reports = classicReports();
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
  show(host: HTMLElement, state: GameState, name: (army: PlayerId) => string, en: boolean, play: (index: number, end: number, position?: Position) => void) {
    if (!this.stats) return;
    const result = this.receipt?.final === state ? this.receipt.result : undefined;
    const note =
      result && !result.ok
        ? en
          ? 'Could not save this battlefield record.'
          : '戦域別攻略記録を保存できませんでした。'
        : result?.ok && result.value.changed
          ? en
            ? 'Battlefield record updated.'
            : '戦域別攻略記録を更新しました。'
          : '';
    host.innerHTML = (note ? `<small role="status">${note}</small>` : '') + renderPostMatch(this.stats.snapshot(), name, en);
    bindPostMatch(host, play);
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
