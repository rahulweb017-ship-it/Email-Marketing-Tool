import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';

export async function getContactConsent(orgId: string, contactId: string) {
  // Verify contact belongs to org
  const contact = await db('contacts').where({ id: contactId, org_id: orgId }).first();
  if (!contact) throw new AppError(404, 'Contact not found');

  return db('consent_records')
    .where({ org_id: orgId, contact_id: contactId })
    .orderBy('consent_type', 'asc')
    .orderBy('updated_at', 'desc');
}

export async function grantConsent(
  orgId: string,
  contactId: string,
  consentType: string,
  source: string,
  ipAddress?: string,
) {
  const contact = await db('contacts').where({ id: contactId, org_id: orgId }).first();
  if (!contact) throw new AppError(404, 'Contact not found');

  // Explicit WhatsApp opt-in (e.g. the customer asked to rejoin) lifts an earlier STOP
  if (consentType === 'whatsapp_marketing' && contact.whatsapp_opt_out) {
    await db('contacts').where('id', contactId).update({ whatsapp_opt_out: false, whatsapp_opt_out_at: null });
  }

  // Check if a record for this consent type already exists
  const existing = await db('consent_records')
    .where({ org_id: orgId, contact_id: contactId, consent_type: consentType })
    .first();

  if (existing) {
    // Update existing record
    await db('consent_records').where('id', existing.id).update({
      status: 'granted',
      source,
      ip_address: ipAddress || null,
      granted_at: new Date(),
      revoked_at: null,
      updated_at: new Date(),
    });
    return db('consent_records').where('id', existing.id).first();
  }

  const id = uuidv4();
  await db('consent_records').insert({
    id,
    org_id: orgId,
    contact_id: contactId,
    consent_type: consentType,
    status: 'granted',
    source,
    ip_address: ipAddress || null,
    granted_at: new Date(),
  });

  return db('consent_records').where('id', id).first();
}

export async function revokeConsent(orgId: string, contactId: string, consentType: string) {
  const record = await db('consent_records')
    .where({ org_id: orgId, contact_id: contactId, consent_type: consentType, status: 'granted' })
    .first();

  if (!record) throw new AppError(404, 'Active consent record not found');

  if (consentType === 'whatsapp_marketing') {
    await db('contacts').where({ id: contactId, org_id: orgId }).update({ whatsapp_opt_out: true, whatsapp_opt_out_at: new Date() });
  }

  await db('consent_records').where('id', record.id).update({
    status: 'revoked',
    revoked_at: new Date(),
    updated_at: new Date(),
  });

  return db('consent_records').where('id', record.id).first();
}

export const CONSENT_TYPES = [
  'email_marketing', 'whatsapp_marketing', 'voice_marketing', 'data_processing', 'third_party_sharing',
] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];
export function isConsentType(v: unknown): v is ConsentType {
  return typeof v === 'string' && (CONSENT_TYPES as readonly string[]).includes(v);
}

/** Grant consent to many contacts in two set-based statements (revoked -> granted, missing -> inserted). */
export async function bulkGrantConsent(
  orgId: string,
  contactIds: string[],
  consentType: string,
  source: string,
) {
  const now = new Date();
  let granted = 0;
  for (let i = 0; i < contactIds.length; i += 1000) {
    const chunk = contactIds.slice(i, i + 1000);
    await db.transaction(async (trx) => {
      const revived = await trx('consent_records')
        .where({ org_id: orgId, consent_type: consentType })
        .whereIn('contact_id', chunk)
        .whereNot('status', 'granted')
        .update({ status: 'granted', source, granted_at: now, revoked_at: null, updated_at: now });
      const missing = trx('contacts as c')
        .where('c.org_id', orgId)
        .whereIn('c.id', chunk)
        .whereNotExists(
          trx('consent_records as cr').whereRaw('cr.contact_id = c.id')
            .where({ 'cr.org_id': orgId, 'cr.consent_type': consentType }),
        )
        .select(
          trx.raw('gen_random_uuid()'), trx.raw('?::uuid', [orgId]), 'c.id', trx.raw('?', [consentType]),
          trx.raw("'granted'"), trx.raw('?', [source]), trx.raw('?::timestamptz', [now]),
        );
      const inserted = await trx.raw(
        'INSERT INTO consent_records (id, org_id, contact_id, consent_type, status, source, granted_at) ?',
        [missing],
      );
      granted += Number(revived) + Number(inserted.rowCount ?? 0);
    });
  }
  return { granted, total: contactIds.length };
}

/** Revoke consent for many contacts. Revoking WhatsApp consent also opts them out of WhatsApp (same as the single revoke). */
export async function bulkRevokeConsent(orgId: string, contactIds: string[], consentType: string) {
  const now = new Date();
  let revoked = 0;
  for (let i = 0; i < contactIds.length; i += 1000) {
    const chunk = contactIds.slice(i, i + 1000);
    revoked += await db('consent_records')
      .where({ org_id: orgId, consent_type: consentType, status: 'granted' })
      .whereIn('contact_id', chunk)
      .update({ status: 'revoked', revoked_at: now, updated_at: now });
    if (consentType === 'whatsapp_marketing') {
      await db('contacts').where('org_id', orgId).whereIn('id', chunk)
        .update({ whatsapp_opt_out: true, whatsapp_opt_out_at: now });
    }
  }
  return { revoked, total: contactIds.length };
}

export async function exportConsentRecords(orgId: string) {
  return db('consent_records')
    .join('contacts', 'consent_records.contact_id', 'contacts.id')
    .where('consent_records.org_id', orgId)
    .select(
      'consent_records.id',
      'contacts.email',
      'contacts.first_name',
      'contacts.last_name',
      'consent_records.consent_type',
      'consent_records.status',
      'consent_records.source',
      'consent_records.ip_address',
      'consent_records.granted_at',
      'consent_records.revoked_at',
      'consent_records.created_at',
    )
    .orderBy('consent_records.created_at', 'desc');
}

export async function hasValidConsent(orgId: string, contactId: string, consentType: string): Promise<boolean> {
  const record = await db('consent_records')
    .where({ org_id: orgId, contact_id: contactId, consent_type: consentType, status: 'granted' })
    .first();
  return !!record;
}

export async function getConsentOverview(orgId: string) {
  const totalContacts = await db('contacts').where('org_id', orgId).count('* as count').first();
  const total = Number(totalContacts?.count || 0);

  const rows: Array<{ consent_type: string; count: string | number }> = await db('consent_records')
    .where({ org_id: orgId, status: 'granted' })
    .whereIn('consent_type', ['email_marketing', 'whatsapp_marketing', 'voice_marketing'])
    .groupBy('consent_type')
    .select('consent_type')
    .countDistinct('contact_id as count');
  const by = (t: string) => Number(rows.find((r) => r.consent_type === t)?.count || 0);

  const [phones] = await db('contacts').where('org_id', orgId)
    .select(
      db.raw('COUNT(*) FILTER (WHERE phone_e164 IS NOT NULL)::int AS with_phone'),
      db.raw('COUNT(*) FILTER (WHERE whatsapp_opt_out)::int AS whatsapp_opted_out'),
      db.raw('COUNT(*) FILTER (WHERE call_opt_out)::int AS call_opted_out'),
    );

  const consented = by('email_marketing');
  return {
    total_contacts: total,
    // kept for older clients: email consent
    with_consent: consented,
    without_consent: total - consented,
    with_phone: Number(phones?.with_phone || 0),
    channels: {
      email: { consented, opted_out: 0 },
      whatsapp: { consented: by('whatsapp_marketing'), opted_out: Number(phones?.whatsapp_opted_out || 0) },
      voice: { consented: by('voice_marketing'), opted_out: Number(phones?.call_opted_out || 0) },
    },
  };
}

export async function getRecentConsentChanges(orgId: string, limit = 20) {
  return db('consent_records')
    .join('contacts', 'consent_records.contact_id', 'contacts.id')
    .where('consent_records.org_id', orgId)
    .select(
      'consent_records.id',
      'contacts.email',
      'contacts.phone_e164',
      'consent_records.consent_type',
      'consent_records.status',
      'consent_records.source',
      'consent_records.updated_at',
    )
    .orderBy('consent_records.updated_at', 'desc')
    .limit(limit);
}

/**
 * Record consent for many contacts at once (by ids or by list), scoped to the org.
 * For WhatsApp, contacts who replied STOP are never re-opted in by a bulk action.
 */
export async function bulkGrantConsentForOrg(orgId: string, input: {
  consent_type: string; contact_ids?: string[]; list_id?: string; source?: string;
}) {
  const q = db('contacts').where('contacts.org_id', orgId);
  if (input.list_id) {
    q.join('subscriptions', 'subscriptions.contact_id', 'contacts.id')
      .where('subscriptions.list_id', input.list_id)
      .where('subscriptions.opt_out', false);
  } else if (input.contact_ids?.length) {
    q.whereIn('contacts.id', input.contact_ids.slice(0, 10000));
  } else {
    throw new AppError(400, 'contact_ids or list_id is required');
  }
  if (!isConsentType(input.consent_type)) throw new AppError(400, 'Unknown consent type');
  // People who said STOP (WhatsApp) or asked not to be called are never re-opted in by a bulk action
  if (input.consent_type === 'whatsapp_marketing') q.where('contacts.whatsapp_opt_out', false);
  if (input.consent_type === 'voice_marketing') q.where('contacts.call_opt_out', false);
  const ids: string[] = await q.distinct('contacts.id').pluck('contacts.id');
  const result = await bulkGrantConsent(orgId, ids, input.consent_type, input.source || 'manual');
  return { matched: ids.length, result };
}
