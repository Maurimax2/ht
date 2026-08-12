/**
 * Offline test.
 *
 * "Works offline" is a core promise of this app, so it is verified rather than
 * asserted: complete onboarding online, cut the network at the browser level,
 * then navigate, read data and *write* data with no connection at all.
 */
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const OUT = '.screens/offline';
mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const context = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true, isMobile: true });
const page = await context.newPage();

try {
  /* ---------------------------------------------------------- online setup */
  console.log('\nSetup (online)');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector("text=Let's build your academic roadmap.", { timeout: 20000 });
  await page.getByPlaceholder('Your name').fill('Hamada');
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('text=What will you cover this summer?');
  await page.getByRole('button', { name: 'Select all' }).first().click();
  for (let i = 0; i < 6; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: 'Build my roadmap' }).click();
  await page.waitForSelector('text=Your next action', { timeout: 20000 });

  // Let the service worker finish claiming and precaching.
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  check('service worker is registered and active', swReady);
  await page.waitForTimeout(2500);

  /* ------------------------------------------------------------- go offline */
  console.log('\nOffline');
  await context.setOffline(true);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  check(
    'app shell loads with no network',
    await page.getByText('Your next action').isVisible(),
  );
  check(
    'offline notice is reassuring, not an error',
    await page.getByText(/Offline — everything still works/i).isVisible(),
  );
  await page.screenshot({ path: `${OUT}/01-offline-dashboard.png` });

  // Deep-link navigation must survive too — this is the navigateFallback path.
  for (const route of ['/plan', '/library', '/progress', '/study']) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const blank = await page.evaluate(() => (document.body.innerText ?? '').trim().length < 10);
    const crashed = await page
      .getByText('Something went wrong')
      .isVisible()
      .catch(() => false);
    check(`${route} loads offline`, !blank && !crashed);
  }

  /* --------------------------------------------------------- write offline */
  await page.goto(`${BASE}/library/notes`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'New' }).click();
  await page.waitForSelector('[aria-label="Note title"]', { timeout: 10000 });
  await page.getByLabel('Note title').fill('Written with no connection');
  await page.getByRole('textbox', { name: 'Note body' }).click();
  await page.keyboard.type('Offline writes must persist.');
  await page.waitForTimeout(1500);

  await page.goto(`${BASE}/library/notes`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  check(
    'notes can be written while offline',
    await page.getByText('Written with no connection').isVisible(),
  );
  await page.screenshot({ path: `${OUT}/02-offline-note.png` });

  /* ------------------------------------------------------ session offline */
  await page.goto(`${BASE}/study/start`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^Start / }).click();
  await page.waitForSelector('text=Focusing', { timeout: 10000 });
  await page.waitForTimeout(2200);
  const readout = await page.locator('.tnum').first().textContent();
  check('the study timer runs offline', readout !== '00:00', readout ?? '');
  await page.screenshot({ path: `${OUT}/03-offline-session.png` });

  /* ------------------------------------------------------- back online */
  console.log('\nBack online');
  await context.setOffline(false);
  await page.waitForTimeout(1200);
  const stillThere = await page.getByText('Focusing').isVisible();
  check('session survives the connection returning', stillThere);
} catch (error) {
  failures.push(`threw: ${error.message}`);
  await page.screenshot({ path: `${OUT}/99-failure.png` });
  console.error('\nException:', error.message);
} finally {
  await browser.close();
}

console.log(`\n${failures.length === 0 ? 'OFFLINE VERIFIED' : `${failures.length} FAILURES`}`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
