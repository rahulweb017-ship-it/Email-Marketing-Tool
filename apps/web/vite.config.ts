import { defineConfig, type Plugin } from 'vite';
import fs from 'fs';
import react from '@vitejs/plugin-react';
import path from 'path';

// '/t' and '/r' must only match the tracking routes; a bare prefix would also
// swallow SPA pages like /templates and /register on refresh.
// xfwd passes the visitor's IP to the API (used to rate-limit public forms).
const api = { target: 'http://localhost:3001', xfwd: true };
const apiProxy = {
  '/api': api,
  '^/t/': api,
  '^/r/': api,
  // Click-to-WhatsApp short links and the embeddable chat widget
  '^/w/': api,
  '/webhooks': api,
  '/sitemap.xml': api,
  '/robots.txt': api,
  '/llms.txt': api,
  '/llms-full.txt': api,
  '/media': api,
  // Live call audio (telephony provider WebSocket) is served by the voice gateway process.
  '/voice': { target: 'http://localhost:3002', ws: true, changeOrigin: true },
};

/**
 * SEO for the public website in production (vite preview): before the React app loads, put the page's
 * own title, description, canonical, structured data and a plain-HTML copy of its content into
 * index.html, from the API's /api/v1/public/seo. App pages and API errors fall through unchanged.
 */
function seoInject(): Plugin {
  let template = '';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return {
    name: 'seo-inject',
    configurePreviewServer(server) {
      const file = path.resolve(__dirname, 'dist/index.html');
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || '/';
        const accept = String(req.headers.accept || '');
        if (req.method !== 'GET' || !accept.includes('text/html') || /\.[a-z0-9]+($|\?)/i.test(url.split('?')[0])) return next();
        try {
          const r = await fetch(`http://localhost:3001/api/v1/public/seo?path=${encodeURIComponent(url.split('?')[0])}`, { signal: AbortSignal.timeout(3000) });
          if (r.status !== 200) return next();
          const seo: any = await r.json();
          template ||= fs.readFileSync(file, 'utf8');
          const head = [
            `<title>${esc(seo.title)}</title>`,
            `<meta name="description" content="${esc(seo.description)}" />`,
            `<link rel="canonical" href="${esc(seo.canonical)}" />`,
            `<link rel="alternate" hreflang="en-IN" href="${esc(seo.canonical)}" />`,
            `<link rel="alternate" hreflang="x-default" href="${esc(seo.canonical)}" />`,
            seo.noindex ? '<meta name="robots" content="noindex" />' : '<meta name="robots" content="index, follow, max-image-preview:large" />',
            `<meta property="og:type" content="${esc(seo.type)}" />`,
            `<meta property="og:title" content="${esc(seo.title)}" />`,
            `<meta property="og:description" content="${esc(seo.description)}" />`,
            `<meta property="og:url" content="${esc(seo.canonical)}" />`,
            '<meta property="og:site_name" content="Rabbit Growth" />',
            '<meta property="og:locale" content="en_IN" />',
            '<meta name="twitter:card" content="summary_large_image" />',
            ...(seo.jsonld || []).map((j: object) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`),
          ].join('\n    ');
          const html = template
            .replace(/<title>[\s\S]*?<\/title>/, '')
            .replace(/<meta name="description"[^>]*>/, '')
            .replace('</head>', `    ${head}\n  </head>`)
            .replace('<div id="root"></div>', `<div id="root"><div style="max-width:760px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#334155;line-height:1.7">${seo.html}</div></div>`);
          res.statusCode = seo.status || 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(html);
        } catch {
          next();
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), seoInject()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: {
    port: 5173,
    host: '0.0.0.0',
    allowedHosts: ['rabbitgrowth.si', 'www.rabbitgrowth.si', 'marketing.bitefordeals.com'],
    proxy: apiProxy,
  },
});
