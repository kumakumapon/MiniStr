import { it, expect } from 'vitest';
import { trackTurn, turnCode, receipt, receipts, privateSlot, openPrivateSlot, restoreReceipt, matchesReceipt } from './turnReceipts';
it('matches the exact pending handoff, preserves confirmation on resend and clears it on reply', () => {
  let raw: string | null = null;
  const store = {
    getItem: () => raw,
    setItem: (_: string, s: string) => {
      raw = s;
    },
    removeItem: () => {
      raw = null;
    },
  };
  const id = '01234567-0123-4123-8123-012345678901';
  for (const [slot, to] of [
    ['ministr.async.v1', 'blue'],
    ['ministr.relay.v1.3', 'army4'],
  ] as const) {
    const sent = { id, seq: 11, to, status: 'sent' } as const;
    expect(trackTurn(store, slot, sent)).toBe(true);
    const r = receipt(store, slot, id)!;
    for (const bad of [{ id: id.slice(0, -1) + '0' }, { seq: 10 }, { to: 'red' }]) expect(trackTurn(store, slot, undefined, turnCode({ ...r, ...bad }))).toBe(false);
    expect(trackTurn(store, slot, undefined, turnCode(r))).toBe(true);
    expect(trackTurn(store, slot, sent)).toBe(true);
    expect(receipt(store, slot, id)?.status).toBe('confirmed');
    const side = to === 'blue' ? 'red' : 'army2';
    expect(privateSlot(store, slot, id, '{}', 12, to, side)).toBe('{}');
    const backup = openPrivateSlot(privateSlot(store, slot, id, '{}', 11, to, side), 100)!;
    expect(backup.record).toBe('{}');
    expect(matchesReceipt(backup.row, slot, id, 11, to, side)).toBe(true);
    expect(matchesReceipt(backup.row, slot, id, 10, to, side)).toBe(false);
    expect(matchesReceipt(backup.row, slot, id, 11, to, to)).toBe(false);
    const target = slot.replace(/\.3$/, '') + '.2';
    expect(restoreReceipt(store, target, backup.row)).toBe(true);
    expect(receipt(store, target, id)).toEqual({ ...backup.row, slot: target });
    expect(trackTurn(store, target)).toBe(true);
    expect(trackTurn(store, slot, { ...sent, seq: 12, status: 'received' })).toBe(true);
    expect(receipt(store, slot, id)?.status).toBe('received');
  }
  expect(receipts(raw)).toHaveLength(2);
  raw = 'broken';
  expect(trackTurn(store, 'ministr.async.v1')).toBe(false);
  expect(raw).toBe('broken');
});
