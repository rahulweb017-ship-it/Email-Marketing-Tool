// send_whatsapp during a live call: queue one of the agent's prepared WhatsApp messages to the caller's number.
// Goes through the normal WhatsApp queue (sent_by 'ai'), so opt-outs, plan limits, Meta's template rule and the
// gateway's pacing all still apply. Returns a short line for the model, never throws.
import { db } from '../../../config/database.js';
import { checkWhatsAppLimit, getOrgLimits } from '../../usage/usage.service.js';
import { queueOutbound } from '../../whatsapp/whatsapp-messages.service.js';
import { whatsappMediaFromUrl } from '../voice.utils.js';
import type { AgentConfig } from './agent-brain.js';

export type WhatsAppSendResult = { ok: true; reply: string; messageId?: string } | { ok: false; reply: string; error: string };

const fail = (error: string, reply = 'The WhatsApp message could not be sent. Tell the caller a colleague will share it instead.'): WhatsAppSendResult =>
  ({ ok: false, error, reply });

export async function sendWhatsAppFromCall(opts: {
  orgId: string;
  agent: AgentConfig;
  key: string;
  /** E.164 of the person on the call, or null when a browser test has no number. */
  phone: string | null;
  contactId: string | null;
  isTest: boolean;
}): Promise<WhatsAppSendResult> {
  const message = opts.agent.whatsapp_messages.find((m) => m.key === opts.key);
  if (!message || !opts.agent.whatsapp_account_id) return fail(`unknown message "${opts.key}"`, 'That message is not available. Do not offer it again.');
  if (!opts.phone) {
    return opts.isTest
      ? { ok: true, reply: `Test call: "${message.label}" would be sent on WhatsApp now. Continue as if it was sent.` }
      : fail('no phone number on this call');
  }

  try {
    const limits = await getOrgLimits(opts.orgId);
    if (!limits.features?.whatsapp) return fail('WhatsApp is not included in the plan');
    const account = await db('whatsapp_accounts').where({ id: opts.agent.whatsapp_account_id, org_id: opts.orgId }).first();
    if (!account) return fail('the WhatsApp number was removed');
    if (account.status !== 'connected') return fail(`WhatsApp number "${account.name}" is ${account.status}`);

    const contact = opts.contactId
      ? await db('contacts').where({ id: opts.contactId, org_id: opts.orgId }).first()
      : await db('contacts').where({ org_id: opts.orgId, phone_e164: opts.phone }).first();
    if (contact?.whatsapp_opt_out) {
      return fail('the contact opted out of WhatsApp', 'This person has opted out of WhatsApp messages, so nothing was sent. Do not offer WhatsApp again.');
    }
    await checkWhatsAppLimit(opts.orgId, 1);

    const queued = await queueOutbound({
      orgId: opts.orgId,
      account,
      phoneE164: opts.phone,
      contact: contact || null,
      body: message.body,
      media: whatsappMediaFromUrl(message.media_url),
      templateId: message.template_id,
      sentBy: 'ai',
    });
    return { ok: true, messageId: queued.id, reply: `"${message.label}" is on its way on WhatsApp to this number. Tell the caller it should arrive in a minute.` };
  } catch (err: any) {
    return fail(String(err?.message || err).slice(0, 300));
  }
}
