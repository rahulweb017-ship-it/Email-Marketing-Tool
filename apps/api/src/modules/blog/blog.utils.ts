// Pure helpers for the automatic blog and SEO pages. Unit tested.

export type BlogBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: string[] }
  | { type: 'tip'; text: string }
  | { type: 'link'; text: string; label: string; to: string };

export const POST_SLOTS_IST = [9.5, 17.5]; // 9:30 and 17:30 India time: 2 posts a day
const IST_MS = 5.5 * 3600_000;

/** YYYY-MM-DD in India time. */
export const istDay = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);

/** Start of the India-time day as a UTC Date. */
export const istDayStart = (d: Date) => new Date(Date.parse(`${istDay(d)}T00:00:00Z`) - IST_MS);

/** How many posts should exist today by now (one per slot already passed). */
export function postsDueToday(now: Date, slots = POST_SLOTS_IST): number {
  const hours = (now.getTime() - istDayStart(now).getTime()) / 3600_000;
  return slots.filter((h) => hours >= h).length;
}

export function slugify(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90).replace(/-+$/, '');
}

export function wordCount(blocks: BlogBlock[], faq: { q: string; a: string }[] = []): number {
  const text = [
    ...blocks.flatMap((b) => ('items' in b ? b.items : [b.text])),
    ...faq.flatMap((f) => [f.q, f.a]),
  ].join(' ');
  return text.split(/\s+/).filter(Boolean).length;
}

export const readMinutes = (words: number) => Math.max(2, Math.round(words / 220));

/** Region for the next post: India unless the international share (0–1) is drawn. */
export const pickRegion = (intlShare: number, rand = Math.random()): 'in' | 'intl' => (rand < intlShare ? 'intl' : 'in');

/** Internal links an AI post may use: our own pages only, nothing external. */
export function isInternalPath(to: string): boolean {
  return /^\/(features(\/[a-z0-9-]+)?|pricing|compare|blog(\/[a-z0-9-]+)?|contact|signup|register|about|whatsapp-marketing-software|email-marketing-software|indiamart-lead-management|pharma-crm|payment-reminder-software|ai-calling-software)$/.test(to);
}

/** Problems that stop an AI post from being published. Empty = fine. */
export function postProblems(p: { title: string; meta_description: string; blocks: BlogBlock[]; faq: { q: string; a: string }[] }, minWords = 900): string[] {
  const out: string[] = [];
  const words = wordCount(p.blocks, p.faq);
  if (words < minWords) out.push(`too short (${words} words)`);
  if (p.blocks.filter((b) => b.type === 'h2').length < 3) out.push('fewer than 3 sections');
  if (p.title.length > 110) out.push('title too long');
  if (!p.meta_description || p.meta_description.length > 170) out.push('meta description missing or too long');
  if (p.blocks.some((b) => b.type === 'link' && !isInternalPath(b.to))) out.push('link to a page outside the site');
  if (/\bas an ai\b|\bi cannot\b|lorem ipsum/i.test(JSON.stringify(p))) out.push('AI filler text');
  return out;
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The article as plain HTML (what search engines read before the app loads). */
export function blocksToHtml(blocks: BlogBlock[]): string {
  return blocks.map((b) => {
    switch (b.type) {
      case 'h2': return `<h2>${escapeHtml(b.text)}</h2>`;
      case 'h3': return `<h3>${escapeHtml(b.text)}</h3>`;
      case 'p': return `<p>${escapeHtml(b.text)}</p>`;
      case 'tip': return `<p><strong>Tip:</strong> ${escapeHtml(b.text)}</p>`;
      case 'list': return `<ul>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
      case 'steps': return `<ol>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ol>`;
      case 'link': return `<p>${escapeHtml(b.text)} <a href="${escapeHtml(b.to)}">${escapeHtml(b.label)}</a></p>`;
      default: return '';
    }
  }).join('\n');
}
