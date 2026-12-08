// Public Shopify / WooCommerce webhook receiver, mounted at the site root: POST /webhooks/store/:token
// Verified with the store's signing secret, acknowledged fast, processed in the worker (whatsapp-store queue).
import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../config/database.js';
import { whatsappStoreQueue } from '../../config/queue.js';
import { decryptString } from '../../shared/utils/crypto.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { STORE_SECRET_SALT, verifyStoreSignature } from './whatsapp-store.utils.js';

export const whatsappStoreWebhookRouter = Router();

const TOKEN = /^[a-f0-9]{32}$/;
/** Topics we act on; anything else is acknowledged and dropped */
const TOPICS = new Set(['orders/create', 'orders/cancelled', 'checkouts/create', 'checkouts/update', 'order.created', 'order.updated']);

whatsappStoreWebhookRouter.post('/webhooks/store/:token', async (req, res) => {
  try {
    const token = String(req.params.token);
    const store = TOKEN.test(token) ? await db('whatsapp_stores').where({ token }).first() : null;
    if (!store) {
      res.sendStatus(404);
      return;
    }

    const topic = req.header('x-shopify-topic') || req.header('x-wc-webhook-topic');
    // WooCommerce checks the URL with a form-encoded "webhook_id=…" ping when the webhook is saved
    if (!topic || (store.platform === 'woocommerce' && !(req as any).rawBody && req.body?.webhook_id)) {
      res.sendStatus(200);
      return;
    }

    const signature = store.platform === 'shopify' ? req.header('x-shopify-hmac-sha256') : req.header('x-wc-webhook-signature');
    let secret: string | null = null;
    try { secret = store.webhook_secret_encrypted ? decryptString(store.webhook_secret_encrypted, STORE_SECRET_SALT) : null; } catch { secret = null; }
    if (!verifyStoreSignature((req as any).rawBody, signature, secret)) {
      const error = store.platform === 'shopify'
        ? 'A webhook from Shopify was rejected: the signing secret saved here does not match. Copy it again from Shopify (Settings → Notifications → Webhooks).'
        : 'A webhook from WooCommerce was rejected: its secret does not match. Paste the secret shown here into the webhook in WooCommerce.';
      await db('whatsapp_stores').where('id', store.id).update({ last_error: error, last_event_at: new Date() });
      res.sendStatus(401);
      return;
    }

    if (!store.is_active || !TOPICS.has(topic)) {
      res.sendStatus(200);
      return;
    }

    // Stores re-send a webhook until it is acknowledged; the delivery id makes the job run once
    const delivery = req.header('x-shopify-webhook-id') || req.header('x-shopify-event-id') || req.header('x-wc-webhook-delivery-id')
      || crypto.createHash('sha1').update((req as any).rawBody).digest('hex');
    await safeQueueAdd(whatsappStoreQueue, 'webhook', { store_id: store.id, topic, payload: req.body }, {
      jobId: `store-${store.id}-${String(delivery).replace(/[^A-Za-z0-9-]/g, '')}`,
      attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 5000, removeOnFail: 5000,
    });
    res.sendStatus(200);
  } catch (err: any) {
    console.error('Store webhook failed:', err.message);
    res.sendStatus(500); // the store retries
  }
});
