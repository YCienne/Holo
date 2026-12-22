import { defineConfig, devices } from '@playwright/test'

// Starts both halves of the app for the test: the Vite dev server and the
// signalling server (its venv, created once for pytest/ruff). Each browser
// uses Chrome's fake media devices -- a synthetic test-pattern video and a
// sine-wave audio track -- so the test never touches a real camera or mic.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: '.venv\\Scripts\\uvicorn.exe app.main:app --port 8000',
      cwd: '../server',
      url: 'http://localhost:8000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
  use: {
    baseURL: 'http://localhost:5173',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-permissions'],
          // Headless runs normally use a separate "headless shell" download;
          // when it isn't available, fall back to the full Chrome build's
          // own headless mode instead.
          executablePath: process.env.PLAYWRIGHT_CHROME_PATH,
        },
      },
    },
  ],
})
