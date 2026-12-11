import express, { Router } from 'express';
import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import { isAmazonSnsUrl, verifySnsMessage, type SnsMessage } from './sns.utils.js';

export const webhookRouter = Router();

interface TraceRow {
  id: string;
  campaign_id: string | null;
  contact_id: string | null;
  email: string | null;
  trace_status: string;
  org_id: string;
}

/** The email this event is about, with the account it belongs to (events for unknown emails are ignored). */
async function findTrace(messageId: string): Promise<TraceRow | null> {
  const row = await db('mailing_traces as t')
    .join('campaigns as c', 'c.id', 't.campaign_id')
    .where('t.message_id', messageId)
    .select('t.id', 't.campaign_id', 't.contact_id', 't.email', 't.trace_status', 'c.org_id')
    .first();
  return row || null;
}

async function logEvent(orgId: string, provider: string, eventType: string, payload: unknown) {
  await db('webhook_events').insert({
    id: uuidv4(),
    org_id: orgId,
    provider,
    event_type: String(eventType || 'unknown').slice(0, 100),
    payload: JSON.stringify(payload),
  });
}

async function markBounced(trace: TraceRow, failureType: string, reason: string | null) {
  await db('mailing_traces').where('id', trace.id).update({
    trace_status: 'bounced',
    bounced_at: new Date(),
    failure_type: failureType,
    failure_reason: reason ? String(reason).slice(0, 500) : null,
  });
  if (trace.campaign_id && trace.trace_status !== 'bounced') {
    await db('campaigns').where('id', trace.campaign_id).update({
      stat_bounced: db.raw('stat_bounced + 1'), updated_at: new Date(),
    });
  }
}

/** A spam complaint: the address goes on the account's block list so it's never emailed again. */
async function markComplaint(trace: TraceRow, reason: string) {
  await db('mailing_traces').where('id', trace.id).update({
    trace_status: 'error',
    failure_type: 'complaint',
    failure_reason: reason,
  });
  if (trace.campaign_id && trace.trace_status !== 'error') {
    await db('campaigns').where('id', trace.campaign_id).update({
      stat_bounced: db.raw('stat_bounced + 1'), updated_at: new Date(),
    });
  }
  if (trace.email) {
    await db('email_blacklist').insert({
      id: uuidv4(),
      org_id: trace.org_id,
      email: trace.email,
      email_normalized: trace.email.toLowerCase(),
      is_active: true,
      reason,
    }).onConflict(['org_id', 'email_normalized']).ignore();
    if (trace.contact_id) {
      await db('contacts').where({ id: trace.contact_id, org_id: trace.org_id }).update({ is_blacklisted: true });
    }
  }
}

/**
 * POST /webhooks/sendgrid
 * Handle SendGrid event webhooks (delivery, bounce, spam report)
 */
webhookRouter.post('/webhooks/sendgrid', async (req: Request, res: Response) => {
  const events = req.body;
  if (!Array.isArray(events)) {
    return res.status(400).json({ error: 'Expected array of events' });
  }

  for (const event of events.slice(0, 1000)) {
    try {
      const messageId = typeof event?.sg_message_id === 'string' ? event.sg_message_id.split('.')[0] : null;
      if (!messageId) continue;
      const trace = await findTrace(messageId);
      if (!trace) continue;

      await logEvent(trace.org_id, 'sendgrid', event.event, event);

      switch (event.event) {
        case 'delivered':
          if (trace.trace_status === 'outgoing') await db('mailing_traces').where('id', trace.id).update({ trace_status: 'sent' });
          break;
        case 'bounce':
        case 'dropped':
          await markBounced(trace, event.event === 'bounce' ? 'smtp_error' : 'email_invalid', event.reason || event.response || null);
          break;
        case 'spamreport':
          await markComplaint(trace, 'Spam complaint via SendGrid');
          break;
      }
    } catch (err) {
      console.error('SendGrid webhook error:', (err as Error).message);
    }
  }

  res.status(200).json({ received: true });
});

/**
 * POST /webhooks/ses
 * Handle AWS SES notifications via SNS. Amazon posts JSON as text/plain, and every message is
 * checked against Amazon's signature before anything happens.
 */
webhookRouter.post('/webhooks/ses', express.text({ type: '*/*', limit: '1mb' }), async (req: Request, res: Response) => {
  let body: SnsMessage;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  if (!body || typeof body !== 'object' || !(await verifySnsMessage(body))) {
    return res.status(403).json({ error: 'Signature check failed' });
  }

  // Subscribing the endpoint: only ever visit Amazon's own confirmation link
  if (body.Type === 'SubscriptionConfirmation') {
    if (!isAmazonSnsUrl(body.SubscribeURL)) return res.status(400).json({ error: 'Unexpected subscribe link' });
    try {
      await fetch(body.SubscribeURL!);
      return res.status(200).json({ confirmed: true });
    } catch {
      return res.status(500).json({ error: 'Failed to confirm subscription' });
    }
  }

  if (body.Type === 'Notification') {
    try {
      const message = JSON.parse(body.Message);
      const notificationType = message.notificationType || message.eventType;
      const messageId = message.mail?.messageId;
      if (!messageId) return res.status(200).json({ received: true });

      const trace = await findTrace(messageId);
      if (!trace) return res.status(200).json({ received: true });

      await logEvent(trace.org_id, 'ses', notificationType, message);

      switch (notificationType) {
        case 'Bounce':
          await markBounced(
            trace,
            message.bounce?.bounceType === 'Permanent' ? 'email_invalid' : 'smtp_error',
            message.bounce?.bouncedRecipients?.[0]?.diagnosticCode || null,
          );
          break;
        case 'Complaint':
          await markComplaint(trace, 'Complaint reported via SES');
          break;
        case 'Delivery':
          if (trace.trace_status === 'outgoing') {
            await db('mailing_traces').where('id', trace.id).update({ trace_status: 'sent' });
          }
          break;
      }
    } catch (err) {
      console.error('SES webhook error:', (err as Error).message);
    }
  }

  res.status(200).json({ received: true });
});
