import { defineConfig, devices } from '@playwright/test';

const port = process.env.PW_PORT ?? '4318';
const executablePath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'off', launchOptions: executablePath ? { executablePath } : {} },
  webServer: {
    command: 'node scripts/demo.mjs scratch/demo && node scripts/serve.mjs',
    env: { PORT: port },
    url: `http://127.0.0.1:${port}/examples/`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'phone', testIgnore: /desktop/, use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', testMatch: /desktop/, use: { ...devices['Desktop Chrome'] } },
  ],
});
