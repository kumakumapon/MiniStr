import type { CombatSummary } from '../game/combatSummary';
import type { FourArmyId } from '../game/fourArmyFoundation';
import type { FourArmyCheckpoint } from '../game/fourArmyArchive';
import { replayFourArmyCommands, applyFourArmyCommandWithCombat, createFourArmyState, type FourArmyState, type FourArmyMap, type FourArmyCommand } from '../game/fourArmyEngine';
import type { multiReports } from './turnReportMulti';

/** Verified command history only. Yielding seeks remain cancellable, with bounded checkpoint memory. */
export class FourArmyReplay {
  private revision = 0;
  private checkpoints = new Map<number, FourArmyState>();
  private current: FourArmyState;
  private verified: readonly FourArmyCheckpoint[];
  static readonly CACHE_LIMIT = 8;
  position = 0;
  lastCombat?: CombatSummary<FourArmyId>;
  constructor(
    map: FourArmyMap,
    readonly commands: readonly FourArmyCommand[],
    verified: readonly FourArmyCheckpoint[] = [],
  ) {
    this.commands = structuredClone(commands);
    const made = createFourArmyState(map);
    if (!made.ok) throw Error(made.error);
    this.current = made.value;
    this.verified = verified.map((p) => ({ position: p.position, state: structuredClone(p.state) }));
    this.checkpoints.set(0, this.current);
  }
  get state(): FourArmyState {
    return structuredClone(this.current);
  }
  get cachedStates(): number {
    return this.checkpoints.size + this.verified.length;
  }
  cancel(): void {
    this.revision++;
    this.lastCombat = undefined;
  }
  async seek(position: number, reports?: ReturnType<typeof multiReports>): Promise<FourArmyState | undefined> {
    this.cancel();
    const revision = this.revision;
    if (!Number.isInteger(position) || position < 0 || position > this.commands.length) throw Error('Invalid replay position');
    const verified = this.verified.filter((p) => p.position <= position).at(-1);
    const cached = Math.max(...[...this.checkpoints.keys()].filter((i) => i <= position));
    const singleStep = position === this.position + 1;
    // Nearby forward skips can continue from the committed cursor. Do not
    // skip the history needed to rebuild reports on a multi-command jump.
    const checkpoint = Math.max(cached, verified?.position ?? 0);
    const fromCursor = singleStep || (this.position <= position && this.position >= checkpoint && (!reports || this.position <= position - 64));
    const base = fromCursor ? this.position : checkpoint;
    let state = fromCursor ? this.current : base === verified?.position ? verified.state : this.checkpoints.get(base)!;
    // Observe only the tail already traversed by a jump. Never replay extra
    // commands to reconstruct reports or read history past the requested cursor.
    const start = Math.max(base, position - 64);
    if (reports && start === base) reports.reset(state, base !== 0);
    let combat: CombatSummary<FourArmyId> | undefined;
    const replay = singleStep ? undefined : replayFourArmyCommands(state, this.commands.slice(base, position));
    let sliceStart = performance.now();
    for (let i = base; i < position; i++) {
      if (revision !== this.revision) return;
      const step = replay?.next();
      if (step?.done) throw Error(step.value.ok ? 'Incomplete command history' : step.value.error);
      const next = step ? { ok: true as const, value: step.value, combat: undefined } : applyFourArmyCommandWithCombat(state, this.commands[i]);
      if (!next.ok) throw Error(next.error);
      if (reports && i + 1 === start) reports.reset(next.value, true);
      if (reports && i >= start) reports.advance(state, next.value);
      state = next.value;
      combat = next.combat;
      if ((i + 1) % 64 === 0) {
        this.checkpoints.delete(i + 1);
        this.checkpoints.set(i + 1, state);
        while (this.checkpoints.size > FourArmyReplay.CACHE_LIMIT + 1) {
          const oldest = [...this.checkpoints.keys()].find((n) => n !== 0)!;
          this.checkpoints.delete(oldest);
        }
      }
      // Yield early for cancellation, then by time budget. A separate timer
      // every eight cheap commands is costly on browsers with a timer floor.
      if (i - base === 7 || performance.now() - sliceStart >= 10) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        sliceStart = performance.now();
      }
    }
    if (revision !== this.revision) return;
    this.lastCombat = combat;
    this.current = state;
    this.position = position;
    return this.state;
  }
}
