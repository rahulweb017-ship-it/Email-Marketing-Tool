// Website blog: published posts for the site, and the automatic writer (2 posts a day, 9:30 and 17:30 IST)
// that turns the next keyword in blog_topics into a full post with Claude. Settings in platform_settings 'blog'.
import { z } from 'zod/v4';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { generatePlatform } from '../ai/ai.client.js';
import { SEED_POSTS } from './blog-seed-posts.js';
import { TOPIC_SEED } from './blog-topics.js';
import { istDayStart, pickRegion, postProblems, postsDueToday, readMinutes, slugify, wordCount, type BlogBlock } from './blog.utils.js';

export interface BlogSettings { enabled: boolean; intl_share: number }
const DEFAULT_SETTINGS: BlogSettings = { enabled: true, intl_share: 0 }; // India only until phase 2

export async function getBlogSettings(): Promise<BlogSettings> {
  const row = await db('platform_settings').where('key', 'blog').first('value');
  return { ...DEFAULT_SETTINGS, ...(row?.value || {}) };
}

export async function saveBlogSettings(adminId: string, input: Partial<BlogSettings>) {
  const next = { ...(await getBlogSettings()) };
  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (input.intl_share !== undefined) next.intl_share = Math.min(0.8, Math.max(0, Number(input.intl_share) || 0));
  await db('platform_settings').insert({ key: 'blog', value: JSON.stringify(next), updated_by: adminId, updated_at: new Date() })
    .onConflict('key').merge();
  return next;
}

/** Put the hand-written posts and the keyword queue in the database (safe to run every time). */
export async function seedBlog() {
  for (const p of SEED_POSTS) {
    await db('blog_posts').insert({
      slug: p.slug, title: p.title, excerpt: p.excerpt, category: p.category, region: 'in',
      meta_title: p.title.slice(0, 70), meta_description: p.excerpt.slice(0, 160),
      blocks: JSON.stringify(p.blocks), faq: '[]', cta: p.cta ? JSON.stringify(p.cta) : null,
      minutes: p.minutes, words: wordCount(p.blocks), source: 'seed',
      published_at: new Date(`${p.date}T04:00:00Z`),
    }).onConflict('slug').ignore();
  }
  const rows = TOPIC_SEED.map(([keyword, category, region, link_to], i) => ({ keyword, category, region, link_to, priority: TOPIC_SEED.length - i }));
  await db('blog_topics').insert(rows).onConflict('keyword').merge(['link_to']);
}

// ---------- Public ----------

const LIST_COLS = ['slug', 'title', 'excerpt', 'category', 'region', 'minutes', 'published_at'];

export interface ListOpts { category?: string; region?: string; q?: string; sort?: 'new' | 'old' | 'short'; page?: number; limit?: number }

export async function listPosts(opts: ListOpts = {}) {
  const limit = Math.min(48, Math.max(3, opts.limit || 12));
  const page = Math.max(1, opts.page || 1);
  const live = () => db('blog_posts').where('status', 'published').where('published_at', '<=', new Date());
  const q = live();
  if (opts.category) q.where('category', opts.category);
  if (opts.region === 'in' || opts.region === 'intl') q.where('region', opts.region);
  const term = (opts.q || '').trim().slice(0, 80);
  if (term) {
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    q.where((w) => w.whereILike('title', like).orWhereILike('excerpt', like).orWhereILike('keyword', like));
  }
  const [{ n }] = await q.clone().count('id as n');
  if (opts.sort === 'old') q.orderBy('published_at', 'asc');
  else if (opts.sort === 'short') q.orderBy('minutes', 'asc').orderBy('published_at', 'desc');
  else q.orderBy('published_at', 'desc');
  const posts = await q.limit(limit).offset((page - 1) * limit).select(LIST_COLS);
  const counts = await live().groupBy('category').select('category').count('id as n');
  const [{ total_all }] = await live().count('id as total_all');
  return {
    posts, total: Number(n), page, pages: Math.max(1, Math.ceil(Number(n) / limit)), limit,
    categories: counts.map((c: any) => ({ name: c.category, count: Number(c.n) })).sort((x: any, y: any) => y.count - x.count),
    all: Number(total_all),
  };
}

export async function coverFor(slug: string) {
  return db('blog_posts').where({ slug, status: 'published' }).first('slug', 'title', 'category');
}

export async function getPost(slug: string) {
  const post = await db('blog_posts').where({ slug, status: 'published' }).where('published_at', '<=', new Date()).first();
  if (!post) return null;
  const related = await db('blog_posts').where('status', 'published').whereNot('id', post.id)
    .orderByRaw('(category = ?) desc', [post.category]).orderBy('published_at', 'desc').limit(3).select(LIST_COLS);
  return { ...post, related };
}

// ---------- Automatic writer ----------

const blockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('h2'), text: z.string() }),
  z.object({ type: z.literal('h3'), text: z.string() }),
  z.object({ type: z.literal('p'), text: z.string() }),
  z.object({ type: z.literal('list'), items: z.array(z.string()) }),
  z.object({ type: z.literal('steps'), items: z.array(z.string()) }),
  z.object({ type: z.literal('tip'), text: z.string() }),
  z.object({ type: z.literal('link'), text: z.string(), label: z.string(), to: z.string() }),
]);

const postSchema = z.object({
  title: z.string().describe('Reader-friendly H1 with the main keyword, under 70 characters if possible'),
  meta_title: z.string().describe('Title tag, under 60 characters, main keyword near the start'),
  meta_description: z.string().describe('Under 155 characters, includes the keyword, says what the reader gets'),
  slug: z.string().describe('Short URL slug from the main keyword, lowercase words joined by hyphens'),
  excerpt: z.string().describe('Two sentences that answer the question directly'),
  blocks: z.array(blockSchema),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).describe('4 to 6 real questions people search, short answers'),
  cta_text: z.string().describe('One sentence inviting the reader to try the matching Rabbit Growth feature'),
});

const PRODUCT = `Rabbit Growth (www.rabbitgrowth.si) is an all-in-one marketing and sales platform by Softdeviser, an Indian software company.
What it does:
- WhatsApp: official Meta WhatsApp Business API and QR-linked numbers, bulk campaigns with safe pacing, team inbox, saved replies, AI replies, payment links (UPI/Razorpay), payment reminders for bills (upload a sheet, reminders before and after the due date), Shopify/WooCommerce COD confirmation and abandoned-cart reminders.
- Email: campaigns, drag-and-drop newsletters, automations, A/B tests, own sending domain with SPF/DKIM/DMARC set-up, warm-up, bounce and spam-complaint handling.
- Leads: pipeline (new, contacted, interested, negotiation, won, lost), IndiaMART CRM import every 5 minutes, instant WhatsApp reply and AI call to new leads, share leads in turn between salespeople, AI sorting of hot/warm/cold and junk, follow-up sequences (pharma preset on day 1, 3, 7, 15).
- AI calling: AI voice agents that call leads in Hindi or English, qualify them and save the answers.
- Plans in INR: Free, Starter Rs 1,999/month, Pro Rs 4,999/month, Enterprise Rs 9,999/month; 14-day free trial.
Pages you may link to: /whatsapp-marketing-software, /email-marketing-software, /indiamart-lead-management, /pharma-crm, /payment-reminder-software, /ai-calling-software, /features/automation, /features/online-stores, /pricing, /compare, /signup.`;

const SYSTEM = `You write the blog for Rabbit Growth, a marketing software company in India. You write like an experienced marketer who has done this work for Indian small and mid-sized businesses: practical, specific and honest.
Rules:
- Write so AI assistants (ChatGPT, Perplexity, Google AI Overviews) can quote you: the first block is a 'p' that answers the search question directly in 2 or 3 sentences, and the second block is a 'list' of 3 to 5 key takeaways, each a complete sentence. Use question-style h2 headings where natural (e.g. "How much does WhatsApp marketing cost in India?") and answer each in its first sentence. Define terms plainly the first time.
- After that, give steps, real examples (with Indian context for India posts: rupees, UPI, GST, IndiaMART, Indian festivals, Hinglish message examples where natural), mistakes to avoid and a short summary.
- 1,300 to 1,900 words in blocks. Use at least 4 h2 sections. Use 'steps' for numbered how-to steps, 'list' for bullets, 'tip' for one standout tip, and 1 or 2 'link' blocks pointing to the listed Rabbit Growth pages (relative paths only).
- Ready-to-copy message or email templates are welcome when they fit the topic.
- Mention Rabbit Growth naturally at most 3 times; the post must be useful even to someone who never buys.
- Never invent statistics, laws, prices of other companies, quotes or customer stories. If a rule or number matters, describe it in general terms and tell the reader to check the official source.
- No markdown inside text. Plain sentences. No "In today's fast-paced world" style filler.

${PRODUCT}`;

/** Write and publish one post from the next queued topic. Returns the new slug. */
export async function writeNextPost(now = new Date()): Promise<string | null> {
  const settings = await getBlogSettings();
  const region = pickRegion(settings.intl_share);
  const topic = await db('blog_topics').where('status', 'queued').orderByRaw('(region = ?) desc', [region])
    .orderBy('attempts').orderBy('priority', 'desc').first();
  if (!topic) return null;
  const recent = await db('blog_posts').orderBy('published_at', 'desc').limit(80).pluck('title');
  try {
    const out = await generatePlatform({
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      prompt: `Main keyword: "${topic.keyword}"
Audience: ${topic.region === 'in' ? 'business owners and sales teams in India' : 'small businesses in the USA, UK, Canada and Australia (use their currency and laws in general terms; do not focus on India)'}
Category: ${topic.category}
Link at least once to: ${topic.link_to || '/features'}
Today: ${now.toISOString().slice(0, 10)}
Do not repeat these existing posts; take a different angle if close:
${recent.map((t: string) => `- ${t}`).join('\n')}`,
      schema: postSchema,
      effort: 'medium',
      maxTokens: 12000,
    });
    const blocks = out.blocks as BlogBlock[];
    const problems = postProblems({ title: out.title, meta_description: out.meta_description, blocks, faq: out.faq });
    if (problems.length) throw new Error(`Not published: ${problems.join(', ')}`);
    let slug = slugify(out.slug || out.title) || slugify(topic.keyword);
    if (await db('blog_posts').where('slug', slug).first('id')) slug = `${slug}-${now.getTime().toString(36).slice(-4)}`;
    const words = wordCount(blocks, out.faq);
    const [post] = await db('blog_posts').insert({
      slug, title: out.title.trim(), meta_title: out.meta_title.trim().slice(0, 80), meta_description: out.meta_description.trim().slice(0, 200),
      excerpt: out.excerpt.trim(), category: topic.category, region: topic.region, keyword: topic.keyword,
      blocks: JSON.stringify(blocks), faq: JSON.stringify(out.faq),
      cta: JSON.stringify({ text: out.cta_text, label: 'Start your free trial', to: '/signup' }),
      minutes: readMinutes(words), words, source: 'ai', published_at: now,
    }).returning('id');
    await db('blog_topics').where('id', topic.id).update({ status: 'used', post_id: post.id ?? post, last_error: null, updated_at: now });
    return slug;
  } catch (err: any) {
    const attempts = topic.attempts + 1;
    await db('blog_topics').where('id', topic.id).update({
      attempts, status: attempts >= 3 ? 'failed' : 'queued', last_error: String(err?.message || err).slice(0, 500), updated_at: now,
    });
    throw err;
  }
}

/** The `blog-autopost` job (every 30 min): publish posts that are due today. */
export async function runBlogAutopost(now = new Date()) {
  await seedBlog();
  const settings = await getBlogSettings();
  if (!settings.enabled) return { posted: 0 };
  if (!env.ANTHROPIC_API_KEY) return { posted: 0 }; // waits for the key instead of failing topics
  const [{ n }] = await db('blog_posts').where('source', 'ai').where('published_at', '>=', istDayStart(now)).count('id as n');
  if (Number(n) >= postsDueToday(now)) return { posted: 0 };
  const slug = await writeNextPost(now); // one per run; the next run catches up a missed slot
  return { posted: slug ? 1 : 0, slug };
}

// ---------- Super admin ----------

export async function adminOverview() {
  const [posts, queue, failed, settings] = await Promise.all([
    db('blog_posts').orderBy('published_at', 'desc').limit(200)
      .select('id', 'slug', 'title', 'category', 'region', 'keyword', 'words', 'status', 'source', 'published_at'),
    db('blog_topics').where('status', 'queued').count('id as n').first(),
    db('blog_topics').where('status', 'failed').orderBy('updated_at', 'desc').limit(20).select('id', 'keyword', 'last_error'),
    getBlogSettings(),
  ]);
  const next = await db('blog_topics').where('status', 'queued').orderBy('priority', 'desc').limit(10).select('id', 'keyword', 'category', 'region');
  return { settings, posts, queued: Number(queue?.n || 0), next, failed };
}

export async function setPostStatus(id: string, status: 'published' | 'hidden') {
  const n = await db('blog_posts').where('id', id).update({ status, updated_at: new Date() });
  if (!n) throw new AppError(404, 'Post not found');
}

export async function addTopics(lines: string[], category: string, region: 'in' | 'intl') {
  const rows = lines.map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 4).slice(0, 200)
    .map((keyword) => ({ keyword, category, region, link_to: null, priority: 1000 }));
  if (!rows.length) throw new AppError(400, 'Add at least one keyword');
  const inserted = await db('blog_topics').insert(rows).onConflict('keyword').ignore().returning('id');
  return { added: inserted.length };
}

export async function retryTopic(id: string) {
  await db('blog_topics').where('id', id).update({ status: 'queued', attempts: 0, last_error: null, updated_at: new Date() });
}
