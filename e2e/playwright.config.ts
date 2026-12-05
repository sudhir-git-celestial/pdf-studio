import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const externalBaseUrl = process.env.E2E_BASE_URL || '';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: './test-results',
  use: {
    baseURL: externalBaseUrl || 'http://127.0.0.1:5174',
    headless: true,
    browserName: 'chromium',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : [
        {
          command: `${path.join(rootDir, 'backend/.venv/bin/uvicorn')} main:app --host 127.0.0.1 --port 8100`,
          cwd: path.join(rootDir, 'backend'),
          url: 'http://127.0.0.1:8100/api/health',
          env: {
            ...process.env,
            PDF_STUDIO_CORS_ORIGINS: 'http://127.0.0.1:5174,http://localhost:5174',
            PDF_STUDIO_RATE_LIMIT_REQUESTS: '2000',
            PDF_STUDIO_AI_PROVIDER: 'fake',
            PDF_STUDIO_PHOTO_PROVIDER: 'fake',
            PDF_STUDIO_AI_RATE_LIMIT_REQUESTS: '500',
            PDF_STUDIO_MAX_HEAVY_JOBS: '8',
          },
          reuseExistingServer: false,
          timeout: 30_000,
        },
        {
          command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
          cwd: path.join(rootDir, 'frontend'),
          url: 'http://127.0.0.1:5174',
          env: {
            ...process.env,
            VITE_PROXY_TARGET: 'http://127.0.0.1:8100',
          },
          reuseExistingServer: false,
          timeout: 30_000,
        },
      ],
});
