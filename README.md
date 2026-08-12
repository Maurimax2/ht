# Anaja — Medical Study System

A personal study and discipline system for **Year 2 of a 7-year medical degree**.

It is not a tracker, a Pomodoro timer, or a note app. It is one connected system
whose job is to answer five questions every time it is opened:

1. What am I trying to accomplish?
2. What should I do today?
3. **What should I do right now?**
4. Am I actually making progress?
5. What am I avoiding or falling behind on?

Everything runs on the device. No account, no server, no AI subscription.

---

## Your curriculum is already in it

The Year 2 curriculum is **preloaded on first launch** — both semesters, every
subject, every topic. There is nothing to recreate.

| Semester 1 | Semester 2 |
|---|---|
| **Anatomy** — Neuroanatomy, Head, Neck | **Anatomy** — Kidney, Pelvis / Urogenital Anatomy |
| **Physiology** — Endocrine, Renal | **Physiology** — Neurophysiology |
| **Histology** — Urinary, Digestive Accessory Glands, Respiratory, Skin & Appendages, Digestive, Endocrine, Lymphoid | **Embryology** — All Systems |
| **Biochemistry** — Prof. Kebir · Prof. Khadjetou Ba | **Biophysics** — Radioactive Atoms / Radioactivity |
| **Module Santé** | |
| **English** | |

Anatomy and Physiology run in both semesters, so each exists as its own record
with its own topics, timeline and progress — exactly as they are taught.

Biochemistry's professor groupings, Embryology's "All Systems", Module Santé and
English are **sections**: containers you expand with lectures and materials as
the year goes on. They are deliberately not filled with invented content, and
they are excluded from planning and progress until they hold real topics.

Everything is editable — rename, retime, add, remove. `Settings → Data →
Restore missing curriculum items` puts back anything you delete, without
touching what you kept.

---

## How it works

```
YEAR 2  →  SEMESTER  →  SUBJECT  →  TOPIC
                                      ↓
   MONTHLY GOAL → WEEKLY GOAL → DAILY PLAN → STUDY SESSION
                                      ↓
              MASTERY  →  REVISION  →  ADJUSTED PLAN
```

Nothing is an island. Finishing a topic moves its subject, its weekly goal, its
monthly goal and the summer roadmap, and changes what the planner recommends
next.

### Real focused time, not time available

A session stores **focus segments** — `{ start, end }` timestamps — not a
counter. Pauses are the gaps between them. This means:

- Backgrounding the app or locking the phone changes nothing; elapsed time is
  recomputed from the wall clock on return.
- Killing the app mid-session loses nothing — the open segment is persisted and
  the session resumes where it was.
- **Leaving a timer running while you do nothing lowers your numbers**, because
  efficiency is focused ÷ planned.
- Returning after hours away credits only a plausible window, and says so.

### Mastery you cannot fake

Mastery is a weighted blend of evidence: coverage, self-assessment, question
accuracy, active recall, and successful revision. Self-assessment alone is
**capped at 70%** — reaching "Strong" or "Mastered" requires objective evidence.
Neglected topics decay gradually, with a floor. Every topic page shows the
breakdown, because a score you cannot interrogate is a score you will not trust.

### A planner that explains itself

`src/domain/planner.ts` scores every candidate from independent, normalised
terms — deadline pressure (work-aware, not just calendar-aware), importance,
mastery gap, revision urgency, goal relevance, overdue penalty, exam proximity,
neglect, and a **procrastination term that raises the priority of work you keep
avoiding** rather than letting it sink. Recently studied work is demoted.

No randomness, no AI. Every recommendation carries the reasons that produced it.

### Discipline without shame

- **"I don't feel like studying"** → a 10-minute commitment, not a lecture. The
  conversion rate is tracked and reported back to you.
- Abandoning a session asks the honest question, including *"I am avoiding it"*,
  which converts into a 10-minute minimum session.
- Postponements are counted per topic and named directly: *"You've postponed
  Anatomy — Pelvis three times."*
- A bad day triggers a recovery plan that spreads the deficit over a week rather
  than declaring the roadmap ruined.

---

## What's inside

**Plan** — daily plan with one primary mission, weekly and monthly goals with
pace and health, the summer roadmap, a draggable chapter timeline, and a
calendar.

**Study** — session setup, the timer, discipline mode, spaced-repetition
revision, flashcards, MCQ practice, and a timed exam simulator.

**Progress** — study quality score, consistency heatmap, streaks, efficiency
trends, productive-hours analysis, procrastination analytics, daily/weekly/
monthly reviews, and the long-term objective broken into seven measurable
indicators.

**Library** — the curriculum, rich notes, a concept graph, resources with
offline file storage, the question bank, the mistake bank, exams, voice notes,
and a clinical logbook.

Plus global search across everything, full export/import, and a "prepare an AI
prompt" builder that composes a prompt from your own notes and copies it — no
API, no key, nothing sent anywhere.

---

## Running it

```bash
npm install
npm run dev            # development
npm run build          # lint + typecheck + production build + service worker
npm run preview        # serve the build
npm test               # 109 unit tests
npm run test:browser   # full browser suite (needs `npm run preview` running)
```

The browser suite is four passes, each of which has caught a real bug:

| Command | What it proves |
|---|---|
| `test:routes` | Every screen renders — empty, seeded, phone and desktop — with no console error, no error boundary, no overflow |
| `test:e2e` | The core loop: onboarding → curriculum → roadmap → session → pause semantics → persistence |
| `test:features` | Interactions actually cascade: MCQs into the mistake bank and mastery, flashcards reschedule, exams grade, search finds everything, a backup round-trips |
| `test:offline` | The app loads, navigates, **and writes** with the network cut |

Install it to your home screen from the browser menu — it is a PWA and works
fully offline.

---

## Architecture

```
src/
  db/        schema, repository, curriculum, seeding, backup, actions
  domain/    pure logic: planner, mastery, revision, goals, roadmap,
             analytics, session timing, coach  — no React, fully testable
  hooks/     live reactive queries + the study engine
  components/ design system, charts, subject artwork
  pages/     30 screens
  lib/       dates, formatting, HTML sanitisation
```

The rules the codebase holds to:

- **Data, business logic and UI are separate.** The planning algorithm, timer
  logic and goal calculations contain no React and are unit tested directly.
- **Nothing derivable is stored.** Focused minutes, accuracy, subject progress
  and study hours are computed from sessions and answers, so they cannot drift.
- **Every write goes through the repository**, where cascades and invariants
  live. Deleting a subject removes its topics but *unlinks* rather than deletes
  notes, questions, flashcards and resources.
- **Nothing is destroyed silently.** Moving a chapter is checked for conflicts
  before it is applied; destructive actions are confirmed; imports are validated
  before a single row is written.
- **Errors are honest and human.** No raw IndexedDB text ever reaches the
  screen.

### Design

Mobile-first, dark mode designed rather than inverted, and no emoji anywhere —
icons are a custom inline SVG set. Subject artwork is **original vector
illustration** (sagittal head, microscopy field, molecular skeleton, nephron,
developing embryo, atomic decay), not stock photography: a few KB each, sharp at
any size, correct in both themes, and offline by construction.

Chart colours use a categorical palette validated for colour-vision deficiency
against both the light and dark surfaces, assigned to subjects in fixed slot
order so a subject keeps its colour when lists are filtered.

---

## Your data

Everything lives in IndexedDB on your device. Export a full JSON backup any time
from `Settings → Data`; imports are validated and can merge or replace. You are
never locked in.
