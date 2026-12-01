import { defineConfig, devices } from '@playwright/test';

// The browser tests of the demo build (e2e/demo). They run against build/demo/client, served with the generated headers, so run
// `yarn build:demo` first. The offline spike has its own config, and `yarn test:e2e` never runs these.
export default defineConfig({
  testDir: 'e2e/demo',
  timeout: 60_000,
  retries: 0,
  fullyParallel: false,
  workers: 1,
  use: { baseURL: 'http://localhost:5198', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {} } }],
  webServer: {
    command: 'node e2e/demo/serve.mjs build/demo/client',
    url: 'http://localhost:5198',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
