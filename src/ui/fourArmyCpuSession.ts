import type { AllyRequest } from '../ai/allyRequest';
import type { ArmyPolicy } from '../game/armyPolicy';
import type { CpuDecision } from './cpuDecision';
import type { CombatSummary } from '../game/combatSummary';
import { fourArmyParticipants } from '../game/smallBattle';
import { normalizeFourArmyControllers, type FourArmyControllers } from '../game/fourArmyControl';
import { type FourArmyId } from '../game/fourArmyFoundation';
import {
  alternateProduction,
  defaultFourArmyCpuSettings,
  isFourArmyCpuSettings,
  isObservedFourArmyCommand,
  rejectedFourArmyCpuOrder,
  type FourArmyCpuSettings,
} from '../ai/fourArmyCpu';
import { applyFourArmyCommandWithCombat, isFourArmyState, observeFourArmy, type FourArmyCommand, type FourArmyState } from '../game/fourArmyEngine';
import { samePosition } from '../game/terrain';
import { FourArmyCpuPlanner } from './fourArmyCpuPlanner';
import { withLoadingCompanion } from '../game/transportOrders';
import { fourArmyLoadingCompanions, fourArmyLoadingOrders, type FourArmyLoadingOrder } from './fourArmyTransport';
import { FOUR_ARMY_CPU_VERSION, isFourArmyCpuCompatible, isFourArmyCpuVersion, type FourArmyCpuVersion } from '../ai/fourArmyCpuVersion';

interface CommittedHumanStep {
  before: FourArmyState;
  command: FourArmyCommand;
  after: FourArmyState;
  combat?: CombatSummary<FourArmyId>;
}

/** Authoritative UI-thread owner. One step applies at most one current, legal command. */
export class FourArmyCpuSession {
  private current: FourArmyState;
  readonly controllers: FourArmyControllers;
  private settings: FourArmyCpuSettings;
  private history: FourArmyCommand[] = [];
  private revision = 0;
  private running = false;
  private stopped = false;
  private readonly planner: FourArmyCpuPlanner;
  explain = false;
  requests?: (actor: FourArmyId) => AllyRequest[];
  onCommit?: (before: FourArmyState, command: FourArmyCommand, after: FourArmyState, combat?: CombatSummary<FourArmyId>, decision?: CpuDecision) => void;
  constructor(
    state: FourArmyState,
    createWorker: () => Worker,
    settings: FourArmyCpuSettings = defaultFourArmyCpuSettings(),
    readonly cpuVersion: FourArmyCpuVersion = FOUR_ARMY_CPU_VERSION,
    readonly humanArmy?: FourArmyId | FourArmyControllers,
  ) {
    if (!isFourArmyState(state) || !isFourArmyCpuSettings(settings) || !isFourArmyCpuVersion(cpuVersion)) throw Error('Invalid four-army CPU session');
    const controls = normalizeFourArmyControllers(humanArmy);
    if (!isFourArmyCpuCompatible(cpuVersion, state.match?.version)) throw Error('Incompatible match CPU version');
    if (Object.entries(controls).some(([a, c]) => c === 'human' && !fourArmyParticipants(state).includes(a as FourArmyId))) throw Error('Inactive human army');
    this.controllers = Object.freeze(controls);
    this.current = structuredClone(state);
    this.settings = structuredClone(settings);
    this.planner = new FourArmyCpuPlanner(createWorker);
  }
  get state(): FourArmyState {
    return structuredClone(this.current);
  }
  /** Applied delta since construction/replacement; callers preserve any archived prefix separately. */
  get commands(): FourArmyCommand[] {
    return structuredClone(this.history);
  }
  get commandCount(): number {
    return this.history.length;
  }
  get paused(): boolean {
    return !this.running;
  }
  pause(): void {
    this.running = false;
    this.revision++;
    this.planner.cancel();
  }
  stop(): void {
    this.pause();
    this.stopped = true;
    this.onCommit = undefined;
    this.requests = undefined;
  }
  resume(): void {
    if (this.stopped) throw Error('Four-army CPU session stopped');
    if (this.current.paused) {
      const before = this.current;
      const command: FourArmyCommand = { actor: this.current.round.order[this.current.round.index]!, type: 'resume' };
      const next = applyFourArmyCommandWithCombat(this.current, command);
      if (!next.ok) throw Error(next.error);
      this.current = next.value;
      this.history.push(command);
      if (this.onCommit) this.onCommit(structuredClone(before), structuredClone(command), structuredClone(this.current), next.combat ? structuredClone(next.combat) : undefined);
      this.revision++;
    }
    this.running = this.current.outcome.type === 'ongoing';
  }
  configure(settings: FourArmyCpuSettings): void {
    if (this.stopped || !isFourArmyCpuSettings(settings)) throw Error('Invalid four-army CPU settings');
    this.revision++;
    this.planner.cancel();
    this.settings = structuredClone(settings);
  }
  replaceState(state: FourArmyState): void {
    if (this.stopped || !isFourArmyState(state)) throw Error('Invalid four-army replacement state');
    this.pause();
    this.current = structuredClone(state);
    this.history = [];
  }
  /** Delegation only proposes a human order. The screen commits it via submit
   * after the player and session are checked a second time. */
  async planDelegated(policy: ArmyPolicy, members?: ReadonlySet<string>): Promise<FourArmyCommand | undefined> {
    const state = this.current;
    const actor = state.round.order[state.round.index]!;
    if (this.stopped || this.running || state.paused || state.outcome.type !== 'ongoing' || this.controllers[actor] !== 'human') return;
    const revision = ++this.revision;
    const scoped = members
      ? {
          ...state,
          players: { ...state.players, [actor]: { ...state.players[actor], gold: 0 } },
          units: state.units.map((u) => (u.owner === actor && !members.has(u.id) ? { ...u, hasActed: true } : u)),
        }
      : state;
    const command = await this.planner.plan(scoped, { policy, difficulty: 'normal' }, this.cpuVersion);
    if (revision === this.revision && this.current === state && command?.actor === actor) return command;
  }
  /** Human commands share the authoritative history; private failures never try another command. */
  submit(command: FourArmyCommand): boolean {
    if (this.stopped || this.controllers[command.actor] !== 'human' || this.current.outcome.type !== 'ongoing') return false;
    if (command.type !== 'cancelReservation' && command.type !== 'surrender') {
      if (this.current.paused) return false;
      const observed = observeFourArmy(this.current, command.actor);
      if (!observed.ok || !isObservedFourArmyCommand(observed.value, command)) return false;
    }
    this.pause();
    const before = this.current;
    const next = applyFourArmyCommandWithCombat(this.current, command);
    if (!next.ok) return false;
    this.commitHumanStep({ before, command, after: next.value, combat: next.combat });
    return true;
  }
  private commitHumanStep({ before, command, after, combat }: CommittedHumanStep): void {
    this.current = after;
    this.history.push(structuredClone(command));
    this.onCommit?.(structuredClone(before), structuredClone(command), structuredClone(after), combat ? structuredClone(combat) : undefined);
  }
  /** Validate the entire set before publishing any of the ordinary wait commands. */
  submitWaits(actor: FourArmyId, ids: readonly string[]): CommittedHumanStep[] | undefined {
    if (this.stopped || this.current.paused || this.controllers[actor] !== 'human' || !ids.length) return;
    const observed = observeFourArmy(this.current, actor);
    if (!observed.ok) return;
    const steps: CommittedHumanStep[] = [];
    let before = this.current;
    for (const unitId of ids) {
      const command: FourArmyCommand = { actor, type: 'wait', unitId };
      if (!isObservedFourArmyCommand(observed.value, command)) return;
      const next = applyFourArmyCommandWithCombat(before, command);
      if (!next.ok) return;
      steps.push({ before, command, after: next.value });
      before = next.value;
    }
    this.pause();
    for (const step of steps) this.commitHumanStep(step);
    return steps;
  }
  /** Publish a confirmed loading plan as ordinary record entries. A hidden contact can stop its move. */
  submitTransportLoading(order: FourArmyLoadingOrder): { steps: CommittedHumanStep[]; loaded: boolean } | undefined {
    const { actor, transportId } = order.command;
    if (this.stopped || this.current.paused || this.controllers[actor] !== 'human') return;
    const passengerId = order.command.type === 'embark' ? order.command.unitId : order.command.unitIds[0];
    if (!passengerId) return;
    const observed = observeFourArmy(this.current, actor);
    if (!observed.ok) return;
    const plan = fourArmyLoadingOrders(observed.value, passengerId).find((candidate) => candidate.command.transportId === transportId);
    if (!plan || !!plan.move !== !!order.move || (plan.move && order.move && !samePosition(plan.move.destination, order.move.destination))) return;

    if (plan.command.type !== order.command.type) return;
    const requested = order.command.type === 'embarkCargo' ? order.command.unitIds : [];
    const companion = requested[1];
    if (requested.length > 2 || (companion !== undefined && !fourArmyLoadingCompanions(observed.value, plan).some((unit) => unit.id === companion))) return;
    const command = withLoadingCompanion(plan.command, companion ?? '');

    const steps: CommittedHumanStep[] = [];
    let before = this.current;
    let loaded = false;
    if (plan.move) {
      const moved = applyFourArmyCommandWithCombat(before, plan.move);
      if (!moved.ok) return;
      steps.push({ before, command: plan.move, after: moved.value, combat: moved.combat });
      before = moved.value;
    }
    const passenger = before.units.find((unit) => unit.id === passengerId);
    if (!plan.move || (passenger?.position && samePosition(passenger.position, plan.move.destination))) {
      const boarded = applyFourArmyCommandWithCombat(before, command);
      if (!boarded.ok) return;
      steps.push({ before, command, after: boarded.value });
      loaded = true;
    }

    this.pause();
    for (const step of steps) this.commitHumanStep(step);
    return { steps, loaded };
  }
  async step(): Promise<FourArmyCommand | undefined> {
    if (!this.running || this.stopped || this.current.paused || this.current.outcome.type !== 'ongoing') return undefined;
    const revision = ++this.revision;
    const actor = this.current.round.order[this.current.round.index]!;
    if (this.controllers[actor] === 'human') return undefined;
    try {
      let decision: CpuDecision | undefined;
      const explain = this.explain && !Object.values(this.controllers).includes('human');
      const planned = await this.planner.plan(
        this.current,
        this.settings[actor],
        this.cpuVersion,
        explain
          ? (selected) => {
              decision = selected;
            }
          : undefined,
        this.requests?.(actor),
      );
      let command = planned;
      if (!command || this.stopped || !this.running || revision !== this.revision) return undefined;
      const view =
        command.type === 'produce' &&
        (this.cpuVersion === 'four-army-cpu-v27' || this.cpuVersion === 'four-army-cpu-v28' || this.cpuVersion === 'four-army-cpu-v29' || this.cpuVersion === 'four-army-cpu-v30')
          ? observeFourArmy(this.current, actor)
          : undefined;
      const alternate = view?.ok ? alternateProduction(view.value, command, this.cpuVersion) : undefined;
      let next = applyFourArmyCommandWithCombat(this.current, command);
      if (!next.ok && next.error === 'Production facility is occupied' && alternate) {
        command = alternate;
        next = applyFourArmyCommandWithCombat(this.current, command);
      }
      if (!next.ok) {
        const fallback = rejectedFourArmyCpuOrder(command);
        next = applyFourArmyCommandWithCombat(this.current, fallback);
        command = fallback;
      }
      if (!next.ok) throw Error(next.error);
      const before = this.current;
      this.current = next.value;
      this.history.push(structuredClone(command));
      // A rejected production order may have been replaced. Never attribute its trace to a different action.
      if (this.onCommit)
        this.onCommit(
          structuredClone(before),
          structuredClone(command),
          structuredClone(this.current),
          next.combat ? structuredClone(next.combat) : undefined,
          this.explain && command === planned ? decision : undefined,
        );
      this.revision++;
      if (this.current.paused || this.current.outcome.type !== 'ongoing') this.pause();
      return structuredClone(command);
    } catch (error) {
      if (revision !== this.revision || this.stopped || !this.running) return undefined;
      this.pause();
      throw error;
    }
  }
}
