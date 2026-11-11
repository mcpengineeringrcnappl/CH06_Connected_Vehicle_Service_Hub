import { expect, test } from '@playwright/test'

async function runVehicleWorkflow(page, workflow = 'diagnostics') {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Know the session/ })).toBeVisible()
  await page.getByLabel('Vehicle workflow').selectOption(workflow)
  await page.getByRole('button', { name: 'Run vehicle workflow' }).click()
  await expect(page.getByRole('region', { name: 'Vehicle workflow result' })).toBeVisible()
}

test('live vehicle workflow returns correlated diagnostic and bulletin evidence', async ({ page }) => {
  await runVehicleWorkflow(page)
  await expect(page.getByRole('heading', { name: 'P0A80' })).toBeVisible()
  await expect(page.getByText('SB-EV-204 · rev 3', { exact: true })).toBeVisible()
  await expect(page.getByText(/API trace/)).toBeVisible()
  await expect(page.getByText('Live MCP protocol 2026-07-28 · diagnostics context', { exact: true })).toBeVisible()
})

test('compatibility desk refuses silent fallback and reports the selected version', async ({ page }) => {
  await page.goto('/compatibility')
  await page.getByLabel('Client profile').selectOption('legacy')
  const oem = page.locator('.server-card').filter({ hasText: 'OEM Diagnostics' })
  await expect(oem).toContainText('No shared protocol version')
  const legacy = page.locator('.server-card').filter({ hasText: 'Legacy Telematics Gateway' })
  await expect(legacy).toContainText('Compatible')
  await legacy.getByRole('button', { name: 'Inspect report' }).click()
  await expect(legacy.getByText(/semantic_downgrade/)).toBeVisible()
})

test('maintenance booking requires an advisor preview and approval', async ({ page }) => {
  await runVehicleWorkflow(page, 'maintenance')
  await page.getByRole('button', { name: 'Preview booking' }).click()
  await expect(page.getByRole('heading', { name: 'Inspect before deciding' })).toBeVisible()
  await expect(page.getByText(/No service appointment has been scheduled/)).toBeVisible()
  await page.getByRole('button', { name: 'Approve local booking' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Synthetic appointment APT-/ })).toBeVisible()
  await page.getByRole('link', { name: 'Request history' }).click()
  await expect(page.getByText(/APT-/)).toBeVisible()
})

test('live MCP discovery, API Explorer, Swagger and seven-question topics work', async ({ page }) => {
  await page.goto('/capabilities')
  await expect(page.getByRole('heading', { name: 'Server capabilities' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'diagnostics lookup' })).toBeVisible()
  await page.goto('/api')
  await expect(page.getByText(/Connected Vehicle Service Hub API/i)).toBeVisible()
  await expect(page.getByText('/api/v1/compatibility/report').first()).toBeVisible()
  await page.goto('/docs/')
  await expect(page.locator('.swagger-ui .opblock').first()).toBeVisible()
  await page.goto('/quiz')
  await expect(page.locator('.quiz-question')).toHaveCount(7)
})

test('owner scope and mobile layouts remain bounded', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Demo identity').selectOption('demo-owner')
  await expect(page.getByLabel('Service workspace').locator('option')).toHaveCount(1)
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ['/', '/compatibility', '/capabilities', '/knowledge/versions', '/knowledge/compatibility', '/quiz', '/api']) {
      await page.goto(route)
      await expect(page.locator('h1').first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `${route} overflows at ${width}px`).toBe(false)
    }
  }
  expect(await page.locator('.sidebar-bottom a').last().textContent()).toContain('Check My Understanding')
})
