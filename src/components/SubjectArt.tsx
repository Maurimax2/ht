import { cn } from '@/lib/cn';

/**
 * ============================================================================
 * SUBJECT ARTWORK
 * ============================================================================
 *
 * Each subject carries a visual identity drawn from what the subject actually
 * *is*: a sagittal head for Anatomy, a stained microscopy field for Histology,
 * a molecular skeleton for Biochemistry, a nephron/feedback loop for
 * Physiology, a developing embryo for Embryology, an atom with a decay track
 * for Biophysics.
 *
 * ## Why vector rather than photography
 *
 * These are original drawings, not stock images. That is a deliberate choice:
 *
 *  - **Licensing.** Bundling third-party medical photography into a personal
 *    repository is a real legal problem, and unattributed stock is worse.
 *    Original vector art has no such encumbrance.
 *  - **Offline-first.** The whole set weighs a few kilobytes and is compiled
 *    into the bundle, so it renders with no network, no CDN and no cache miss.
 *  - **Theme correctness.** Every mark is drawn in the subject's own colour and
 *    `currentColor`, so the art is legible in both light and dark mode instead
 *    of being a bright rectangle punched into a dark page.
 *  - **Resolution.** Sharp on a phone and on a 5K display from one asset.
 *
 * If photography is wanted later, `Subject.artKey` is the seam: point it at an
 * image and these become the fallback.
 *
 * All artwork is decorative and marked `aria-hidden` — it never carries
 * information that is not also written in text beside it.
 */

export type ArtKey =
  | 'anatomy'
  | 'physiology'
  | 'histology'
  | 'biochemistry'
  | 'publichealth'
  | 'language'
  | 'embryology'
  | 'biophysics'
  | 'generic';

interface ArtProps {
  color: string;
  className?: string;
}

const VB = '0 0 160 120';

/** Shared wrapper: consistent viewBox, no stray focus target, decorative. */
function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox={VB}
      className={cn('h-full w-full', className)}
      fill="none"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
    >
      {children}
    </svg>
  );
}

/* -------------------------------------------------------------------------- *
 * Anatomy — sagittal head, brain gyri, cervical spine
 * -------------------------------------------------------------------------- */

function AnatomyArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {/* Cranial vault and facial profile */}
        <path
          d="M104 30c-6-11-19-18-33-18-22 0-38 15-38 35 0 9 3 15 7 21 3 4 4 7 4 12v10"
          opacity="0.9"
        />
        <path d="M44 90h22v14" opacity="0.9" />
        <path d="M33 47c-5 1-8 4-8 8s3 8 8 9" opacity="0.7" />
        {/* Gyri — concentric folds rather than literal anatomy */}
        <path d="M46 40c6-6 15-8 22-4M44 52c8-7 19-8 27-2M48 64c7-5 16-5 22 0" opacity="0.55" />
        {/* Brainstem and cervical column */}
        <path d="M72 70c4 5 6 10 6 16" opacity="0.7" />
        <path d="M78 88h18M78 98h18M78 108h18" opacity="0.45" />
        {/* Cranial outline echo */}
        <path d="M104 30c8 6 13 15 13 25 0 17-13 30-30 33" opacity="0.28" />
      </g>
      <circle cx="60" cy="42" r="2.4" fill={color} opacity="0.5" />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Physiology — nephron loop feeding a regulatory feedback trace
 * -------------------------------------------------------------------------- */

function PhysiologyArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {/* Glomerulus */}
        <circle cx="42" cy="34" r="13" opacity="0.85" />
        <path d="M35 30c4 3 3 8 7 9M39 40c5-2 5-7 9-8" opacity="0.5" />
        {/* Proximal tubule into the loop of Henle */}
        <path d="M55 36c10 2 12 10 10 18-2 9-12 10-13 20-1 9 6 15 14 15" opacity="0.9" />
        <path d="M66 89c10 0 16-6 18-14" opacity="0.7" />
        {/* Collecting duct */}
        <path d="M84 75V32" opacity="0.55" />
        {/* Regulatory trace — homeostasis as a damped oscillation */}
        <path
          d="M96 62h8l5-14 6 28 6-20 5 10 4-6h16"
          opacity="0.85"
          strokeWidth="1.8"
        />
        <path d="M96 62h50" opacity="0.18" strokeDasharray="3 4" />
      </g>
      <circle cx="42" cy="34" r="4" fill={color} opacity="0.35" />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Histology — a stained field of view under the objective
 * -------------------------------------------------------------------------- */

function HistologyArt({ color, className }: ArtProps) {
  // A deterministic pseudo-random scatter: stable across renders, no layout jitter.
  const cells = [
    [44, 40, 11], [70, 32, 9], [95, 44, 12], [56, 62, 10], [82, 68, 8],
    [107, 70, 10], [38, 74, 8], [66, 88, 9], [96, 92, 7], [120, 54, 8],
  ] as const;

  return (
    <Frame className={className}>
      <defs>
        <clipPath id="histo-field">
          <circle cx="80" cy="62" r="52" />
        </clipPath>
      </defs>
      <g clipPath="url(#histo-field)">
        {cells.map(([cx, cy, r], i) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r={r} fill={color} opacity={0.1 + (i % 3) * 0.04} />
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={color}
              strokeWidth="1.3"
              opacity="0.55"
            />
            {/* Nucleus, offset so the field does not read as a dot grid */}
            <circle cx={cx + r * 0.22} cy={cy - r * 0.18} r={r * 0.34} fill={color} opacity="0.62" />
          </g>
        ))}
      </g>
      {/* Objective aperture */}
      <circle cx="80" cy="62" r="52" fill="none" stroke={color} strokeWidth="1.8" opacity="0.75" />
      <circle cx="80" cy="62" r="58" fill="none" stroke={color} strokeWidth="1" opacity="0.2" />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Biochemistry — fused ring skeleton with substituents
 * -------------------------------------------------------------------------- */

function BiochemistryArt({ color, className }: ArtProps) {
  const hex = (cx: number, cy: number, r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');

  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
        <polygon points={hex(58, 60, 26)} fill={color} fillOpacity="0.08" opacity="0.9" />
        <polygon points={hex(103, 60, 26)} fill={color} fillOpacity="0.05" opacity="0.7" />
        {/* Aromatic inner bonds */}
        <path d="M45 50h20M45 70h20" opacity="0.45" />
        {/* Substituent chains */}
        <path d="M58 34V18M129 60h16M103 86v14" opacity="0.6" />
      </g>
      {[
        [58, 18],
        [145, 60],
        [103, 100],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" fill={color} opacity="0.7" />
      ))}
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Module Santé — population under a protective arc
 * -------------------------------------------------------------------------- */

function PublicHealthArt({ color, className }: ArtProps) {
  const people = [40, 60, 80, 100, 120];
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M28 62c0-24 23-40 52-40s52 16 52 40" opacity="0.5" />
        <path d="M80 22v18M71 31h18" opacity="0.85" />
        {people.map((x, i) => (
          <g key={x} opacity={i === 2 ? 0.95 : 0.6}>
            <circle cx={x} cy={78} r="6" />
            <path d={`M${x - 9} 104c0-6 4-11 9-11s9 5 9 11`} />
          </g>
        ))}
      </g>
      <circle cx="80" cy="78" r="6" fill={color} opacity="0.28" />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * English — text block and reading rule
 * -------------------------------------------------------------------------- */

function LanguageArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M34 26h44a10 10 0 0 1 10 10v62a8 8 0 0 0-8-8H34V26Z" opacity="0.85" />
        <path d="M126 26H88a10 10 0 0 0-10 10v62a8 8 0 0 1 8-8h40V26Z" opacity="0.5" />
        <path d="M46 46h28M46 58h24M46 70h28M100 46h14M100 58h18M100 70h12" opacity="0.42" />
      </g>
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Embryology — blastocyst to somites
 * -------------------------------------------------------------------------- */

function EmbryologyArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {/* Blastocyst */}
        <circle cx="40" cy="56" r="21" opacity="0.75" />
        <circle cx="46" cy="50" r="9" fill={color} fillOpacity="0.16" opacity="0.8" />
        {/* Curling embryo */}
        <path
          d="M84 34c16 0 28 13 28 29 0 14-10 25-23 25-10 0-17-7-17-15 0-7 5-12 12-12 5 0 9 4 9 8"
          opacity="0.9"
        />
        {/* Somite series along the axis */}
        <path d="M94 96h30" opacity="0.35" />
      </g>
      {[100, 110, 120, 130].map((x, i) => (
        <circle key={x} cx={x} cy={96} r={4 - i * 0.4} fill={color} opacity={0.6 - i * 0.1} />
      ))}
      <circle cx="86" cy="72" r="3" fill={color} opacity="0.8" />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- *
 * Biophysics — nucleus, electron shells and a decay track
 * -------------------------------------------------------------------------- */

function BiophysicsArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.6" strokeLinecap="round">
        <ellipse cx="74" cy="60" rx="46" ry="19" opacity="0.65" />
        <ellipse cx="74" cy="60" rx="46" ry="19" opacity="0.65" transform="rotate(60 74 60)" />
        <ellipse cx="74" cy="60" rx="46" ry="19" opacity="0.65" transform="rotate(120 74 60)" />
        {/* Decay track leaving the nucleus */}
        <path d="M86 50c14-8 26-14 44-16" opacity="0.75" strokeDasharray="1 6" strokeWidth="2.4" />
      </g>
      <circle cx="74" cy="60" r="9" fill={color} opacity="0.75" />
      <circle cx="74" cy="60" r="15" fill="none" stroke={color} strokeWidth="1" opacity="0.3" />
      {[
        [120, 60],
        [51, 21],
        [51, 99],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.6" fill={color} opacity="0.6" />
      ))}
    </Frame>
  );
}

function GenericArt({ color, className }: ArtProps) {
  return (
    <Frame className={className}>
      <g stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M40 30h58a10 10 0 0 1 10 10v58H40V30Z" opacity="0.7" />
        <path d="M40 98a8 8 0 0 1 8-8h60" opacity="0.45" />
        <path d="M56 48h34M56 62h26" opacity="0.4" />
      </g>
    </Frame>
  );
}

const ART: Record<ArtKey, (p: ArtProps) => React.ReactElement> = {
  anatomy: AnatomyArt,
  physiology: PhysiologyArt,
  histology: HistologyArt,
  biochemistry: BiochemistryArt,
  publichealth: PublicHealthArt,
  language: LanguageArt,
  embryology: EmbryologyArt,
  biophysics: BiophysicsArt,
  generic: GenericArt,
};

export function SubjectArt({
  artKey,
  color,
  className,
}: {
  artKey?: string;
  color: string;
  className?: string;
}) {
  const Component = ART[(artKey as ArtKey) ?? 'generic'] ?? GenericArt;
  return <Component color={color} className={className} />;
}

/**
 * A subject cover: the artwork bled into a tinted panel. Used on subject cards
 * and as the header of the subject page. Purely decorative — the subject name
 * always appears as real text alongside it.
 */
export function SubjectCover({
  artKey,
  color,
  className,
  height = 'h-24',
}: {
  artKey?: string;
  color: string;
  className?: string;
  height?: string;
}) {
  return (
    <div
      className={cn('relative overflow-hidden', height, className)}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
    >
      <div className="absolute -right-4 -top-2 h-[135%] w-[62%] opacity-[0.72]">
        <SubjectArt artKey={artKey} color={color} />
      </div>
      <div
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
    </div>
  );
}
