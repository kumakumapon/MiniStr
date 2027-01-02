import { expect, it, vi } from 'vitest';
import { createBoard, createGameState } from '../game/state';
import { runMissions, type CommandPost } from './commander';

const targets = [0, 3, 4, 6].map((x) => [{ x, y: 0 }]);
function fixture() {
  const state = createGameState(createBoard(7, 1));
  state.units = ['guard', 'left', 'right'].map((id, x) => ({ id, owner: 'red', kind: 'infantry', position: { x, y: 0 }, hp: 100, hasActed: false, hasMoved: false }));
  const own = new Set(state.units.map((u) => u.id));
  const orders: string[] = [];
  const post: CommandPost<{ type: 'move'; unitId: string; x: number }> = {
    match: {},
    army: 'red',
    ready: 3,
    current: () => true,
    cancel: vi.fn(),
    plan: async () => {
      throw Error('Unexpected automatic order');
    },
    targets,
    groups: [{ name: 'left', members: ['left'] }],
    observe: () => ({ state, own, inspect: () => undefined }),
    advance: (line, members) => {
      const unitId = members?.values().next().value;
      if (unitId) return { type: 'move', unitId, x: line[0]!.x };
    },
    apply(c) {
      orders.push(c.unitId);
      state.units.find((u) => u.id === c.unitId)!.position = { x: c.x, y: 0 };
      return true;
    },
  };
  const tasks = targets.map((line, i) => ({
    path: JSON.stringify(line),
    mission: i === 0 ? ('guard' as const) : ('march' as const),
    group: i === 1 || i === 2 ? 'left' : undefined,
    report: '',
  }));
  return { post, tasks, orders };
}
it('keeps the guard, skips a reused group and continues with the remaining army', async () => {
  const { post, tasks, orders } = fixture();
  // Guard already on station. The other two start outside its perimeter.
  post.observe!()!.state.units[1]!.position = { x: 5, y: 0 };
  const reports: string[] = [];
  vi.useFakeTimers();
  try {
    const job = runMissions(
      post,
      tasks,
      new AbortController().signal,
      () => {},
      (_, i, s) => reports.push(i + s),
    );
    await vi.runAllTimersAsync();
    await job;
    expect(orders).toEqual(['left', 'right']);
    expect(reports).toEqual(['0holding', '1complete', '2reserved', '3complete']);
  } finally {
    vi.useRealTimers();
  }
});
it('skips a missing group without falling back to all units and stops on failure or cancellation', async () => {
  const { post, tasks } = fixture();
  const finish = vi.fn();
  post.apply = vi.fn(() => false);
  const controller = new AbortController();
  const queue = [{ ...tasks[1]!, group: 'gone' }, tasks[2]!, tasks[3]!];
  await runMissions(post, queue, controller.signal, () => {}, finish);
  expect(finish.mock.calls.map((c) => c[2])).toEqual(['interrupted', 'failed']);
  controller.abort();
  await runMissions(post, queue, controller.signal, () => {}, finish);
  expect(post.apply).toHaveBeenCalledTimes(1);
});

it('substitutes one reachable free unit without redirecting a guard or changing the saved group', async () => {
  const { post, tasks, orders } = fixture();
  post.observe!()!.state.units[1]!.position = { x: 5, y: 0 };
  const missing = { ...tasks[1]!, group: 'lost' };
  const finish = vi.fn();
  await runMissions(post, [tasks[0]!, missing, tasks[2]!], new AbortController().signal, () => {}, finish, { replace: true, chain: true });
  expect(orders).toEqual(['right', 'left']);
  expect(finish.mock.calls[1]?.[4]).toBe('right');
  expect(missing.group).toBe('lost');
});
it('leaves later orders pending when an earlier mission needs attention', async () => {
  const { post, tasks, orders } = fixture();
  const finish = vi.fn();
  await runMissions(post, [{ ...tasks[1]!, group: 'gone' }, tasks[2]!], new AbortController().signal, () => {}, finish, { chain: true });
  expect(finish).toHaveBeenCalledOnce();
  expect(orders).toEqual([]);
});
