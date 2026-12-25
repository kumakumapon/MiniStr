import { afterEach, expect, it } from 'vitest';
import { defaultMusicSettings } from './music';
import { renderMusicControls, syncMusicControls } from './musicControls';
import { setLocale } from './locale';

afterEach(() => {
  setLocale('ja');
  document.body.innerHTML = '';
});

it.each(['ja', 'en'] as const)('renders both army choices and preview controls in %s', (locale) => {
  setLocale(locale);
  document.body.innerHTML = renderMusicControls(defaultMusicSettings, 'title-music', true);
  expect(Array.from(document.querySelectorAll('#title-music-arrangement option'), (option) => option.textContent)).toEqual(
    locale === 'en' ? ['Original', 'Arrangement 1', 'Rock arrangement', 'Marching Band'] : ['原曲', 'アレンジ1', 'ロックアレンジ', 'マーチ（行進曲）'],
  );
  expect(document.querySelector<HTMLSelectElement>('#title-music-arrangement')!.value).toBe('original');
  expect(document.querySelectorAll('#title-music-track option')).toHaveLength(9);
  expect(document.querySelectorAll('#title-music-blue-track option')).toHaveLength(9);
  expect(document.querySelector('#title-music-preview-blue')).not.toBeNull();
  expect(document.body.textContent).toContain(locale === 'en' ? 'Blaze (Rock' : '烈火（ロック');
  expect(document.querySelector('#title-music-track option[value="night-patrol"]')?.textContent).toBe(
    locale === 'en' ? 'Night Patrol (Rock · 132 BPM)' : '夜間偵察（ロック・132 BPM）',
  );
  expect(document.querySelector('#title-music-blue-track option[value="wave-signal"]')?.textContent).toBe(
    locale === 'en' ? 'Wave Signal (March · 6/8 · dotted quarter = 108 BPM)' : '波間の通信（行進曲・6/8拍子・付点四分音符＝108 BPM）',
  );
});

it('synchronizes both surfaces without replacing a focused control', () => {
  document.body.innerHTML = renderMusicControls() + renderMusicControls(undefined, 'title-music');
  const select = document.querySelector<HTMLSelectElement>('#title-music-track')!;
  select.focus();
  syncMusicControls(document, { ...defaultMusicSettings, arrangement: 'rock', fieldTrack: 'rock-red', blueFieldTrack: 'drive', muted: true, volume: 0.4, armyTracks: false });
  expect(document.activeElement).toBe(select);
  for (const prefix of ['music', 'title-music']) {
    expect(document.querySelector<HTMLSelectElement>(`#${prefix}-arrangement`)!.value).toBe('rock');
    expect(document.querySelector<HTMLSelectElement>(`#${prefix}-track`)!.value).toBe('rock-red');
    expect(document.querySelector<HTMLSelectElement>(`#${prefix}-blue-track`)!.disabled).toBe(true);
    expect(document.querySelector<HTMLInputElement>(`#${prefix}-volume`)!.value).toBe('40');
    expect(document.querySelector<HTMLInputElement>(`#${prefix}-muted`)!.checked).toBe(false);
  }
  expect(() => syncMusicControls(document.createElement('div'), defaultMusicSettings)).not.toThrow();
});
