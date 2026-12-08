// Click-to-WhatsApp links: a short link (/w/CODE), its QR code and a website chat widget, all opening
// a chat with one of the org's numbers. The pre-filled text carries "Ref: CODE", which is how an
// incoming chat is traced back to its link (see attributeLinkChat, called from the inbound handler).
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { checkContactLimit } from '../usage/usage.service.js';
import { getAccountRow } from './whatsapp.shared.js';
import { generateLinkCode, linkPrefill, renderMessage, waMeUrl } from './whatsapp.utils.js';
import { linkWidgetSchema, type LinkInput } from './whatsapp.schema.js';

export function linkUrl(code: string): string {
  return `${env.PUBLIC_BASE_URL}/w/${code}`;
}

function present(row: any) {
  const widget = linkWidgetSchema.parse(typeof row.widget === 'string' ? JSON.parse(row.widget) : (row.widget || {}));
  return {
    ...row,
    widget,
    url: linkUrl(row.code),
    widget_snippet: `<script src="${linkUrl(row.code)}/widget.js" async></script>`,
    prefill: linkPrefill(row.message, row.code),
  };
}

export async function listLinks(orgId: string) {
  const rows = await db('whatsapp_links as l')
    .leftJoin('whatsapp_accounts as a', 'a.id', 'l.account_id')
    .leftJoin('mailing_lists as ml', 'ml.id', 'l.list_id')
    .leftJoin('tags as t', 't.id', 'l.tag_id')
    .where('l.org_id', orgId)
    .select('l.*', 'a.name as account_name', 'a.phone_e164 as account_phone', 'a.provider as account_provider',
      'a.status as account_status', 'ml.name as list_name', 't.name as tag_name')
    .orderBy('l.created_at', 'desc');
  return rows.map(present);
}

async function getLinkRow(orgId: string, id: string) {
  const row = await db('whatsapp_links').where({ id, org_id: orgId }).first();
  if (!row) throw new AppError(404, 'Chat link not found');
  return row;
}

export async function getLink(orgId: string, id: string) {
  await getLinkRow(orgId, id);
  return (await listLinks(orgId)).find((l) => l.id === id);
}

async function validateRefs(orgId: string, input: Partial<LinkInput>) {
  if (input.account_id) {
    const account = await getAccountRow(orgId, input.account_id);
    if (!account.phone_e164) throw new AppError(400, 'This WhatsApp number has no phone number yet. Connect it first.');
  }
  if (input.list_id && !(await db('mailing_lists').where({ id: input.list_id, org_id: orgId }).first())) {
    throw new AppError(404, 'List not found');
  }
  if (input.tag_id && !(await db('tags').where({ id: input.tag_id, org_id: orgId }).first())) {
    throw new AppError(404, 'Tag not found');
  }
}

export async function createLink(orgId: string, input: LinkInput) {
  await validateRefs(orgId, input);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const [row] = await db('whatsapp_links').insert({
        org_id: orgId,
        account_id: input.account_id,
        name: input.name,
        code: generateLinkCode((n) => crypto.randomInt(n)),
        message: input.message,
        list_id: input.list_id ?? null,
        tag_id: input.tag_id ?? null,
        record_consent: input.record_consent,
        welcome_message: input.welcome_message || null,
        widget: JSON.stringify(input.widget),
        is_active: input.is_active,
      }).returning('id');
      return getLink(orgId, row.id);
    } catch (err: any) {
      if (err?.code !== '23505') throw err; // code clash: try another one
    }
  }
  throw new AppError(500, 'Could not create a unique link code. Try again.');
}

export async function updateLink(orgId: string, id: string, input: Partial<LinkInput>) {
  await getLinkRow(orgId, id);
  await validateRefs(orgId, input);
  const updates: Record<string, unknown> = { updated_at: new Date() };
  for (const key of ['name', 'account_id', 'message', 'list_id', 'tag_id', 'record_consent', 'is_active'] as const) {
    if (input[key] !== undefined) updates[key] = input[key];
  }
  if (input.welcome_message !== undefined) updates.welcome_message = input.welcome_message || null;
  if (input.widget !== undefined) updates.widget = JSON.stringify(input.widget);
  await db('whatsapp_links').where('id', id).update(updates);
  await redis.del(`wa:link:${(await getLinkRow(orgId, id)).code}`);
  return getLink(orgId, id);
}

export async function deleteLink(orgId: string, id: string) {
  const row = await getLinkRow(orgId, id);
  await db('whatsapp_links').where('id', id).delete();
  await redis.del(`wa:link:${row.code}`);
}

// ─── Public side ───

/** An active link whose org and number can take chats, cached briefly (links are hit by every page view of a widget). */
export async function findPublicLink(code: string) {
  const key = `wa:link:${code.toUpperCase()}`;
  const cached = await redis.get(key);
  if (cached) return cached === 'none' ? null : JSON.parse(cached);
  const row = await db('whatsapp_links as l')
    .join('whatsapp_accounts as a', 'a.id', 'l.account_id')
    .join('organizations as o', 'o.id', 'l.org_id')
    .where('l.code', code.toUpperCase())
    .where('l.is_active', true)
    .where('o.status', 'active')
    .whereNotNull('a.phone_e164')
    .select('l.id', 'l.code', 'l.message', 'l.widget', 'a.phone_e164')
    .first();
  const link = row ? { ...row, widget: linkWidgetSchema.parse(typeof row.widget === 'string' ? JSON.parse(row.widget) : (row.widget || {})) } : null;
  await redis.set(key, link ? JSON.stringify(link) : 'none', 'EX', 300);
  return link;
}

/** Count a click (once per visitor per 30 minutes) and return where to send them. */
export async function clickLink(code: string, visitor: string): Promise<string | null> {
  const link = await findPublicLink(code);
  if (!link) return null;
  const seen = await redis.set(`wa:link:click:${link.id}:${crypto.createHash('sha1').update(visitor).digest('hex')}`, '1', 'EX', 1800, 'NX');
  if (seen === 'OK') await db('whatsapp_links').where('id', link.id).increment('stat_clicks', 1);
  return waMeUrl(link.phone_e164, linkPrefill(link.message, link.code));
}

/**
 * A chat arrived with a link reference. Links the conversation to the link, finds or creates the contact,
 * adds them to the link's list and tag, records consent if the link says so, and queues the welcome reply.
 * Returns true when a welcome reply was queued (the AI then skips this message, so the customer gets one answer).
 */
export async function attributeLinkChat(account: any, conversation: any, code: string): Promise<boolean> {
  const link = await db('whatsapp_links').where({ code, org_id: account.org_id, account_id: account.id }).first();
  if (!link) return false;
  const firstTime = conversation.source_link_id !== link.id;
  if (!firstTime) return false; // they sent the link text again; already handled

  const orgId = account.org_id;
  const phone = conversation.phone_e164;
  let contact = conversation.contact_id
    ? await db('contacts').where({ id: conversation.contact_id, org_id: orgId }).first()
    : await db('contacts').where({ org_id: orgId, phone_e164: phone }).first();
  let created = false;
  if (!contact) {
    try {
      await checkContactLimit(orgId);
      const [first, ...rest] = String(conversation.profile_name || '').trim().split(/\s+/);
      [contact] = await db('contacts').insert({
        org_id: orgId,
        first_name: first || null,
        last_name: rest.join(' ') || null,
        phone,
        phone_e164: phone,
        source: 'whatsapp_link',
        whatsapp_exists: true,
        whatsapp_checked_at: new Date(),
        preferences_token: crypto.randomBytes(32).toString('hex'),
      }).returning('*');
      created = true;
    } catch (err: any) {
      // Contact limit reached: keep the chat, just don't create a contact
      console.warn(`[wa-link] ${link.code}: contact not created: ${err.message}`);
    }
  }

  await db('whatsapp_conversations').where('id', conversation.id)
    .update({ source_link_id: link.id, ...(contact && !conversation.contact_id ? { contact_id: contact.id } : {}), updated_at: new Date() });
  if (contact && !conversation.contact_id) {
    await db('whatsapp_messages').where({ org_id: orgId, conversation_id: conversation.id }).whereNull('contact_id').update({ contact_id: contact.id });
  }
  await db('whatsapp_links').where('id', link.id).increment({ stat_chats: 1, stat_new_contacts: created ? 1 : 0 });

  if (contact) {
    if (link.list_id) {
      await db('subscriptions').insert({ contact_id: contact.id, list_id: link.list_id }).onConflict(['contact_id', 'list_id']).ignore();
    }
    if (link.tag_id) {
      await db('contact_tags').insert({ contact_id: contact.id, tag_id: link.tag_id }).onConflict(['contact_id', 'tag_id']).ignore();
    }
    // They opened the chat themselves through this link; someone who opted out earlier stays opted out
    if (link.record_consent && !contact.whatsapp_opt_out) {
      const now = new Date();
      const existing = await db('consent_records').where({ org_id: orgId, contact_id: contact.id, consent_type: 'whatsapp_marketing' }).first();
      if (!existing) {
        await db('consent_records').insert({ org_id: orgId, contact_id: contact.id, consent_type: 'whatsapp_marketing', status: 'granted', source: 'whatsapp_link', granted_at: now });
      } else if (existing.status !== 'granted') {
        await db('consent_records').where('id', existing.id).update({ status: 'granted', source: 'whatsapp_link', granted_at: now, revoked_at: null, updated_at: now });
      }
    }
  }

  if (!link.welcome_message || contact?.whatsapp_opt_out) return false;
  // A reply to someone who just wrote in: conversational traffic, sent ahead of bulk and inside Meta's 24h window
  await db('whatsapp_messages').insert({
    org_id: orgId,
    account_id: account.id,
    conversation_id: conversation.id,
    contact_id: contact?.id ?? conversation.contact_id ?? null,
    phone_e164: phone,
    direction: 'out',
    type: 'text',
    body: renderMessage(link.welcome_message, contact || { first_name: conversation.profile_name }),
    status: 'queued',
    sent_by: 'system',
  });
  return true;
}
