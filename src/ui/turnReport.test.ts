import { describe, expect, it } from 'vitest';
import { fourCpuMap, fourCpuUnit } from '../ai/fourArmyCpu.fixture';
import { createExpandedBattleMap } from '../game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from '../game/fourArmyEngine';
import { createBoard, createGameState } from '../game/state';
import type { GameResult, GameState, Unit } from '../game/types';
import { classicReports } from './turnReportClassic';
import { multiReports } from './turnReportMulti';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

function opening(): GameState {
  const board = createBoard(12, 8);
  board.terrain[0]![0] = { kind: 'capital', owner: 'blue', capturePoints: 20 };
  const unit: Unit = { id: 'observer', kind: 'infantry', owner: 'blue', position: { x: 1, y: 1 }, hp: 100, hasMoved: false, hasActed: false };
  return {
    ...createGameState(board),
    units: [unit, { ...unit, owner: 'red', id: 'apc', kind: 'apc', position: { x: 9, y: 1 } }],
  };
}

describe('turn reports from each army’s own observations', () => {
  it('covers the first opposing turn, records the last visible location and ignores private cargo, logistics and hidden capture', () => {
    function run(secret: boolean) {
      const reports = classicReports();
      const initial = opening();
      initial.board.terrain[7]![11] = { kind: 'factory', owner: 'blue', capturePoints: 20 };
      initial.units.push({ ...initial.units[0]!, id: 'tank', kind: 'tank', owner: 'red', position: { x: 2, y: 1 } });
      reports.reset(initial);
      const seen = structuredClone(initial);
      seen.units[1]!.position = { x: 3, y: 1 };
      seen.units[2]!.ammo = secret ? 0 : 4;
      if (secret) seen.units.push({ ...seen.units[0]!, owner: 'red', id: 'cargo', embarkedIn: 'apc', position: undefined });
      reports.advance(initial, seen);
      const hidden = structuredClone(seen);
      hidden.units[1]!.position = { x: secret ? 10 : 11, y: 4 };
      hidden.board.terrain[7]![11]!.capturePoints = secret ? 10 : 20;
      hidden.units[0]!.hp = 89;
      reports.advance(seen, hidden);
      reports.advance(hidden, { ...hidden, activePlayer: 'blue' });
      return reports.get('blue', false);
    }
    expect(run(true)).toEqual(run(false));
    expect(run(true)).toEqual({
      round: 1,
      partial: false,
      items: [
        { text: '歩兵が損傷 · HP −11', marker: 'damage', important: true, position: { x: 1, y: 1 } },
        { text: '敵装甲兵員輸送車 · 最終目撃 R1', important: false, position: { x: 3, y: 1 } },
      ],
    });
  });

  it('does not double count a destroyed unit or call an own-turn merge a loss', () => {
    const reports = classicReports();
    const initial = opening();
    initial.units.push({ ...initial.units[0]!, id: 'second', position: { x: 1, y: 2 } });
    reports.reset(initial);
    const hit = structuredClone(initial);
    hit.units[0]!.hp = 30;
    reports.advance(initial, hit);
    const next: GameState = { ...hit, units: hit.units.slice(1), activePlayer: 'blue' };
    reports.advance(hit, next);
    expect(reports.get('blue', true).items).toEqual([{ text: 'Infantry lost', marker: 'damage', position: { x: 1, y: 1 }, important: true }]);
    const merged = { ...next, units: next.units.slice(0, 1) };
    reports.advance(next, merged);
    const opponent: GameState = { ...merged, activePlayer: 'red', turn: 2 };
    reports.advance(merged, opponent);
    reports.advance(opponent, { ...opponent, activePlayer: 'blue' });
    expect(reports.get('blue', true).items).toEqual([]);
  });

  it('discards future observations and marks only incomplete intervals partial after a restore or seek', () => {
    const reports = classicReports();
    const initial = opening();
    reports.reset(initial);
    const undo = structuredClone(initial);
    reports.remember(undo);
    const advanced = structuredClone(initial);
    advanced.units[1]!.position = { x: 2, y: 1 };
    reports.advance(initial, advanced);
    reports.advance(advanced, { ...advanced, activePlayer: 'blue' });
    expect(reports.get('blue', true).items[0]?.text).toContain('spotted');
    reports.rewind(undo);
    const blue: GameState = { ...undo, activePlayer: 'blue' };
    reports.advance(undo, blue);
    expect(reports.get('blue', false)).toMatchObject({ items: [], partial: false });
    reports.rewind(structuredClone(blue));
    expect(reports.get('blue', false)).toMatchObject({ items: [], partial: true });
    const red = { ...initial, turn: 2 };
    reports.advance(blue, red);
    expect(reports.get('red', true).partial).toBe(true);
    reports.advance(red, { ...blue, turn: 2 });
    expect(reports.get('blue', true).partial).toBe(false);
    reports.advance(blue, { ...blue, winner: 'blue' });
    expect(reports.get('blue', true).items).toEqual([]);
  });

  it('uses allied vision, filters allies from contacts, and keeps unrelated enemy information private', () => {
    const map = value(
      createExpandedBattleMap({
        teams: { army1: 'army1', army2: 'army1', army3: 'army3', army4: 'army4' },
        rules: { version: 1, tactics: true },
      }),
    );
    const first = value(createFourArmyState(map));
    function run(secret: boolean) {
      const reports = multiReports();
      const start = structuredClone(first);
      start.units = start.alive.map((army) => start.units.find((u) => u.owner === army && u.kind === 'infantry')!);
      const ally = start.units.find((u) => u.owner === 'army2')!;
      const enemy = start.units.find((u) => u.owner === 'army3')!;
      const hidden = start.units.find((u) => u.owner === 'army4')!;
      if (secret) {
        enemy.ammo = 0;
        hidden.hp = 1;
      }
      reports.reset(start);
      let state = start;
      const step = () => {
        const actor = state.round.order[state.round.index]!;
        const next = value(applyFourArmyCommand(state, { actor, type: 'endTurn' }));
        reports.advance(state, next);
        state = next;
      };
      step();
      const revealed = structuredClone(state);
      const target = { x: ally.position!.x - 1, y: ally.position!.y };
      revealed.units.find((u) => u.id === enemy.id)!.position = target;
      reports.advance(state, revealed);
      state = revealed;
      for (let i = 0; i < 7 && state.round.order[state.round.index] !== 'army1'; i++) step();
      return reports.get('army1', true);
    }
    const report = run(false);
    expect(run(true)).toEqual(report);
    expect(report.items.filter((item) => item.text.includes('spotted'))).toHaveLength(1);
  });

  it('combines two attackers across a skipped slot, prioritises HQ capture and preserves start-of-turn repairs separately', () => {
    const map = fourCpuMap();
    map.order = ['army3', 'army2', 'army4', 'army1'];
    map.players.army1.gold = 50000;
    map.board.terrain[1]![1] = { kind: 'factory', owner: 'army1', capturePoints: 20 };
    map.units = [
      { ...fourCpuUnit('target', 'army1', { x: 1, y: 1 }, 'heavyTank'), ammo: 0 },
      { ...fourCpuUnit('last', 'army2', { x: 6, y: 1 }), hp: 1 },
      fourCpuUnit('east', 'army3', { x: 3, y: 1 }, 'artillery'),
      fourCpuUnit('capture', 'army3', { x: 0, y: 0 }),
      fourCpuUnit('attacker', 'army3', { x: 5, y: 1 }, 'tank'),
      fourCpuUnit('south', 'army4', { x: 1, y: 3 }, 'artillery'),
    ];
    let state = value(createFourArmyState(map));
    const reports = multiReports();
    reports.reset(state);
    function act(command: FourArmyCommand) {
      const next = value(applyFourArmyCommand(state, command));
      reports.advance(state, next);
      state = next;
    }
    act({ actor: 'army3', type: 'attack', unitId: 'east', targetId: 'target' });
    const firstHP = state.units.find((u) => u.id === 'target')!.hp;
    expect(firstHP).toBeLessThan(100);
    act({ actor: 'army3', type: 'attack', unitId: 'attacker', targetId: 'last' });
    expect(state.alive).not.toContain('army2');
    act({ actor: 'army3', type: 'capture', unitId: 'capture' });
    act({ actor: 'army3', type: 'endTurn' });
    act({ actor: 'army4', type: 'attack', unitId: 'south', targetId: 'target' });
    const damaged = state.units.find((u) => u.id === 'target')!.hp;
    expect(damaged).toBeLessThan(firstHP);
    act({ actor: 'army4', type: 'endTurn' });
    const repaired = state.units.find((u) => u.id === 'target')!.hp;
    expect(repaired).toBeGreaterThan(damaged);
    const report = reports.get('army1', true);
    expect(report).toMatchObject({ round: 1, partial: false });
    expect(report.items.map((i) => i.text)).toEqual([
      'HQ under capture · 10 left',
      `Heavy tank damaged · HP −${100 - damaged}`,
      'HQ changed hands',
      `Heavy tank repaired · HP +${repaired - damaged}`,
      'Heavy tank resupplied',
      'Income +2000',
    ]);
    expect(reports.get('army2', true).items).toEqual([]);
    expect(reports.get('army4', true).items.map((i) => i.text)).not.toContain('HQ under capture · 10 left');
    for (const actor of ['army1', 'army3', 'army4'] as const) act({ actor, type: 'endTurn' });
    expect(reports.get('army1', true).round).toBe(2);
    expect(
      reports
        .get('army1', true)
        .items.map((i) => i.text)
        .join(' '),
    ).not.toMatch(/damaged|under capture|resupplied/);
  });
});
