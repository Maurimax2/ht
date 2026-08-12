/**
 * Route sweep.
 *
 * Visits every screen twice — once with an empty database (to prove the empty
 * states render rather than crashing) and once with realistic seeded data —
 * and fails on any console error, unhandled rejection, error-boundary trip, or
 * horizontal overflow.
 *
 * This exists because a screen that is never opened is a screen that has never
 * been tested: the first real bug found in this app was a crash on a code path
 * unit tests could not reach.
 */
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const OUT = '.screens/sweep';
mkdirSync(OUT, { recursive: true });

const ROUTES = [
  '/',
  '/plan',
  '/plan/week',
  '/plan/month',
  '/plan/roadmap',
  '/plan/timeline',
  '/plan/calendar',
  '/study',
  '/study/start',
  '/study/revision',
  '/study/flashcards',
  '/study/questions',
  '/progress',
  '/progress/analytics',
  '/progress/reviews',
  '/progress/objective',
  '/library',
  '/library/notes',
  '/library/resources',
  '/library/concepts',
  '/library/questions',
  '/library/mistakes',
  '/library/exams',
  '/library/clinical',
  '/library/voice',
  '/search',
  '/settings',
  '/settings/data',
  '/this-route-does-not-exist',
];

const failures = [];
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });

/** Completes onboarding through the UI so the context has real data. */
async function completeOnboarding(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector("text=Let's build your academic roadmap.", { timeout: 20000 });
  await page.getByPlaceholder('Your name').fill('Hamada');
  for (let i = 0; i < 2; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }
  // Select every Semester 1 subject's topics so the planner has real work.
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('text=What will you cover this summer?');
  // Each click flips that subject's button to "Clear", so re-query the first
  // remaining "Select all" rather than holding stale indices.
  for (let i = 0; i < 4; i += 1) {
    const next = page.getByRole('button', { name: 'Select all' }).first();
    if ((await next.count()) === 0) break;
    await next.click();
    await page.waitForTimeout(120);
  }
  for (let i = 0; i < 6; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: 'Build my roadmap' }).click();
  await page.waitForSelector('text=Your next action', { timeout: 20000 });
}

async function sweep(label, prepare, viewport) {
  console.log(`\n${label}`);
  const context = await browser.newContext(
    viewport ?? { ...devices['iPhone 13'], hasTouch: true, isMobile: true },
  );
  const page = await context.newPage();

  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  if (prepare) await prepare(page);

  for (const route of ROUTES) {
    errors.length = 0;
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(450);

    const crashed = await page
      .getByText('Something went wrong on this screen')
      .isVisible()
      .catch(() => false);
    const blank = await page.evaluate(
      () => (document.body.innerText ?? '').trim().length < 10,
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    const real = errors.filter(
      (e) => !/favicon|manifest|DevTools|ResizeObserver/i.test(e),
    );

    const slug = route === '/' ? 'root' : route.replace(/\//g, '-').replace(/^-/, '');
    if (crashed || real.length || blank || overflow) {
      await page.screenshot({ path: `${OUT}/${label.replace(/\W+/g, '-')}-${slug}.png` });
    }

    check(
      `${route}`,
      !crashed && real.length === 0 && !blank && !overflow,
      [
        crashed ? 'error boundary tripped' : '',
        blank ? 'rendered blank' : '',
        overflow ? 'horizontal overflow' : '',
        real.length ? real[0].slice(0, 160) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }

  await context.close();
}

/* Empty database: every screen must show a useful empty state, not a crash. */
await sweep('Fresh install (onboarding gate)', null);

/* Seeded: the real thing. */
await sweep('With data — phone', completeOnboarding);
await sweep('With data — desktop', completeOnboarding, { viewport: { width: 1440, height: 900 } });

await browser.close();

console.log(`\n${failures.length === 0 ? 'ALL ROUTES CLEAN' : `${failures.length} FAILING ROUTES`}`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
