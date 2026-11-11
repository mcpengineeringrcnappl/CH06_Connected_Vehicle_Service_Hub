import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  reporter: 'list',
  use: { baseURL: process.env.WORKBENCH_URL ?? 'http://localhost:5179', browserName: 'chromium' },
  timeout: 30_000,
})