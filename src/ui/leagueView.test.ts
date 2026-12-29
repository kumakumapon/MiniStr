import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LEAGUE_KEY, type Fixture } from '../game/leagueArchive';
import { openLeague } from './leagueView';
import { setLocale } from './locale';
import { createBrowserStorage } from './storage';

class MatchWorker {
  static current: MatchWorker;
  fixture!: Fixture;
  onmessage!: (message: MessageEvent) => void;
  terminate = vi.fn();
  postMessage(fixture: Fixture) {
    MatchWorker.current = this;
    this.fixture = fixture;
  }
  complete() {
    this.onmessage(new MessageEvent('message', { data: { result: { winner: this.fixture.seats[0], rounds: 12 } } }));
  }
}

const get = <T extends HTMLElement = HTMLButtonElement>(selector: string) => document.querySelector<T>(selector)!;
const change = (selector: string, value: string) => {
  const input = get<HTMLSelectElement | HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event(input.tagName === 'INPUT' ? 'input' : 'change'));
};
const methods = HTMLDialogElement.prototype;
const { showModal, close } = methods;
beforeEach(() => {
  setLocale('en');
  methods.showModal = function () {
    this.open = true;
  };
  methods.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.stubGlobal('Worker', MatchWorker);
});
afterEach(() => {
  document.querySelector<HTMLDialogElement>('#cpu-league')?.close();
  methods.showModal = showModal;
  methods.close = close;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  setLocale('ja');
});

it('resumes only the unfinished matches, keeps the selected lineup and lets users inspect or remove a final result', () => {
  const open = () =>
    openLeague(
      createBrowserStorage(() => localStorage),
      () => true,
    );
  open();
  change('#league-count', '3');
  change('#league-map', 'outpost');
  change('#league-mode', 'policies');
  change('#league-seed', '33');
  get('#league-run').click();
  const first = MatchWorker.current;
  first.onmessage(new MessageEvent('message', { data: { round: 8 } }));
  expect(get('#league-status').textContent).toContain('R8');
  first.complete();
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  get('#league-stop').click();
  expect(first.terminate).not.toHaveBeenCalled();
  get('#league-stop').click();
  expect(first.terminate).toHaveBeenCalledOnce();
  first.complete();
  expect(get('#league-status').textContent).toContain('1 / 3');
  get('#league-close').click();
  open();
  expect(get('#league-run').textContent).toBe('Resume league');
  expect(get('#league-seed').value).toBe('33');
  expect(get('#league-mode').value).toBe('policies');
  expect(get('#league-map').value).toBe('outpost');
  change('#league-count', '2');
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  get('#league-run').click();
  get('[data-league-view="pending"]').click();
  get('#league-run').click();
  expect(MatchWorker.current.fixture).toEqual({ seats: ['offense', 'defense', 'hard'], map: 'outpost', seed: 33 });
  MatchWorker.current.complete();
  MatchWorker.current.complete();
  expect(get('#league-history summary').textContent).toBe('Results history (1)');
  expect(get('#league-pending').textContent).toBe('');
  change('#league-count', '2');
  get('[data-league-view="0"]').click();
  expect(get('#league-status').textContent).toContain('Final · Winner');
  expect(get('#league-run').textContent).toBe('Run again');
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  get('[data-league-delete="0"]').click();
  get('[data-league-delete="0"]').click();
  expect(get('#league-history').hidden).toBe(true);
  expect(get('#league-run').textContent).toBe('Start league');
});

it('protects unreadable data and unsaved results, retries a checkpoint and rejects an impossible worker winner', () => {
  localStorage.setItem(LEAGUE_KEY, 'broken');
  let writable = true;
  openLeague(
    createBrowserStorage(() => localStorage),
    () => writable,
  );
  expect(get('#league-run').disabled).toBe(true);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  get('#league-retry').click();
  expect(localStorage.getItem(LEAGUE_KEY)).toBe('broken');
  get('#league-retry').click();
  writable = false;
  get('#league-run').click();
  MatchWorker.current.complete();
  expect(get('#league-storage').textContent).toContain('Could not save');
  vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
  get('#league-close').click();
  expect(get<HTMLDialogElement>('#cpu-league').open).toBe(true);
  MatchWorker.current.onmessage(new MessageEvent('message', { data: { result: { winner: 'defense', rounds: 1 } } }));
  expect(get('#league-status').textContent).toContain('Calculation stopped');
  expect(get('[data-league-delete="pending"]').disabled).toBe(true);
  writable = true;
  get('#league-retry').click();
  expect(get('#league-storage').textContent).toBe('');
  expect(JSON.parse(localStorage.getItem(LEAGUE_KEY)!).pending.results).toEqual([{ winner: 'easy', rounds: 12 }]);
  get('[data-league-delete="pending"]').click();
  expect(get('#league-pending').textContent).toBe('');
});

it('retains the team format, pairing results and expanded map on a repeated league', () => {
  openLeague(
    createBrowserStorage(() => localStorage),
    () => true,
  );
  change('#league-count', 'teams');
  change('#league-map', 'marsh');
  get('#league-run').click();
  expect(MatchWorker.current.fixture).toMatchObject({ teams: true, map: 'marsh' });
  for (let i = 0; i < 12; i++) MatchWorker.current.complete();
  expect(get('#league-sites').textContent).toContain('12/12 · 1+3 12 – 0 2+4');
  expect(get('#league-sites').textContent).toContain('Partner win rates');
  expect(get('#league-sites').textContent).toContain('2/4 (50%)');
  expect(get('#league-history').textContent).toContain('Fixed teams');
  change('#league-count', '3');
  get('[data-league-repeat="0"]').click();
  expect(get('#league-count').value).toBe('teams');
  expect(MatchWorker.current.fixture).toMatchObject({ teams: true, map: 'marsh' });
  MatchWorker.current.complete();
  expect(get('#league-pairs').textContent).toContain('Matched 1/1');
  get('#league-stop').click();
});

it('restores the solo lineup, aid and individual scores across an interruption and a repeat', () => {
  const open = () =>
    openLeague(
      createBrowserStorage(() => localStorage),
      () => true,
    );
  open();
  change('#league-count', 'assisted');
  change('#league-mode', 'policies');
  change('#league-map', 'canyon');
  expect(get('#league-format').textContent).toContain('3,000G');
  get('#league-run').click();
  for (let i = 0; i < 7; i++) MatchWorker.current.complete();
  get('#league-stop').click();
  get('#league-close').click();
  open();
  expect(get('#league-count').value).toBe('assisted');
  expect(get('#league-mode').value).toBe('policies');
  get('#league-run').click();
  expect(MatchWorker.current.fixture).toMatchObject({ teams: 'assisted', solo: 1, map: 'canyon' });
  for (let i = 7; i < 18; i++) MatchWorker.current.complete();
  expect(get('#league-sites').textContent).toContain('Solo 6 – 12 Allies');
  expect(get('#league-sites').textContent).toContain('Solo win rates');
  expect(get('#league-entries').textContent).toContain('1 vs 2 with aid');
  change('#league-count', 'solo');
  get('[data-league-repeat="0"]').click();
  expect(MatchWorker.current.fixture).toMatchObject({ teams: 'assisted', solo: 0, map: 'canyon' });
  get('#league-stop').click();
});
