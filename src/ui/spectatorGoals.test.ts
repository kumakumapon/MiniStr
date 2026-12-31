import { afterEach, expect, it } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import type { PlayerId } from '../game/types';
import { setLocale } from './locale';
import { SpectatorGoals } from './spectatorGoals';

afterEach(() => {
  setLocale('ja');
});

function battle() {
  const s = createGameState(createBoard(8, 4));
  s.board.terrain[1]![2] = { kind: 'factory' };
  const unit = { owner: 'red' as const, hp: 100, hasMoved: false, hasActed: false };
  s.units = [
    { ...unit, id: 'secret', kind: 'infantry', position: { x: 2, y: 1 } },
    { ...unit, id: 't', kind: 'tank', position: { x: 3, y: 2 } },
    { ...unit, id: 'e', kind: 'engineer', position: { x: 4, y: 1 } },
    { ...unit, id: 'b', kind: 'tank', owner: 'blue', position: { x: 3, y: 1 } },
  ];
  return s;
}
const draw = (g: SpectatorGoals<PlayerId>, en = false) => g.render(['red', 'blue'], (a) => '<i>' + a + '</i>', en);

it('labels estimated captures only for capturable, non-allied sites and updates completed orders', () => {
  const s = battle(),
    original = structuredClone(s);
  const goals = new SpectatorGoals(s, (a, b) => a === b);
  expect(draw(goals)).toContain('部隊への命令待ち');
  goals.observe(s, { type: 'move', unitId: 'secret' }, 'red', 1);
  expect(draw(goals)).toContain('占領 · 工場 (3, 2)（推定）');
  expect(draw(goals)).not.toMatch(/<i>|secret/);
  goals.observe(s, { type: 'capture', unitId: 'secret' }, 'red', 1);
  expect(draw(goals)).not.toContain('推定');
  expect(draw(goals)).toContain('歩兵 (3, 2)');
  const won = battle();
  won.board.terrain[1]![2]!.owner = 'red';
  goals.observe(won, { type: 'capture', unitId: 'secret' }, 'red', 2);
  setLocale('en');
  expect(draw(goals, true)).toContain('Secured · Factory (3, 2)');
  expect(s).toEqual(original);
  const allies = new SpectatorGoals(won, () => true);
  const next = battle();
  next.board.terrain[1]![2]!.owner = 'blue';
  allies.observe(next, { type: 'move', unitId: 'secret' }, 'red', 1);
  expect(draw(allies, true)).toContain('Advance');
  expect(draw(allies, true)).not.toContain('Capture');
});

it('groups participants against the actual target even if it is destroyed and removes lost units', () => {
  const s = battle();
  const g = new SpectatorGoals(s, (a, b) => a === b);
  const cmd = { type: 'attack', targetId: 'b', unitId: 'secret' };
  g.observe(s, cmd, 'red', 1);
  const killed = battle();
  killed.units.pop();
  g.observe(killed, { ...cmd, unitId: 't' }, 'red', 1);
  expect(draw(g).match(/攻撃 · 戦車 \(4, 2\)/g)).toHaveLength(1);
  expect(draw(g)).toContain('歩兵 (3, 2)、戦車 (4, 3)');
  const loss = battle();
  loss.units.shift();
  g.observe(loss, { type: 'endTurn' }, 'blue', 1);
  expect(draw(g)).not.toContain('歩兵');
  expect(draw(g)).toContain('攻撃');
  g.observe(loss, { type: 'wait', unitId: 'e' }, 'red', 2);
  expect(draw(g)).not.toContain('攻撃');
  expect(draw(g)).toContain('位置を維持');
});

it('uses selected decision evidence, disambiguates movement and retains assignments per army', () => {
  const s = battle();
  const g = new SpectatorGoals(s, (a, b) => a === b);
  g.observe(s, { type: 'move', unitId: 't' }, 'red', 1, { action: 'move', rule: 'strike' });
  g.observe(s, { type: 'wait', unitId: 't' }, 'red', 1);
  g.observe(s, { type: 'move', unitId: 'e' }, 'red', 1, { action: 'move', rule: 'supply-rendezvous' });
  g.observe(s, { type: 'wait', unitId: 'b' }, 'blue', 1, { action: 'wait', score: 4, factors: [['capital-guard', 4]] });
  expect(draw(g)).toContain('攻撃準備');
  expect(draw(g)).toContain('補給・修理');
  expect(draw(g)).toContain('司令部の防衛');
  g.observe(s, { type: 'move', unitId: 'b' }, 'blue', 2, { action: 'move', score: 150, factors: [['capital-route', 108]] });
  expect(draw(g)).toContain('司令部へ進軍');
  g.observe(s, { type: 'move', unitId: 'b' }, 'blue', 2, { action: 'move', score: -2, factors: [['guard', -2]] });
  expect(draw(g)).not.toContain('防衛');
  expect(draw(g)).toContain('進軍');
  g.observe(s, { type: 'bridge', unitId: 'e', destination: { x: 5, y: 1 } }, 'red', 2);
  expect(draw(g)).toContain('架橋 (6, 2)');
});

it('ties deployed units to their actual transport and handles absent and eliminated armies', () => {
  const before = battle();
  before.units[0]!.position = undefined;
  before.units[0]!.embarkedIn = 't';
  before.units[1]!.kind = 'apc';
  const g = new SpectatorGoals(before, (a, b) => a === b);
  const after = battle();
  after.units[1]!.kind = 'apc';
  g.observe({ ...after, alive: ['red'] }, { type: 'deployCargo', transportId: 't' }, 'red', 1);
  expect(draw(g)).toContain('輸送');
  expect(draw(g)).toContain('展開 (3, 2)');
  expect(draw(g)).toContain('未参入');
  g.observe({ ...after, alive: ['red'], eliminations: [{ army: 'blue' }] }, { type: 'resume' }, 'red', 2);
  expect(draw(g, true)).toContain('Eliminated');
  expect(draw(g, true)).toContain('Deploy');
});

it('compares the last two observed turns, including an attacker lost to a counter', () => {
  const g = new SpectatorGoals(battle(), (a, b) => a === b);
  const next = battle();
  next.units = next.units.filter((u) => u.id !== 't');
  next.units.find((u) => u.id === 'b')!.hp = 60;
  g.observe(next, { type: 'attack', unitId: 't', targetId: 'b' }, 'red', 1);
  const secured = structuredClone(next);
  secured.board.terrain[1]![2]!.owner = 'red';
  g.observe(secured, { type: 'capture', unitId: 'secret' }, 'red', 1);
  g.observe(secured, { type: 'wait', unitId: 'secret' }, 'red', 2);
  expect(draw(g, true)).toContain('Previous R1 · Attacks 1 · Dealt 40 HP · Counter loss 100 HP · Secured 1');
  g.observe(secured, { type: 'wait', unitId: 'secret' }, 'red', 3);
  expect(draw(g, true)).not.toContain('Previous R1');
});
