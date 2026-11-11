import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const base = process.env.WORKBENCH_URL ?? 'http://localhost:5179'
const output = resolve('../docs/screenshots')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
const failures = []
page.on('pageerror', (error) => failures.push(error.message))

async function capture(route, file, fullPage = true) {
  if (route) await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
  await page.locator('h1').first().waitFor()
  const style = fullPage ? await page.addStyleTag({ content: '.topbar{position:static!important;backdrop-filter:none!important}' }) : null
  await page.screenshot({ path: resolve(output, file), fullPage, animations: 'disabled' })
  if (style) await style.evaluate((element) => element.remove())
  console.log(`Captured ${file}`)
}

try {
  await capture('/', '01-vehicle-dashboard.png')
  await page.getByRole('button', { name: 'Run vehicle workflow' }).click()
  await page.getByRole('region', { name: 'Vehicle workflow result' }).waitFor()
  await capture(null, '02-diagnostic-result.png')
  await capture('/compatibility', '03-compatibility-desk.png')
  await page.getByLabel('Client profile').selectOption('legacy')
  await page.locator('.server-card').first().waitFor()
  await capture(null, '04-legacy-profile.png')
  await capture('/capabilities', '05-live-capabilities.png')
  await capture('/knowledge/versions', '06-protocol-versions.png')
  await capture('/knowledge/discovery', '07-capability-discovery.png')
  await capture('/knowledge/feature-negotiation', '08-feature-negotiation.png')
  await capture('/knowledge/rollout', '09-safe-rollout.png')
  await capture('/quiz', '10-check-understanding.png')
  await capture('/api', '11-api-explorer.png')
  await page.goto(`${base}/docs/`, { waitUntil: 'networkidle' })
  await page.locator('.swagger-ui .opblock').first().waitFor()
  await page.screenshot({ path: resolve(output, '12-swagger.png'), fullPage: true, animations: 'disabled' })
  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await page.getByLabel('Demo identity').selectOption('demo-admin')
  await page.getByRole('link', { name: 'Server policy' }).waitFor()
  await capture('/admin', '13-server-policy.png')
  await capture('/history', '14-request-history.png')
  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await page.getByLabel('Vehicle workflow').selectOption('maintenance')
  await page.getByRole('button', { name: 'Run vehicle workflow' }).click()
  await page.getByRole('region', { name: 'Vehicle workflow result' }).waitFor()
  await page.getByRole('button', { name: 'Preview booking' }).click()
  await page.getByRole('heading', { name: 'Inspect before deciding' }).waitFor()
  await capture(null, '15-maintenance-preview.png')
  await page.setViewportSize({ width: 390, height: 844 })
  await capture('/', '16-vehicle-mobile.png')
  if (failures.length) throw new Error(`Browser errors: ${failures.join('; ')}`)
} finally {
  await browser.close()
}
