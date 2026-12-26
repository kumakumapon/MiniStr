import { afterEach, expect, it, vi } from 'vitest';
import { PlayClock } from './playClock';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('counts visible play once across pauses, limits idle time, and leaves partial sessions untimed', () => {
  let now = 0;
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('document', doc);
  const opening = {};
  const clock = new PlayClock();
  clock.sync(opening);
  now += 20_000;
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  now += 70_000;
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  now += 250_000;
  doc.dispatchEvent(new Event('pointerdown'));
  now += 10_000;
  clock.sync();
  now += 90_000;
  clock.sync(opening, 12);
  now += 5_000;
  expect(clock.finish(opening)).toEqual({ seconds: 155 });
  const resumed = {};
  clock.sync(resumed, 10);
  now += 10_000;
  expect(clock.finish(resumed)).toEqual({});
});
