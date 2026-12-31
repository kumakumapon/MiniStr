import { describe, expect, it, vi } from 'vitest';
import { delegate, openCommander, type CommandPost } from './commander';

function fixture() {
  const post = {
    match: {},
    army: 'red',
    ready: 2,
    current: vi.fn(() => true),
    plan: vi.fn<CommandPost<{ type: string }>['plan']>(async () => ({ type: 'move' })),
    apply: vi.fn(() => true),
    cancel: vi.fn(),
    legacy: false,
    scene: vi.fn(() => false),
  };
  const controller = new AbortController();
  const progress = vi.fn();
  const run = (single = false) => delegate(post, 'offensive', single, controller.signal, progress);
  return { post, controller, progress, run };
}
describe('commander delegation', () => {
  it('issues a single order with the selected policy, keeping old rules balanced', async () => {
    const { post, run, progress } = fixture();
    expect(await run(true)).toBe('single');
    expect(post.plan).toHaveBeenCalledWith('offensive');
    expect(progress).toHaveBeenCalledWith(1, { type: 'move' });
    post.legacy = true;
    expect(await run(true)).toBe('single');
    expect(post.plan).toHaveBeenLastCalledWith('balanced');
  });
  it('lets a scene finish and returns to the human before the turn changes', async () => {
    vi.useFakeTimers();
    try {
      const { post, run, progress } = fixture();
      post.scene.mockReturnValueOnce(true);
      post.plan.mockResolvedValueOnce({ type: 'move' }).mockResolvedValueOnce({ type: 'capture' }).mockResolvedValueOnce({ type: 'endTurn' });
      const pending = run();
      await vi.advanceTimersByTimeAsync(360);
      expect(post.apply).toHaveBeenCalledTimes(1);
      await vi.runAllTimersAsync();
      expect(await pending).toBe('done');
      expect(post.apply).toHaveBeenCalledTimes(2);
      expect(progress).toHaveBeenLastCalledWith(2, { type: 'capture' });
    } finally {
      vi.useRealTimers();
    }
  });
  it('drops a late proposal after interruption or a change of position', async () => {
    for (const reason of ['abort', 'stale']) {
      const { post, controller, run } = fixture();
      const pending = run();
      if (reason === 'abort') controller.abort();
      else post.current.mockReturnValue(false);
      expect(await pending).toBe('stopped');
      expect(post.cancel).toHaveBeenCalledTimes(reason === 'abort' ? 1 : 0);
      expect(post.apply).not.toHaveBeenCalled();
    }
  });
  it('stops at the limit or a rejected order without a fallback or administrative commands', async () => {
    const { post, run } = fixture();
    for (const type of ['resume', 'cancelReservation', 'surrender']) {
      post.plan.mockResolvedValueOnce({ type });
      expect(await run()).toBe('failed');
    }
    expect(post.apply).not.toHaveBeenCalled();
    post.apply.mockReturnValueOnce(false);
    expect(await run()).toBe('failed');
    post.plan.mockRejectedValueOnce(Error('worker'));
    expect(await run()).toBe('failed');
    vi.useFakeTimers();
    try {
      const batch = run();
      await vi.runAllTimersAsync();
      expect(await batch).toBe('limit');
    } finally {
      vi.useRealTimers();
    }
  });
  it('remembers policy only within an army and match, and closes safely on backgrounding', async () => {
    const { post } = fixture();
    const root = document.createElement('div');
    const open = () => {
      openCommander(post, true, 'Red', root);
      const box = document.querySelector<HTMLDialogElement>('#commander')!;
      expect(box.querySelector('header span')?.textContent).toBe('Red');
      return box;
    };
    const methods = HTMLDialogElement.prototype;
    const show = methods.showModal,
      close = methods.close;
    methods.showModal = function () {
      this.open = true;
    };
    methods.close = function () {
      this.open = false;
    };
    try {
      let box = open();
      const input = box.querySelector('select')!;
      input.value = 'defensive';
      input.dispatchEvent(new Event('change'));
      expect(box.querySelector('.commander-hint')?.textContent).toContain('exposure');
      box.querySelector<HTMLButtonElement>('[data-delegate="one"]')!.click();
      await vi.waitFor(() => expect(box.isConnected).toBe(false));
      box = open();
      expect(box.querySelector('select')?.value).toBe('defensive');
      post.plan.mockResolvedValueOnce({ type: 'endTurn' });
      box.querySelector<HTMLButtonElement>('[data-delegate="rest"]')!.click();
      await vi.waitFor(() => expect(box.querySelector('output')?.textContent).toContain('No further orders'));
      box.querySelector<HTMLButtonElement>('[data-delegate="stop"]')!.click();
      post.army = 'blue';
      box = open();
      expect(box.querySelector('select')?.value).toBe('balanced');
      box.dispatchEvent(new Event('cancel'));
      post.army = 'red';
      post.match = {};
      box = open();
      expect(box.querySelector('select')?.value).toBe('balanced');
      window.dispatchEvent(new Event('pagehide'));
      expect(box.isConnected).toBe(false);
    } finally {
      document.querySelector<HTMLButtonElement>('#commander [data-delegate="stop"]')?.click();
      methods.showModal = show;
      methods.close = close;
    }
  });
});

it('never delegates another group, cargo or spending for a scoped order', async () => {
  for (const order of [{ type: 'move', unitId: 'one' }, { type: 'move', unitId: 'other' }, { type: 'produce' }, { type: 'embark', unitId: 'one' }]) {
    const { post, controller, progress } = fixture();
    post.plan.mockResolvedValue(order);
    await delegate(post, 'defensive', true, controller.signal, progress, new Set(['one']));
    expect(post.apply).toHaveBeenCalledTimes(order.type === 'move' && order.unitId === 'one' ? 1 : 0);
  }
});

it('switches between saved missions, replaces duplicates and enforces the per-army limit', () => {
  const { post } = fixture();
  const targets = Array.from({ length: 9 }, (_, x) => [{ x, y: 1 }]);
  const root = document.createElement('div');
  const open = () => {
    openCommander({ ...post, targets, groups: [{ name: 'West', members: ['unit'] }], advance: () => undefined }, true, 'Red', root);
    return document.querySelector<HTMLDialogElement>('#commander')!;
  };
  const proto = HTMLDialogElement.prototype;
  const { showModal, close } = proto;
  proto.showModal = function () {
    this.open = true;
  };
  proto.close = function () {
    this.open = false;
  };
  try {
    let box = open();
    const select = (key: string, value: string) => {
      const field = box.querySelector<HTMLSelectElement>('#commander-' + key)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
    };
    const click = (key: string) => box.querySelector<HTMLButtonElement>(key)!.click();
    click('#mission-add');
    expect(box.querySelector('output')!.textContent).toContain('Choose a destination');
    select('scope', '0');
    select('mission', 'guard');
    for (let i = 0; i < 9; i++) {
      select('destination', String(i));
      click('#mission-add');
    }
    expect(box.querySelector('output')!.textContent).toContain('Maximum eight');
    select('destination', '0');
    click('#mission-add');
    expect(box.querySelectorAll('.commander-missions > div')).toHaveLength(8);
    click('[data-delegate=stop]');
    box = open();
    expect(box.querySelector<HTMLSelectElement>('#commander-destination')!.value).toBe('0');
    expect(box.querySelector<HTMLSelectElement>('#commander-mission')!.value).toBe('guard');
    click('.commander-missions > div:last-child button');
    expect(box.querySelector<HTMLSelectElement>('#commander-destination')!.value).toBe('1');
    click('.commander-missions > div:last-child button:last-child');
    expect(box.querySelectorAll('.commander-missions > div')).toHaveLength(7);
    expect(post.apply).not.toHaveBeenCalled();
  } finally {
    document.querySelector<HTMLButtonElement>('#commander [data-delegate=stop]')?.click();
    proto.showModal = showModal;
    proto.close = close;
  }
});
