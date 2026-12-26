import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('a real league worker advances, stops, and leaves existing saves alone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const before = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  const open = page.locator('#open-cpu-league');
  await open.click();
  const dialog = page.locator('#cpu-league');
  await expect(dialog.locator('li')).toHaveCount(6);
  await page.locator('#league-seed').fill('-1');
  const run = page.locator('#league-run');
  await expect(run).toBeDisabled();
  await page.locator('#league-seed').fill('7919');
  await run.click();
  await expect(page.locator('#league-count')).toBeDisabled();
  await expect(page.locator('#league-status')).toHaveText(/対戦中 (?:1 \/ 6 · R(?:[2-9]|\d{2,})|[2-6] \/ 6)/, { timeout: 10000 });
  await page.locator('#league-stop').click();
  await expect(page.locator('#league-status')).toContainText('中断しました');
  await page.locator('#league-count').selectOption('4');
  await expect(dialog.locator('#league-map option')).toHaveText(['緑の平原', '中央都市の争奪']);
  await expect(dialog.locator('tbody tr')).toHaveCount(4);
  await expect(dialog.locator('li')).toHaveCount(4);
  expect(await dialog.locator('.league-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.screenshot({ path: info.outputPath('systems-cpu-league-mobile.png') });
  await run.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(before);
});

test('league standings survive interruption and ignore late worker messages', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('ministr.locale', 'en');
    // Drive only the fixture completion boundary; the other test uses a real worker.
    const base = window.Worker;
    let started = 0;
    window.Worker = class extends base {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (!String(url).includes('leagueWorker')) return new base(url, options);
        super(URL.createObjectURL(new Blob([''], { type: 'text/javascript' })));
        started++;
      }
      postMessage(data: { seats: string[] }) {
        if (started === 1 && data.seats[0] !== 'hard') return;
        const result = { winner: data.seats[0], rounds: 15 };
        const notify = () => this.dispatchEvent(new MessageEvent('message', { data: { result } }));
        setTimeout(notify, 0);
        if (started === 1) (window as Window & { late?: () => void }).late = notify;
      }
    };
  });
  await page.goto('/');
  await page.locator('#open-cpu-league').click();
  await page.locator('#league-count').selectOption('3');
  await page.locator('#league-mode').selectOption('policies');
  const run = page.locator('#league-run');
  await run.click();
  await expect(page.locator('#league-status')).toContainText('2 / 3');
  await page.locator('#league-stop').click();
  await expect(run).toHaveText('Resume league');
  await page.evaluate(() => (window as Window & { late: () => void }).late());
  await run.click();
  await expect(page.locator('#league-status')).toContainText('Final · Winner');
  await expect(page.locator('#cpu-league tbody tr td:first-child')).toHaveText(['1', '1', '1']);
  await expect(page.locator('#cpu-league tbody tr td:last-child')).toHaveText(['3', '3', '3']);
  await expect(page.locator('#cpu-league li strong')).toHaveText([/Hard won/, /Offensive won/, /Defensive won/]);
  await page.locator('#cpu-league').screenshot({ path: info.outputPath('systems-cpu-league.png') });
  await page.locator('#league-close').click();
  await expect(page.locator('#cpu-league')).toHaveCount(0);
});
