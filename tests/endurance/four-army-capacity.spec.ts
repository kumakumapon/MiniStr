import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { test } from '../e2e/helpers/engineTest';
import { FOUR_ARMY_SAVE_KEYS, type FourArmySpectatorSave } from '../../src/game/fourArmySpectatorSave';

interface TurnTiming {
  turnFrameMs?: number;
  firstCpuCommandMs?: number;
}

// Compare the two frontier setups when roster fixtures are supplied, or open the historical capacity records.
const rosterDirectory = process.env.MINISTR_ROSTER_DIR;
const directory = rosterDirectory ?? process.env.MINISTR_CAPACITY_DIR;
const rosterCaps = process.env.MINISTR_ROSTER_CAPS === '28,32' ? [28, 32] : [24, 28];
const sources = rosterDirectory
  ? ['mixed', 'hard'].flatMap((mode) => rosterCaps.map((cap) => `frontier-${cap}-${mode}`))
  : ['frontier', 'strait-revised', 'ocean-alliance', 'strait'];
if (directory) {
  for (const source of sources) {
    for (const width of [390, 1280]) {
      test(`high-capacity match ${source} at ${width}px`, async ({ page, browserName }, info) => {
        const path = join(directory, `${source}.playable.json`);
        const bytes = await readFile(path);
        const { archive } = JSON.parse(bytes.toString('utf8')) as FourArmySpectatorSave;
        const { state } = archive.payload;
        const mobile = width === 390;
        const expectLong = { timeout: 240_000 };
        page.setDefaultTimeout(30_000);
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.addInitScript(() => {
          const native = window.Worker;
          const metrics = { active: 0, terminated: 0 };
          Object.assign(window, { capacityWorkers: metrics });
          window.Worker = class extends native {
            constructor(url: string | URL, options?: WorkerOptions) {
              super(url, options);
              if (!String(url).includes('fourArmyCpu')) return;
              metrics.active++;
              const end = this.terminate.bind(this);
              let stopped = false;
              this.terminate = () => {
                if (!stopped) {
                  stopped = true;
                  metrics.active--;
                  metrics.terminated++;
                }
                end();
              };
            }
          };
          localStorage.setItem('ministr.locale', 'en');
          localStorage.setItem('ministr.music.settings', JSON.stringify({ muted: true }));
        });
        page.on('dialog', (dialog) => dialog.accept());
        await page.goto('/');
        await page.locator('.title-map-card[data-map-id="skirmish"]').click();
        await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
        const notice = page.locator('#four-notice');
        const root = page.locator('#four-army-screen');
        const began = performance.now();
        await page.locator('#four-file').setInputFiles(path);
        await expect(notice).toHaveText('Loaded and paused.', expectLong);
        const importMs = performance.now() - began;
        const commands = Number(await root.getAttribute('data-record-count'));
        expect(commands).toBeGreaterThan(0);
        await expect(page.locator('#four-board > button')).toHaveCount(state.board.width * state.board.height);
        const endSelector = mobile ? '[data-quick-action="endTurn"]' : '#four-hud-end';
        await expect(page.locator(endSelector)).toBeEnabled();

        const showTools = async () => {
          await root.locator('[data-hud-menu]').click();
          for (const selector of ['.four-tools', '.four-playback-options']) {
            await page.locator(selector).evaluate((details) => ((details as HTMLDetailsElement).open = true));
          }
        };
        await showTools();
        let started = performance.now();
        await page.locator('[data-save-slot="0"]').click();
        await expect(notice).toHaveText('Saved to the four-army slot.', expectLong);
        const slotSaveMs = performance.now() - started;
        const stored = await page.evaluate((key) => localStorage.getItem(key) ?? '', FOUR_ARMY_SAVE_KEYS[0]);
        const savedBytes = Buffer.byteLength(stored);
        expect(savedBytes).toBeGreaterThan(0);
        if (rosterDirectory) expect(JSON.parse(stored).archive).toEqual(archive);

        // Reload the page before measuring the slot to discard the verified in-memory record.
        await page.reload();
        await page.locator('.title-map-card[data-map-id="skirmish"]').click();
        await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
        await page.locator('.four-tools').evaluate((details) => ((details as HTMLDetailsElement).open = true));
        started = performance.now();
        await page.locator('[data-load-slot="0"]').click();
        await expect(notice).toHaveText('Loaded and paused.', expectLong);
        const slotResumeMs = performance.now() - started;
        await expect(root).toHaveAttribute('data-record-count', String(commands));
        await expect(page.locator(endSelector)).toBeEnabled();

        await showTools();
        await page.locator('#four-replay').click();
        await expect(page.locator('#four-replay-count')).toHaveText(`0/${commands}`, expectLong);
        await expect(root.locator('#four-command-panel')).toHaveAttribute('data-sheet', 'closed');
        started = performance.now();
        await page.locator('#four-replay-end').click();
        await expect(page.locator('#four-replay-count')).toHaveText(`${commands}/${commands}`, expectLong);
        const replaySeekMs = performance.now() - started;
        await page.locator('#four-replay-close').click();
        await expect(root).toHaveAttribute('data-record-count', String(commands));
        await expect(page.locator(endSelector)).toBeInViewport();
        await page.screenshot({ path: info.outputPath(`systems-high-capacity-${source}-${width}.png`), animations: 'disabled' });

        // Start timing with the command that commits the turn, excluding the wait for user confirmation.
        const needsConfirmation = mobile && (await page.locator('#four-mobile-next').isEnabled()) && (await page.locator('#four-confirm-end').isChecked());
        if (needsConfirmation) await page.locator(endSelector).click();
        const commitSelector = needsConfirmation ? '#mobile-end-confirmation [value=end]' : endSelector;
        await page.evaluate((selector) => {
          const root = document.querySelector<HTMLElement>('#four-army-screen')!;
          const timing: TurnTiming = {};
          Object.assign(window, { capacityTurn: timing });
          const startTurn = (e: MouseEvent) => {
            if (!(e.target instanceof Element) || !e.target.closest(selector)) return;
            root.removeEventListener('click', startTurn, true);
            const before = Number(root.dataset.recordCount);
            const start = performance.now();
            let frameRequested = false;
            const observer = new MutationObserver(() => {
              const after = Number(root.dataset.recordCount);
              if (after > before && !frameRequested) {
                frameRequested = true;
                requestAnimationFrame(() => requestAnimationFrame(() => (timing.turnFrameMs = performance.now() - start)));
              }
              if (after > before + 1) {
                timing.firstCpuCommandMs = performance.now() - start;
                observer.disconnect();
              }
            });
            observer.observe(root, { attributes: true, attributeFilter: ['data-record-count'] });
          };
          root.addEventListener('click', startTurn, true);
        }, commitSelector);

        await page.locator(commitSelector).click();
        const timing = await page
          .waitForFunction(() => {
            const data = (window as unknown as { capacityTurn: TurnTiming }).capacityTurn;
            return data.turnFrameMs !== undefined && data.firstCpuCommandMs !== undefined && data;
          })
          .then((handle) => handle.jsonValue());
        expect(timing).toBeTruthy();
        let pauseMs: number | undefined;
        if (source.startsWith('frontier')) {
          const pause = page.locator(mobile ? '#four-mobile-toggle' : '#four-toggle');
          await expect(pause).toHaveText('Pause');
          started = performance.now();
          await pause.click();
          await expect(pause).toHaveText('Run CPUs');
          const workers = await page.evaluate(() => (window as unknown as { capacityWorkers: { active: number; terminated: number } }).capacityWorkers);
          pauseMs = performance.now() - started;
          expect(workers.terminated).toBeGreaterThan(0);
          expect(workers.active).toBe(0);
        }
        const report = {
          source,
          browser: browserName,
          width,
          units: state.units.length,
          round: state.round.round,
          commands,
          inputBytes: bytes.byteLength,
          savedBytes,
          importMs,
          slotSaveMs,
          slotResumeMs,
          replaySeekMs,
          ...timing,
          pauseMs,
        };
        await writeFile(info.outputPath('four-army-capacity-timing.json'), JSON.stringify(report, null, 2));
        console.info(JSON.stringify({ phase: 'four-army-capacity-ui', ...report }));
      });
    }
  }
}
