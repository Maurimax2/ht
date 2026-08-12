import { useMemo, useState } from 'react';
import { Button, ChipGroup, Sheet, Textarea, useToast } from './ui/primitives';
import { Icon } from './ui/Icon';
import { truncate } from '@/lib/format';
import type { Chapter, Note } from '@/db/types';

/**
 * Prepare-an-AI-prompt.
 *
 * This is the *entire* AI surface of the application, and it is deliberately
 * offline: it composes a structured prompt from real stored data and puts it on
 * the clipboard. There is no API key, no network call, no cost, and nothing
 * pretends to be thinking.
 *
 * The architecture behind it is the seam for a real integration later — the
 * prompt builder is a pure function of stored data, so swapping "copy" for
 * "send" is a small change that touches nothing else in the study engine.
 */

type PromptKind = 'teach' | 'test' | 'flashcards' | 'case' | 'summarise';

const KINDS: Array<{ value: PromptKind; label: string }> = [
  { value: 'teach', label: 'Teach me' },
  { value: 'test', label: 'Test me' },
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'case', label: 'Clinical case' },
  { value: 'summarise', label: 'Summarise' },
];

export function buildPrompt(
  kind: PromptKind,
  chapter: Chapter,
  subjectName: string,
  notes: Note[],
): string {
  const context = [
    `Subject: ${subjectName}`,
    `Topic: ${chapter.name}`,
    chapter.description ? `Scope: ${chapter.description}` : '',
    `My current self-assessed mastery: ${chapter.mastery}% (target ${chapter.targetMastery}%).`,
    'Level: second-year medical student on a 7-year programme.',
  ]
    .filter(Boolean)
    .join('\n');

  const noteBlock = notes.length
    ? `\n\nMy existing notes (use these as the baseline — do not just repeat them):\n"""\n${notes
        .map((n) => `## ${n.title}\n${truncate(n.text, 1200)}`)
        .join('\n\n')}\n"""`
    : '';

  switch (kind) {
    case 'teach':
      return `${context}

Teach me ${chapter.name} at medical-student level.

Structure it as:
1. The core mechanism, explained from first principles.
2. The numbers and normal values I am expected to know.
3. The three things students most often get wrong here.
4. How this connects to what I already know in ${subjectName}.

Be precise and use correct terminology. Do not pad. Where a value is
approximate or contested, say so.

Then test me with five short questions and wait for my answers before
giving the solutions.${noteBlock}`;

    case 'test':
      return `${context}

Write 10 single-best-answer MCQs on ${chapter.name} at the level of a
second-year medical exam.

For each question:
- A clinical or physiological stem, not a definition lookup.
- Five plausible options.
- The correct answer.
- A one-paragraph explanation covering why the distractors are wrong.

Weight them towards the areas students find hardest. Give me all ten
questions first, and only reveal the answers after I respond.${noteBlock}`;

    case 'flashcards':
      return `${context}

Generate 20 flashcards on ${chapter.name} suitable for spaced repetition.

Rules:
- One fact per card. No card should have a compound answer.
- Front is a question or a cue, never a bare term.
- Prefer mechanisms, values and relationships over trivia.
- Output as plain lines in the form: FRONT | BACK

I will import these directly, so do not add numbering or commentary.${noteBlock}`;

    case 'case':
      return `${context}

Build a clinical case that requires me to reason through ${chapter.name}.

Present it one step at a time:
1. Presentation and history. Ask me what I want to examine or order.
2. Give results only for what I ask for.
3. Ask for my differential and my reasoning.
4. Challenge my reasoning where it is weak.
5. Close with the underlying mechanism and what I missed.

Stay in role. Do not give me the diagnosis until I commit to one.${noteBlock}`;

    case 'summarise':
      return `${context}

Summarise ${chapter.name} into a single revision sheet I can read in five
minutes before an exam.

Constraints:
- Mechanisms as short causal chains, not prose.
- Include every number I am expected to recall.
- Mark anything high-yield.
- No more than 400 words.${noteBlock}`;
  }
}

export function AiPromptSheet({
  open,
  onClose,
  chapter,
  subjectName,
  notes,
}: {
  open: boolean;
  onClose: () => void;
  chapter: Chapter;
  subjectName: string;
  notes: Note[];
}) {
  const toast = useToast();
  const [kind, setKind] = useState<PromptKind>('teach');
  const [includeNotes, setIncludeNotes] = useState(true);

  const prompt = useMemo(
    () => buildPrompt(kind, chapter, subjectName, includeNotes ? notes : []),
    [kind, chapter, subjectName, notes, includeNotes],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.push('Prompt copied.', 'ok');
    } catch {
      toast.push('Copying is blocked here — select the text and copy manually.', 'warn');
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Prepare an AI prompt"
      description="Built from this topic and your own notes. Copy it into whichever assistant you use — nothing is sent from here."
    >
      <ChipGroup value={kind} onChange={setKind} options={KINDS} />

      {notes.length ? (
        <button
          type="button"
          onClick={() => setIncludeNotes((v) => !v)}
          className="mt-3 flex items-center gap-2 text-[0.84rem] font-medium text-accent"
        >
          <Icon name={includeNotes ? 'check' : 'plus'} size={15} />
          {includeNotes ? `Including ${notes.length} note(s)` : 'Include my notes'}
        </button>
      ) : null}

      <Textarea
        className="mt-3 min-h-[16rem] font-mono text-[0.78rem] leading-relaxed"
        value={prompt}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
      />

      <div className="mt-4 flex gap-2">
        <Button block onClick={onClose}>
          Close
        </Button>
        <Button block variant="primary" icon="copy" onClick={() => void copy()}>
          Copy prompt
        </Button>
      </div>

      <p className="mt-3 flex items-start gap-2 text-[0.78rem] leading-snug text-ink-3">
        <Icon name="info" size={13} className="mt-0.5" />
        This app has no AI integration. Everything it does — planning, mastery, scheduling — is
        deterministic and runs on your device.
      </p>
    </Sheet>
  );
}
