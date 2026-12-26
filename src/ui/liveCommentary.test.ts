import { describe, it, expect } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import type { PlayerId } from '../game/types';
import { LiveCommentary } from './liveCommentary';

function battle() {
  const board = createBoard(7, 5);
  board.terrain[2]![6] = { kind: 'capital', owner: 'blue' };
  board.terrain[2]![0] = { kind: 'city' };
  const state = createGameState(board);
  state.units = [
    { id: 'r', owner: 'red', position: { x: 0, y: 2 }, kind: 'infantry', hp: 90, hasMoved: false, hasActed: false },
    { id: 'b', owner: 'blue', position: { x: 5, y: 3 }, kind: 'infantry', hp: 100, hasMoved: false, hasActed: false },
  ];
  return state;
}
const create = () => new LiveCommentary<PlayerId>(['red', 'blue'], () => 1000);
describe('CPU spectator analysis', () => {
  it('slows crossings only once, honours slower user speeds and ignores allied headquarters', () => {
    const live = create();
    const state = battle();
    live.start(state, 1);
    const move = (from: number, x: number) => {
      const before = battle(),
        after = battle();
      before.units[0]!.position!.x = from;
      after.units[0]!.position!.x = x;
      live.observe(before, after, { type: 'move', unitId: 'r' }, 'red', 1, 1);
    };
    move(0, 3);
    expect(live.speed(4)).toBe(4);
    move(3, 4);
    expect(live.speed(4)).toBe(1);
    expect(live.speed(0.5)).toBe(0.5);
    move(4, 5);
    expect(live.speed(2)).toBe(1);
    move(5, 6);
    expect(live.speed(4)).toBe(4);
    const ally = new LiveCommentary<PlayerId>(
      ['red', 'blue'],
      () => 1000,
      () => true,
    );
    ally.start(state, 1);
    const near = battle();
    near.units[0]!.position!.x = 5;
    ally.observe(state, near, { type: 'move', unitId: 'r' }, 'red', 1, 1);
    expect(ally.speed(4)).toBe(4);
    expect(state).toEqual(battle());
  });
  it('requires completed captures, detects changes in the lead, hits, kills and landings and resets on pause', () => {
    const live = create();
    const before = battle(),
      after = battle();
    const capture = { type: 'capture', unitId: 'r' };
    live.observe(before, after, capture, 'red', 1, 1);
    expect(live.speed(4)).toBe(4);
    after.board.terrain[2]![0]!.owner = 'red';
    live.observe(before, after, capture, 'red', 1, 1, { action: 'capture', rule: 'capture' });
    expect(live.speed(4)).toBe(1);
    live.resetPace();
    expect(live.speed(4)).toBe(4);
    const attack = { type: 'attack', unitId: 'r', targetId: 'b' };
    after.units[1]!.hp = 95;
    live.observe(before, after, attack, 'red', 1, 1);
    expect(live.speed(2)).toBe(2);
    after.units[1]!.hp = 85;
    live.observe(before, after, attack, 'red', 1, 1);
    expect(live.speed(2)).toBe(1);
    after.units[1]!.hp = 60;
    live.observe(before, after, attack, 'red', 1, 1);
    expect(live.speed(2)).toBe(1);
    after.units.pop();
    live.observe(before, after, attack, 'red', 1, 1);
    expect(live.speed(2)).toBe(1);
    const cargo = battle();
    cargo.units[0]!.embarkedIn = 'ship';
    cargo.units[0]!.position = undefined;
    cargo.units.push({ ...before.units[0]!, id: 'ship', kind: 'landingShip' });
    const landed = battle();
    landed.units.push(cargo.units[2]!);
    live.start(cargo, 2);
    live.observe(cargo, landed, { type: 'deployCargo' }, 'red', 2, 2);
    expect(live.speed(4)).toBe(1);
  });

  it('renders only validated decision text and bounded samples, retains controls and lets the viewer turn features off', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const live = create();
    const name = (side: PlayerId) => (side === 'red' ? '<b>Red</b>' : 'Blue');
    const before = battle(),
      after = battle();
    after.board.terrain[2]![0]!.owner = 'red';
    const draw = () => live.render(host, name, true, 4);
    live.start(before, 1);
    draw();
    host.querySelector('details')!.open = true;
    host.querySelector<HTMLDetailsElement>('[data-live-graph]')!.open = true;
    live.observe(before, after, { type: 'capture', unitId: 'r' }, 'red', 1, 1, { action: 'capture', rule: 'capture', kind: 'infantry' });
    draw();
    expect(host.querySelector('.live-decision')?.textContent).toContain('Capture');
    expect(host.querySelector('.live-feed')?.textContent).toContain('<b>Red</b> captures');
    expect(host.querySelector('.live-feed b, .live-decision b, .post-trend li b b')).toBeNull();
    expect(host.querySelector('.live-pace')?.textContent).toBe('1×');
    for (const id of ['slow', 'explain', 'feed']) host.querySelector<HTMLInputElement>(`[data-live-${id}]`)!.click();
    expect(live.speed(4)).toBe(4);
    expect(live.explain).toBe(false);
    expect(host.querySelector('.live-feed')?.textContent).toBe('');
    expect(host.querySelector('.live-decision')?.textContent).toBe('');
    const metric = host.querySelector('select')!;
    metric.value = 'units';
    metric.dispatchEvent(new Event('change'));
    const slider = host.querySelector<HTMLInputElement>('.post-trend input')!;
    slider.value = '0';
    for (let round = 1; round <= 80; round++) {
      live.observe(after, after, { type: 'endTurn' }, 'blue', round, round + 1);
      if (round === 1) {
        draw();
        expect(slider.value).toBe('0');
        expect(slider.getAttribute('aria-valuetext')).toBe('Start');
      }
    }
    draw();
    expect(host.querySelector('select')).toBe(metric);
    expect(metric.value).toBe('units');
    expect(slider.max).toBe('64');
    expect(host.querySelectorAll('.post-trend li')).toHaveLength(2);
    live.start(before, 8, true);
    live.render(host, name, false, 2);
    host.querySelector('details')!.open = true;
    host.querySelector<HTMLDetailsElement>('[data-live-graph]')!.open = true;
    live.render(host, name, false, 2);
    expect(host.textContent).toContain('再開時点から');
    expect(host.querySelector('.live-feed')?.textContent).toBe('');
    expect(host.querySelector('.post-trend output')?.textContent).toContain('8');
    host.remove();
  });
});
