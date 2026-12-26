import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';
import { operationData } from '../../src/game/operations.fixture';

test('classic rematch retains the seed and positions, survives manual reload and refuses mismatched settings', async ({ page }, info) => {
  const scenario = operationData({ id: 'custom-retry', battleSeed: 470, victoryConditions: [{ type: 'survive', untilTurn: 1 }] });
  await page.addInitScript((map) => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [map], history: [] }));
  }, scenario);
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('[data-map-id="custom-retry"]').click();
  const panel = page.locator('.rematch-comparison');
  const start = page.locator('#begin-operation');
  const end = page.locator('#end');
  await start.click();
  await end.click();
  await expect(page.locator('#restart')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.locator('#restart').click();
  const briefing = page.locator('.briefing-overview [role="status"]').first();
  await expect(briefing).toContainText('Compare both results');
  await start.click();
  await page.locator('#save').click();
  const initial = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!).initialState);
  expect(initial.rngSeed).toBe(470);
  expect(initial.units.map((u: { position: unknown }) => u.position)).toEqual(scenario.initialUnits.map(({ x, y }) => ({ x, y })));
  // Resume in mobile layout so automatic zoom never replaces a panel mid-screenshot.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator('#title-continue').click();
  await page.locator('#mobile-end').click();
  await page.locator('#mobile-end-confirmation [value=end]').click();
  await expect(panel).toContainText('Rematch comparison');
  await expect(panel.locator('section')).toHaveCount(2);
  await panel.screenshot({ path: info.outputPath('systems-rematch-mobile.png') });
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.locator('#restart').click();
  await page.locator('[name="match-mode"][value="hotseat"]').evaluate((e) => (e as HTMLInputElement).click());
  await expect(briefing).toContainText('will not be compared');
  await start.click();
  await end.click();
  await expect(page.locator('#restart')).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('multi-army rematch shows both winners and totals only after the new match ends', async ({ page }, info) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:canal-crossroads"]').click();
  await page.locator('#four-mode').selectOption('custom');
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-manage-arrival').check();
  await page.locator('#four-arrival-army3').selectOption('reserve');
  await page.locator('#four-arrival-army4').selectOption('out');
  await page.locator('#four-start').click();
  const handoff = page.locator('#four-handoff-start');
  const end = page.locator('.hud-status [data-human-action="endTurn"]');
  const panel = page.locator('.rematch-comparison');
  for (const turn of [1, 2]) {
    await handoff.click();
    await expect(panel).toHaveCount(0);
    if (turn === 1) await page.locator('#four-surrender').click();
    await end.click();
    if (turn === 2) {
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.fourArmy.autosave') ?? 'null')?.archive.payload.commands.rows.length)).toBe(1);
      await page.reload();
      await page.locator('#title-continue').click();
    }
    await handoff.click();
    if (turn === 2) await page.locator('#four-surrender').click();
    await end.click();
    await expect(page.locator('#four-rematch')).toBeVisible();
    if (turn === 1) {
      await expect(panel).toHaveCount(0);
      await page.locator('#four-rematch').click();
    }
  }
  await expect(panel).toContainText('前回との比較');
  await expect(panel.locator('strong')).toHaveText('第2軍 → 第1軍');
  await expect(panel.locator('section')).toHaveCount(3);
  await panel.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await panel.screenshot({ path: info.outputPath('systems-rematch-multi.png') });
});
