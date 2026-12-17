import { describe, expect, it } from 'vitest';
import { coverSvg, wrapTitle } from './blog-cover.utils.js';

describe('blog covers', () => {
  it('wraps titles into short lines', () => {
    expect(wrapTitle('Why your emails go to spam, and 7 fixes that work')).toEqual(['Why your emails go to', 'spam, and 7 fixes that', 'work']);
    const long = wrapTitle('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 20, 3);
    expect(long).toHaveLength(3);
    expect(long[2].endsWith('…')).toBe(true);
  });

  it('draws a safe svg', () => {
    const svg = coverSvg({ slug: 'x', title: 'Tips <script>', category: 'WhatsApp' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('#065f46');
  });
});
