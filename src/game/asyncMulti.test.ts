import { it, expect } from 'vitest';
import { active, createRelay, playRelay, relaySave, relayFile, readRelay } from './asyncMulti';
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
