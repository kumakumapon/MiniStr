import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { openTitlePanel } from './helpers/titleNavigation';

const optionalScript =
  /\/(?:fourArmyScreen|fourArmySpectatorSave|fourArmyFileCodec|fourArmyEngine|fourArmyCpu|startingSites|expandedBattleMap|multiplayerPreview|englishDisplay|backupValidation|restorePrompts|asyncTurns|asyncBattle)-[^/]+\.js$/;

test('Japanese title and ordinary two-army play only request their own code', async ({ page }) => {
  const scripts = new Set<string>();
  const loaded: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.js')) scripts.add(basename(path));
    if (optionalScript.test(path)) loaded.push(request.url());
  });

  await page.goto('/');
  // Count preloaded dependencies too. Splitting the entry alone must not hide growth.
  const initial = [...scripts].map((file) => readFileSync('dist/assets/' + file));
  expect(initial.length).toBeGreaterThan(0);
  for (const script of initial) expect(script.length).toBeLessThanOrEqual(500_000);
  expect(initial.reduce((sum, script) => sum + gzipSync(script).length, 0)).toBeLessThan(239_000);

  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#begin-operation').click();
  await expect(page.locator('.board .tile').first()).toBeVisible();
  expect(loaded).toEqual([]);

  await page.locator('#open-title').click();
  await openTitlePanel(page, 'settings');
  let resumeDictionary!: () => void;
  const blocked = new Promise<void>((resolve) => {
    resumeDictionary = resolve;
  });
  await page.route(/\/englishDisplay-[^/]+\.js$/, async (route) => {
    await blocked;
    await route.continue();
  });
  try {
    await page.locator('.title-menu [data-locale]').selectOption('en');
    expect(await page.evaluate(() => localStorage.getItem('ministr.locale'))).toBe('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await openTitlePanel(page, 'home');
  } finally {
    resumeDictionary();
  }
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#title-training')).toHaveText('Practice the basics');
  expect(loaded).toHaveLength(1);
  expect(loaded[0]).toMatch(/englishDisplay-/);
  await page.locator('[data-map-id="skirmish"]').click();
  await expect(page.locator('#begin-operation')).toContainText('Start operation');
});

test('a missing English dictionary falls back to Japanese until reload', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  const dictionary = /\/englishDisplay-[^/]+\.js$/;
  await page.route(dictionary, (route) => route.abort('failed'));
  await page.goto('/');
  await expect(page.getByText('機能を読み込めませんでした', { exact: false })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await page.locator('[data-map-id="skirmish"]').click();
  await expect(page.locator('#begin-operation')).toBeEnabled();

  await page.unroute(dictionary);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#title-training')).toHaveText('Practice the basics');
});

test('opening a multiplayer battlefield twice during a load only mounts one screen', async ({ page }) => {
  let requests = 0;
  await page.route(/\/fourArmyScreen-[^/]+\.js$/, async (route) => {
    requests++;
    await route.continue();
  });
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:ocean-alliance"]').evaluate((element: HTMLElement) => {
    element.click();
    element.click();
  });
  await expect(page.locator('#four-army-screen #briefing-title')).toHaveText('海洋同盟と大陸同盟');
  await expect(page.locator('#four-army-screen')).toHaveCount(1);
  expect(requests).toBe(1);
});

test('a blocked multiplayer chunk leaves the briefing usable and a reload restores access', async ({ page }) => {
  const screenAsset = /\/fourArmyScreen-[^/]+\.js$/;
  await page.route(screenAsset, (route) => route.abort('failed'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await expect(page.locator('.briefing-overlay [role="status"]').filter({ hasText: '機能を読み込めませんでした' })).toBeVisible();
  await expect(page.locator('#begin-operation')).toBeEnabled();
  await expect(page.locator('#four-army-screen')).toHaveCount(0);

  await page.unroute(screenAsset);
  await page.reload();
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await expect(page.locator('#four-army-screen #briefing-title')).toHaveText('緑の平原');
});

test('loads multiplayer save verification only for a backup that contains a multiplayer record', async ({ page }) => {
  const { fourArmySpectatorFixture } = await import('../../src/game/fourArmySpectator.fixture');
  const { encodeFourArmySpectatorSave } = await import('../../src/game/fourArmySpectatorSave');
  const record = encodeFourArmySpectatorSave(fourArmySpectatorFixture(1));
  if (!record.ok) throw Error(record.error);
  const validation = /\/(?:backupValidation|fourArmySpectatorSave)-[^/]+\.js$/;
  const loaded: string[] = [];
  page.on('request', (request) => {
    if (validation.test(new URL(request.url()).pathname)) loaded.push(request.url());
  });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await openTitlePanel(page, 'records');

  const restore = async (entries: [string, string][]) => {
    await page.locator('#backup-import').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, entries })),
    });
    await expect(page.locator('.title-notice')).toContainText('バックアップを復元しました');
  };

  await restore([['ministr.locale', 'ja']]);
  expect(loaded).toHaveLength(1);
  expect(loaded[0]).toMatch(/backupValidation-/);
  await restore([
    ['ministr.locale', 'ja'],
    ['ministr.fourArmy.save.1', record.value],
  ]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.save.1'))).toBe(record.value);
  expect(loaded.some((url) => url.includes('/fourArmySpectatorSave-'))).toBe(true);
});

test('a title record can be replayed and sought on the desktop without the side panel covering the controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const { fourArmySpectatorFixture } = await import('../../src/game/fourArmySpectator.fixture');
  const { encodeFourArmySpectatorSave } = await import('../../src/game/fourArmySpectatorSave');
  const record = encodeFourArmySpectatorSave(fourArmySpectatorFixture(128));
  if (!record.ok) throw Error(record.error);
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-replay-file').setInputFiles({ name: 'long-replay.json', mimeType: 'application/json', buffer: Buffer.from(record.value) });
  await page.locator('#title-record-replay').click();
  await expect(page.locator('#four-replay-count')).toHaveText('0/128');
  await page.locator('#four-replay-end').click();
  await expect(page.locator('#four-replay-count')).toHaveText('128/128');
  await page.locator('#four-replay-start').click();
  await expect(page.locator('#four-replay-count')).toHaveText('0/128');
});

test('waits for editor artwork only when opened and ignores a closed request', async ({ page }) => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route(/\/editorView-[^/]+\.js$/, async (route) => {
    requests++;
    await blocked;
    await route.continue();
  });
  try {
    await page.goto('/');
    await openTitlePanel(page, 'records');
    expect(requests).toBe(0);
    await page.locator('#title-editor').click();
    await expect(page.locator('#editor-loading')).toBeVisible();
    await expect.poll(() => requests).toBe(1);
    await page.locator('#editor-close').click();
  } finally {
    release();
  }
  await expect(page.locator('#title-editor')).toBeVisible();
  await page.locator('#title-editor').click();
  await expect(page.locator('.editor-tile').first()).toBeVisible();
  await page.locator('#editor-close').click();
  await expect(page.locator('#title-editor')).toBeVisible();
});
