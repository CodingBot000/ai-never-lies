import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4177'

export default defineConfig({
  testDir: './tests/qa',
  testMatch: 'routes.qa.ts',
  fullyParallel: true,
  workers: 3,
  timeout: 180_000,
  use: { baseURL, actionTimeout: 8000, screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4177 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
