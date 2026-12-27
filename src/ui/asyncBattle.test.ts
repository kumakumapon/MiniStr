import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASYNC_KEY, advanceAsyncMatch, createAsyncMatch, exportTurn, parseAsyncMatch, serializeAsyncMatch } from '../game/asyncTurns';
import { valueOf } from '../game/operations.fixture';
import { AsyncBattle, exchange } from './asyncBattle';
import { createBrowserStorage } from './storage';
import { downloadJson } from './download';

vi.mock('./download', () => ({ downloadJson: vi.fn() }));
const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
const red = valueOf(createAsyncMatch(id, 'red'));
const pass = valueOf(advanceAsyncMatch(red, [{ type: 'endTurn' }]));
const file = valueOf(exportTurn(pass));
const get = (name: string) => document.querySelector<HTMLButtonElement>('#async-' + name)!;
const methods = HTMLDialogElement.prototype;
const { showModal, close } = methods;
beforeEach(() => {
  methods.showModal = function () {
    this.open = true;
  };
  methods.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(() => {
  document.querySelector<HTMLDialogElement>('#async-lobby')?.close();
  methods.showModal = showModal;
  methods.close = close;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

function fixture(en = false) {
  const writable = vi.fn(() => true);
  const storage = createBrowserStorage(() => localStorage, writable);
  const play = vi.fn<(battle: AsyncBattle) => void>();
  const back = vi.fn();
  const open = () => exchange(storage, writable, en, play, back);
  const read = async (raw: string) => {
    const input = document.querySelector<HTMLInputElement>('#async-file')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [{ size: raw.length, text: async () => raw }] });
    await input.onchange!.call(input, new Event('change'));
  };
  return { storage, writable, play, back, open, read };
}

describe('asynchronous turn exchange', () => {
  it('joins only with consent and a valid ID, then validates the preview again on accept', async () => {
    const { storage, writable, play, open, read } = fixture(true);
    open();
    expect(get('join').disabled).toBe(true);
    get('consent').click();
    get('join-id').value = 'invalid';
    get('join').click();
    expect(get('status').dataset.error).toBe('id');
    expect(storage.getItem(ASYNC_KEY)).toBeNull();
    get('join-id').value = id;
    get('join').click();
    const original = storage.getItem(ASYNC_KEY);
    await read(JSON.stringify({ ...JSON.parse(file), ruleVersion: 18 }));
    expect(get('status').dataset.error).toBe('version');
    await read(file);
    get('cancel').click();
    expect(get('accept')).toBeNull();
    await read(file);
    writable.mockReturnValue(false);
    get('accept').click();
    expect(get('status').dataset.error).toBe('unavailable');
    expect(storage.getItem(ASYNC_KEY)).toBe(original);
    expect(play).not.toHaveBeenCalled();
    writable.mockReturnValue(true);
    get('accept').click();
    expect(play).toHaveBeenCalledOnce();
    const battle = play.mock.calls[0]![0];
    expect(battle.position()).toMatchObject({ humanPlayer: 'blue', commands: pass.turns[0] });
    expect(battle.banner()).toContain('Turn 2');
    expect(battle.commit([{ type: 'endTurn' }])).toBeUndefined();
    expect(battle.playing).toBe(false);
    expect(valueOf(parseAsyncMatch(storage.getItem(ASYNC_KEY)!)).turns).toHaveLength(2);
  });

  it('preserves the entire draft when a batch fails or the slot changes', () => {
    const { storage, open, play } = fixture();
    const original = serializeAsyncMatch(red);
    storage.setItem(ASYNC_KEY, original);
    open();
    get('resume').click();
    const battle = play.mock.calls[0]![0];
    const wait = { type: 'wait', unitId: 'r1' } as const;
    expect(battle.commit([wait, wait])).toBeTruthy();
    expect(storage.getItem(ASYNC_KEY)).toBe(original);
    vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
      throw Error('quota');
    });
    expect(battle.commit([wait])).toContain('保存できず');
    expect(battle.position().commands).toEqual([]);
    expect(battle.commit([wait, { type: 'wait', unitId: 'r2' }])).toBeUndefined();
    expect(battle.position().commands).toHaveLength(2);
    localStorage.setItem(ASYNC_KEY, original);
    expect(battle.commit([{ type: 'endTurn' }])).toBeTruthy();
    expect(battle.position().commands).toHaveLength(2);
    expect(localStorage.getItem(ASYNC_KEY)).toBe(original);
  });

  it('re-exports the same sealed turn and refuses accidental replacement', () => {
    const { storage, open, back } = fixture();
    const original = serializeAsyncMatch(pass);
    storage.setItem(ASYNC_KEY, original);
    open();
    get('export').click();
    expect(downloadJson).toHaveBeenCalledWith(`MiniStr-${id}-1.json`, file);
    get('new').click();
    get('consent').click();
    get('join-id').value = id;
    get('join').click();
    expect(get('status').dataset.error).toBe('duplicate');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    get('join-id').value = id.slice(0, -1) + '1';
    get('join').click();
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(storage.getItem(ASYNC_KEY)).toBe(original);
    get('return').click();
    get('close').click();
    expect(back).toHaveBeenCalledOnce();
  });

  it('offers raw recovery without loading or rewriting damaged orders', () => {
    const { storage, open } = fixture();
    storage.setItem(ASYNC_KEY, '{bad');
    open();
    expect(get('resume')).toBeNull();
    get('raw').click();
    expect(downloadJson).toHaveBeenCalledWith('ministr-async-raw.json', '{bad');
    expect(storage.getItem(ASYNC_KEY)).toBe('{bad');
  });
});
