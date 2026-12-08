import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';
import { openTitlePanel } from './helpers/titleNavigation';

for (const armies of [2, 4] as const) {
  for (const width of [1280, 390]) {
    test(`shows the board, commands and information for ${armies} armies at ${width}px`, async ({ page }, info) => {
      const locale = width === 390 ? 'ja' : 'en';
      await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.goto('/');
      await page.locator('.title-map-card[data-map-id="canyon"]').click();
      if (armies === 4) await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
      await page.locator(armies === 2 ? '#begin-operation' : '#four-start').click();

      const match = page.locator(armies === 2 ? '.game-shell' : '#four-army-screen');
      const board = match.locator('.board-viewport');
      const position = await board.boundingBox();
      expect(position!.y).toBeLessThan(400);
      expect(position!.height).toBeGreaterThan(240);
      const status = match.locator('.hud-status');
      await expect(status.locator('.end-turn')).toBeEnabled();
      await expect(status).toBeInViewport();
      await expect(match.locator('.hud-panel .end-turn[data-human-action="endTurn"], #board-end-turn')).toHaveCount(0);
      const help = match.locator('.hud-help');
      await help.locator('summary').press('Enter');
      await expect(help.locator('p')).toBeVisible();
      await help.locator('summary').press('Enter');
      await page.screenshot({ path: info.outputPath(`systems-match-hud-${armies}-${width}-${locale}.png`) });

      const panel = match.locator('.hud-panel');
      if (width === 390) {
        await match.locator(armies === 2 ? '#mobile-panel' : '#four-mobile-panel').click();
        await expect(panel).toHaveAttribute('data-sheet', 'open');
      }
      for (const key of ['units', 'production', 'info', 'objectives']) {
        await panel.locator(`[data-hud-page="${key}"]`).click();
        await expect(panel.locator(`[data-hud-section="${key}"]`)).toHaveAttribute('aria-current', 'true');
      }
      if (width === 390) {
        const opener = match.locator(armies === 2 ? '#mobile-panel' : '#four-mobile-panel');
        await panel.locator('[data-hud-close]').click();
        await expect(opener).toBeFocused();
        await expect(opener).toHaveAttribute('aria-expanded', 'false');
      }
      await status.locator('[data-hud-menu]').click();
      await expect(panel.locator('[data-hud-section="menu"]')).toHaveAttribute('aria-current', 'true');
      await expect(panel.locator(armies === 2 ? '#diagnostics-export' : '#four-diagnostics')).toHaveCount(1);
      if (width === 390) {
        await panel.locator('[data-hud-close]').press('Enter');
        await expect(panel).toHaveAttribute('data-sheet', 'closed');
        await expect(status.locator('[data-hud-menu]')).toBeFocused();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

test.describe('compact screens', () => {
  test.use({ hasTouch: true });

  test('contains enlarged filters and keeps the board position while painting at 320px', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '125%';
    });
    await page.locator('#title-catalog-filters > summary').tap();
    await page.locator('#title-filter-clear').selectOption('uncleared');
    await expect(page.locator('#title-filter-clear')).toHaveValue('uncleared');
    const fields = page.locator('.catalog-filter-fields');
    expect(
      await fields.evaluate((node) => {
        const width = node.getBoundingClientRect();
        return [...node.querySelectorAll('label, select')].every((el) => {
          const rect = el.getBoundingClientRect();
          return rect.left >= width.left - 1 && rect.right <= width.right + 1;
        });
      }),
    ).toBe(true);
    await page.locator('#title-filter-reset').tap();
    await expect(page.locator('#title-filter-clear')).toHaveValue('');
    await page.screenshot({ path: info.outputPath('systems-catalog-filters-320.png') });

    await openTitlePanel(page, 'records');
    await page.locator('#title-editor').tap();
    const jump = page.locator('#editor-go-board');
    await expect(jump).toBeInViewport();
    await expect(page.locator('#editor-json')).not.toBeVisible();
    const board = page.locator('#editor-board-viewport');
    expect((await board.boundingBox())!.y).toBeLessThan(300);
    const tool = page.locator('#editor-tool');
    await tool.selectOption('unit');
    await expect(page.locator('#editor-unit-kind')).toBeVisible();
    await tool.selectOption('eraseUnit');
    await expect(page.locator('#editor-unit-kind')).not.toBeVisible();
    await tool.selectOption('terrain');
    await expect(page.locator('#editor-terrain')).toBeVisible();
    await page.locator('#editor-settings > summary').tap();
    await page.locator('#editor-width').fill('20');
    await page.locator('#editor-height').fill('16');
    await page.locator('#editor-resize').tap();
    await jump.tap();
    await expect(board).toBeFocused();
    await page.locator('#editor-terrain').selectOption('forest');
    const offsets = await board.evaluate((el) => {
      el.scrollLeft = 54;
      el.scrollTop = 54;
      return [el.scrollLeft, el.scrollTop];
    });
    expect(offsets).toEqual([54, 54]);
    const tile = board.locator('[data-editor-x="4"][data-editor-y="4"]');
    await expect(tile).toBeInViewport();
    await tile.tap();
    await expect(tile).toHaveClass(/forest selected/);
    await expect(tile).toBeFocused();
    expect(await board.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual(offsets);
    await expect(page.locator('#editor-notice')).toContainText('盤面を更新');
    await page.screenshot({ path: info.outputPath('systems-editor-board-320.png') });
  });

  test('keeps pause and speed above the board and summarizes setup on a short phone', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="canyon"]').tap();
    await page.locator('label:has(input[name="match-mode"][value="spectate"])').tap();
    await page.locator('#begin-operation').tap();
    await page.locator('#spectate-toggle').tap();
    await expect(page.locator('#spectate-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.hud-status #cpu-speed').selectOption('2');
    await expect(page.locator('.hud-status #cpu-speed')).toHaveValue('2');
    await expect(page.locator('#board-zoom-in')).toBeInViewport();
    await expect(page.locator('#spectate-locate-unit')).not.toBeVisible();
    expect((await page.locator('#board-viewport').boundingBox())!.y).toBeLessThan(390);
    await page.locator('#spectate-camera > summary').tap();
    await expect(page.locator('#spectate-locate-unit')).toBeVisible();
    await expect(page.locator('#spectate-camera .spectate-deadline')).toContainText('rounds until decision');
    await page.locator('#spectate-camera > summary').tap();
    await page.screenshot({ path: info.outputPath('systems-compact-spectator-320.png') });

    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="skirmish"]').tap();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').tap();
    await page.locator('#four-setup-summary').tap();
    const order = page.locator('#four-order-options');
    await expect(order.locator('summary')).toContainText('Army 1');
    await expect(page.locator('#four-order-0')).not.toBeVisible();
    await order.locator('summary').tap();
    await page.locator('#four-order-0').selectOption('army2');
    await page.locator('#four-order-1').selectOption('army1');
    await expect(order).toHaveAttribute('open', '');
    await expect(order.locator('summary')).toContainText(/Army 2 → Army 1/);
    await order.locator('summary').tap();
    await expect(page.locator('#four-order-0')).not.toBeVisible();
    await expect(page.locator('#four-start')).toBeInViewport();
  });
});

for (const armies of [2, 3, 4] as const) {
  for (const locale of ['ja', 'en'] as const) {
    test(`reaches the end of the mobile menu for ${armies} armies in ${locale}`, async ({ page, browserName }, info) => {
      await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/');
      await page.locator('.title-map-card[data-map-id="canyon"]').click();
      if (armies > 2) await page.locator(`#briefing-match-variants label:has(input[value="${armies}"])`).click();
      await page.locator(armies === 2 ? '#begin-operation' : '#four-start').click();

      const match = page.locator(armies === 2 ? '.game-shell' : '#four-army-screen');
      const board = match.locator('.board-viewport');
      const opener = match.locator('[data-hud-menu]');
      const panel = match.locator('.hud-panel');
      const menu = panel.locator('[data-hud-section="menu"]');
      if (armies === 2) {
        await opener.click();
        await menu.locator('#save').click();
      }
      const viewports = [
        [320, 720],
        [360, 780],
        [390, 844],
        [667, 375],
      ];
      // WebKit's headless viewport has no physical notch or address bar.
      if (browserName === 'webkit') viewports.push([390, 758]);
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        const before = await board.evaluate((el) => {
          el.scrollLeft = 44;
          el.scrollTop = 44;
          return [el.scrollLeft, el.scrollTop];
        });
        await opener.click();
        await expect(menu).toHaveAttribute('aria-current', 'true');
        if (browserName === 'webkit' && height === 758) {
          await panel.evaluate((el) => {
            el.style.setProperty('--hud-safe-top', '44px');
            el.style.setProperty('--hud-safe-bottom', '34px');
          });
          const sheet = (await panel.boundingBox())!;
          expect(sheet.y).toBeGreaterThanOrEqual(44);
          expect(sheet.y + sheet.height).toBeLessThanOrEqual(height - 65 - 34);
        }
        if (armies !== 2) {
          await menu.locator('.four-tools, .four-playback-options').evaluateAll((details) => details.forEach((el) => ((el as HTMLDetailsElement).open = true)));
        }
        if (browserName === 'chromium' && width === 390) {
          const touch = await page.context().newCDPSession(page);
          const bounds = (await menu.boundingBox())!;
          const x = Math.round(bounds.x + bounds.width / 2);
          const y = Math.round(bounds.y + bounds.height * 0.8);
          await menu.evaluate((el) => (el.scrollTop = 0));
          try {
            await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
            for (const distance of [12, 36, 76, 124]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - distance }] });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await expect.poll(() => menu.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
          } finally {
            await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
            await touch.detach();
          }
        }
        const bottom = menu.locator(armies === 2 ? '#choose-save-recovery-import' : '#four-replay');
        await bottom.scrollIntoViewIfNeeded();
        await bottom.click({ trial: true });
        await expect(panel.locator('[data-hud-close]')).toBeInViewport();
        await expect(panel.locator('[data-hud-page="info"]')).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (width === 390 && locale === 'ja') await page.screenshot({ path: info.outputPath(`systems-menu-end-${armies}-390.png`) });
        if (width === 667) {
          if (armies === 2) {
            const chooser = page.waitForEvent('filechooser');
            await bottom.click();
            await chooser;
            await menu.locator('#import-replay').click({ trial: true });
            await menu.locator('.load-save-slot').first().click({ trial: true });
            await menu.locator('#action-scenes-twoArmy').click({ trial: true });
          } else {
            await menu.locator('#four-menu').click({ trial: true });
            await menu.locator('#four-speed').click({ trial: true });
            await menu.locator('[data-save-slot="0"]').click({ trial: true });
            const chooser = page.waitForEvent('filechooser');
            await menu.locator('#four-import').click();
            await chooser;
          }
        }
        await panel.locator('[data-hud-close]').press('Enter');
        await expect(opener).toBeFocused();
        expect(await board.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual(before);
      }
    });
  }
}
