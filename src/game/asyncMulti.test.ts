import { it, expect } from 'vitest';
import { relayBytes, relayCommands, relayMapsFor, active, createRelay, playRelay, relaySave, relayFile, readRelay } from './asyncMulti';
import { FOUR_ARMY_IDS } from './fourArmyFoundation';
const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
for (const count of [3, 4] as const)
  for (const teams of [false, true])
    it('rotates ' + count + ' seats with teams ' + teams, () => {
      const seats = FOUR_ARMY_IDS.slice(0, count).map((a) => createRelay(id, count, teams, a)!);
      let current = seats[0]!;
      expect(active(current.state)).toBe('army1');
      for (let i = 0; i < count; i++) {
        const ended = playRelay(current, { type: 'endTurn', actor: current.side })!;
        const raw = relayFile(ended)!;
        expect(readRelay(relaySave(ended))).toEqual(ended);
        expect(readRelay(raw, ended)).toBeUndefined();
        const next = FOUR_ARMY_IDS.indexOf(active(ended.state)!);
        expect(readRelay(raw.replace('endTurn', 'wait'), seats[next])).toBeUndefined();
        current = readRelay(raw, seats[next])!;
        seats[i] = ended;
        expect(active(current.state)).toBe(current.side);
      }
      expect(current.state.round.round).toBe(2);
    });
it('rejects changes to local turns, injected actions and partial transfers', () => {
  const first = createRelay(id, 3, false, 'army1')!;
  const second = createRelay(id, 3, false, 'army2')!;
  const unit = first.state.units.find((u) => u.owner === 'army1')!;
  const draft = playRelay(first, { type: 'wait', unitId: unit.id, actor: 'army1' })!;
  expect(readRelay(relaySave(draft))).toEqual(draft);
  expect(relayFile(draft)).toBeUndefined();
  expect(readRelay(JSON.stringify(draft.packet), second)).toBeUndefined();
  const sent = playRelay(draft, { type: 'endTurn', actor: 'army1' })!;
  const received = readRelay(relayFile(sent)!, second)!;
  const back = playRelay(received, { type: 'endTurn', actor: 'army2' })!;
  expect(readRelay(relayFile(back)!, first)).toBeUndefined();
  expect(readRelay(relayFile(sent)!, createRelay(id, 3, true, 'army2'))).toBeUndefined();
  expect(readRelay('bad')).toBeUndefined();
  expect(readRelay('{"packet":null,"side":"army4"}')).toBeUndefined();
  expect(createRelay(id, 3, false, 'army4')).toBeUndefined();
});
it('recomputes trailing CPU turns and keeps private notes local', () => {
  const first = createRelay(id, 4, false, 'army1', 'outpost', 2)!;
  const second = createRelay(id, 4, false, 'army2', 'outpost', 2)!;
  const start = playRelay(first, { actor: 'army1', type: 'endTurn' })!;
  const received = readRelay(relayFile(start)!, second)!;
  received.plans = [{ army: 'army2', pins: [{ kind: 'attack', at: { x: 1, y: 1 } }], routes: [], hidden: false, names: [], groups: [], destinations: [] }];
  const ended = playRelay(received, { actor: 'army2', type: 'endTurn' })!;
  expect(ended.packet.commands.length).toBeGreaterThan(3);
  expect(readRelay(relaySave(ended))?.plans).toEqual(received.plans);
  expect(relayFile(ended)).not.toContain('plans');
  const fake = structuredClone(ended.packet);
  const chosen = fake.commands[2]!;
  expect(chosen.type).not.toBe('wait');
  if ('unitId' in chosen) {
    fake.commands[2] = { actor: 'army3', type: 'wait', unitId: chosen.unitId };
    expect(readRelay(JSON.stringify(fake), start)).toBeUndefined();
  }
  fake.commands[2] = { actor: 'army3', type: 'endTurn' };
  expect(readRelay(JSON.stringify(fake), start)).toBeUndefined();
  expect(createRelay(id, 4, false, 'army3', 'outpost', 2)).toBeUndefined();
});
it('starts with a CPU and exchanges between nonadjacent humans', () => {
  const start = createRelay(id, 4, true, 'army2', 'skirmish', ['army1', 'army3'])!;
  expect(start.packet.commands.length).toBeGreaterThan(0);
  const sent = playRelay(start, { type: 'endTurn', actor: 'army2' })!;
  const other = createRelay(id, 4, true, 'army4', 'skirmish', ['army1', 'army3'])!;
  expect(readRelay(relayFile(sent)!, other)?.state).toEqual(sent.state);
  expect(readRelay(relaySave(sent))?.state).toEqual(sent.state);
  expect(createRelay(id, 4, false, 'army1', 'skirmish', ['army1'])).toBeUndefined();
  expect(createRelay(id, 4, false, 'army2', 'skirmish', ['army3', 'army3'])).toBeUndefined();
  expect(createRelay(id, 3, false, 'army2', 'skirmish', ['army1', 'army3'])).toBeUndefined();
});
for (const count of [3, 4] as const)
  for (const field of relayMapsFor(count).slice(2))
    it('exchanges on ' + field + ' ' + count, () => {
      for (const teams of [false, true]) {
        const first = createRelay(id, count, teams, 'army1', field)!;
        expect(first).toBeDefined();
        const sent = playRelay(first, { actor: 'army1', type: 'endTurn' })!;
        const other = createRelay(id, count, teams, 'army2', field)!;
        expect(readRelay(relayFile(sent)!, other)?.state).toEqual(sent.state);
        expect(readRelay(relaySave(sent))?.state).toEqual(sent.state);
        expect(readRelay(relayFile(sent)!, createRelay(id, count, teams, 'army2'))).toBeUndefined();
      }
    });

it('restricts wide and authored rosters to supported counts', () => {
  expect(relayMapsFor(3)).toHaveLength(7);
  expect(relayMapsFor(4)).toHaveLength(11);
  expect(createRelay(id, 3, false, 'army1', 'wide')).toBeUndefined();
});

it('keeps short exchanges compatible and authenticates the chosen duration', () => {
  const short = createRelay(id, 4, false, 'army1')!;
  expect(short.packet).not.toHaveProperty('ending');
  const long = createRelay(id, 4, false, 'army1', 'frontier', 0, 'extended')!;
  expect(long.state.match?.roundLimit).toBe(48);
  const ended = playRelay(long, { actor: 'army1', type: 'endTurn' })!;
  expect(readRelay(relayFile(ended)!, createRelay(id, 4, false, 'army2', 'frontier', 0, 'extended')!)?.state).toEqual(ended.state);
  for (const ending of ['short', 'unlimited'] as const) expect(readRelay(relayFile(ended)!, createRelay(id, 4, false, 'army2', 'frontier', 0, ending)!)).toBeUndefined();
  expect(createRelay(id, 4, false, 'army1', 'frontier', 2, 'unlimited')).toBeUndefined();
  expect(createRelay(id, 4, false, 'army1', 'frontier', 1, 'unlimited')).toBeDefined();
  expect(createRelay(id, 4, false, 'army1', 'frontier', 2, 'extended')).toBeDefined();
  const raw = relaySave(ended);
  expect(readRelay(raw.replace('extended', 'other'))).toBeUndefined();
  expect(readRelay(raw.padEnd(relayBytes))?.state).toEqual(ended.state);
  expect(readRelay(raw.padEnd(relayBytes + 1))).toBeUndefined();
  const oversized = { ...short.packet, commands: Array(relayCommands + 1).fill({ actor: 'army1', type: 'endTurn' }) };
  expect(readRelay(JSON.stringify({ packet: oversized, side: short.side }))).toBeUndefined();
});

it('automatically continues after the 100th completed round but rejects injected resume orders', () => {
  const m = createRelay(id, 3, false, 'army1', 'skirmish', 0, 'unlimited')!;
  const commands = Array.from({ length: 300 }, (_, i) => ({ type: 'endTurn' as const, actor: FOUR_ARMY_IDS[(Math.floor(i / 3) + i) % 3]! }));
  const packet = { ...m.packet, commands };
  const restored = readRelay(JSON.stringify({ packet, side: 'army2' }))!;
  expect(restored.state.paused).toBe(false);
  expect(restored.state.round.round).toBe(101);
  expect(playRelay(restored, { type: 'endTurn', actor: 'army2' })?.sealed).toBe(301);
  expect(readRelay(JSON.stringify({ packet: { ...packet, commands: [{ actor: 'army1', type: 'resume' }, ...commands] }, side: 'army2' }))).toBeUndefined();
});

it('replays shared-team ambushes only for an eligible own unit, including in a mixed CPU relay', () => {
  for (const cpu of [0, 1]) {
    const first = createRelay(id, 4, true, 'army1', 'skirmish', cpu)!;
    const unitId = first.state.units.find((u) => u.owner === 'army1' && u.kind === 'infantry')!.id;
    const ally = first.state.units.find((u) => u.owner === 'army3' && u.kind === 'infantry')!.id;
    const order = { actor: 'army1', type: 'ambush', unitId } as const;
    const saved = playRelay(first, order)!;
    expect(readRelay(relaySave(saved))).toEqual(saved);
    for (const commands of [[order, order], [{ ...order, unitId: ally }], [{ ...order, actor: 'army3', unitId: ally }], [{ ...order, weaponSlot: 2 }], [null]]) {
      expect(readRelay(JSON.stringify({ side: first.side, packet: { ...first.packet, commands } }))).toBeUndefined();
    }
  }
});
