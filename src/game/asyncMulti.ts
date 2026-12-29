import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../ai/fourArmyCpu';
import { prunePlans, validPlans, type ArmyPlanRecord } from './planRecord';
import type { ExpandedBattle } from './smallBattle';
import { createExpandedBattleMap } from './expandedBattleMap';
import { replayFourArmyCommands, observeFourArmy, applyFourArmyCommand, createFourArmyState, isFourArmyCommand, type FourArmyCommand, type FourArmyState } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { parseBoundedJson } from './jsonBoundary';
import { isCampaignAttemptId } from './session';

export const relayKey = 'ministr.relay.v1';
export const relayKeys = [relayKey, relayKey + '.2', relayKey + '.3'];
export const relayBytes = 2_000_000;
export const relayCommands = 16_384;
export const relayEndings = ['short', 'extended', 'unlimited'] as const;
export type RelayEnding = (typeof relayEndings)[number];
export const relayFields = ['skirmish', 'outpost', 'canyon', 'marsh', 'strait', 'river', 'frontier', 'wide', 'four-homelands', 'wide-homelands', 'encirclement'] as const;
export type RelayField = (typeof relayFields)[number];
// Frozen exchange layouts, indexed by army count. Zero denotes an unsupported roster.
const layouts: Record<RelayField, readonly [ExpandedBattle['layoutVersion'] | 0, ExpandedBattle['layoutVersion']]> = {
  skirmish: [3, 2],
  outpost: [3, 2],
  canyon: [30, 31],
  marsh: [30, 31],
  strait: [21, 32],
  river: [5, 5],
  frontier: [21, 32],
  wide: [0, 21],
  'four-homelands': [0, 33],
  'wide-homelands': [0, 20],
  encirclement: [0, 7],
};
export const relayMapsFor = (count: 3 | 4) => relayFields.filter((f) => layouts[f][count - 3]);
interface Packet {
  format: 'ministr-relay-1';
  id: string;
  count: 3 | 4;
  teams: boolean;
  commands: FourArmyCommand[];
  field?: Exclude<RelayField, 'skirmish'>;
  cpu?: number | FourArmyId[];
  // Omitted for all short matches so exchanges with the original clients remain valid.
  ending?: Exclude<RelayEnding, 'short'>;
}
export interface Relay {
  packet: Packet;
  side: FourArmyId;
  state: FourArmyState;
  sealed: number;
  plans?: ArmyPlanRecord[];
}
export function active(s: FourArmyState) {
  return s.outcome.type === 'ongoing' ? s.round.order[s.round.index] : undefined;
}
export function relayCpus(count: number, cpu: Packet['cpu'] = 0) {
  return Array.isArray(cpu) ? cpu : FOUR_ARMY_IDS.slice(count - cpu, count);
}
export function createRelay(
  id: string,
  count: 3 | 4,
  teams: boolean,
  side: FourArmyId,
  field: RelayField = 'skirmish',
  cpu: number | FourArmyId[] = 0,
  ending: RelayEnding = 'short',
): Relay | undefined {
  if (count !== 3 && count !== 4) return;
  if (!relayEndings.includes(ending) || !relayMapsFor(count).includes(field)) return;
  const participants = FOUR_ARMY_IDS.slice(0, count);
  if (Array.isArray(cpu)) {
    if (!cpu.length || cpu.length > count - 2 || cpu.some((a, i) => !participants.includes(a) || (i > 0 && participants.indexOf(a) <= participants.indexOf(cpu[i - 1]!)))) return;
  } else if (!Number.isInteger(cpu) || cpu < 0 || cpu > count - 2) return;
  const computers = relayCpus(count, cpu);
  // Two surviving CPU armies could otherwise continue indefinitely without a human turn.
  if (computers.includes(side) || (ending === 'unlimited' && computers.length > 1)) return;
  if (!isCampaignAttemptId(id) || typeof teams !== 'boolean' || !participants.includes(side)) return;
  const map = createExpandedBattleMap({
    sourceMapId: field,
    ...(field === 'wide' || field === 'encirclement' ? { variant: 'open' as const } : {}),
    ...(teams && !['skirmish', 'outpost', 'strait'].includes(field) ? { allianceRules: 1 as const } : {}),
    participants,
    order: participants,
    seed: 7919,
    ending,
    rules: { version: 2, tactics: true },
    setupVersion: field === 'skirmish' ? 5 : 2,
    layoutVersion: layouts[field][count - 3] as ExpandedBattle['layoutVersion'],
    ...(teams ? { teams: { army1: 'army1', army2: 'army2', army3: count === 3 ? 'army2' : 'army1', army4: 'army2' } } : {}),
  });
  if (!map.ok) return;
  const start = createFourArmyState(map.value);
  if (start.ok)
    return advance({
      packet: {
        format: 'ministr-relay-1',
        id,
        count,
        teams,
        ...(ending !== 'short' ? { ending } : {}),
        ...(field !== 'skirmish' ? { field } : {}),
        ...(cpu ? { cpu } : {}),
        commands: [],
      },
      side,
      state: start.value,
      sealed: 0,
    });
}
export const relaySave = ({ packet, side, plans }: Relay) => JSON.stringify({ packet, side, ...(plans?.length ? { plans } : {}) });
export const relayFile = ({ packet, sealed }: Relay) => (sealed && sealed === packet.commands.length ? JSON.stringify(packet) : undefined);
function step(state: FourArmyState, c: FourArmyCommand) {
  if (!isFourArmyCommand(c) || c.actor !== active(state) || c.type === 'cancelReservation' || c.type === 'resume') return;
  const r = applyFourArmyCommand(state, c);
  return r.ok ? continueRelay(r.value) : undefined;
}
function continueRelay(state: FourArmyState) {
  // The engine pauses spectators every 100 rounds. Relay players resume at
  // this deterministic boundary, never by accepting an external resume order.
  if (!state.paused) return state;
  const actor = active(state);
  if (!actor) return;
  const resumed = applyFourArmyCommand(state, { type: 'resume', actor });
  if (resumed.ok) return resumed.value;
}
function computer(packet: Packet, state: FourArmyState) {
  const actor = active(state);
  return actor && relayCpus(packet.count, packet.cpu).includes(actor) ? actor : undefined;
}
function cpuOrder(state: FourArmyState, actor: FourArmyId) {
  const view = observeFourArmy(state, actor);
  if (!view.ok) return;
  return chooseFourArmyCpuCommand(view.value, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v27');
}
function cpuStep(state: FourArmyState, actor: FourArmyId) {
  let order = cpuOrder(state, actor);
  if (!order) return;
  let after = step(state, order);
  if (!after) {
    order = rejectedFourArmyCpuOrder(order);
    after = step(state, order);
  }
  if (after) return { order, after };
}
export function playRelay(m: Relay, c: FourArmyCommand): Relay | undefined {
  if (c.actor !== m.side) return;
  const state = step(m.state, c);
  if (!state) return;
  return advance({ ...m, state }, c);
}
function advance(m: Relay, c?: FourArmyCommand): Relay | undefined {
  let state = m.state;
  const commands = [...m.packet.commands];
  if (c) commands.push(c);
  while (commands.length <= relayCommands) {
    const actor = computer(m.packet, state);
    if (!actor) break;
    if (commands.length === relayCommands) return;
    const cpu = cpuStep(state, actor);
    if (!cpu) return;
    commands.push(cpu.order);
    state = cpu.after;
  }
  const sealed = !c || commands.length > m.packet.commands.length + 1 || active(state) !== m.side || c.type === 'endTurn' ? commands.length : m.sealed;
  const next = { ...m, ...(m.plans ? { plans: prunePlans(m.plans, state) } : {}), state, packet: { ...m.packet, commands }, sealed };
  if (commands.length <= relayCommands - (sealed === commands.length ? 0 : 1) && new TextEncoder().encode(relaySave(next)).length < relayBytes - 128) return next;
}
function* rebuild(packet: Packet, side: FourArmyId, previous?: Relay): Generator<void, Relay | undefined> {
  if (
    !packet ||
    packet.format !== 'ministr-relay-1' ||
    Object.keys(packet).length !== 5 + Number(packet.field !== undefined) + Number(packet.cpu !== undefined) + Number(packet.ending !== undefined) ||
    (packet.ending !== undefined && packet.ending !== 'extended' && packet.ending !== 'unlimited') ||
    (packet.field !== undefined && (packet.field as RelayField) === 'skirmish') ||
    (packet.cpu !== undefined && !packet.cpu) ||
    !Array.isArray(packet.commands) ||
    packet.commands.length > relayCommands
  )
    return;
  const { commands, id, count, teams } = packet;
  const old = previous?.packet;
  if (
    old &&
    (id !== old.id ||
      packet.field !== old.field ||
      packet.ending !== old.ending ||
      JSON.stringify(packet.cpu) !== JSON.stringify(old.cpu) ||
      count !== old.count ||
      teams !== old.teams ||
      old.commands.length >= commands.length ||
      previous.sealed !== old.commands.length ||
      JSON.stringify(commands.slice(0, old.commands.length)) !== JSON.stringify(old.commands))
  )
    return;
  // Only a validated local match may supply the checkpoint. The entire sealed
  // prefix and all setup fields were compared above. Disk restores replay from zero.
  const start = previous ?? createRelay(id, count, teams, side, packet.field, packet.cpu, packet.ending);
  if (!start) return;
  let { state, sealed } = start;
  if (!previous && JSON.stringify(commands.slice(0, sealed)) !== JSON.stringify(start.packet.commands)) return;
  // One validated replay stream covers human and CPU commands alike. Only
  // restart it when a spectator pause needs an implicit resume.
  let replay: ReturnType<typeof replayFourArmyCommands> | undefined;
  for (let i = sealed; i < commands.length; i++) {
    if (i > 0 && (i % 32 === 0 || packet.cpu)) yield;
    const c = commands[i]!;
    if (old && i >= old.commands.length && active(state) === side) return;
    if (c?.type === 'cancelReservation' || c?.type === 'resume') return;
    const actor = packet.cpu && computer(packet, state);
    if (actor) {
      const expected = cpuOrder(state, actor);
      if (!expected) return;
      const recorded = JSON.stringify(c);
      // A fallback is legal only when the CPU's original choice was rejected.
      if (JSON.stringify(expected) !== recorded && (JSON.stringify(rejectedFourArmyCpuOrder(expected)) !== recorded || step(state, expected))) return;
    }
    replay ??= replayFourArmyCommands(state, commands.slice(i));
    const result = replay.next();
    if (result.done) return;
    const next = continueRelay(result.value);
    if (result.value.paused) replay = undefined;
    if (!next) return;
    if (active(next) !== active(state) || c.type === 'endTurn') sealed = i + 1;
    state = next;
  }
  if (computer(packet, state)) return;
  if (previous ? sealed !== commands.length || (active(state) !== side && active(state) && state.alive.includes(side)) : sealed !== commands.length && active(state) !== side)
    return;
  return { packet, state, sealed, side, ...(previous?.plans ? { plans: prunePlans(previous.plans, state) } : {}) };
}
function* relaySteps(raw: string, previous?: Relay): Generator<void, Relay | undefined> {
  const r = parseBoundedJson(raw, relayBytes);
  if (!r.ok || !r.value || typeof r.value !== 'object') return;
  if (previous) return yield* rebuild(r.value as Packet, previous.side, previous);
  const data = r.value as Pick<Relay, 'packet' | 'side' | 'plans'>;
  if (Object.keys(data).length !== (data.plans === undefined ? 2 : 3)) return;
  const restored = yield* rebuild(data.packet, data.side);
  if (!restored || data.plans === undefined) return restored;
  if (validPlans(data.plans, restored.state, [data.side])) return { ...restored, plans: data.plans };
}

export function readRelay(raw: string, previous?: Relay): Relay | undefined {
  const steps = relaySteps(raw, previous);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// Backup preview runs on the main thread. Use the same replay and checks as
// a slot restore, but allow input and cancellation between batches.
export async function readBackupRelay(raw: string, current: () => boolean): Promise<Relay | undefined> {
  const steps = relaySteps(raw);
  let until = performance.now() + 16;
  while (current()) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() >= until) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      until = performance.now() + 16;
    }
  }
}
