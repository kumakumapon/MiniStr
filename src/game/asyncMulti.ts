import { createExpandedBattleMap } from './expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, isFourArmyCommand, type FourArmyCommand, type FourArmyState } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { parseBoundedJson } from './jsonBoundary';
import { isCampaignAttemptId } from './session';

export const relayKey = 'ministr.relay.v1';
export const relayBytes = 1_000_000;
interface Packet {
  format: 'ministr-relay-1';
  id: string;
  count: 3 | 4;
  teams: boolean;
  commands: FourArmyCommand[];
}
export interface Relay {
  packet: Packet;
  side: FourArmyId;
  state: FourArmyState;
  sealed: number;
}
export function active(s: FourArmyState) {
  return s.outcome.type === 'ongoing' ? s.round.order[s.round.index] : undefined;
}
export function createRelay(id: string, count: 3 | 4, teams: boolean, side: FourArmyId): Relay | undefined {
  if (count !== 3 && count !== 4) return;
  const participants = FOUR_ARMY_IDS.slice(0, count);
  if (!isCampaignAttemptId(id) || typeof teams !== 'boolean' || !participants.includes(side)) return;
  const map = createExpandedBattleMap({
    sourceMapId: 'skirmish',
    participants,
    order: participants,
    seed: 7919,
    ending: 'short',
    rules: { version: 2, tactics: true },
    setupVersion: 5,
    layoutVersion: count === 3 ? 3 : 2,
    ...(teams ? { teams: { army1: 'army1', army2: 'army2', army3: count === 3 ? 'army2' : 'army1', army4: 'army2' } } : {}),
  });
  if (!map.ok) return;
  const start = createFourArmyState(map.value);
  if (start.ok) return { packet: { format: 'ministr-relay-1', id, count, teams, commands: [] }, side, state: start.value, sealed: 0 };
}
export const relaySave = ({ packet, side }: Relay) => JSON.stringify({ packet, side });
export const relayFile = ({ packet, sealed }: Relay) => (sealed && sealed === packet.commands.length ? JSON.stringify(packet) : undefined);
function step(state: FourArmyState, c: FourArmyCommand) {
  if (!isFourArmyCommand(c) || c.actor !== active(state) || c.type === 'cancelReservation' || c.type === 'resume') return;
  const r = applyFourArmyCommand(state, c);
  return r.ok ? r.value : undefined;
}
export function playRelay(m: Relay, c: FourArmyCommand): Relay | undefined {
  if (c.actor !== m.side) return;
  const state = step(m.state, c);
  if (!state) return;
  const commands = [...m.packet.commands, c];
  const sealed = active(state) !== m.side || c.type === 'endTurn' ? commands.length : m.sealed;
  const next = { ...m, state, packet: { ...m.packet, commands }, sealed };
  if (commands.length <= 4096 - (sealed === commands.length ? 0 : 1) && new TextEncoder().encode(relaySave(next)).length < relayBytes - 128) return next;
}
function rebuild(packet: Packet, side: FourArmyId, previous?: Relay) {
  if (!packet || packet.format !== 'ministr-relay-1' || Object.keys(packet).length !== 5 || !Array.isArray(packet.commands) || packet.commands.length > 4096) return;
  const { commands, id, count, teams } = packet;
  const old = previous?.packet;
  if (
    old &&
    (id !== old.id ||
      count !== old.count ||
      teams !== old.teams ||
      old.commands.length >= commands.length ||
      previous.sealed !== old.commands.length ||
      JSON.stringify(commands.slice(0, old.commands.length)) !== JSON.stringify(old.commands))
  )
    return;
  const start = createRelay(id, count, teams, side);
  if (!start) return;
  let { state, sealed } = start;
  for (const [i, c] of commands.entries()) {
    if (old && i >= old.commands.length && active(state) === side) return;
    const next = step(state, c);
    if (!next) return;
    if (active(next) !== active(state) || c.type === 'endTurn') sealed = i + 1;
    state = next;
  }
  if (previous ? sealed !== commands.length || (active(state) !== side && active(state) && state.alive.includes(side)) : sealed !== commands.length && active(state) !== side)
    return;
  return { packet, state, sealed, side };
}
export function readRelay(raw: string, previous?: Relay): Relay | undefined {
  const r = parseBoundedJson(raw, relayBytes);
  if (!r.ok || !r.value || typeof r.value !== 'object') return;
  if (previous) return rebuild(r.value as Packet, previous.side, previous);
  const data = r.value as Pick<Relay, 'packet' | 'side'>;
  return Object.keys(data).length === 2 ? rebuild(data.packet, data.side) : undefined;
}
