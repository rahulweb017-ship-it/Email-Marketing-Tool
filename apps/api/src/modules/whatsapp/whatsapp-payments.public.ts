// Public payment endpoints, mounted at the site root:
//   POST /webhooks/payments/razorpay/:token  Razorpay payment_link.* events (hex HMAC of the raw body)
//   GET  /api/v1/pay/:code                   data for the public UPI pay page (/pay/:code in the web app)
import { Router } from 'express';
import { getPublicPayment, handleRazorpayWebhook } from './whatsapp-payments.service.js';

export const whatsappPaymentPublicRouter = Router();

const TOKEN = /^[a-f0-9]{32}$/;
const CODE = /^[A-Za-z0-9]{10}$/;

whatsappPaymentPublicRouter.post('/webhooks/payments/razorpay/:token', async (req, res) => {
  try {
    const token = String(req.params.token);
    if (!TOKEN.test(token)) {
      res.sendStatus(404);
      return;
    }
    res.sendStatus(await handleRazorpayWebhook(token, (req as any).rawBody, req.header('x-razorpay-signature'), req.body));
  } catch (err: any) {
    console.error('Razorpay webhook failed:', err.message);
    res.sendStatus(500); // Razorpay retries
  }
});

whatsappPaymentPublicRouter.get('/api/v1/pay/:code', async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const code = String(req.params.code);
    const data = CODE.test(code) ? await getPublicPayment(code) : null;
    if (!data) {
      res.status(404).json({ error: 'This payment link does not exist' });
      return;
    }
    res.json(data);
  } catch (err) { next(err); }
});
