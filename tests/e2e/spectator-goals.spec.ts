import { expect, test } from '@playwright/test';

test('classic CPU objectives update on committed moves and disappear in limited view', async ({ page }, info) => {
  const now = new Date('2026-10-14T12:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="spectate"]').check();
  await page.locator('#begin-operation').click();
  const goals = page.locator('[data-live-goals]');
  await expect(goals).toHaveCount(0);
  await page.locator('#spectate-whole-board').click();
  await page.locator('.live-commentary > summary').click();
  await goals.locator('summary').click();
  await expect(goals.locator('article')).toHaveCount(2);
  await expect
    .poll(
      async () => {
        await page.clock.runFor(350);
        return goals.locator('li span').count();
      },
      { timeout: 10000 },
    )
    .toBeGreaterThan(0);
  await page.locator('#spectate-toggle').click();
  await expect(goals.locator('li span').first()).toContainText(/\(\d+, \d+\)/);
  await expect(goals).toContainText('反撃被害');
  const content = await goals.textContent();
  await page.clock.runFor(1200);
  expect(await goals.textContent()).toBe(content);
  await goals.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await goals.screenshot({ path: info.outputPath('systems-goals-classic.png') });
  await page.locator('#spectate-whole-board').click();
  await expect(goals).toHaveCount(0);
});

test('multi objectives show all armies and stay out of army views and replays', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-map').selectOption('wide');
  await page.locator('#four-mode').selectOption('spectator');
  await page.locator('#four-start').click();
  const goals = page.locator('[data-live-goals]');
  await page.locator('#four-live .live-commentary > summary').click();
  await goals.locator('summary').click();
  await expect(goals.locator('article')).toHaveCount(4);
  await expect(goals.locator('li')).toHaveCount(0);
  for (let n = 1; n <= 8; n++) {
    await page.locator('#four-step').click();
    await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', String(n));
    if (await goals.locator('li').count()) break;
  }
  await expect(goals.locator('li span').first()).toContainText(/\(\d+, \d+\)/);
  await expect(goals).toContainText('Army 1 · R1');
  await expect(goals).toContainText('Counter loss');
  expect(await goals.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await goals.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await goals.screenshot({ path: info.outputPath('systems-goals-four-army.png') });
  await page.locator('.four-playback-options').evaluate((e) => {
    (e as HTMLDetailsElement).open = true;
  });
  await page.locator('#four-view').selectOption('army2');
  await expect(goals).toHaveCount(0);
  await page.locator('#four-view').selectOption('all');
  await expect(goals).toBeAttached();
  await page.locator('#four-replay').click();
  await expect(goals).toHaveCount(0);
  await page.locator('#four-replay-close').click();
  await expect(goals).toBeAttached();
});
