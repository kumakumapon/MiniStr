import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../ai/fourArmyCpu';
import { prunePlans, validPlans, type ArmyPlanRecord } from './planRecord';
import { createExpandedBattleMap } from './expandedBattleMap';
import { observeFourArmy, applyFourArmyCommand, createFourArmyState, isFourArmyCommand, type FourArmyCommand, type FourArmyState } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { parseBoundedJson } from './jsonBoundary';
import { isCampaignAttemptId } from './session';

export const relayKey = 'ministr.relay.v1';
export const relayKeys = [relayKey, relayKey + '.2', relayKey + '.3'];
export const relayBytes = 1_000_000;
interface Packet {
  format: 'ministr-relay-1';
  id: string;
  count: 3 | 4;
  teams: boolean;
  commands: FourArmyCommand[];
  field?: 'outpost';
  cpu?: number;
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
export function createRelay(id: string, count: 3 | 4, teams: boolean, side: FourArmyId, field: 'skirmish' | 'outpost' = 'skirmish', cpu = 0): Relay | undefined {
  if (count !== 3 && count !== 4) return;
  if ((field !== 'skirmish' && field !== 'outpost') || !Number.isInteger(cpu) || cpu < 0 || cpu > count - 2 || !FOUR_ARMY_IDS.slice(0, count - cpu).includes(side)) return;
  const participants = FOUR_ARMY_IDS.slice(0, count);
  if (!isCampaignAttemptId(id) || typeof teams !== 'boolean' || !participants.includes(side)) return;
  const map = createExpandedBattleMap({
    sourceMapId: field,
    participants,
    order: participants,
    seed: 7919,
    ending: 'short',
    rules: { version: 2, tactics: true },
    setupVersion: field === 'skirmish' ? 5 : 2,
    layoutVersion: count === 3 ? 3 : 2,
    ...(teams ? { teams: { army1: 'army1', army2: 'army2', army3: count === 3 ? 'army2' : 'army1', army4: 'army2' } } : {}),
  });
  if (!map.ok) return;
  const start = createFourArmyState(map.value);
  if (start.ok)
    return {
      packet: { format: 'ministr-relay-1', id, count, teams, ...(field === 'outpost' ? { field } : {}), ...(cpu ? { cpu } : {}), commands: [] },
      side,
      state: start.value,
      sealed: 0,
    };
}
export const relaySave = ({ packet, side, plans }: Relay) => JSON.stringify({ packet, side, ...(plans?.length ? { plans } : {}) });
export const relayFile = ({ packet, sealed }: Relay) => (sealed && sealed === packet.commands.length ? JSON.stringify(packet) : undefined);
function step(state: FourArmyState, c: FourArmyCommand) {
  if (!isFourArmyCommand(c) || c.actor !== active(state) || c.type === 'cancelReservation' || c.type === 'resume') return;
  const r = applyFourArmyCommand(state, c);
  return r.ok ? r.value : undefined;
}
function computer(packet: Packet, state: FourArmyState) {
  const actor = active(state);
  return actor && FOUR_ARMY_IDS.indexOf(actor) >= packet.count - (packet.cpu ?? 0) ? actor : undefined;
}
function cpuStep(state: FourArmyState, actor: FourArmyId) {
  const view = observeFourArmy(state, actor);
  if (!view.ok) return;
  let order = chooseFourArmyCpuCommand(view.value, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v27');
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
  let state = step(m.state, c);
  if (!state) return;
  const commands = [...m.packet.commands, c];
  while (commands.length <= 4096) {
    const actor = computer(m.packet, state);
    if (!actor) break;
    const cpu = cpuStep(state, actor);
    if (!cpu) return;
    commands.push(cpu.order);
    state = cpu.after;
  }
  const sealed = commands.length > m.packet.commands.length + 1 || active(state) !== m.side || c.type === 'endTurn' ? commands.length : m.sealed;
  const next = { ...m, ...(m.plans ? { plans: prunePlans(m.plans, state) } : {}), state, packet: { ...m.packet, commands }, sealed };
  if (commands.length <= 4096 - (sealed === commands.length ? 0 : 1) && new TextEncoder().encode(relaySave(next)).length < relayBytes - 128) return next;
}
function rebuild(packet: Packet, side: FourArmyId, previous?: Relay) {
  if (
    !packet ||
    packet.format !== 'ministr-relay-1' ||
    Object.keys(packet).length !== 5 + Number(packet.field !== undefined) + Number(packet.cpu !== undefined) ||
    (packet.field !== undefined && packet.field !== 'outpost') ||
    (packet.cpu !== undefined && !packet.cpu) ||
    !Array.isArray(packet.commands) ||
    packet.commands.length > 4096
  )
    return;
  const { commands, id, count, teams } = packet;
  const old = previous?.packet;
  if (
    old &&
    (id !== old.id ||
      packet.field !== old.field ||
      packet.cpu !== old.cpu ||
      count !== old.count ||
      teams !== old.teams ||
      old.commands.length >= commands.length ||
      previous.sealed !== old.commands.length ||
      JSON.stringify(commands.slice(0, old.commands.length)) !== JSON.stringify(old.commands))
  )
    return;
  const start = createRelay(id, count, teams, side, packet.field, packet.cpu);
  if (!start) return;
  let { state, sealed } = start;
  for (const [i, c] of commands.entries()) {
    if (old && i >= old.commands.length && active(state) === side) return;
    const actor = computer(packet, state);
    const cpu = actor ? cpuStep(state, actor) : undefined;
    if (actor && (!cpu || JSON.stringify(cpu.order) !== JSON.stringify(c))) return;
    const next = cpu?.after ?? step(state, c);
    if (!next) return;
    if (active(next) !== active(state) || c.type === 'endTurn') sealed = i + 1;
    state = next;
  }
  if (computer(packet, state)) return;
  if (previous ? sealed !== commands.length || (active(state) !== side && active(state) && state.alive.includes(side)) : sealed !== commands.length && active(state) !== side)
    return;
  return { packet, state, sealed, side, ...(previous?.plans ? { plans: prunePlans(previous.plans, state) } : {}) };
}
export function readRelay(raw: string, previous?: Relay): Relay | undefined {
  const r = parseBoundedJson(raw, relayBytes);
  if (!r.ok || !r.value || typeof r.value !== 'object') return;
  if (previous) return rebuild(r.value as Packet, previous.side, previous);
  const data = r.value as Pick<Relay, 'packet' | 'side' | 'plans'>;
  if (Object.keys(data).length !== (data.plans === undefined ? 2 : 3)) return;
  const restored = rebuild(data.packet, data.side);
  if (!restored || data.plans === undefined) return restored;
  if (validPlans(data.plans, restored.state, [data.side])) return { ...restored, plans: data.plans };
}
