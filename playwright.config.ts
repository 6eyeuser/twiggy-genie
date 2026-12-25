import { defineConfig, devices } from '@playwright/test';

const SERVER_URL = 'http://localhost:8787';
const WEB_URL = 'http://localhost:3000';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: WEB_URL,
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    viewport: { width: 390, height: 844 }, // phone width
    trace: 'off',
  },
  webServer: [
    {
      command: 'pnpm --filter @twiggy/server start',
      url: `${SERVER_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 90_000,
      env: {
        FIXED_NOW: '2026-06-15T14:30:00.000Z', // 20:00 IST: both open-hour windows are open
        CLOCK_TICKS: '1', // clock starts at 20:00 IST and advances, so order status moves
        SIMULATOR_SPEED: '60', // full order lifecycle in ~25s for the live-status check
        PORT: '8787',
      },
    },
    {
      command: 'pnpm --filter @twiggy/web start',
      url: `${WEB_URL}/login`,
      reuseExistingServer: false,
      timeout: 90_000,
      env: {
        SERVER_URL,
        MCP_URL: `${SERVER_URL}/mcp`,
        LLM_PROVIDER: 'mock',
        PORT: '3000',
      },
    },
  ],
  projects: [{ name: 'chrome-phone' }],
});
