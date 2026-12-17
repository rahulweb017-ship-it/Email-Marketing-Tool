import { describe, expect, it } from 'vitest';
import { LANDING_PAGES, landingBySlug } from './landing-pages.js';
import { isInternalPath } from './blog.utils.js';

describe('landing pages', () => {
  it('have search-friendly titles and descriptions', () => {
    for (const p of LANDING_PAGES) {
      expect(p.title.length, p.slug).toBeLessThanOrEqual(65);
      expect(p.description.length, p.slug).toBeLessThanOrEqual(160);
      expect(p.faq.length, p.slug).toBeGreaterThanOrEqual(4);
      expect(p.steps.length, p.slug).toBe(4);
    }
  });
  it('link only to pages that exist', () => {
    for (const p of LANDING_PAGES) {
      for (const r of p.related) expect(landingBySlug(r), `${p.slug} -> ${r}`).not.toBeNull();
      expect(isInternalPath(`/${p.slug}`)).toBe(true);
    }
    expect(new Set(LANDING_PAGES.map((p) => p.slug)).size).toBe(LANDING_PAGES.length);
  });
});
