import { puzzleProgress } from './tacticalPuzzles';
import { describe, expect, it } from 'vitest';
import { tacticalPuzzles, TacticalPuzzle } from './tacticalPuzzles';

describe('tactical puzzles', () => {
  it('crossfire requires a fitting target for each weapon and restores RNG on undo', () => {
    const game = new TacticalPuzzle(tacticalPuzzles[0]!);
    const start = game.state;
    expect(game.act('east', { x: 3, y: 1 })).toBe(false);
    expect(game.act('guns', { x: 4, y: 1 })).toBe(false);
    expect(game.act('guns', { x: -1, y: 1 })).toBe(false);
    expect(game.endTurn()).toBe(false);
    expect(game.remaining).toBe(2);
    expect(game.act('guns', { x: 3, y: 0 })).toBe(true);
    const shot = game.state;
    expect(shot.rngSeed).not.toBe(start.rngSeed);
    game.undo();
    expect(game.state).toBe(start);
    expect(game.act('guns', { x: 3, y: 0 })).toBe(true);
    expect(game.state).toEqual(shot);
    expect(game.act('armor', { x: 4, y: 1 })).toBe(true);
    expect(game.remaining).toBe(0);
    expect(game.outcome).toBe('cleared');
    expect(game.choices('armor')).toEqual([]);
    game.retry();
    expect(game.state).toBe(start);
    expect(game.canUndo).toBe(false);
    expect(game.act('armor', { x: 3, y: 0 })).toBe(true);
    expect(game.act('guns', { x: 1, y: 0 })).toBe(true);
    expect(game.outcome).toBe('spent');
    expect(game.act('armor', { x: 4, y: 1 })).toBe(false);
  });
  it('landing requires clearing the channel, moving the transport, then deploying cargo', () => {
    const game = new TacticalPuzzle(tacticalPuzzles[1]!);
    expect(game.act('ship', { x: 4, y: 1 })).toBe(false);
    expect(game.act('marines', { x: 5, y: 1 })).toBe(false);
    expect(game.act('escort', { x: 4, y: 1 })).toBe(true);
    expect(game.act('ship', { x: 4, y: 1 })).toBe(true);
    expect(game.choices('ship').map((c) => c.command.type)).toEqual(['deployCargo']);
    expect(game.act('ship', { x: 5, y: 1 })).toBe(true);
    expect(game.outcome).toBe('cleared');
    game.undo();
    expect(game.remaining).toBe(1);
    expect(game.state.units.find((u) => u.id === 'marines')?.embarkedIn).toBe('ship');
    game.retry();
    expect(game.act('ship', { x: 0, y: 0 })).toBe(true);
    expect(game.act('escort', { x: 4, y: 1 })).toBe(true);
    expect(game.outcome).toBe('stuck');
  });
  it('factory requires two captures with a single turn change, including the blue pass', () => {
    const game = new TacticalPuzzle(tacticalPuzzles[2]!);
    const target = { x: 4, y: 1 };
    expect(game.act('rifles', target)).toBe(false);
    expect(game.act('guns', { x: 3, y: 1 })).toBe(true);
    expect(game.act('rifles', target)).toBe(true);
    expect(game.act('rifles', target)).toBe(true);
    const half = game.state;
    expect(half.board.terrain[1]![4]!.capturePoints).toBe(10);
    expect(game.act('rifles', target)).toBe(false);
    expect(game.endTurn()).toBe(true);
    expect(game.state.activePlayer).toBe('red');
    expect(game.state.turn).toBe(2);
    expect(game.endTurn()).toBe(false);
    game.undo();
    expect(game.state).toBe(half);
    expect(game.remaining).toBe(2);
    expect(game.endTurn()).toBe(true);
    expect(game.act('rifles', target)).toBe(true);
    expect(game.remaining).toBe(0);
    expect(game.outcome).toBe('cleared');
  });
});
it('solves the rescue, resupply and pincer scenarios using legal orders', () => {
  const rescue = new TacticalPuzzle(tacticalPuzzles[3]!);
  expect(rescue.act('tank', { x: 2, y: 1 })).toBe(true);
  expect(rescue.act('scout', { x: 4, y: 1 })).toBe(true);
  expect(rescue.outcome).toBe('cleared');
  const supply = new TacticalPuzzle(tacticalPuzzles[4]!);
  expect(supply.act('spear', { x: 5, y: 1 })).toBe(false);
  expect(supply.act('supply', { x: 1, y: 2 })).toBe(true);
  expect(supply.endTurn()).toBe(true);
  supply.undo();
  expect(supply.endTurn()).toBe(true);
  expect(supply.act('spear', { x: 5, y: 1 })).toBe(true);
  expect(supply.outcome).toBe('cleared');
  const flank = new TacticalPuzzle(tacticalPuzzles[5]!);
  expect(flank.act('right', { x: 5, y: 1 })).toBe(true);
  expect(flank.act('left', { x: 1, y: 1 })).toBe(true);
  expect(flank.act('left', { x: 2, y: 1 })).toBe(true);
  expect(flank.outcome).toBe('cleared');
});
it('offers a one-shot exercise and a two-turn convoy', () => {
  const gun = new TacticalPuzzle(tacticalPuzzles[6]!);
  expect(gun.act('gun', { x: 3, y: 1 })).toBe(true);
  expect(gun.outcome).toBe('cleared');
  const convoy = new TacticalPuzzle(tacticalPuzzles[7]!);
  expect(convoy.act('gun', { x: 3, y: 1 })).toBe(true);
  expect(convoy.act('truck', { x: 1, y: 2 })).toBe(true);
  expect(convoy.endTurn()).toBe(true);
  expect(convoy.act('armor', { x: 5, y: 1 })).toBe(true);
  expect(convoy.outcome).toBe('cleared');
});
it('captures the beachhead and breaks both defensive lines', () => {
  const b = new TacticalPuzzle(tacticalPuzzles[8]!);
  for (const [id, x, y] of [
    ['escort', 4, 1],
    ['ship', 4, 1],
    ['ship', 5, 1],
  ] as const)
    expect(b.act(id, { x, y })).toBe(true);
  expect(b.endTurn()).toBe(true);
  expect(b.act('marines', { x: 5, y: 2 })).toBe(true);
  expect(b.act('marines', { x: 5, y: 2 })).toBe(true);
  expect(b.endTurn()).toBe(true);
  expect(b.act('marines', { x: 5, y: 2 })).toBe(true);
  expect(b.outcome).toBe('cleared');
  const s = new TacticalPuzzle(tacticalPuzzles[9]!);
  for (const [id, x, y] of [
    ['tank', 2, 1],
    ['guns', 3, 1],
    ['rifles', 4, 1],
    ['rifles', 4, 1],
  ] as const)
    expect(s.act(id, { x, y })).toBe(true);
  expect(s.endTurn()).toBe(true);
  expect(s.act('rifles', { x: 4, y: 1 })).toBe(true);
  expect(s.outcome).toBe('cleared');
});
it('migrates cleared IDs with an unknown best and rejects impossible counts', () => {
  expect(puzzleProgress('["convoy",["siege",6]]')?.get('convoy')).toBe(0);
  expect(puzzleProgress('[["siege",20]]')).toBeUndefined();
  expect(puzzleProgress('[["siege",6], "siege"]')).toBeUndefined();
});

it('launches the fighter in place instead of moving the carrier when the destination overlaps', () => {
  const game = new TacticalPuzzle(tacticalPuzzles.find((p) => p.id === 'scramble')!);
  const next = { x: 1, y: 1 };
  expect(game.act('deck', next, true)).toBe(true);
  expect(game.state.units.find((u) => u.id === 'jet')).toMatchObject({ position: next, hasActed: true });
  expect(game.state.units.find((u) => u.id === 'deck')?.position).toEqual({ x: 0, y: 1 });
  expect(game.act('jet', { x: 1, y: 0 })).toBe(false);
  game.undo();
  expect(game.act('deck', next)).toBe(true);
  expect(game.state.units.find((u) => u.id === 'jet')?.embarkedIn).toBe('deck');
});
it('requires the airfield to be cleared and allows capture only on the next turn', () => {
  const game = new TacticalPuzzle(tacticalPuzzles.find((p) => p.id === 'airfield')!);
  const goal = game.puzzle.target!;
  expect(game.act('lift', { x: 3, y: 1 })).toBe(true);
  expect(game.act('lift', goal, true)).toBe(false);
  expect(game.act('wing', { x: 4, y: 2 })).toBe(true);
  expect(game.act('wing', goal)).toBe(true);
  expect(game.act('lift', goal, true)).toBe(true);
  expect(game.act('foot', goal)).toBe(false);
  expect(game.endTurn()).toBe(true);
  expect(game.act('foot', goal)).toBe(true);
});
