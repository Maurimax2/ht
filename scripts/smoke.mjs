/**
 * End-to-end smoke test.
 *
 * Drives the real built app in a real browser through the flow that matters:
 * onboarding -> curriculum is preloaded -> pick summer topics -> build the
 * roadmap -> dashboard shows a next action -> run a study session -> focused
 * time is recorded and mastery moves.
 *
 * Run against `vite preview` on 4173. Screenshots land in `.screens/`.
 */
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const OUT = '.screens';
mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const context = await browser.newContext({
  ...devices['iPhone 13'],
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(String(e)));

const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });

try {
  /* ---------------------------------------------------------------- step 1 */
  console.log('\nOnboarding');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Let', { timeout: 15000 });
  check('welcome screen appears', await page.getByText("Let's build your academic roadmap.").isVisible());
  check(
    'says the curriculum is preloaded',
    await page.getByText(/curriculum is already loaded/i).isVisible(),
  );
  await shot('01-welcome');

  await page.getByPlaceholder('Your name').fill('Hamada');
  await page.getByRole('button', { name: 'Continue' }).click();

  /* ---------------------------------------------------------------- step 2 */
  await page.waitForSelector('text=When does your summer end?');
  const daysText = await page.locator('.tnum').first().textContent();
  check('summer countdown computed', Number(daysText) > 0, `${daysText} days`);
  await shot('02-period');
  await page.getByRole('button', { name: 'Continue' }).click();

  /* ---------------------------------------------------------------- step 3 */
  await page.waitForSelector('text=Your Year 2 curriculum');
  for (const name of ['Anatomy', 'Physiology', 'Histology', 'Biochemistry', 'Module Santé', 'English']) {
    check(`S1 shows ${name}`, await page.getByRole('heading', { name, exact: true }).isVisible());
  }
  check('Neuroanatomy listed', await page.getByText('Neuroanatomy').isVisible());
  check(
    'Biochemistry professors listed',
    await page.getByText('Prof. Khadjetou Ba').isVisible(),
  );
  await shot('03-curriculum-s1');

  await page.getByRole('button', { name: 'Semester 2' }).click();
  await page.waitForTimeout(200);
  for (const name of ['Embryology', 'Biophysics']) {
    check(`S2 shows ${name}`, await page.getByRole('heading', { name, exact: true }).isVisible());
  }
  check('S2 Neurophysiology listed', await page.getByText('Neurophysiology').isVisible());
  await shot('04-curriculum-s2');
  await page.getByRole('button', { name: 'Continue' }).click();

  /* ---------------------------------------------------------------- step 4 */
  await page.waitForSelector('text=What will you cover this summer?');
  // Select all of Physiology's topics.
  await page
    .getByRole('button', { name: 'Select all' })
    .nth(1)
    .click();
  await page.waitForTimeout(200);
  const selected = await page.locator('.tnum').first().textContent();
  check('topic selection counts up', Number(selected) > 0, `${selected} selected`);
  await shot('05-summer-topics');
  await page.getByRole('button', { name: 'Continue' }).click();

  /* ---------------------------------------------------------------- step 5 */
  await page.waitForSelector('text=Give each topic a window');
  const startInputs = page.locator('input[type="date"]');
  check('timeline auto-populated', (await startInputs.first().inputValue()).length === 10);
  await shot('06-timeline');

  // Advance through monthly goals, weekly target, availability and
  // preferences to reach the final objective step.
  for (let i = 0; i < 5; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(350);
  }

  /* --------------------------------------------------------------- step 10 */
  await page.waitForSelector('text=Your summer master plan', { timeout: 10000 });
  check('master plan summary shown', await page.getByText('Your summer master plan').isVisible());
  check('roadmap ready', await page.getByText('Your roadmap is ready.').isVisible());
  await shot('07-master-plan');

  await page.getByRole('button', { name: 'Build my roadmap' }).click();

  /* ------------------------------------------------------------- dashboard */
  console.log('\nDashboard');
  await page.waitForSelector('text=Your next action', { timeout: 15000 });
  check('next action card present', await page.getByText('Your next action').isVisible());
  check('greets by name', await page.getByRole('heading', { name: /Hamada/ }).isVisible());
  check('shows days until university', await page.getByText(/days until university/).isVisible());
  check('summer roadmap section', await page.getByText('Summer roadmap').isVisible());
  await shot('08-dashboard');

  const actionTitle = await page.locator('h2').first().textContent();
  console.log(`  next action: "${actionTitle?.trim()}"`);

  /* --------------------------------------------------------------- session */
  console.log('\nStudy session');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForSelector('text=Start a session', { timeout: 10000 });
  await shot('09-session-setup');

  await page.getByRole('button', { name: /^Start / }).click();
  await page.waitForSelector('text=Focusing', { timeout: 10000 });
  check('timer running', await page.getByText('Focusing').isVisible());
  await page.waitForTimeout(2500);

  const readout = await page.locator('.tnum').first().textContent();
  check('timer counts up from zero', readout !== '00:00', readout ?? '');
  await shot('10-session-active');

  // Pause must stop accrual.
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(300);
  const atPause = await page.locator('.tnum').first().textContent();
  await page.waitForTimeout(2500);
  const afterPause = await page.locator('.tnum').first().textContent();
  check('paused time is not counted as focus', atPause === afterPause, `${atPause} -> ${afterPause}`);
  await shot('11-session-paused');

  // Finish the session through the real flow.
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForSelector('text=What did you actually accomplish?');
  await page.getByRole('button', { name: /^Completed/ }).first().click();
  await page.waitForSelector('text=How well do you know this now?');
  await page.getByRole('button', { name: '4', exact: true }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('text=When should this come back?');
  await shot('12-session-revision');
  await page.getByRole('button', { name: /Good/ }).first().click();

  await page.waitForSelector('text=Session complete', { timeout: 10000 });
  check('completion screen shown', await page.getByText('Session complete').isVisible());
  check('revision scheduled', await page.getByText('Revision scheduled').isVisible());
  await shot('13-session-complete');

  /* ---------------------------------------------------------- persistence */
  console.log('\nPersistence & navigation');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Your next action');
  const todayFocus = await page.getByText(/of \dh|of \d+m/).first().textContent();
  check('focused time persisted across reload', !!todayFocus, todayFocus ?? '');

  for (const [label, heading] of [
    ['Plan', 'Today'],
    ['Study', 'Study'],
    ['Progress', 'My progress'],
    ['Library', 'Curriculum'],
  ]) {
    await page.getByRole('link', { name: label }).click();
    await page.waitForTimeout(600);
    // Target the page heading — the sidebar carries the same words but is
    // display:none at this viewport.
    check(
      `${label} tab loads`,
      await page.getByRole('heading', { name: heading, exact: true }).first().isVisible(),
    );
    await shot(`14-${label.toLowerCase()}`);
  }

  /* --------------------------------------------------------------- library */
  await page.getByText('Physiology').first().click();
  await page.waitForTimeout(700);
  check('subject page opens', await page.getByText('Semester 1').first().isVisible());
  await shot('15-subject');

  await page.getByText('Renal Physiology').first().click();
  await page.waitForTimeout(700);
  check('topic page opens', await page.getByText('mastery').first().isVisible());
  check('mastery explained', await page.getByText('Why this mastery score').isVisible());
  await shot('16-topic');

  /* ------------------------------------------------------------ dark mode */
  console.log('\nDark mode');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check('follows system dark mode', theme === 'dark', `data-theme=${theme}`);
  await shot('17-dark-dashboard');
  await page.goto(`${BASE}/plan/timeline`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot('18-dark-timeline');

  /* -------------------------------------------------------------- desktop */
  console.log('\nDesktop layout');
  const dpage = await context.newPage();
  await dpage.setViewportSize({ width: 1440, height: 900 });
  await dpage.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await dpage.waitForTimeout(1200);
  check('sidebar shown on desktop', await dpage.locator('aside').isVisible());
  await dpage.screenshot({ path: `${OUT}/19-desktop.png` });
  const overflow = await dpage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  check('no horizontal overflow on desktop', !overflow);
  await dpage.close();

  /* ------------------------------------------------------------ overflow */
  const spage = await context.newPage();
  await spage.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/plan', '/progress', '/library', '/study']) {
    await spage.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
    await spage.waitForTimeout(500);
    const bad = await spage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    check(`no horizontal overflow at 320px on ${path}`, !bad);
  }
  await spage.screenshot({ path: `${OUT}/20-small-phone.png` });
  await spage.close();

  /* --------------------------------------------------------------- errors */
  const realErrors = consoleErrors.filter(
    (e) => !/favicon|manifest|Download the React DevTools/i.test(e),
  );
  check('no console errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
} catch (error) {
  failures.push(`threw: ${error.message}`);
  await shot('99-failure');
  console.error('\nException:', error.message);
} finally {
  await browser.close();
}

console.log(`\n${failures.length === 0 ? 'ALL CHECKS PASSED' : `${failures.length} FAILURES`}`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
