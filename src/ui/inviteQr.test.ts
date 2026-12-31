import { it, expect } from 'vitest';
import { inviteMatrix } from './inviteQr';
it('matches reference QR version 6-L mask zero for a real setup and the byte limit', () => {
  for (const [input, checksum] of [
    ['MiniStr/1 [2,"12345678-1234-4000-8000-123456789abc","skirmish","red"]', 3622357078],
    ['x'.repeat(134), 1021228862],
  ] as const) {
    const rows = inviteMatrix(input);
    expect(rows.flat().reduce((s, v) => (s * 31 + v) >>> 0, 0)).toBe(checksum);
  }
  expect(() => inviteMatrix('x'.repeat(135))).toThrow();
});
