import { it, expect } from 'vitest';
import { trackTurn, turnCode, receipt, receipts } from './turnReceipts';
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
    expect(trackTurn(store, slot, { ...sent, seq: 12, status: 'received' })).toBe(true);
    expect(receipt(store, slot, id)?.status).toBe('received');
  }
  expect(receipts(raw)).toHaveLength(2);
  raw = 'broken';
  expect(trackTurn(store, 'ministr.async.v1')).toBe(false);
  expect(raw).toBe('broken');
});
