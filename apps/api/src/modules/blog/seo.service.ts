// SEO for the public website: per-page title/description/canonical/structured data and a plain-HTML
// version of the page, injected into index.html by the web server (vite preview plugin) so search
// engines see real content. Also sitemap.xml and robots.txt.
import { env } from '../../config/env.js';
import { db } from '../../config/database.js';
import { blocksToHtml, escapeHtml as e, type BlogBlock } from './blog.utils.js';

const BASE = () => env.APP_URL.replace(/\/+$/, '');
const BRAND = 'Rabbit Growth';

interface Page { title: string; description: string; h1: string; intro: string; links?: [string, string][] }

const MAIN_LINKS: [string, string][] = [
  ['/features/whatsapp', 'WhatsApp marketing software'], ['/features/email-campaigns', 'Email marketing software'],
  ['/features/leads', 'Lead management and IndiaMART leads'], ['/features/ai-calling', 'AI calling software'],
  ['/pricing', 'Pricing in INR'], ['/blog', 'Blog'],
];

const FEATURES: Record<string, Page> = {
  'email-campaigns': { title: 'Email Marketing Software India | Bulk Email Campaigns', description: 'Send bulk email campaigns from your own domain with drag-and-drop newsletters, automation, A/B tests and inbox-friendly SPF, DKIM and DMARC set-up. Plans in INR.', h1: 'Email marketing software that lands in the inbox', intro: 'Design emails with drag and drop, send from your own domain, and follow up automatically. Built for Indian businesses, priced in rupees.' },
  whatsapp: { title: 'WhatsApp Marketing Software India | Bulk WhatsApp & API', description: 'WhatsApp Business API and QR numbers: bulk campaigns with safe pacing, team inbox, AI replies, payment links and payment reminders. 14-day free trial.', h1: 'WhatsApp marketing software for Indian businesses', intro: 'Run WhatsApp campaigns, reply from a shared team inbox, collect payments with UPI links and send bill reminders automatically.' },
  'ai-calling': { title: 'AI Calling Software India | AI Voice Agent for Leads', description: 'AI voice agents that call your leads in Hindi and English, qualify them and save the answers to your pipeline. Answer every enquiry in minutes.', h1: 'AI calling that qualifies your leads', intro: 'AI agents call new leads within minutes, ask your questions in Hindi or English, and mark them hot, warm or cold.' },
  'online-stores': { title: 'Shopify & WooCommerce WhatsApp COD Confirmation | Rabbit Growth', description: 'Confirm COD orders and recover abandoned carts on WhatsApp for Shopify and WooCommerce stores in India.', h1: 'Fewer fake COD orders, more recovered carts', intro: 'Connect Shopify or WooCommerce: every COD order gets a WhatsApp confirm or cancel question, and abandoned carts get reminders.' },
  'ai-assistant': { title: 'AI Marketing Assistant for Small Business | Rabbit AI', description: 'AI that writes campaigns, replies on WhatsApp, makes calls and qualifies leads, built into one marketing platform.', h1: 'AI in every part of your marketing', intro: 'Rabbit AI writes your emails and WhatsApp messages, replies to customers, and sorts your leads.' },
  leads: { title: 'Lead Management Software India | IndiaMART CRM Integration', description: 'Import IndiaMART leads every 5 minutes, reply instantly on WhatsApp, share leads between salespeople and follow up automatically. Built for pharma and manufacturers.', h1: 'Lead management with IndiaMART import and instant reply', intro: 'Every enquiry from IndiaMART, WhatsApp, calls, email and ads lands in one pipeline, gets an instant reply and a follow-up sequence.' },
  automation: { title: 'Marketing Automation Software India | Email & WhatsApp', description: 'Build welcome series, follow-ups and reminders across email and WhatsApp once, then let them run.', h1: 'Marketing automation for email and WhatsApp', intro: 'Welcome series, follow-ups and reminders that run on their own across email and WhatsApp.' },
  'contacts-segments': { title: 'Contact Management & Segmentation | Rabbit Growth', description: 'Import any spreadsheet, keep contacts tidy and target the right audience with segments.', h1: 'Know every customer', intro: 'Import contacts from any sheet and build segments for precise targeting.' },
  analytics: { title: 'Email & WhatsApp Campaign Analytics | Rabbit Growth', description: 'See opens, clicks and replies in real time and compare campaigns side by side.', h1: 'Every result, clearly explained', intro: 'Real-time campaign results across email and WhatsApp.' },
  'social-media': { title: 'Social Media Scheduling Tool | Rabbit Growth', description: 'Plan and schedule posts for X, Facebook and LinkedIn from one calendar.', h1: 'All your social posts, one calendar', intro: 'Schedule social posts alongside your email and WhatsApp campaigns.' },
  developers: { title: 'Transactional Email & WhatsApp API | Rabbit Growth', description: 'Send order and account emails and WhatsApp messages through an API, with webhooks and your own domain.', h1: 'Built for developers too', intro: 'APIs for transactional email and WhatsApp messages.' },
};

const LEGAL: Record<string, string> = {
  'privacy-policy': 'Privacy Policy', 'terms-and-conditions': 'Terms and Conditions', 'cookie-policy': 'Cookie Policy',
  'acceptable-use': 'Acceptable Use Policy', 'refund-policy': 'Refund and Cancellation Policy', 'shipping-and-delivery': 'Shipping and Delivery Policy',
};

const STATIC: Record<string, Page> = {
  '/': { title: 'Rabbit Growth | WhatsApp, Email, Leads & AI Calling Software India', description: 'All-in-one marketing software for Indian businesses: WhatsApp marketing, email campaigns, IndiaMART lead management and AI calling. Free plan and 14-day trial.', h1: 'WhatsApp, email, leads and AI calling in one place', intro: 'Rabbit Growth helps Indian businesses sell more: bulk WhatsApp and email campaigns, instant replies to IndiaMART leads, AI calls and payment reminders, priced in rupees.' },
  '/features': { title: 'Features | WhatsApp, Email, Leads & AI Calling | Rabbit Growth', description: 'Every feature of Rabbit Growth: WhatsApp marketing, email campaigns, lead pipeline with IndiaMART import, AI calling, automation and analytics.', h1: 'Everything you need to market and sell', intro: 'One platform for WhatsApp, email, leads, AI calling and automation.' },
  '/pricing': { title: 'Pricing in INR | Free Plan & 14-Day Trial | Rabbit Growth', description: 'Simple plans in rupees: Free, Starter Rs 1,999, Pro Rs 4,999 and Enterprise Rs 9,999 a month, or build your own. 14-day free trial, no card needed.', h1: 'Simple pricing in rupees', intro: 'Free plan, Starter, Pro and Enterprise, or pick only the modules you need. Try any plan free for 14 days.' },
  '/compare': { title: 'Rabbit Growth vs Mailchimp, Interakt, WATI & More | Compare', description: 'How Rabbit Growth compares with other email and WhatsApp marketing tools for Indian businesses.', h1: 'Compare Rabbit Growth', intro: 'One tool for WhatsApp, email, leads and AI calling, compared with single-channel tools.' },
  '/about': { title: 'About Rabbit Growth | A Product of Softdeviser', description: 'Rabbit Growth is built in India by Softdeviser to help small and growing businesses sell more with WhatsApp, email, leads and AI.', h1: 'About Rabbit Growth', intro: 'Rabbit Growth is a product of Softdeviser, an Indian software company.' },
  '/contact': { title: 'Contact Rabbit Growth | Sales & Support', description: 'Talk to the Rabbit Growth team about WhatsApp, email, lead management and AI calling for your business.', h1: 'Contact us', intro: 'Reach our team by email or phone, Monday to Saturday.' },
  '/register': { title: 'Book a Demo | Rabbit Growth', description: 'Book a free demo of Rabbit Growth for your business.', h1: 'Book a demo', intro: 'See how Rabbit Growth fits your business.' },
  '/signup': { title: 'Start Free | Rabbit Growth', description: 'Create your free Rabbit Growth account or start a 14-day trial of any plan.', h1: 'Start free', intro: 'Free plan or a 14-day trial of any plan.' },
  '/blog': { title: 'Blog | WhatsApp, Email & Lead Generation Tips for Indian Businesses', description: 'Practical guides on WhatsApp marketing, email deliverability, IndiaMART leads, payment reminders and AI for Indian businesses. New posts every day.', h1: 'Grow with email, WhatsApp and AI', intro: 'Practical guides for Indian businesses.' },
};

export interface SeoResult { status: number; title: string; description: string; canonical: string; type: string; jsonld: object[]; html: string; noindex?: boolean }

const ORG = () => ({
  '@context': 'https://schema.org', '@type': 'Organization', name: 'Softdeviser', url: 'https://www.softdeviser.com',
  brand: { '@type': 'Brand', name: BRAND, url: BASE() },
  address: { '@type': 'PostalAddress', streetAddress: 'SOHO 316, Cabin No. 1, Third Floor, Block B, VIP Road', addressLocality: 'Zirakpur', addressRegion: 'Punjab', postalCode: '140603', addressCountry: 'IN' },
  telephone: '+91-8847470616', email: 'contact@rabbitgrowth.si',
});

const crumbs = (items: [string, string][]) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${BASE()}${path}` })),
});

const navHtml = () => `<nav><ul>${MAIN_LINKS.map(([to, t]) => `<li><a href="${to}">${e(t)}</a></li>`).join('')}</ul></nav>`;

function pageResult(path: string, p: Page, extra: object[] = []): SeoResult {
  return {
    status: 200, title: p.title, description: p.description, canonical: `${BASE()}${path === '/' ? '/' : path}`, type: 'website',
    jsonld: extra,
    html: `<header><a href="/">${BRAND}</a></header><main><h1>${e(p.h1)}</h1><p>${e(p.intro)}</p>${navHtml()}</main>`,
  };
}

/** SEO data for a public path, or null when it isn't a public website page. */
export async function seoFor(rawPath: string): Promise<SeoResult | null> {
  const path = (rawPath.split('?')[0] || '/').replace(/\/+$/, '') || '/';
  if (STATIC[path]) {
    const extra: object[] = path === '/' ? [ORG(), {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: BRAND, applicationCategory: 'BusinessApplication', operatingSystem: 'Web',
      offers: { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: '0', highPrice: '9999', offerCount: 4 },
    }] : [crumbs([['Home', '/'], [STATIC[path].h1, path]])];
    if (path === '/blog') {
      const posts = await db('blog_posts').where('status', 'published').where('published_at', '<=', new Date()).orderBy('published_at', 'desc').limit(30).select('slug', 'title', 'excerpt');
      const r = pageResult(path, STATIC[path], extra);
      r.html = r.html.replace('</main>', `<ul>${posts.map((p: any) => `<li><a href="/blog/${p.slug}">${e(p.title)}</a><p>${e(p.excerpt)}</p></li>`).join('')}</ul></main>`);
      return r;
    }
    return pageResult(path, STATIC[path], extra);
  }
  let m = path.match(/^\/features\/([a-z0-9-]+)$/);
  if (m && FEATURES[m[1]]) return pageResult(path, FEATURES[m[1]], [crumbs([['Home', '/'], ['Features', '/features'], [FEATURES[m[1]].h1, path]])]);
  m = path.match(/^\/legal\/([a-z0-9-]+)$/);
  if (m && LEGAL[m[1]]) return pageResult(path, { title: `${LEGAL[m[1]]} | ${BRAND}`, description: `${LEGAL[m[1]]} for ${BRAND}, a product of Softdeviser.`, h1: LEGAL[m[1]], intro: `${LEGAL[m[1]]} of ${BRAND}.` });
  m = path.match(/^\/blog\/([a-z0-9-]+)$/);
  if (m) {
    const post = await db('blog_posts').where({ slug: m[1], status: 'published' }).where('published_at', '<=', new Date()).first();
    if (!post) return { ...pageResult(path, { title: `Post not found | ${BRAND}`, description: '', h1: 'Post not found', intro: '' }), status: 404, noindex: true };
    const url = `${BASE()}${path}`;
    const faq = (post.faq || []) as { q: string; a: string }[];
    const jsonld: object[] = [
      {
        '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.meta_description || post.excerpt,
        datePublished: new Date(post.published_at).toISOString(), dateModified: new Date(post.updated_at).toISOString(),
        image: `${BASE()}/api/v1/public/blog/${post.slug}/cover.svg`,
        mainEntityOfPage: url, inLanguage: post.region === 'in' ? 'en-IN' : 'en',
        author: { '@type': 'Organization', name: `${BRAND} team` }, publisher: { '@type': 'Organization', name: 'Softdeviser', url: 'https://www.softdeviser.com' },
      },
      crumbs([['Home', '/'], ['Blog', '/blog'], [post.title, path]]),
    ];
    if (faq.length) jsonld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
    return {
      status: 200, title: post.meta_title || `${post.title} | ${BRAND}`, description: post.meta_description || post.excerpt, canonical: url, type: 'article', jsonld,
      html: `<header><a href="/">${BRAND}</a> / <a href="/blog">Blog</a></header><main><article><h1>${e(post.title)}</h1><img src="/api/v1/public/blog/${post.slug}/cover.svg" alt="${e(post.title)}" width="1200" height="630" style="max-width:100%;height:auto" /><p>${e(post.excerpt)}</p>${blocksToHtml(post.blocks as BlogBlock[])}${faq.length ? `<h2>Frequently asked questions</h2>${faq.map((f) => `<h3>${e(f.q)}</h3><p>${e(f.a)}</p>`).join('')}` : ''}</article>${navHtml()}</main>`,
    };
  }
  return null;
}

export async function sitemapXml(): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const urls: [string, string, string][] = [
    ...Object.keys(STATIC).filter((p) => !['/register', '/signup'].includes(p)).map((p) => [p, today, p === '/' || p === '/blog' ? '1.0' : '0.8'] as [string, string, string]),
    ...Object.keys(FEATURES).map((s) => [`/features/${s}`, today, '0.9'] as [string, string, string]),
    ...Object.keys(LEGAL).map((s) => [`/legal/${s}`, today, '0.2'] as [string, string, string]),
  ];
  const posts = await db('blog_posts').where('status', 'published').where('published_at', '<=', new Date()).orderBy('published_at', 'desc').select('slug', 'updated_at');
  for (const p of posts) urls.push([`/blog/${p.slug}`, new Date(p.updated_at).toISOString().slice(0, 10), '0.7']);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(([p, d, pr]) => `  <url><loc>${BASE()}${p}</loc><lastmod>${d}</lastmod><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`;
}

export function robotsTxt(): string {
  const appPaths = ['/api/', '/login', '/login-redirect', '/welcome', '/billing', '/settings', '/campaigns', '/contacts', '/lists', '/segments',
    '/templates', '/automations', '/whatsapp', '/calls', '/leads', '/social', '/copilot', '/transactional', '/super-admin', '/pay/', '/confirm/', '/preferences/', '/t/', '/r/', '/w/'];
  return `User-agent: *\n${appPaths.map((p) => `Disallow: ${p}`).join('\n')}\nAllow: /\n\nSitemap: ${BASE()}/sitemap.xml\n`;
}
