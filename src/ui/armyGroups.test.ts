import { expect, it } from 'vitest';
import { ArmyGroups, groupNameLength } from './armyGroups';
import { deployedPosition, type RosterUnit } from './armyOrganizer';

const units: RosterUnit[] = [
  { id: 'i', kind: 'infantry', hp: 50, hasActed: false, embarkedIn: 'p' },
  { id: 'p', kind: 'apc', hp: 90, hasActed: true, position: { x: 4, y: 4 } },
  { id: 't', kind: 'tank', hp: 80, hasActed: false, position: { x: 5, y: 4 } },
];

it('keeps only own IDs, supports overlapping groups, and rejects invalid edits without overwriting', () => {
  const groups = new ArmyGroups();
  const selection = new Set(['t', 'i', 'enemy']);
  expect(groups.save(0, '  Reserve ', selection, units)).toBe(true);
  expect(groups.list[0]).toEqual({ name: 'Reserve', members: ['i', 't'] });
  expect(groups.save(1, 'reserve', selection, units)).toBe(false);
  expect(groups.save(1, 'Strike', selection, units)).toBe(true);
  expect(groups.save(0, 'Strike', selection, units)).toBe(false);
  expect(groups.save(0, ' ', selection, units)).toBe(false);
  expect(groups.save(0, 'X'.repeat(groupNameLength + 1), selection, units)).toBe(false);
  expect(groups.save(0, 'New', new Set(['enemy']), units)).toBe(false);
  expect(groups.list[0]).toEqual({ name: 'Reserve', members: ['i', 't'] });
  expect(groups.save(0, 'New', new Set(['p']), units)).toBe(true);
  expect(groups.list[1]).toEqual({ name: 'Strike', members: ['i', 't'] });
});
it('cycles independently, tracks cargo and present positions, and removes losses without selecting unrelated units', () => {
  const groups = new ArmyGroups();
  groups.save(0, 'East', new Set(['i', 't']), units);
  groups.save(1, 'West', new Set(['p']), units);
  expect(deployedPosition(units, groups.visit(0, units)!)).toBe(units[1]);
  expect(groups.visit(1, units)).toBe(units[1]);
  expect(groups.visit(0, units)).toBe(units[2]);
  expect(groups.visit(0, units, 'p')).toBeUndefined();
  const moved: RosterUnit[] = [{ ...units[0]!, embarkedIn: undefined, position: { x: 1, y: 2 } }, units[2]!];
  groups.sync(moved);
  expect(groups.visit(0, moved)).toBe(moved[0]);
  expect(groups.visit(1, moved)).toBeUndefined();
  expect(groups.list[1]?.members).toEqual([]);
  groups.sync(moved.slice(1));
  expect(groups.visit(0, moved)).toBe(moved[1]);
});
