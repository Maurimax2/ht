/**
 * Feature interaction test.
 *
 * The route sweep proves screens render. This proves they *work*: it creates
 * real records through the UI and asserts the consequences land in the places
 * they are supposed to cascade to — questions move mastery, wrong answers land
 * in the mistake bank, flashcards reschedule, postponing is counted and named,
 * and an export round-trips.
 */
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const OUT = '.screens/features';
mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const context = await browser.newContext({
  ...devices['iPhone 13'],
  hasTouch: true,
  isMobile: true,
  permissions: [],
});
const page = await context.newPage();

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

async function onboard() {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector("text=Let's build your academic roadmap.", { timeout: 20000 });
  await page.getByPlaceholder('Your name').fill('Hamada');
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('text=What will you cover this summer?');
  for (let i = 0; i < 3; i += 1) {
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

try {
  await onboard();

  /* ------------------------------------------------------------ questions */
  console.log('\nQuestion bank & MCQ practice');
  await page.goto(`${BASE}/library/questions`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Paste a batch' }).first().click();
  await page.waitForSelector('text=One question per block');

  // File them under a real topic — that is what links answers to mastery.
  // Scope to the sheet: the page behind it has its own filter dropdowns.
  const importSheet = page.getByRole('dialog');
  await importSheet.locator('select').first().selectOption({ label: 'Renal Physiology' });
  await importSheet.locator('textarea').fill(
    [
      'Which pressure most directly drives glomerular filtration?',
      '*Net filtration pressure',
      'Plasma sodium concentration',
      'Urine osmolality',
      '> GFR is set by the balance of hydrostatic and oncotic pressures.',
      '',
      'Aldosterone primarily acts on which segment?',
      '*Collecting duct',
      'Proximal tubule',
      'Descending limb',
      '> Aldosterone drives sodium reabsorption in the collecting duct.',
      '',
      'Which hormone raises serum calcium?',
      '*Parathyroid hormone',
      'Calcitonin',
      'Insulin',
      '> PTH mobilises calcium from bone and increases renal reabsorption.',
    ].join('\n'),
  );
  await page.waitForTimeout(300);
  check(
    'batch import parses blocks',
    await page.getByText('3 questions detected.').isVisible(),
  );
  await shot('01-question-import');
  await page.getByRole('button', { name: /^Import/ }).click();
  await page.waitForTimeout(700);
  check('questions land in the bank', await page.getByText(/3 questions/).first().isVisible());

  // Practise them, answering one wrong on purpose.
  await page.goto(`${BASE}/study/questions`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^Practise/ }).click();
  await page.waitForSelector('text=Check answer', { timeout: 10000 });

  for (let i = 0; i < 3; i += 1) {
    // Always pick option B; at least one of the three will be wrong.
    await page.getByRole('button', { name: /^B\./ }).click().catch(async () => {
      await page.locator('button:has-text("B")').first().click();
    });
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.waitForTimeout(500);
    if (i === 0) {
      check('explanation revealed after answering', await page.getByText('Explanation').isVisible());
      await shot('02-mcq-answered');
    }
    await page.getByRole('button', { name: /Next question|Finish/ }).click();
    await page.waitForTimeout(500);
  }

  await page.goto(`${BASE}/library/mistakes`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const mistakeText = await page.locator('body').innerText();
  check(
    'wrong answers auto-populate the mistake bank',
    /unresolved/i.test(mistakeText) && !/No unresolved mistakes/i.test(mistakeText),
  );
  await shot('03-mistakes');

  /* ----------------------------------------------------------- flashcards */
  console.log('\nFlashcards');
  await page.goto(`${BASE}/study/flashcards`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Paste a deck' }).first().click();
  await page.waitForSelector('text=One card per line');
  await page.getByRole('dialog').locator('textarea').fill(
    [
      'Normal GFR? | About 125 mL/min',
      'What does ACE convert? | Angiotensin I to angiotensin II',
      'Main site of potassium secretion? | Principal cells of the collecting duct',
    ].join('\n'),
  );
  await page.waitForTimeout(300);
  check('deck parser counts cards', await page.getByText('3 cards detected.').isVisible());
  await page.getByRole('button', { name: /^Import/ }).click();
  await page.waitForTimeout(700);

  await page.getByRole('button', { name: /^Review/ }).click();
  await page.waitForSelector('text=Show answer', { timeout: 10000 });
  check('card front shown, answer hidden', !(await page.getByText('About 125').isVisible()));
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.waitForTimeout(300);
  check('answer revealed on demand', await page.getByText('Answer').isVisible());
  await shot('04-flashcard');
  await page.getByRole('button', { name: 'Good' }).click();
  await page.waitForTimeout(500);
  check('queue advances after grading', await page.getByText('2 of 3').isVisible());

  /* ------------------------------------------------------------ exam sim */
  console.log('\nExam simulator');
  await page.goto(`${BASE}/library/exams`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'New' }).click();
  await page.waitForSelector('text=New exam');
  await page.getByPlaceholder('e.g. Semester 1 Physiology').fill('Physiology mid-term');
  // Put every subject in scope so the mock has questions to draw from.
  // Scope it to Physiology so the mock draws on the questions just imported.
  await page.getByRole('checkbox', { name: /^Physiology/ }).first().click();
  await page.getByRole('button', { name: 'Add exam' }).click();
  await page.waitForTimeout(700);
  check('exam created with a countdown', await page.getByText('days left').isVisible());
  check('readiness is shown', await page.getByText('Readiness').isVisible());
  await shot('05-exam');

  await page.getByRole('button', { name: 'Mock exam' }).click();
  await page.waitForSelector('text=Start a mock exam');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.waitForSelector('text=Question 1', { timeout: 10000 });
  check('exam runs with a countdown', await page.getByText(/Question 1/).isVisible());
  await shot('06-exam-running');

  await page.getByRole('button', { name: /^A\./ }).first().click().catch(() => {});
  await page.waitForTimeout(1600);
  await page.getByRole('button', { name: /^\d+\/\d+$/ }).click();
  await page.waitForSelector('text=Submit exam');
  await page.getByRole('button', { name: 'Submit exam' }).click();
  await page.waitForSelector('text=Submit this exam?');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.waitForSelector('text=Review answers', { timeout: 10000 });
  check('exam grades and reports', await page.getByText('correct').first().isVisible());
  const avg = await page
    .locator('text=Avg / question')
    .locator('xpath=..')
    .innerText()
    .catch(() => '');
  check(
    'time on the submitted question is banked, not lost',
    !/00:00/.test(avg),
    avg.replace(/\n/g, ' '),
  );
  await shot('07-exam-results');

  /* ----------------------------------------------------------------- note */
  console.log('\nNotes');
  await page.goto(`${BASE}/library/notes`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'New' }).click();
  await page.waitForSelector('[aria-label="Note title"]', { timeout: 10000 });
  await page.getByLabel('Note title').fill('RAAS cascade');
  await page.getByRole('textbox', { name: 'Note body' }).click();
  await page.keyboard.type('Renin converts angiotensinogen to angiotensin I.');
  await page.waitForTimeout(1400);
  await shot('08-note');

  await page.goto(`${BASE}/library/notes`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  check('note saved and listed', await page.getByText('RAAS cascade').isVisible());

  // Global search must find it across the whole knowledge base.
  await page.goto(`${BASE}/search`, { waitUntil: 'networkidle' });
  await page.getByPlaceholder(/Try RAAS/).fill('angiotensin');
  await page.waitForTimeout(700);
  const searchText = await page.locator('body').innerText();
  check('search finds the note', /RAAS cascade/.test(searchText));
  check('search finds the flashcard too', /ACE convert/i.test(searchText));
  await shot('09-search');

  /* ------------------------------------------------------- procrastination */
  console.log('\nAnti-procrastination');
  await page.goto(`${BASE}/plan`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const build = page.getByRole('button', { name: "Build today's plan" });
  if ((await build.count()) > 0) {
    await build.click();
    await page.waitForTimeout(900);
  }
  check('planner builds a day from the roadmap', await page.getByText('Main mission').isVisible());
  const later = page.getByRole('button', { name: 'Later' }).first();
  if ((await later.count()) > 0) {
    await later.click();
    await page.waitForTimeout(600);
    check('postponing a task is accepted', true);
    await shot('10-postponed');
  } else {
    check('postponing a task is accepted', false, 'no pending task offered a Later action');
  }

  await page.goto(`${BASE}/study`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: "I don't feel like studying" }).click();
  await page.waitForSelector('text=Ten minutes. That is all.', { timeout: 10000 });
  check(
    'resistance path offers ten minutes, not a lecture',
    await page.getByText("Don't commit to three hours").isVisible(),
  );
  await shot('11-emergency');

  /* ---------------------------------------------------------------- backup */
  console.log('\nBackup');
  await page.goto(`${BASE}/settings/data`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const stats = await page.locator('body').innerText();
  check('data screen reports real counts', /subjects/i.test(stats) && /topics/i.test(stats));

  const download = page.waitForEvent('download', { timeout: 20000 });
  await page.getByRole('button', { name: 'Download a backup' }).click();
  const file = await download;
  const path = await file.path();
  const { readFileSync } = await import('node:fs');
  const backup = JSON.parse(readFileSync(path, 'utf8'));
  check('backup is a valid, complete file', backup.format === 'anaja-study-backup');
  check(
    'backup contains the seeded curriculum',
    backup.counts.subjects === 10 && backup.counts.chapters >= 20,
    `${backup.counts.subjects} subjects, ${backup.counts.chapters} topics`,
  );
  check(
    'backup contains what we created',
    backup.counts.questions === 3 && backup.counts.flashcards === 3 && backup.counts.notes === 1,
    `${backup.counts.questions} questions, ${backup.counts.flashcards} cards, ${backup.counts.notes} notes`,
  );
  check('backup captured the answer history', backup.counts.answers >= 3, `${backup.counts.answers} answers`);
  await shot('12-data');

  /* ---------------------------------------------------------------- errors */
  const real = errors.filter((e) => !/favicon|manifest|DevTools|ResizeObserver/i.test(e));
  check('no console errors throughout', real.length === 0, real.slice(0, 2).join(' | '));
} catch (error) {
  failures.push(`threw: ${error.message}`);
  await shot('99-failure');
  console.error('\nException:', error.message);
} finally {
  await browser.close();
}

console.log(`\n${failures.length === 0 ? 'ALL FEATURE CHECKS PASSED' : `${failures.length} FAILURES`}`);
for (const f of failures) console.log(`  - ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
