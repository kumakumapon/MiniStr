import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';
import { operationData } from '../../src/game/operations.fixture';
import { openEditorJson, openTitlePanel } from './helpers/titleNavigation';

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
      const viewports: [number, number][] = [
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

for (const armies of [2, 3, 4]) {
  const touch = armies !== 3;
  test.describe('turn assistance for ' + armies + ' armies', () => {
    test.use({ hasTouch: touch });
    test('reviews the turn and compares two destinations without moving until confirmation', async ({ page }, info) => {
      const width = touch ? 390 : 1280;
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(
        (language) => {
          localStorage.setItem('ministr.locale', language);
          localStorage.setItem('ministr.turnAssist', 'always/no');
        },
        touch ? 'ja' : 'en',
      );
      await page.goto('/');
      await page.locator('[data-map-id="canyon"]').click();
      if (armies !== 2) await page.locator(`#briefing-match-variants label:has(input[value="${armies}"])`).click();
      await page.locator(armies === 2 ? '#begin-operation' : '#four-start').click();
      const assist = page.locator(armies === 2 ? '#classic-assist' : '#four-assist');
      const action = (name: string) => assist.locator(`[data-assist="${name}"]`);
      const board = page.locator(armies === 2 ? '.board' : '#four-board');
      await expect(assist.locator('.assist-list')).toContainText(touch ? '戦況報告' : 'report');
      await action('units').click();
      await action('unit-0').click();
      const original = await board.locator('.tile.selected').getAttribute('aria-label');
      const ready = board.locator('.tile.reachable');
      await expect(ready.nth(1)).toBeVisible();
      if (!touch) {
        await ready.first().hover();
        await expect(assist.locator('.assist-hint')).toContainText('On arrival');
        await expect(assist.locator('.assist-hint .assist-loss')).toContainText('HP loss from strongest hit');
      }
      await action('preview').click();
      const stored = () => page.evaluate(() => [localStorage.getItem('ministr.save.auto'), localStorage.getItem('ministr.fourArmy.autosave')]);
      const before = await stored();
      for (const cell of [ready.first(), ready.nth(1)]) {
        if (touch) await cell.tap();
        else await cell.click();
        await expect(cell).toHaveClass(/assist-focus/);
        await expect(assist.locator('.assist-list')).toContainText(touch ? '到着時' : 'On arrival');
        const comparison = assist.locator('.assist-list .assist-loss');
        await expect(comparison).toContainText(touch ? '予想被害' : 'HP loss from strongest hit');
        await expect(comparison.locator('b')).toHaveText(/^(?:—|\d+(?:–\d+)?) → (?:—|\d+(?:–\d+)?)(?: HP)?$/);
      }
      await expect(board.locator('.tile.selected')).toHaveAttribute('aria-label', original!);
      await expect(action('commit')).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath(`systems-turn-assist-${armies}-${width}.png`) });
      if (touch) await action('close').tap();
      else await page.keyboard.press('Escape');
      await expect(action('commit')).toHaveCount(0);
      expect(await stored()).toEqual(before);
      await action('preview').click();
      await action('destination').selectOption('0');
      const target = await board.locator('.assist-focus').evaluate((el) => ({ x: el.getAttribute('data-x'), y: el.getAttribute('data-y') }));
      await action('commit').click();
      await expect(board.locator(`[data-x="${target.x}"][data-y="${target.y}"] .unit`)).toHaveCount(1);
      await expect(action('commit')).toHaveCount(0);
    });
  });
}
test('conceals the report across a hotseat handoff and checks opportunities before leaving', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.turnAssist', 'always/no'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  await expect(page.locator('#classic-assist')).toContainText('赤軍 戦況報告');
  await page.locator('#mobile-end').click();
  await expect(page.locator('#mobile-end-detail')).toContainText(/占領 \d+・攻撃 \d+・自動補給 \d+・生産可能施設 \d+/);
  await page.locator('#mobile-end-confirmation [value=cancel]').click();
  await page.locator('#mobile-end').click();
  await page.locator('#mobile-end-confirmation [value=end]').click();
  await expect(page.locator('#classic-assist')).toHaveCount(0);
  await page.locator('#handoff-start').click();
  await expect(page.locator('#classic-assist')).toContainText('青軍 戦況報告');
});

for (const width of [1280, 390]) {
  test.describe('private field notes at ' + width, () => {
    test.use({ hasTouch: width === 390 });
    test('plots a route and rehearses two moves without issuing commands', async ({ page }, info) => {
      test.setTimeout(60_000); // Includes two full battlefield screenshots and touch interaction.
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), width === 390 ? 'ja' : 'en');
      await page.goto('/');
      await page.locator('[data-map-id="skirmish"]').click();
      await page.locator('#begin-operation').click();
      const assist = page.locator('#classic-assist');
      const board = page.locator('.board');
      const tile = (x: number, y: number) => board.locator(`.tile[data-x="${x}"][data-y="${y}"]`);
      const tap = (x: number, y: number) => (width === 390 ? tile(x, y).tap() : tile(x, y).click());
      const tool = (name: string) => assist.locator(`[data-plan="${name}"]`).click();
      await assist.locator('[data-assist=plan]').click();
      const save = () => page.evaluate(() => localStorage.getItem('ministr.save.auto'));
      const before = await save();
      await tap(3, 2);
      await tool('route');
      await tap(0, 1);
      await tap(1, 2);
      await tap(3, 3);
      await expect(board.locator('.plan-route text')).toHaveCount(3);
      await expect(board.locator('.plan-pin')).toHaveCount(1);
      await tool('hide');
      await expect(board.locator('.plan-pin, .plan-route')).toHaveCount(0);
      await tool('hide');
      await page.locator('.battlefield-wrap').screenshot({ path: info.outputPath('systems-field-notes.png') });
      await tool('virtual');
      await tap(0, 1);
      await tap(0, 2);
      await tap(1, 1);
      await tap(0, 1);
      await expect(board.locator('.plan-ghost')).toHaveCount(2);
      await expect(tile(0, 1).locator('.unit')).toHaveCount(1);
      await expect(tile(1, 1).locator('.unit')).toHaveCount(1);
      await expect(tile(0, 2).locator('.unit')).toHaveCount(0);
      await expect(board.locator('.tile.selected')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      await page.locator('.battlefield-wrap').screenshot({ path: info.outputPath('systems-field-trial.png') });
      await tool('compare');
      await expect(board.locator('.plan-ghost')).toHaveCount(0);
      await expect(assist).toContainText(width === 390 ? '比較案' : 'Alternate');
      await assist.screenshot({ path: info.outputPath('systems-plan-comparison.png') });
      await tool('swap');
      await expect(board.locator('.plan-ghost')).toHaveCount(2);
      await tool('undo');
      await expect(board.locator('.plan-ghost')).toHaveCount(1);
      if (width === 390) await assist.locator('[data-assist=close]').tap();
      else await page.keyboard.press('Escape');
      await expect(board.locator('.plan-ghost')).toHaveCount(0);
      await expect(board.locator('.plan-pin')).toHaveCount(1);
      await expect(board.locator('.plan-route')).toHaveCount(1);
      expect(await save()).toBe(before);
      await tap(0, 1);
      await expect(tile(0, 1)).toHaveClass(/selected/);
      await expect(board.locator('.plan-pin')).toHaveCount(1);
    });
  });
}

test('previews a combined attack on a phone without committing the move', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.turnAssist', 'always/no'));
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-editor').click();
  await openEditorJson(page);
  const data = operationData({
    id: 'combined-attack',
    board: { width: 8, height: 5, cells: [[3, 2, 'city', 'blue']] },
    initialUnits: [
      { kind: 'tank', owner: 'red', x: 1, y: 2 },
      { kind: 'tank', owner: 'red', x: 3, y: 0 },
      { kind: 'tank', owner: 'red', x: 3, y: 4 },
      { kind: 'infantry', owner: 'red', x: 4, y: 2 },
      { kind: 'tank', owner: 'blue', x: 3, y: 2 },
      { kind: 'infantry', owner: 'blue', x: 7, y: 4 },
    ],
    victoryConditions: [{ type: 'survive', untilTurn: 99 }],
  });
  await page.locator('#editor-json').fill(JSON.stringify(data));
  await page.locator('#editor-import').click();
  await page.locator('#editor-start').click();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  await assist.locator('[data-assist=units]').click();
  await assist.locator('[data-assist=unit-0]').click();
  await assist.locator('[data-assist=preview]').click();
  const stored = () => page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  const before = await stored();
  await page.locator('.tile[data-x="2"][data-y="2"]').click();
  const button = assist.locator('[data-assist=salvo-0]');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(assist.locator('.plan-comparison')).toContainText('反撃軽減優先');
  await expect(assist).toContainText('反撃計 最大');
  await expect(assist).toContainText('撃破後の進軍');
  await expect(assist).toContainText('最大被害');
  await expect(assist).toContainText('最大3手番');
  await expect(assist).toContainText('各3射点');
  await expect(assist).toContainText('移動費');
  await expect(assist).toContainText('移動コスト計');
  const rows = assist.locator('.assist-salvo');
  const plans = await rows.allTextContents();
  expect(plans.length).toBeGreaterThan(0);
  expect(plans.length).toBeLessThanOrEqual(6);
  expect(plans.every((row) => row.includes('撃破率') && !row.includes('NaN'))).toBe(true);
  await page.screenshot({ path: info.outputPath('systems-team-fire-phone.png') });
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(rows).toHaveText(plans);
  expect(await stored()).toEqual(before);
});
