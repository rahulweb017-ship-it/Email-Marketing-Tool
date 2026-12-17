import { Router } from 'express';
import * as blog from './blog.service.js';
import { coverSvg } from './blog-cover.utils.js';
import { LANDING_PAGES, landingBySlug } from './landing-pages.js';
import { llmsFullTxt, llmsTxt, robotsTxt, seoFor, sitemapXml } from './seo.service.js';

/** Public: /api/v1/public/blog and /api/v1/public/seo */
export const publicBlogRouter = Router();

publicBlogRouter.get('/blog', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'public, max-age=300');
    const s = (k: string) => (req.query[k] ? String(req.query[k]) : undefined);
    res.json(await blog.listPosts({ category: s('category'), region: s('region'), q: s('q'), sort: s('sort') as any, page: Number(req.query.page) || 1, limit: Number(req.query.limit) || undefined }));
  } catch (err) { next(err); }
});

publicBlogRouter.get('/blog/:slug/cover.svg', async (req, res, next) => {
  try {
    const post = await blog.coverFor(String(req.params.slug));
    if (!post) { res.sendStatus(404); return; }
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(coverSvg(post));
  } catch (err) { next(err); }
});

publicBlogRouter.get('/blog/:slug', async (req, res, next) => {
  try {
    const post = await blog.getPost(String(req.params.slug));
    if (!post) { res.status(404).json({ message: 'Post not found' }); return; }
    res.set('Cache-Control', 'public, max-age=300');
    res.json(post);
  } catch (err) { next(err); }
});

publicBlogRouter.get('/landing', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=600').json(LANDING_PAGES.map((p) => ({ slug: p.slug, eyebrow: p.eyebrow, h1: p.h1, description: p.description })));
});
publicBlogRouter.get('/landing/:slug', (req, res) => {
  const page = landingBySlug(String(req.params.slug));
  if (!page) { res.status(404).json({ message: 'Page not found' }); return; }
  const related = page.related.map(landingBySlug).filter(Boolean).map((p) => ({ slug: p!.slug, eyebrow: p!.eyebrow, h1: p!.h1, description: p!.description }));
  res.set('Cache-Control', 'public, max-age=600').json({ ...page, related });
});

publicBlogRouter.get('/seo', async (req, res, next) => {
  try {
    const r = await seoFor(String(req.query.path || '/'));
    if (!r) { res.status(204).end(); return; }
    res.json(r);
  } catch (err) { next(err); }
});

/** Root: /sitemap.xml and /robots.txt */
export const seoRootRouter = Router();
seoRootRouter.get('/sitemap.xml', async (_req, res, next) => {
  try { res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await sitemapXml()); } catch (err) { next(err); }
});
seoRootRouter.get('/llms.txt', async (_req, res, next) => {
  try { res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600').send(await llmsTxt()); } catch (err) { next(err); }
});
seoRootRouter.get('/llms-full.txt', async (_req, res, next) => {
  try { res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600').send(await llmsFullTxt()); } catch (err) { next(err); }
});
seoRootRouter.get('/robots.txt', (_req, res) => { res.type('text/plain').send(robotsTxt()); });

/** Super admin: mounted under /api/v1/super-admin/blog */
export const blogAdminRouter = Router();
blogAdminRouter.get('/', async (_req, res, next) => { try { res.json(await blog.adminOverview()); } catch (err) { next(err); } });
blogAdminRouter.put('/settings', async (req, res, next) => {
  try { res.json(await blog.saveBlogSettings(req.user!.id, req.body || {})); } catch (err) { next(err); }
});
blogAdminRouter.post('/posts/:id/:status(published|hidden)', async (req, res, next) => {
  try { await blog.setPostStatus(String(req.params.id), (req.params as any).status); res.status(204).end(); } catch (err) { next(err); }
});
blogAdminRouter.post('/topics', async (req, res, next) => {
  try {
    const b = req.body || {};
    const lines = String(b.keywords || '').split('\n');
    res.json(await blog.addTopics(lines, String(b.category || 'WhatsApp'), b.region === 'intl' ? 'intl' : 'in'));
  } catch (err) { next(err); }
});
blogAdminRouter.post('/topics/:id/retry', async (req, res, next) => {
  try { await blog.retryTopic(String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});
blogAdminRouter.post('/write-now', async (_req, res, next) => {
  try { await blog.seedBlog(); res.json({ slug: await blog.writeNextPost() }); } catch (err) { next(err); }
});
