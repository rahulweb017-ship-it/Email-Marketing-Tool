// WhatsApp step of an automation: queue one message to the participant.
// Goes through the normal WhatsApp queue (sent_by 'automation' = bulk traffic), so the gateway's pacing,
// daily cap, quiet hours, opt-outs and plan limits all still apply. Never throws: a contact who can't
// be messaged is skipped with a reason and the automation keeps going.
import { db } from '../../config/database.js';
import { toE164 } from '../../shared/utils/phone.js';
import { checkWhatsAppLimit, getOrgLimits } from '../usage/usage.service.js';
import { queueOutbound } from './whatsapp-messages.service.js';
import { whatsappStepConfigError, type WhatsAppStepConfig } from './whatsapp.utils.js';

export { whatsappStepConfigError, type WhatsAppStepConfig };

export type WhatsAppStepResult = { ok: true; messageId: string } | { ok: false; reason: string };

export function parseStepConfig(raw: unknown): WhatsAppStepConfig {
  const c = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
  return c as WhatsAppStepConfig;
}

export async function sendWhatsAppForAutomation(opts: {
  orgId: string;
  contactId: string;
  traceId: string;
  config: WhatsAppStepConfig;
}): Promise<WhatsAppStepResult> {
  const { orgId, contactId, config } = opts;
  try {
    const limits = await getOrgLimits(orgId);
    if (!limits.features?.whatsapp) return { ok: false, reason: 'WhatsApp is not included in the plan' };

    if (!config.account_id) return { ok: false, reason: 'No WhatsApp number set on this step' };
    const account = await db('whatsapp_accounts').where({ id: config.account_id, org_id: orgId }).first();
    if (!account) return { ok: false, reason: 'The WhatsApp number was removed' };
    if (account.status !== 'connected') return { ok: false, reason: `WhatsApp number "${account.name}" is ${account.status}` };

    const template = config.template_id
      ? await db('whatsapp_templates').where({ id: config.template_id, org_id: orgId }).first()
      : null;
    if (config.template_id && !template) return { ok: false, reason: 'The template was deleted' };
    const configError = whatsappStepConfigError(config, account, template);
    if (configError) return { ok: false, reason: configError };

    const contact = await db('contacts').where({ id: contactId, org_id: orgId }).first();
    if (!contact) return { ok: false, reason: 'Contact not found' };
    if (contact.whatsapp_opt_out) return { ok: false, reason: 'Contact opted out of WhatsApp' };
    if (contact.is_blacklisted) return { ok: false, reason: 'Contact is blacklisted' };
    const phone = contact.phone_e164 || toE164(contact.phone, contact.country_code || 'IN');
    if (!phone) return { ok: false, reason: 'Contact has no valid mobile number' };

    if (config.require_consent !== false) {
      const consent = await db('consent_records')
        .where({ org_id: orgId, contact_id: contactId, consent_type: 'whatsapp_marketing', status: 'granted' })
        .first();
      if (!consent) return { ok: false, reason: 'No WhatsApp consent' };
    }

    await checkWhatsAppLimit(orgId, 1);

    const message = await queueOutbound({
      orgId,
      account,
      phoneE164: phone,
      contact,
      body: config.body || null,
      media: config.media?.url ? config.media : null,
      templateId: config.template_id || null,
      variableMapping: config.variable_mapping || {},
      buttons: config.buttons || null,
      sentBy: 'automation',
      automationTraceId: opts.traceId,
      // Meta numbers are template-only (checked above); QR numbers have no 24h rule
      enforceWindow: false,
    });
    return { ok: true, messageId: message.id };
  } catch (err: any) {
    return { ok: false, reason: String(err?.message || err).slice(0, 300) };
  }
}
