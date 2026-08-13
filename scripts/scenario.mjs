/**
 * Reported-scenario test.
 *
 * From real use: "I planned Endocrine Physiology for this week on the
 * calendar, and Renal a couple of days later — and it recommended
 * Neuroanatomy," which had never been scheduled or selected.
 *
 * This drives that exact setup through the UI and asserts the dashboard obeys
 * the schedule the student entered.
 */
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const OUT = '.screens/scenario';
mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const iso = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const context = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true, isMobile: true });
const page = await context.newPage();

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

try {
  /* ------------------------------------------------- onboarding, as a user */
  console.log('\nSetting up exactly as reported');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector("text=Let's build your academic roadmap.", { timeout: 20000 });
  await page.getByPlaceholder('Your name').fill('Hamada');
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }

  // Choose only the two Physiology topics for the summer.
  await page.waitForSelector('text=What will you cover this summer?');
  await page.getByRole('checkbox', { name: /Endocrine Physiology/ }).click();
  await page.getByRole('checkbox', { name: /Renal Physiology/ }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Continue' }).click();

  // Endocrine this week; Renal a few days later.
  await page.waitForSelector('text=Give each topic a window');
  const dates = page.locator('input[type="date"]');
  const rows = (await dates.count()) / 2;
  check('both chosen topics reached the timeline', rows === 2, `${rows} rows`);

  // Row order follows selection order: Endocrine first, then Renal.
  await dates.nth(0).fill(iso(0));
  await dates.nth(1).fill(iso(6));
  await dates.nth(2).fill(iso(8));
  await dates.nth(3).fill(iso(15));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/01-timeline.png` });

  for (let i = 0; i < 5; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(320);
  }
  await page.getByRole('button', { name: 'Build my roadmap' }).click();
  await page.waitForSelector('text=Your next action', { timeout: 20000 });

  /* ------------------------------------------------------------- the check */
  console.log('\nWhat does it recommend?');
  await page.waitForTimeout(600);
  const nextAction = (await page.locator('h2').first().textContent())?.trim() ?? '';
  console.log(`  next action: "${nextAction}"`);

  check('recommends the topic scheduled for this week', nextAction === 'Endocrine Physiology', nextAction);
  check(
    'does not recommend an unscheduled topic',
    !/Neuroanatomy|Head|Neck|Histology|Biochem/i.test(nextAction),
    nextAction,
  );
  check(
    'explains that it is following the schedule',
    await page.getByText(/Scheduled for this week/i).isVisible(),
  );
  await page.screenshot({ path: `${OUT}/02-dashboard.png` });

  /* ------------------------------------------------------------- the plan */
  await page.goto(`${BASE}/plan`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const build = page.getByRole('button', { name: "Build today's plan" });
  if ((await build.count()) > 0) {
    await build.click();
    await page.waitForTimeout(900);
  }
  const planText = await page.locator('body').innerText();
  check("today's plan leads with the scheduled topic", /Endocrine Physiology/.test(planText));
  check(
    "today's plan contains no unplanned material",
    !/Neuroanatomy/.test(planText) && !/Lymphoid|Urinary System/.test(planText),
  );
  await page.screenshot({ path: `${OUT}/03-plan.png` });

  /* ----------------------------------------------- after studying the first */
  console.log('\nAfter studying the scheduled topic');
  await page.goto(`${BASE}/study/start?chapter=&minutes=10`, { waitUntil: 'networkidle' });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForSelector('text=Start a session', { timeout: 10000 });
  await page.getByRole('button', { name: /^Start / }).click();
  await page.waitForSelector('text=Focusing', { timeout: 10000 });
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForSelector('text=What did you actually accomplish?');
  await page.getByRole('button', { name: /^Completed/ }).first().click();
  await page.waitForSelector('text=How well do you know this now?');
  await page.getByRole('button', { name: '3', exact: true }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('text=When should this come back?');
  await page.getByRole('button', { name: /Good/ }).first().click();
  await page.waitForSelector('text=Session complete', { timeout: 10000 });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const afterAction = (await page.locator('h2').first().textContent())?.trim() ?? '';
  console.log(`  next action now: "${afterAction}"`);
  check(
    'still stays inside the plan after the first topic',
    /Endocrine Physiology|Renal Physiology/.test(afterAction),
    afterAction,
  );
  await page.screenshot({ path: `${OUT}/04-after-session.png` });

  check('no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (error) {
  failures.push(`threw: ${error.message}`);
  await page.screenshot({ path: `${OUT}/99-failure.png` });
  console.error('\nException:', error.message);
} finally {
  await browser.close();
}

console.log(`\n${failures.length === 0 ? 'SCENARIO BEHAVES CORRECTLY' : `${failures.length} FAILURES`}`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
