import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const isCI = Boolean(process.env.CI)

// The server's own virtual environment if there is one (its layout differs on
// Windows), or whatever Python is installed, as on GitHub.
function findServerPython(): string {
  const venv = join(import.meta.dirname, '..', 'server', '.venv')
  const candidates = [join(venv, 'Scripts', 'python.exe'), join(venv, 'bin', 'python')]
  const found = candidates.find((path) => existsSync(path))
  return found ? `"${found}"` : 'python'
}

const chrome = {
  ...devices['Desktop Chrome'],
  // The full browser, not Playwright's cut-down "headless shell", so the test
  // runs in what people really use.
  channel: 'chromium',
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    // To use an installed Chrome instead of Playwright's download.
    executablePath: process.env.PLAYWRIGHT_CHROME_PATH,
  },
}

// Draws without a graphics card, so the call test behaves the same on any
// machine, including GitHub's, which have none.
const softwareGraphicsChrome = {
  ...chrome,
  launchOptions: {
    ...chrome.launchOptions,
    args: [...chrome.launchOptions.args, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
}

// Starts both halves of the app for the test: the Vite dev server and the
// signalling server (its venv, created once for pytest/ruff). Each browser
// uses Chrome's fake media devices -- a synthetic test-pattern video and a
// sine-wave audio track -- so the test never touches a real camera or mic.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  // Each call already runs two pages with 3D graphics, which is plenty
  // for one machine.
  workers: 1,
  // Browser tests now and then fail for reasons outside the app.
  retries: isCI ? 1 : 0,
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !isCI,
      timeout: 30_000,
    },
    {
      command: `${findServerPython()} -m uvicorn app.main:app --port 8000`,
      cwd: '../server',
      url: 'http://localhost:8000/health',
      reuseExistingServer: !isCI,
      timeout: 30_000,
    },
  ],
  use: {
    baseURL: 'http://localhost:5173',
    // A step-by-step recording to open with `npx playwright show-trace`.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'call', testMatch: 'call.spec.ts', use: softwareGraphicsChrome },
    { name: 'tracking', testMatch: 'tracking.spec.ts', use: chrome },
  ],
})
