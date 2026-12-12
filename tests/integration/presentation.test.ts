import { openTitlePanel } from './titleNavigation';
import { afterEach, expect, it, vi } from 'vitest';
// @ts-expect-error Optional JSDOM declarations are not shipped by the application.
import { JSDOM } from 'jsdom';
import { distributedSource } from './distributedSource';

const source = distributedSource();
let dom: JSDOM;
function launch(locale = 'ja') {
  dom = new JSDOM('<div id="app"></div>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  Object.assign(dom.window, { structuredClone, TextEncoder, TextDecoder });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.confirm = () => true;
  dom.window.localStorage.setItem('ministr.locale', locale);
  dom.window.localStorage.setItem('ministr.music.settings', JSON.stringify({ muted: true, volume: 0.37, fieldTrack: 'mist' }));
  dom.window.eval(source);
  return dom.window.document;
}
function change(selector: string, value: string, event = 'change') {
  const element = dom.window.document.querySelector(selector);
  element.value = value;
  element.dispatchEvent(new dom.window.Event(event, { bubbles: true }));
}
afterEach(() => dom?.window.close());

it('keeps the unit brief stable until the delayed touch compatibility click', async () => {
  const document = launch('en');
  await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'));
  document.querySelector('#title-training').click();
  document.querySelector('#begin-operation').click();
  const tile = document.querySelector('.tile .unit.red').closest('.tile');
  const brief = document.querySelector('#unit-brief').innerHTML;
  tile.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }));
  tile.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true }));
  // Chrome can dispatch compatibility focus/click in a later task after touchend.
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));
  tile.focus();
  expect(document.querySelector('#unit-brief').innerHTML).toBe(brief);
  tile.click();
  expect(document.querySelectorAll('.selected-marker')).toHaveLength(1);
  expect(document.querySelector('#unit-brief').innerHTML).not.toBe(brief);
});

it.each(['ja', 'en'])('migrates preferences and synchronizes title and match controls in %s', async (locale) => {
  const document = launch(locale);
  if (locale === 'en') await vi.waitFor(() => expect(document.documentElement.lang).toBe(locale));
  openTitlePanel(dom.window.document, 'settings');
  expect(document.querySelector('#title-music-track').value).toBe('mist');
  expect(document.querySelector('#title-music-volume').value).toBe('37');
  expect(document.querySelector('#title-music-muted').checked).toBe(false);
  expect(document.querySelector('#title-music-arrangement').value).toBe('original');
  change('#title-music-arrangement', 'arrange1');
  expect(document.querySelector('#music-arrangement').value).toBe('arrange1');
  expect(document.querySelector('#title-four-music-arrangement').value).toBe('arrange1');
  change('#title-four-music-arrangement', 'rock');
  expect(document.querySelector('#title-music-arrangement').value).toBe('rock');
  const control = document.querySelector('#title-music-track');
  control.focus();
  change('#title-music-track', 'rock-red');
  expect(document.activeElement).toBe(control);
  expect(document.querySelector('#music-track').value).toBe('rock-red');
  change('#title-music-blue-track', 'drive');
  change('#title-music-volume', '61', 'input');
  const checkbox = document.querySelector('#title-music-army-tracks');
  checkbox.checked = false;
  checkbox.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  expect(document.querySelector('#music-blue-track').disabled).toBe(true);
  expect(document.querySelector('#title-music-blue-track').disabled).toBe(true);
  expect(JSON.parse(dom.window.localStorage.getItem('ministr.music.settings'))).toEqual({
    muted: true,
    volume: 0.61,
    arrangement: 'rock',
    fieldTrack: 'rock-red',
    armyTracks: false,
    blueFieldTrack: 'drive',
  });
  expect(document.querySelector('.music-controls').textContent).toContain(locale === 'en' ? 'Red army / shared track' : '赤軍・共通曲');
});

it('reports storage failure while keeping the current settings and stored preferences', async () => {
  const document = launch('en');
  await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'));
  const previous = dom.window.localStorage.getItem('ministr.music.settings');
  const original = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = function (key: string, value: string) {
    if (key === 'ministr.music.settings') throw Error('QuotaExceededError');
    original.call(this, key, value);
  };
  openTitlePanel(dom.window.document, 'settings');
  change('#title-music-track', 'rock-red');
  expect(document.querySelector('#music-track').value).toBe('rock-red');
  change('#title-music-arrangement', 'rock');
  expect(document.querySelector('#title-four-music-arrangement').value).toBe('rock');
  expect(document.querySelector('#title-music-settings .music-settings-notice').textContent).toContain('Unable to save BGM settings');
  expect(dom.window.localStorage.getItem('ministr.music.settings')).toBe(previous);
});

it('keeps the current game and its recorded rule when changing title BGM', () => {
  const document = launch();
  document.querySelector('#title-training').click();
  document.querySelector('#begin-operation').click();
  document.querySelector('#save').click();
  const before = JSON.parse(dom.window.localStorage.getItem('ministr.save.manual'));
  document.querySelector('#open-title').click();
  openTitlePanel(dom.window.document, 'settings');
  change('#title-music-track', 'rock-red');
  change('#title-music-arrangement', 'arrange1');
  openTitlePanel(dom.window.document, 'home');
  document.querySelector('#title-resume').click();
  document.querySelector('#save').click();
  const after = JSON.parse(dom.window.localStorage.getItem('ministr.save.manual'));
  expect(after.gameState).toEqual(before.gameState);
  expect(after.initialState).toEqual(before.initialState);
  expect(after.commands).toEqual(before.commands);
  expect(after.gameState.ruleVersion).toBe(13);
});
