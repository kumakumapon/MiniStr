import { expect, it, vi } from 'vitest';
import { CURRENT_RULE_VERSION, SEA_AIR_RULE_VERSION } from '../game/types';
import { ArmyNotes, deployedPosition, pendingReason, productionSites, type OrganizerSource, type ProductionSite } from './armyOrganizer';
import { ArmyOrganizer } from './armyOrganizerView';

const factory: ProductionSite = { x: 0, y: 1, kinds: ['infantry', 'tank'], terrain: 'factory', occupied: false };
const request = { factory, kind: 'infantry' as const, due: 2 };
function source(): OrganizerSource {
  return {
    match: {},
    army: 'army1',
    round: 2,
    count: 5,
    units: [
      { id: '1', kind: 'infantry', embarkedIn: '2', hp: 95, hasActed: false },
      { id: '2', kind: 'apc', position: { x: 1, y: 2 }, hp: 100, hasActed: true },
    ],
    funds: 4000,
    full: false,
    version: CURRENT_RULE_VERSION,
    sites: () => [factory],
    visit: vi.fn(),
    produce: vi.fn(),
  };
}

it('only offers owned production facilities with the recorded rules, even when occupied', () => {
  const terrain = [
    [
      { kind: 'factory', owner: 'army1' },
      { kind: 'factory', owner: 'army2' },
      { kind: 'capital', owner: 'army1' },
      { kind: 'port', owner: 'army1' },
      { kind: 'airport', owner: 'army1' },
    ],
  ] as const;
  const sites = productionSites(terrain, [{ position: { x: 0, y: 0 } }], 'army1', 'facility-v2', SEA_AIR_RULE_VERSION, false);
  expect(sites.map((p) => p.x)).toEqual([0, 3, 4]);
  expect(sites[0]?.occupied).toBe(true);
  expect(sites[0]?.kinds).not.toContain('fighter');
  expect(sites[1]?.kinds).not.toContain('submarine');
  expect(sites[2]?.kinds).toContain('fighter');
  const old = productionSites(terrain, [], 'army1', 'legacy-factory-air', undefined, false);
  expect(old[0]?.kinds).toContain('fighter');
  expect(productionSites(terrain, [], 'army1', 'facility-v2', SEA_AIR_RULE_VERSION, true)[1]?.kinds).toContain('submarine');
});

it('checks ownership, time, occupancy, cap and funds again when a reservation is due', () => {
  const s = source();
  expect(pendingReason(s, [], request)).toBe('lost');
  expect(pendingReason({ ...s, round: 1 }, [factory], request)).toBe('later');
  expect(pendingReason(s, [{ ...factory, occupied: true }], request)).toBe('occupied');
  expect(pendingReason({ ...s, full: true }, [factory], request)).toBe('limit');
  expect(pendingReason({ ...s, funds: 0 }, [factory], request)).toBe('funds');
  expect(pendingReason(s, [factory], request)).toBeUndefined();
  expect(pendingReason({ ...s, round: 10 }, [factory], request)).toBeUndefined();
  expect(pendingReason({ ...s, round: 10 }, [factory], { ...request, due: 4 }, [request])).toBe('waiting');
});

it('only consumes a due matching order, and restores it once after undo within a turn', () => {
  const n = new ArmyNotes(),
    s = source();
  for (const delay of [0, -1, 1.1, 6]) expect(n.book(factory, 'tank', 1, delay)).toBe(false);
  expect(n.book(factory, 'fighter', 1, 2)).toBe(false);
  expect(n.book(factory, 'infantry', 1, 3)).toBe(true);
  expect(n.book(factory, 'infantry', 1, 1)).toBe(true);
  expect(n.book(factory, 'tank', 1, 1)).toBe(false);
  n.produced(1, 2, factory, 'infantry');
  n.produced(2, 3, factory, 'tank');
  n.produced(2, 4, { x: 1, y: 0 }, 'infantry');
  expect(n.queue.map((r) => r.due)).toEqual([2, 4]);
  n.produced(2, 5, factory, 'infantry');
  n.sync(s);
  expect(n.queue.map((r) => r.due)).toEqual([4]);
  n.sync({ ...s, count: 4 });
  n.sync({ ...s, count: 4 });
  expect(n.queue.map((r) => r.due)).toEqual([2, 4]);
  n.produced(2, 5, factory, 'infantry');
  n.sync({ ...s, round: 3, count: 7 });
  n.sync({ ...s, count: 4 });
  expect(n.queue.map((r) => r.due)).toEqual([4]);
});

it('follows a favorite to its carrier and drops destroyed units', () => {
  const n = new ArmyNotes(),
    s = source();
  n.favorites.add('1');
  n.favorites.add('gone');
  n.sync(s);
  expect([...n.favorites]).toEqual(['1']);
  expect(deployedPosition(s.units, s.units[0]!)).toBe(s.units[1]);
  expect(deployedPosition([], s.units[0]!)).toBeUndefined();
  n.sync({ ...s, units: [] });
  expect(n.favorites.size).toBe(0);
});

it('keeps notes private across hotseat handoffs, confirms charges and clears them for a fresh match', () => {
  const view = new ArmyOrganizer(),
    s = source(),
    host = document.createElement('section');
  const draw = () => {
    host.innerHTML = view.render('1');
  };
  const act = (action: string) => {
    view.act(action, host)?.();
    draw();
  };
  view.bind(s, true);
  draw();
  const kind = host.querySelector<HTMLSelectElement>('[data-roster=kind]')!;
  kind.value = '1';
  view.change(kind);
  view.bind({ ...s }, true);
  draw();
  expect(host.querySelector<HTMLSelectElement>('[data-roster=kind]')!.value).toBe('1');
  kind.value = '0';
  view.change(kind);
  draw();
  act('book');
  act('book');
  expect(host.textContent).toContain('already booked');
  act('add');
  expect(view.shortcuts()).toContain('Aboard');
  act('visit-0');
  expect(s.visit).toHaveBeenCalledWith(s.units[1]);
  view.bind(undefined, true);
  expect(view.tab() + view.shortcuts() + view.render()).toBe('');
  view.bind({ ...s, army: 'army2' }, true);
  expect(view.shortcuts()).toBe('');
  expect(view.render()).not.toContain('Scheduled');
  view.bind({ ...s, round: 3 }, true);
  draw();
  expect(view.tab()).toContain('Due 1');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  try {
    act('build-0');
    expect(s.produce).not.toHaveBeenCalled();
    act('build-0');
    expect(s.produce).toHaveBeenCalledTimes(1);
    view.produced(s.match, s.army, 3, 6, factory, 'infantry');
    expect(view.tab()).not.toContain('Due 1');
    view.bind({ ...s, round: 3 }, true);
    draw();
    act('drop-0');
    act('remove-0');
    expect(view.shortcuts()).toBe('');
    act('book');
    act('add');
    view.bind({ ...s, match: {} }, false);
    expect(view.shortcuts()).toBe('');
    expect(view.render()).not.toContain('予約中');
  } finally {
    confirm.mockRestore();
  }
});

it('ties field names to the own roster without modifying the deployed unit or its campaign identity', () => {
  const s = source(),
    n = new ArmyNotes();
  const veteran = { ...s.units[0]!, callsign: 'Veteran' };
  const units = [veteran, s.units[1]!];
  expect(n.rename('enemy', 'Other', units)).toBe('invalid');
  for (const invalid of ['  ', 'ab\u0000c', '名'.repeat(33)]) expect(n.rename('1', invalid, units)).toBe('invalid');
  expect(n.rename('1', '  Swift  ', units)).toBeUndefined();
  expect(n.rename('2', 'swift', units)).toBe('duplicate');
  expect(n.names.get('1')).toBe('Swift');
  expect(n.rename('1', 'Eagle', units)).toBeUndefined();
  expect(veteran.callsign).toBe('Veteran');
  n.sync(s);
  expect(n.names.get('1')).toBe('Eagle');
  n.sync({ ...s, units: units.slice(1) });
  expect(n.names.size).toBe(0);
});

it('offers the selected unit first and safely reflects changes in roster labels only in its own army', () => {
  const view = new ArmyOrganizer(),
    s = source(),
    host = document.createElement('section');
  view.bind(s, true);
  const draw = () => {
    host.innerHTML = view.groupPanel('2');
  };
  const names = () => host.querySelector<HTMLSelectElement>('[data-roster=naming]')!;
  const save = (name: string) => {
    host.querySelector<HTMLInputElement>('[data-unit-name]')!.value = name;
    view.act('rename', host);
    draw();
  };
  draw();
  expect(names().value).toBe('1');
  save('<Fox>');
  expect(view.nickname('2')).toBe('<Fox>');
  expect(view.nameplate('2')).toContain('&lt;Fox&gt;');
  expect(view.render()).toContain('&lt;Fox&gt;');
  expect(host.querySelector('fox')).toBeNull();
  names().value = '0';
  view.change(names());
  draw();
  save(' ');
  expect(host.textContent).toContain('Enter a name');
  save('<fox>');
  expect(host.textContent).toContain('Name already in use');
  save('Sparrow');
  expect(view.nickname('1')).toBe('Sparrow');
  view.act('unname', host);
  expect(view.nameplate('1')).toBe('');
  view.bind({ ...s, army: 'army2' }, true);
  expect(view.nickname('2')).toBeUndefined();
  view.bind(s, true);
  expect(view.nickname('2')).toBe('<Fox>');
  view.bind(undefined, true);
  expect(view.nickname('2')).toBeUndefined();
  view.bind({ ...s, match: {} }, true);
  expect(view.nickname('2')).toBeUndefined();
});
