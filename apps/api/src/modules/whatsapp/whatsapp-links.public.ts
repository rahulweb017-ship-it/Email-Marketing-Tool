// Public click-to-WhatsApp endpoints, mounted at the site root (posters, QR codes and other websites call them).
//   GET /w/:code            count the click, redirect to wa.me with the pre-filled text
//   GET /w/:code/widget.js  the embeddable chat button
import { Router } from 'express';
import { clickLink, findPublicLink, linkUrl } from './whatsapp-links.service.js';
import { widgetScript } from './whatsapp-links.widget.js';

export const whatsappLinkPublicRouter = Router();

const CODE = /^[A-Za-z0-9]{6}$/;

const inactivePage = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Link not active</title></head><body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#333">
<h1 style="font-size:1.25rem">This chat link isn't active</h1><p>The business may have turned it off. Try contacting them another way.</p></body></html>`;

whatsappLinkPublicRouter.get('/w/:code/widget.js', async (req, res, next) => {
  try {
    // Loaded by <script> tags on other websites
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.type('application/javascript; charset=utf-8');
    const link = CODE.test(req.params.code) ? await findPublicLink(req.params.code) : null;
    if (!link) {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.status(404).send('/* This WhatsApp chat widget is not active. */');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(widgetScript({ code: link.code, url: linkUrl(link.code), widget: link.widget }));
  } catch (err) { next(err); }
});

whatsappLinkPublicRouter.get('/w/:code', async (req, res, next) => {
  try {
    const visitor = `${req.ip}|${req.get('user-agent') || ''}`;
    const target = CODE.test(req.params.code) ? await clickLink(req.params.code, visitor) : null;
    res.setHeader('Cache-Control', 'no-store');
    if (!target) {
      res.status(404).type('html').send(inactivePage);
      return;
    }
    res.redirect(302, target);
  } catch (err) { next(err); }
});
