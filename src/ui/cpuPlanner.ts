import type { CpuDecision } from './cpuDecision';
import { decodeCpuResponse } from './cpuResponse';
import type { CpuDifficulty } from '../ai';
import type { ArmyPolicy } from '../game/armyPolicy';
import type { GameCommand } from '../game/session';
import type { GameState, PlayerId } from '../game/types';

export interface CpuPlan {
  state: GameState;
  difficulty: CpuDifficulty;
  side: PlayerId;
  policy: ArmyPolicy;
}
/** The worker holds only one current match. Cancel terminates computation and drops its state. */
export class CpuPlanner {
  private worker?: Worker;
  private pending?: { resolve: (command: GameCommand | undefined) => void; reject: (error: Error) => void };
  constructor(private createWorker: () => Worker) {}
  cancel(): void {
    if (this.worker) this.worker.onmessage = this.worker.onerror = null;
    this.worker?.terminate();
    this.worker = undefined;
    this.pending?.resolve(undefined);
    this.pending = undefined;
  }
  plan(input: CpuPlan, onDecision?: (decision: CpuDecision) => void): Promise<GameCommand | undefined> {
    if (this.pending) this.cancel();
    if (!this.worker) {
      try {
        this.worker = this.createWorker();
      } catch {
        // Use the same cancellable request path for the lazy fallback.
      }
    }
    const worker = this.worker;
    const request = onDecision ? { ...input, explain: true as const } : input;
    return new Promise((resolve, reject) => {
      const pending = { resolve, reject };
      this.pending = pending;
      const failed = (message: string) => {
        if (this.pending !== pending) return;
        if (worker) {
          worker.onmessage = worker.onerror = null;
          worker.terminate();
        }
        this.worker = undefined;
        this.pending = undefined;
        reject(Error(message));
      };
      const accept = async (data: unknown) => {
        if (this.pending !== pending) return;
        if (worker) worker.onmessage = worker.onerror = null;
        const envelope = onDecision && data && typeof data === 'object' && 'command' in data && 'trace' in data ? data : undefined;
        let command: GameCommand;
        try {
          command = decodeCpuResponse(envelope ? envelope.command : data, input.state);
        } catch {
          return failed('Invalid CPU worker response');
        }
        if (envelope) {
          // A diagnostic chunk failure must never invalidate an otherwise legal command.
          const detail = await import('./cpuDecision').catch(() => undefined);
          if (this.pending !== pending) return;
          const decision = detail?.readCpuDecision(envelope.trace, command, input.state.units, envelope.command);
          if (decision) onDecision?.(decision);
        }
        this.pending = undefined;
        resolve(command);
      };
      if (!worker) {
        void import('./cpuFallback')
          .then(({ runCpuPlan }) => {
            if (this.pending === pending) return accept(runCpuPlan(request));
          })
          .catch(() => failed('CPU fallback failed'));
        return;
      }
      worker.onmessage = (event) => {
        void accept(event.data);
      };
      worker.onerror = () => failed('CPU worker failed');
      try {
        worker.postMessage(request);
      } catch {
        failed('CPU request failed');
      }
    });
  }
}
