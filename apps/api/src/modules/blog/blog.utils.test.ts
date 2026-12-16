import { describe, expect, it } from 'vitest';
import { blocksToHtml, isInternalPath, istDay, pickRegion, postProblems, postsDueToday, readMinutes, slugify, wordCount, type BlogBlock } from './blog.utils.js';

describe('blog utils', () => {
  it('counts posts due today in India time', () => {
    expect(postsDueToday(new Date('2026-12-16T03:00:00Z'))).toBe(0); // 08:30 IST
    expect(postsDueToday(new Date('2026-12-16T04:00:00Z'))).toBe(1); // 09:30 IST
    expect(postsDueToday(new Date('2026-12-16T12:00:00Z'))).toBe(2); // 17:30 IST
    expect(postsDueToday(new Date('2026-12-16T18:29:00Z'))).toBe(2); // 23:59 IST
    expect(postsDueToday(new Date('2026-12-16T18:31:00Z'))).toBe(0); // 00:01 IST next day
    expect(istDay(new Date('2026-12-16T18:31:00Z'))).toBe('2026-12-17');
  });

  it('makes clean slugs', () => {
    expect(slugify('WhatsApp Payment Reminders: 10 Templates & Tips!')).toBe('whatsapp-payment-reminders-10-templates-and-tips');
    expect(slugify('  Café  ')).toBe('cafe');
  });

  it('counts words and minutes', () => {
    const b: BlogBlock[] = [{ type: 'p', text: 'one two three' }, { type: 'list', items: ['four five', 'six'] }];
    expect(wordCount(b, [{ q: 'seven', a: 'eight nine' }])).toBe(9);
    expect(readMinutes(1100)).toBe(5);
    expect(readMinutes(100)).toBe(2);
  });

  it('picks the region by share', () => {
    expect(pickRegion(0, 0)).toBe('in');
    expect(pickRegion(0.4, 0.3)).toBe('intl');
    expect(pickRegion(0.4, 0.5)).toBe('in');
  });

  it('allows only our own pages as links', () => {
    expect(isInternalPath('/features/whatsapp')).toBe(true);
    expect(isInternalPath('/pricing')).toBe(true);
    expect(isInternalPath('https://example.com')).toBe(false);
    expect(isInternalPath('/settings')).toBe(false);
  });

  it('refuses thin or broken posts', () => {
    const thin = { title: 'T', meta_description: 'd', blocks: [{ type: 'p', text: 'short' } as BlogBlock], faq: [] };
    expect(postProblems(thin).join()).toMatch(/too short/);
    const words = Array(400).fill('word').join(' ');
    const good = {
      title: 'A fine title', meta_description: 'A fine description',
      blocks: [{ type: 'h2', text: 'One' }, { type: 'p', text: words }, { type: 'h2', text: 'Two' }, { type: 'p', text: words },
        { type: 'h2', text: 'Three' }, { type: 'p', text: words }] as BlogBlock[],
      faq: [],
    };
    expect(postProblems(good)).toEqual([]);
    expect(postProblems({ ...good, blocks: [...good.blocks, { type: 'link', text: 'x', label: 'y', to: 'https://evil.com' }] })).toContain('link to a page outside the site');
  });

  it('writes escaped html', () => {
    expect(blocksToHtml([{ type: 'h2', text: 'A <b>' }, { type: 'steps', items: ['x'] }])).toBe('<h2>A &lt;b&gt;</h2>\n<ol><li>x</li></ol>');
  });
});
