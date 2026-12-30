import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';
import { LEAGUE_KEY } from '../../src/game/leagueArchive';

test('a real league worker advances, stops, and leaves existing saves alone', async ({ page }, info) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const before = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  const open = page.locator('#open-cpu-league');
  await open.click();
  const dialog = page.locator('#cpu-league');
  await expect(dialog.locator('li')).toHaveCount(6);
  await page.locator('#league-map').selectOption('all');
  await expect(dialog.locator('li')).toHaveCount(18);
  await page.locator('#league-map').selectOption('outpost-assault');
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
  await expect(dialog.locator('#league-map option')).toHaveText(['緑の平原', '中央都市の争奪', '峡谷の関門', '湿地の突破', '交差海峡', '全対象戦域を一括開催']);
  await expect(dialog.locator('tbody tr')).toHaveCount(4);
  await expect(dialog.locator('li')).toHaveCount(4);
  await page.locator('#league-count').selectOption('solo');
  await expect(dialog.locator('li')).toHaveCount(18);
  await expect(dialog.locator('li').first()).toContainText('【単独】');
  await expect(page.locator('#league-format')).toContainText('支援なし');
  await page.locator('#league-count').selectOption('assisted');
  await page.locator('#league-mode').selectOption('policies');
  await page.locator('#league-map').selectOption('canyon');
  await expect(page.locator('#league-format')).toContainText('3,000G');
  expect(await dialog.locator('.league-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.screenshot({ path: info.outputPath('systems-cpu-league-solo.png') });
  await page.locator('#league-count').selectOption('armor');
  await expect(page.locator('#league-format')).toContainText('標準30ラウンド');
  await expect(dialog.locator('li')).toHaveCount(18);
  await page.locator('#league-count').selectOption('standardTeams');
  await expect(page.locator('#league-format')).toContainText('標準32ラウンド');
  await expect(dialog.locator('li')).toHaveCount(12);
  await dialog.screenshot({ path: info.outputPath('systems-standard-teams.png') });
  await page.locator('#league-count').selectOption('reinforced');
  await expect(page.locator('#league-format')).toContainText('初期経験値10');
  await expect(dialog.locator('li')).toHaveCount(18);
  await page.locator('#league-count').selectOption('balanced');
  await expect(page.locator('#league-format')).toContainText('峡谷');
  await expect(dialog.locator('li')).toHaveCount(12);
  await dialog.screenshot({ path: info.outputPath('systems-cpu-league-balanced.png') });
  await page.locator('#league-count').selectOption('teams');
  await page.locator('#league-map').selectOption('strait');
  await expect(dialog.locator('li')).toHaveCount(12);
  await expect(page.locator('#league-format')).toContainText('第1・3軍対第2・4軍');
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
    let started = Number(sessionStorage.getItem('test-worker-count'));
    window.Worker = class extends base {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (!String(url).includes('leagueWorker')) return new base(url, options);
        super(URL.createObjectURL(new Blob([''], { type: 'text/javascript' })));
        started++;
        sessionStorage.setItem('test-worker-count', String(started));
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
  await page.locator('#league-map').selectOption('outpost');
  await page.locator('#league-seed').fill('33');
  await page.locator('#league-runs').selectOption('3');
  await expect(page.locator('#cpu-league li')).toHaveCount(9);
  await page.locator('#league-runs').selectOption('1');
  const run = page.locator('#league-run');
  await run.click();
  await expect(page.locator('#league-status')).toContainText('2 / 3');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.locator('#league-stop').click();
  await expect(run).toBeDisabled();
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#league-stop').click();
  await expect(run).toHaveText('Resume league');
  await page.evaluate(() => (window as Window & { late?: () => void }).late!());
  await expect(page.locator('#league-status')).toContainText('1 / 3');
  await page.reload();
  await page.locator('#open-cpu-league').click();
  await expect(page.locator('#league-count')).toHaveValue('3');
  await expect(page.locator('#league-map')).toHaveValue('outpost');
  await expect(page.locator('#league-mode')).toHaveValue('policies');
  await expect(page.locator('#league-seed')).toHaveValue('33');
  await expect(page.locator('#league-status')).toHaveText('Completed 1 / 3');
  await expect(page.locator('#cpu-league li strong').first()).toContainText('Hard won');
  await page.locator('#league-seed').fill('99');
  page.once('dialog', (dialog) => dialog.dismiss());
  await run.click();
  await expect(run).toBeEnabled();
  await page.locator('[data-league-view=pending]').click();
  await expect(page.locator('#league-seed')).toHaveValue('33');
  await expect(run).toHaveText('Resume league');
  await run.click();
  await expect(page.locator('#league-status')).toContainText('Final · Winner');
  await expect(page.locator('#cpu-league tbody tr td:first-child')).toHaveText(['1', '1', '1']);
  await expect(page.locator('#cpu-league tbody tr td:last-child')).toHaveText(['3', '3', '3']);
  await expect(page.locator('#cpu-league li strong')).toHaveText([/Hard won/, /Offensive won/, /Defensive won/]);
  await page.locator('#league-comparison summary').click();
  await expect(page.locator('#league-summary')).toContainText('Natural —');
  await expect(page.locator('#league-summary')).toContainText('#1 100%');
  await page
    .locator('details')
    .filter({ has: page.locator('#league-stats') })
    .locator('summary')
    .click();
  await expect(page.locator('#league-stats .league-rate')).toHaveCount(3);
  await expect(page.locator('#league-stats .league-trend span').first()).toBeVisible();
  await page.locator('#cpu-league').screenshot({ path: info.outputPath('systems-cpu-league.png') });
  await page.locator('#league-close').click();
  await expect(page.locator('#cpu-league')).toHaveCount(0);
  await page.reload();
  await page.locator('#open-cpu-league').click();
  await page.locator('#league-history summary').click();
  await expect(page.locator('#league-entries')).toContainText('Seed 33');
  await page.locator('[data-league-view="0"]').click();
  await expect(page.locator('#league-status')).toContainText('Final · Winner');
  await expect(page.locator('#cpu-league tbody tr td:last-child')).toHaveText(['3', '3', '3']);
  await page.locator('#league-history summary').click();
  await page.locator('[data-league-repeat="0"]').click();
  await expect(page.locator('#league-pairs')).toContainText('Matched 3/3');
  await expect(page.locator('#league-seed')).toHaveValue('33');
  await page.locator('#league-history summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('[data-league-delete="1"]').click();
  await expect(page.locator('#league-pairs')).toContainText('No matching history');
  const remove = page.locator('[data-league-delete="0"]');
  page.once('dialog', (dialog) => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await remove.click();
  await expect(page.locator('#league-history')).toBeHidden();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), LEAGUE_KEY)).toEqual({ version: 1, pending: null, history: [] });
});

test('failed writes retain the checkpoint until retry and leave the active league available', async ({ page }) => {
  await page.addInitScript((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key && !sessionStorage.getItem('retry')) throw new DOMException('Quota', 'QuotaExceededError');
      write.call(this, k, v);
    };
    const base = window.Worker;
    window.Worker = class extends base {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (!String(url).includes('leagueWorker')) return new base(url, options);
        super(URL.createObjectURL(new Blob([''], { type: 'text/javascript' })));
      }
      postMessage(data: { seats: string[] }) {
        if (data.seats[1] !== 'normal') return;
        const result = { winner: data.seats[0], rounds: 12 };
        setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { result } })), 0);
      }
    };
  }, LEAGUE_KEY);
  await page.goto('/');
  await page.locator('#open-cpu-league').click();
  await page.locator('#league-run').click();
  await expect(page.locator('#league-status')).toContainText('2 / 6');
  page.once('dialog', (d) => d.accept());
  await page.locator('#league-stop').click();
  await expect(page.locator('#league-storage')).toContainText('保存できません');
  expect(await page.evaluate((key) => localStorage.getItem(key), LEAGUE_KEY)).toBeNull();
  page.once('dialog', (d) => d.dismiss());
  await page.locator('#league-close').click();
  await expect(page.locator('#cpu-league')).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('retry', 'yes'));
  await page.locator('#league-retry').click();
  await expect(page.locator('#league-retry')).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).pending.results, LEAGUE_KEY)).toEqual([{ winner: 'easy', rounds: 12 }]);
  await page.reload();
  await page.locator('#open-cpu-league').click();
  await expect(page.locator('#league-status')).toContainText('1 / 6');
});
