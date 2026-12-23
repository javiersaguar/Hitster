import { defineConfig, devices } from '@playwright/test';

const api = process.env.HITSTER_E2E === 'api';
const port = api ? 5275 : 5273;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Cada prueba reproduce audio de verdad: con más procesos a la vez la salida de sonido se atasca.
  workers: api ? 2 : 3,
  timeout: api ? 180_000 : 120_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  testMatch: api ? /api\.spec\.ts/ : /^(?!.*api\.spec\.ts$).*\.spec\.ts$/,
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'es-ES',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'movil', testMatch: api ? /$^/ : /(accesibilidad|ronda-tres|movil)\.spec\.ts/, use: { ...devices['Pixel 7'] } },
    { name: 'tableta', testMatch: api ? /$^/ : /(accesibilidad|ronda-tres)\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1180, height: 820 }, hasTouch: true } },
    // WebKit se parece a Safari, pero no sustituye a un iPhone real.
    { name: 'firefox', testMatch: api ? /$^/ : /(audio|mandos|partida|salida-y-vuelta)\.spec\.ts/, use: { ...devices['Desktop Firefox'], viewport: { width: 1366, height: 768 } } },
    { name: 'webkit', testMatch: api ? /$^/ : /(audio|mandos|partida|salida-y-vuelta)\.spec\.ts/, use: { ...devices['Desktop Safari'], viewport: { width: 1366, height: 768 } } },
  ],
  webServer: {
    command: api ? 'npx vite --mode api --port 5275 --strictPort' : 'npm run dev',
    url: `http://localhost:${port}`,
    reuseExistingServer: !api,
  },
});
