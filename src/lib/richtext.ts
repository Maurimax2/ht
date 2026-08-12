/**
 * HTML sanitisation for note content.
 *
 * Notes are edited with `contentEditable`, which means whatever the student
 * pastes — a page from a journal, a slide, an email — arrives as arbitrary
 * HTML. That is then stored and re-rendered with `innerHTML`, so it must be
 * cleaned before it is trusted.
 *
 * The policy is an allowlist, not a blocklist: only known-safe tags survive,
 * only known-safe attributes on them, and only `http(s)`/`mailto` links. Any
 * `on*` handler, `<script>`, `<iframe>`, `<style>`, `javascript:` URL or
 * remote-loading element is dropped. Dropping is deliberate over escaping —
 * a note should never silently start making network requests just because
 * something was pasted into it.
 *
 * Parsing happens in an inert document, so nothing executes or loads during
 * the clean itself.
 */

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'DIV', 'SPAN',
  'H1', 'H2', 'H3', 'H4',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'MARK', 'SMALL', 'SUB', 'SUP',
  'UL', 'OL', 'LI',
  'BLOCKQUOTE', 'CODE', 'PRE', 'HR',
  'A', 'IMG',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  A: new Set(['href', 'title']),
  IMG: new Set(['src', 'alt', 'title']),
  SPAN: new Set(['style']),
  MARK: new Set(['style']),
  TD: new Set(['colspan', 'rowspan']),
  TH: new Set(['colspan', 'rowspan']),
  UL: new Set(['data-checklist']),
  LI: new Set(['data-checked']),
};

/** Only these CSS properties survive on a `style` attribute. */
const ALLOWED_STYLE = /^(background-color|color|font-weight|text-decoration)\s*:\s*[^;]+$/i;

function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  // Reject anything that could resolve to a script or data payload.
  if (/^javascript:/i.test(trimmed)) return false;
  if (/^vbscript:/i.test(trimmed)) return false;
  if (/^data:/i.test(trimmed)) return false;
  return /^(https?:\/\/|mailto:|#|\/)/i.test(trimmed);
}

/** Images may only reference bundled/blob data, never a remote tracker. */
function isSafeImageSrc(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith('blob:') || trimmed.startsWith('data:image/');
}

export function sanitiseHtml(dirty: string): string {
  if (!dirty) return '';
  // `DOMParser` builds an inert document: no scripts run, no images load.
  const doc = new DOMParser().parseFromString(`<body>${dirty}</body>`, 'text/html');
  const body = doc.body;

  const walk = (node: Element) => {
    // Iterate over a copy — the list is live and we mutate as we go.
    for (const child of [...node.children]) {
      if (!ALLOWED_TAGS.has(child.tagName)) {
        // Keep the text, drop the element: unwrap rather than delete, so
        // pasting from a styled source does not silently lose content.
        const text = doc.createTextNode(child.textContent ?? '');
        child.replaceWith(text);
        continue;
      }

      const allowed = ALLOWED_ATTRS[child.tagName] ?? new Set<string>();
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase();
        if (!allowed.has(name)) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'href' && !isSafeUrl(attr.value)) child.removeAttribute(attr.name);
        if (name === 'src' && !isSafeImageSrc(attr.value)) child.removeAttribute(attr.name);
        if (name === 'style' && !ALLOWED_STYLE.test(attr.value)) child.removeAttribute(attr.name);
      }

      // External links open in a new tab without leaking the referrer.
      if (child.tagName === 'A' && child.getAttribute('href')) {
        child.setAttribute('rel', 'noopener noreferrer nofollow');
        child.setAttribute('target', '_blank');
      }
      // An image whose src was stripped is an empty box — remove it.
      if (child.tagName === 'IMG' && !child.getAttribute('src')) {
        child.remove();
        continue;
      }

      walk(child);
    }
  };

  walk(body);
  return body.innerHTML;
}

/** Plain-text mirror used for global search and previews. */
export function htmlToText(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}
