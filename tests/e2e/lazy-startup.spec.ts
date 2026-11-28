import { expect, test } from '@playwright/test';
import { openTitlePanel } from './helpers/titleNavigation';

const optionalScript = /\/(?:fourArmyScreen|fourArmySpectatorSave|fourArmyFileCodec|englishDisplay|backupValidation)-[^/]+\.js$/;

test('Japanese title and ordinary two-army play only request their own code', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (request) => {
    if (optionalScript.test(new URL(request.url()).pathname)) loaded.push(request.url());
  });

  await page.goto('/');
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
  await expect(page.locator('#four-army-screen #briefing-title')).toHaveText('緑の国境');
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
