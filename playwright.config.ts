import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'firefox',
      testMatch:
        /(?:match-hud-layout|multifaction-controls|multifaction-upgrade|multifaction-reservations|action-scenes|four-army-cpu|four-army-screen|four-army-support|small-battle|tactical-learning|tactical-rules|save-safety|wide-front|board-response|compatibility|english|custom-maps|finite-supplies|army-music|airlift-and-backup|sea-air|lazy-startup|strategy-expansion|terrain-presentation|unit-action-menu|share-link|research|tactical-puzzles|commander|minimap|army-organizer|unit-comparison|march-plan|plan-resume|operation-goals|unit-names|batch-wait|weekly-challenge|spectator-goals|cpu-league|result-card|field-missions|async-turns|async-recovery|army-groups|match-presets|player-stats|ally-requests|rematch|highland-crossing)\.spec\.ts/,
      use: { ...devices['Desktop Firefox'] },
    },
    // Share Chromium between both existing CI shards while retaining every engine and case.
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'webkit',
      testMatch:
        /(?:match-hud-layout|multifaction-controls|multifaction-upgrade|multifaction-reservations|action-scenes|four-army-cpu|four-army-screen|four-army-support|small-battle|tactical-learning|tactical-rules|save-safety|wide-front|board-response|compatibility|english|custom-maps|finite-supplies|army-music|airlift-and-backup|sea-air|lazy-startup|strategy-expansion|terrain-presentation|unit-action-menu|share-link|research|tactical-puzzles|commander|minimap|army-organizer|unit-comparison|march-plan|plan-resume|operation-goals|unit-names|batch-wait|weekly-challenge|spectator-goals|cpu-league|result-card|field-missions|async-turns|async-recovery|army-groups|match-presets|player-stats|ally-requests|rematch|highland-crossing)\.spec\.ts/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
});
