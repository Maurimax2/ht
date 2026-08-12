// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { htmlToText, sanitiseHtml } from '../richtext';

/**
 * Notes are edited with contentEditable and re-rendered with innerHTML, so
 * pasted content is untrusted input. These tests pin the allowlist.
 */
describe('note sanitisation', () => {
  it('keeps ordinary formatting', () => {
    const html = sanitiseHtml('<h2>GFR</h2><p><strong>125</strong> mL/min</p><ul><li>a</li></ul>');
    expect(html).toContain('<h2>GFR</h2>');
    expect(html).toContain('<strong>125</strong>');
    expect(html).toContain('<li>a</li>');
  });

  it('strips script tags but keeps surrounding text', () => {
    const html = sanitiseHtml('<p>before</p><script>alert(1)</script><p>after</p>');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('before');
    expect(html).toContain('after');
  });

  it('removes inline event handlers', () => {
    const html = sanitiseHtml('<p onclick="steal()" onmouseover="x()">text</p>');
    expect(html).not.toMatch(/onclick/i);
    expect(html).not.toMatch(/onmouseover/i);
    expect(html).toContain('text');
  });

  it('drops javascript: and data: links', () => {
    expect(sanitiseHtml('<a href="javascript:alert(1)">x</a>')).not.toMatch(/javascript:/i);
    expect(sanitiseHtml('<a href="data:text/html,hi">x</a>')).not.toMatch(/data:text/i);
  });

  it('keeps a real link and hardens it', () => {
    const html = sanitiseHtml('<a href="https://example.org/paper">paper</a>');
    expect(html).toContain('https://example.org/paper');
    expect(html).toContain('noopener');
    expect(html).toContain('_blank');
  });

  it('refuses remote images so a note cannot phone home', () => {
    expect(sanitiseHtml('<img src="https://tracker.example/pixel.gif">')).not.toContain('tracker');
    expect(sanitiseHtml('<img src="blob:abc123" alt="scan">')).toContain('blob:abc123');
  });

  it('strips iframes, styles and objects', () => {
    const html = sanitiseHtml(
      '<iframe src="https://x"></iframe><style>body{display:none}</style><object data="x"></object><p>ok</p>',
    );
    expect(html).not.toMatch(/<iframe|<style|<object/i);
    expect(html).toContain('ok');
  });

  it('allows only a narrow set of inline styles', () => {
    expect(sanitiseHtml('<span style="background-color: yellow">hl</span>')).toContain(
      'background-color',
    );
    expect(sanitiseHtml('<span style="position:fixed;top:0">x</span>')).not.toMatch(/position/i);
  });

  it('handles empty and malformed input without throwing', () => {
    expect(sanitiseHtml('')).toBe('');
    expect(() => sanitiseHtml('<p><span>unclosed')).not.toThrow();
  });

  it('produces a plain-text mirror for search', () => {
    expect(htmlToText('<h2>GFR</h2><p>125  mL/min</p>')).toBe('GFR125 mL/min');
    expect(htmlToText('')).toBe('');
  });
});
