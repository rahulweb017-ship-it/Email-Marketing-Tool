// Cover images for blog posts, drawn as SVG from the post itself (no image AI needed). Unit tested.
import { escapeHtml as e } from './blog.utils.js';

const THEMES: Record<string, { from: string; to: string; accent: string; icon: string }> = {
  WhatsApp: { from: '#065f46', to: '#10b981', accent: '#a7f3d0', icon: 'M60 10a50 50 0 0 0-43 75L10 110l26-7a50 50 0 1 0 24-93z' },
  Email: { from: '#1e3a8a', to: '#3b82f6', accent: '#bfdbfe', icon: 'M10 25h100v70H10z M10 25l50 40 50-40' },
  'Leads & sales': { from: '#7c2d12', to: '#f97316', accent: '#fed7aa', icon: 'M10 100l30-35 25 20 45-60 M85 25h25v25' },
  Pharma: { from: '#581c87', to: '#a855f7', accent: '#e9d5ff', icon: 'M35 85l50-50a18 18 0 0 0-25-25L10 60a18 18 0 0 0 25 25z M35 35l25 25' },
  Industries: { from: '#134e4a', to: '#14b8a6', accent: '#99f6e4', icon: 'M10 110V55l30 18V55l30 18V30h40v80z' },
  Payments: { from: '#713f12', to: '#eab308', accent: '#fef08a', icon: 'M10 30h100v60H10z M10 48h100 M25 75h30' },
  AI: { from: '#831843', to: '#ec4899', accent: '#fbcfe8', icon: 'M60 10l12 38 38 12-38 12-12 38-12-38-38-12 38-12z' },
};
const DEFAULT_THEME = { from: '#7f1d1d', to: '#dc2626', accent: '#fecaca', icon: 'M60 10l12 38 38 12-38 12-12 38-12-38-38-12 38-12z' };

export const coverTheme = (category: string) => THEMES[category] || DEFAULT_THEME;

/** Split a title into at most `maxLines` lines of about `width` characters. */
export function wrapTitle(title: string, width = 26, maxLines = 4): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of title.split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + word).trim().length > width && line) { lines.push(line); line = word; } else line = `${line} ${word}`.trim();
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,.:;-]+$/, '')}…`;
    return kept;
  }
  return lines;
}

/** Small, stable number from the slug, so each post's pattern looks a little different. */
const seed = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function coverSvg(post: { slug: string; title: string; category: string }): string {
  const t = coverTheme(post.category);
  const lines = wrapTitle(post.title);
  const size = lines.length > 3 ? 54 : 62;
  const top = 300 - ((lines.length - 1) * size * 1.15) / 2;
  const s = seed(post.slug);
  const circles = Array.from({ length: 6 }, (_, i) => {
    const x = 700 + ((s >> (i * 3)) % 480);
    const y = 40 + ((s >> (i * 2 + 1)) % 560);
    const r = 30 + ((s >> i) % 110);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${t.accent}" opacity="${(0.06 + (i % 3) * 0.04).toFixed(2)}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${e(post.title)}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.from}"/><stop offset="1" stop-color="${t.to}"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/>${circles}
<g transform="translate(905 170) scale(2.6)" fill="none" stroke="${t.accent}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"><path d="${t.icon}"/></g>
<rect x="70" y="70" rx="22" width="${Math.max(140, post.category.length * 17 + 48)}" height="44" fill="#ffffff" opacity="0.18"/>
<text x="94" y="100" font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff" letter-spacing="1">${e(post.category.toUpperCase())}</text>
<text font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="800" fill="#ffffff">${lines
    .map((l, i) => `<tspan x="70" y="${Math.round(top + i * size * 1.15)}">${e(l)}</tspan>`).join('')}</text>
<text x="70" y="560" font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="26" font-weight="700" fill="#ffffff">Rabbit Growth</text>
<text x="70" y="592" font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="18" fill="#ffffff" opacity="0.8">rabbitgrowth.si/blog</text>
</svg>`;
}
