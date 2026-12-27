import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

for (const multi of [false, true]) {
  const touch = multi;
  test.describe('minimap ' + (multi ? 'wide hotseat' : 'classic'), () => {
    test.use({ hasTouch: touch });
    test('pans and filters the overview without selecting a tile or issuing an order', async ({ page }, info) => {
      const width = touch ? 390 : 1280;
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((lang) => localStorage.setItem('ministr.locale', lang), multi ? 'ja' : 'en');
      await page.goto('/');
      await page.locator('[data-map-id="skirmish"]').click();
      if (multi) {
        await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
        await page.locator('#four-setup-summary').click();
        await page.locator('#four-map').selectOption('wide');
        await page.locator('#four-mode').selectOption('custom');
        for (const army of ['army1', 'army2']) await page.locator('#four-controller-' + army).selectOption('human');
        await page.locator('#four-start').click();
        await page.locator('#four-handoff-start').click();
      } else await page.locator('#begin-operation').click();
      const viewport = page.locator(multi ? '.four-map-viewport' : '#board-viewport');
      const assist = page.locator(multi ? '#four-assist' : '#classic-assist');
      const toggle = assist.locator('[data-assist=map]');
      const map = assist.locator('.mini-map');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(map).toHaveCount(0);
      const save = () => page.evaluate(() => localStorage.getItem('ministr.save.auto'));
      const initial = await save();
      await toggle.click();
      await expect(map).toBeVisible();
      await expect(map.locator('[data-mini-layer]')).toHaveCount(6);
      for (const name of ['supply', 'front']) {
        const control = map.locator('[data-mini-layer=' + name + ']');
        const overlay = map.locator('[data-mini-group=' + name + ']');
        await expect(control).toHaveAttribute('aria-pressed', 'false');
        await expect(overlay).toHaveAttribute('visibility', 'hidden');
        if (touch) await control.tap();
        else await control.press('Enter');
        await expect(overlay).toHaveAttribute('visibility', 'visible');
        await expect(map.locator('[data-mini-info=' + name + ']')).toBeVisible();
      }
      await expect(map.locator('.mini-source')).toHaveAttribute('d', /M/);
      await expect(map.locator('[data-mini-group=front] path').first()).toHaveAttribute('d', /M/);
      await expect(map.locator('[data-mini-info=supply]')).toContainText(multi ? '自軍の補給地点' : 'Own sources');
      await expect(map.locator('.mini-self').first()).toBeAttached();
      await expect(map.locator('.mini-enemy')).toHaveCount(0);
      await expect(map.locator('[data-mini-layer="ready"] span')).not.toHaveText('0');
      const group = map.locator('[data-mini-group=ready]');
      const layer = map.locator('[data-mini-layer=ready]');
      await layer.click();
      await expect(group).toHaveAttribute('visibility', 'hidden');
      await layer.click();
      await expect(group).toHaveAttribute('visibility', 'visible');
      const surface = map.locator('.mini-surface');
      const move = async () => {
        const box = (await surface.boundingBox())!;
        const position = { x: box.width * 0.93, y: box.height * 0.92 };
        if (touch) await surface.tap({ position });
        else await surface.click({ position });
      };
      await move();
      await expect.poll(() => viewport.evaluate((el) => el.scrollTop + el.scrollLeft)).toBeGreaterThan(0);
      await expect(map.locator('.mini-cursor')).toHaveAttribute('visibility', 'visible');
      const before = await map.locator('output').innerText();
      await surface.press('ArrowLeft');
      await expect(map.locator('output')).not.toHaveText(before);
      await surface.press('Enter');
      await map.screenshot({ path: info.outputPath('systems-minimap-' + width + '.png') });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect(await save()).toBe(initial);
      if (multi) {
        await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
        await expect(page.locator('#four-hud-end')).toBeHidden();
        const end = page.locator('#four-mobile-host [data-quick-action=endTurn]');
        await end.tap();
        await expect(page.locator('#mobile-end-confirmation')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(end).toBeFocused();
        await expect(map).toBeVisible();
        await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
        await end.tap();
        await page.locator('#mobile-end-confirmation [value=end]').tap();
        await expect(page.locator('#four-handoff-start')).toBeVisible();
        await expect(map).toHaveCount(0);
        await page.locator('#four-handoff-start').click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      } else {
        await expect(page.locator('.tile.selected')).toHaveCount(0);
        await surface.press('Escape');
        await expect(map).toHaveCount(0);
        await expect(toggle).toBeFocused();
      }
    });
  });
}
