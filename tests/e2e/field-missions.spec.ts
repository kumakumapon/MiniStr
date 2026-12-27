import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('Hill Rush uses a fixed short briefing and survives undo and a manual resume', async ({ page }, info) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.locator('#open-field-menu').click();
  const menu = page.locator('#field-menu');
  await expect(menu.locator('[data-field="quick-hill-v1"]')).toContainText('5〜10分');
  await menu.screenshot({ path: info.outputPath('systems-field-menu.png') });
  await menu.locator('[data-field="quick-hill-v1"]').click();
  await expect(page.locator('#briefing-title')).toContainText('丘の争奪');
  await expect(page.locator('#briefing-mode-hotseat')).toBeDisabled();
  await expect(page.locator('#briefing-supply-mode')).toBeDisabled();
  await expect(page.locator('[name=human-player]')).toHaveCount(0);
  await page.locator('#begin-operation').click();
  const board = page.locator('.board .tile');
  await expect(board).toHaveCount(63);
  const unit = page.locator('.board .tile[data-x="1"][data-y="3"]');
  const town = page.locator('.board .tile[data-x="4"][data-y="3"]');
  await unit.click();
  await town.click();
  await expect(town).toContainText('歩');
  await page.locator('#undo').click();
  await expect(unit).toContainText('歩');
  await unit.click();
  await town.click();
  await page.locator('#save').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
  expect(saved).toMatchObject({ mapId: 'quick-hill-v1', difficulty: 'normal', initialState: { scenarioSnapshot: { turnLimit: 8 } } });
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(town).toContainText('歩');
  await page.locator('#open-title').click();
  await page.locator('[data-map-id=skirmish]').click();
  await expect(page.locator('#briefing-mode-hotseat')).toBeEnabled();
});

test('mobile mission menu opens all three English briefings and is keyboard dismissible', async ({ page }, info) => {
  const open = page.locator('#open-field-menu');
  const menu = page.locator('#field-menu');
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await open.click();
  await expect(menu.locator('[data-field]')).toHaveCount(4);
  await expect(menu.locator('.map-preview-unit')).toHaveCount(0);
  expect(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await menu.screenshot({ path: info.outputPath('systems-field-menu-mobile.png') });
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  for (const [id, name, objective] of [
    ['field-defense-v1', 'Defend Snow Gate', 'headquarters'],
    ['field-withdraw-v1', 'Break the Encirclement', 'Extract at least two of the three designated units'],
    ['field-rescue-v1', 'Lighthouse Island Rescue', 'transport helicopter'],
  ] as const) {
    await open.click();
    await menu.locator('[data-field="' + id + '"]').click();
    await expect(page.locator('#briefing-title')).toContainText(name);
    await expect(page.locator('#briefing-copy')).toContainText(objective);
    await expect(page.locator('#briefing-mode-spectate')).toBeDisabled();
    if (id !== 'field-rescue-v1') await page.locator('#briefing-back-to-title').click();
  }
  await page.locator('#begin-operation').click();
  await expect(page.locator('.board .tile')).toHaveCount(80);
  await expect(page.locator('.board .tile[data-x="7"][data-y="4"] .unit')).toBeVisible();
});
