import { db } from '../../config/database.js';

/**
 * Why list members of a WhatsApp / voice campaign won't be reached.
 * Counts are distinct contacts and checked in this order: no valid mobile,
 * then opted out or blacklisted, then no consent (only when consent is required).
 */
export async function phoneAudienceBreakdown(opts: {
  orgId: string;
  campaignId: string;
  campaignListsTable: 'whatsapp_campaign_lists' | 'voice_campaign_lists';
  optOutColumn: 'whatsapp_opt_out' | 'call_opt_out';
  consentType: 'whatsapp_marketing' | 'voice_marketing';
  requireConsent: boolean;
}) {
  const optOut = `ct.${opts.optOutColumn}`;
  const consentExists = `EXISTS (SELECT 1 FROM consent_records cr WHERE cr.contact_id = ct.id
    AND cr.consent_type = '${opts.consentType}' AND cr.status = 'granted')`;
  const [row] = await db('contacts as ct')
    .join('subscriptions as s', 's.contact_id', 'ct.id')
    .join(`${opts.campaignListsTable} as cl`, 'cl.list_id', 's.list_id')
    .where({ 'cl.campaign_id': opts.campaignId, 'ct.org_id': opts.orgId, 's.opt_out': false })
    .select(
      db.raw('COUNT(DISTINCT ct.id) FILTER (WHERE ct.phone_e164 IS NULL)::int AS no_phone'),
      db.raw(`COUNT(DISTINCT ct.id) FILTER (WHERE ct.phone_e164 IS NOT NULL AND (${optOut} OR ct.is_blacklisted))::int AS opted_out`),
      db.raw(
        opts.requireConsent
          ? `COUNT(DISTINCT ct.id) FILTER (WHERE ct.phone_e164 IS NOT NULL AND NOT ${optOut} AND NOT ct.is_blacklisted AND NOT ${consentExists})::int AS no_consent`
          : '0::int AS no_consent',
      ),
    );
  return {
    no_phone: Number(row?.no_phone ?? 0),
    opted_out: Number(row?.opted_out ?? 0),
    no_consent: Number(row?.no_consent ?? 0),
  };
}
