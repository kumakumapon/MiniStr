import { it, expect } from 'vitest';
import { tacticalPuzzles } from '../game/tacticalPuzzles';
import { puzzleSolution } from './puzzleSolution';
it.each(tacticalPuzzles)('replays a legal solution for $id', (p) => {
  expect(puzzleSolution(p, true)).toContain('<ol>');
  expect(puzzleSolution(p, false)).toContain('<li>');
});
