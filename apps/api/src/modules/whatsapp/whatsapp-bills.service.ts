// Payment reminders: the org uploads unpaid bills; WhatsApp reminders go out before and after the due
// date with a payment link, and an AI call can follow when a bill is long overdue. A paid link (Razorpay
// webhook, or marked by hand) closes the bill (see applyStatus in whatsapp-payments.service).
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import type { PaginationParams } from '../../shared/utils/pagination.js';
import { toE164 } from '../../shared/utils/phone.js';
import { checkWhatsAppLimit } from '../usage/usage.service.js';
import { queueCall } from '../voice/voice-calls.service.js';
import { createPaymentLink } from './whatsapp-payments.service.js';
import { queueOutbound } from './whatsapp-messages.service.js';
import {
  billRemindersSchema, billVars, daysOverdue, nextReminderAt, readBillReminders, readBillRow, withinSendingHours,
  type BillReminders, type BillRow,
} from './whatsapp-bills.utils.js';

const MAX_IMPORT = 2000;
const PER_TICK = 300;

// ---------- Settings ----------

export async function getBillSettings(orgId: string): Promise<BillReminders> {
  const org = await db('organizations').where('id', orgId).first('settings');
  return readBillReminders(org?.settings?.bill_reminders);
}

export async function saveBillSettings(orgId: string, input: unknown): Promise<BillReminders> {
  const s = billRemindersSchema.parse(input);
  if (s.enabled) {
    if (!s.account_id) throw new AppError(400, 'Choose the WhatsApp number that sends reminders');
    const account = await db('whatsapp_accounts').where({ id: s.account_id, org_id: orgId }).first('provider');
    if (!account) throw new AppError(404, 'WhatsApp number not found');
    if (account.provider === 'meta_cloud') {
      if (!s.template_id) throw new AppError(400, 'A Meta Cloud API number needs an approved template for reminders');
      const t = await db('whatsapp_templates').where({ id: s.template_id, org_id: orgId }).first('source', 'status');
      if (!t || t.source !== 'meta' || t.status !== 'APPROVED') throw new AppError(400, 'Choose a Meta-approved template');
    }
  }
  if (s.link_provider !== 'none') {
    const pay = await db('whatsapp_payment_settings').where('org_id', orgId).first('upi_id', 'razorpay_key_id');
    if (s.link_provider === 'upi' && !pay?.upi_id) throw new AppError(400, 'Add your UPI ID first: WhatsApp → Payments → Settings');
    if (s.link_provider === 'razorpay' && !pay?.razorpay_key_id) throw new AppError(400, 'Connect Razorpay first: WhatsApp → Payments → Settings');
  }
  if (s.call.enabled) {
    if (!s.call.agent_id || !s.call.number_id) throw new AppError(400, 'Choose the AI agent and the calling number');
  }
  const before = await getBillSettings(orgId);
  await db('organizations').where('id', orgId)
    .update({ settings: db.raw(`coalesce(settings, '{}'::jsonb) || jsonb_build_object('bill_reminders', ?::jsonb)`, [JSON.stringify(s)]) });
  if (JSON.stringify(before.days) !== JSON.stringify(s.days)) await reschedule(orgId, s);
  return s;
}

/** Work out every open bill's next reminder again (after the schedule changed). */
async function reschedule(orgId: string, s: BillReminders) {
  const bills = await db('bills').where({ org_id: orgId, status: 'open' }).select('id', 'due_date', 'last_reminded_at');
  for (const b of bills) {
    await db('bills').where('id', b.id).update({ next_reminder_at: nextReminderAt(isoDate(b.due_date), s.days, b.last_reminded_at) });
  }
}

const isoDate = (d: Date | string) => (d instanceof Date
  ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  : String(d).slice(0, 10));

// ---------- Bills ----------

/** Add bills from an uploaded sheet (rows of any common column names). Same invoice number = update. */
export async function importBills(orgId: string, userId: string | null, rows: Record<string, unknown>[]) {
  if (rows.length > MAX_IMPORT) throw new AppError(400, `Upload at most ${MAX_IMPORT} bills at a time`);
  const settings = await getBillSettings(orgId);
  let added = 0;
  let updated = 0;
  const errors: { row: number; error: string }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const read = readBillRow(rows[i] || {});
    if ('error' in read) { errors.push({ row: i + 2, error: read.error }); continue; }
    try {
      const res = await saveBill(orgId, userId, read.bill, settings);
      if (res === 'added') added++; else if (res === 'updated') updated++;
      else errors.push({ row: i + 2, error: 'already paid' });
    } catch (err: any) {
      errors.push({ row: i + 2, error: err.message });
    }
  }
  return { added, updated, errors: errors.slice(0, 100), error_count: errors.length };
}

export async function addBill(orgId: string, userId: string, input: Record<string, unknown>) {
  const read = readBillRow(input);
  if ('error' in read) throw new AppError(400, `Can't add this bill: ${read.error}`);
  await saveBill(orgId, userId, read.bill, await getBillSettings(orgId));
}

async function saveBill(orgId: string, userId: string | null, bill: BillRow, settings: BillReminders): Promise<'added' | 'updated' | 'paid'> {
  const phone = toE164(bill.phone, 'IN');
  if (!phone) throw new Error('phone number is not valid');
  const contact = await db('contacts').where({ org_id: orgId, phone_e164: phone }).first('id');
  const fields = {
    customer_name: bill.customer_name, phone_e164: phone, amount: bill.amount, due_date: bill.due_date,
    notes: bill.notes ?? null, contact_id: contact?.id ?? null, updated_at: new Date(),
  };
  const existing = bill.invoice_no ? await db('bills').where({ org_id: orgId, invoice_no: bill.invoice_no }).first() : null;
  if (existing) {
    if (existing.status === 'paid') return 'paid';
    const changedAmount = Number(existing.amount) !== bill.amount;
    await db('bills').where('id', existing.id).update({
      ...fields, status: 'open',
      // A new amount needs a new link
      ...(changedAmount ? { payment_link_id: null, payment_url: null } : {}),
      next_reminder_at: nextReminderAt(bill.due_date, settings.days, existing.last_reminded_at),
    });
    return 'updated';
  }
  await db('bills').insert({
    org_id: orgId, ...fields, invoice_no: bill.invoice_no ?? null, created_by: userId,
    next_reminder_at: nextReminderAt(bill.due_date, settings.days, null),
  });
  return 'added';
}

export async function listBills(orgId: string, pagination: PaginationParams, f: { status?: string; search?: string }) {
  const today = isoDate(new Date(Date.now() + 5.5 * 3600_000).toISOString());
  const base = db('bills').where('org_id', orgId);
  if (f.status === 'overdue') base.where('status', 'open').where('due_date', '<', today);
  else if (f.status === 'due') base.where('status', 'open').where('due_date', '>=', today);
  else if (f.status) base.where('status', f.status);
  if (f.search) {
    const s = `%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    base.where((q) => q.whereILike('customer_name', s).orWhereILike('invoice_no', s).orWhereILike('phone_e164', s));
  }
  const [{ count }] = await base.clone().count('* as count');
  const data = await base.orderByRaw(`case status when 'open' then 0 else 1 end`).orderBy('due_date', 'asc')
    .limit(pagination.per_page).offset(pagination.offset).select('*');
  return { data, total: Number(count) };
}

export async function billStats(orgId: string) {
  const today = isoDate(new Date(Date.now() + 5.5 * 3600_000).toISOString());
  const monthStart = `${today.slice(0, 7)}-01`;
  const row = await db('bills').where('org_id', orgId).first(
    db.raw(`coalesce(sum(amount) filter (where status = 'open'), 0)::float as outstanding`),
    db.raw(`count(*) filter (where status = 'open')::int as open_count`),
    db.raw(`coalesce(sum(amount) filter (where status = 'open' and due_date < ?), 0)::float as overdue`, [today]),
    db.raw(`count(*) filter (where status = 'open' and due_date < ?)::int as overdue_count`, [today]),
    db.raw(`coalesce(sum(amount) filter (where status = 'paid' and paid_at >= ?), 0)::float as paid_this_month`, [monthStart]),
    db.raw(`count(*) filter (where status = 'paid' and paid_at >= ? and paid_via = 'link')::int as paid_by_link`, [monthStart]),
  );
  return row;
}

async function getBill(orgId: string, id: string) {
  const bill = await db('bills').where({ org_id: orgId, id }).first();
  if (!bill) throw new AppError(404, 'Bill not found');
  return bill;
}

export async function updateBill(orgId: string, id: string, action: 'paid' | 'cancel' | 'pause' | 'resume' | 'remind') {
  const bill = await getBill(orgId, id);
  if (bill.status !== 'open' && action !== 'resume') throw new AppError(400, `This bill is already ${bill.status}`);
  const now = new Date();
  if (action === 'paid') {
    await db('bills').where('id', id).update({ status: 'paid', paid_at: now, paid_via: 'manual', next_reminder_at: null, updated_at: now });
    if (bill.payment_link_id) await db('whatsapp_payment_links').where({ id: bill.payment_link_id }).whereNot('status', 'paid').update({ status: 'cancelled', updated_at: now });
  } else if (action === 'cancel') {
    await db('bills').where('id', id).update({ status: 'cancelled', next_reminder_at: null, updated_at: now });
  } else if (action === 'pause') {
    await db('bills').where('id', id).update({ paused: true, updated_at: now });
  } else if (action === 'resume') {
    if (bill.status !== 'open') throw new AppError(400, `This bill is already ${bill.status}`);
    const s = await getBillSettings(orgId);
    await db('bills').where('id', id).update({ paused: false, last_error: null, next_reminder_at: nextReminderAt(isoDate(bill.due_date), s.days, bill.last_reminded_at), updated_at: now });
  } else {
    const s = await getBillSettings(orgId);
    if (!s.enabled) throw new AppError(400, 'Turn on payment reminders first');
    await sendReminder(bill, s);
  }
  return getBill(orgId, id);
}

export async function deleteBill(orgId: string, id: string) {
  const n = await db('bills').where({ org_id: orgId, id }).delete();
  if (!n) throw new AppError(404, 'Bill not found');
}

// ---------- Sending ----------

async function ensureLink(bill: any, s: BillReminders): Promise<string | null> {
  if (bill.payment_url || s.link_provider === 'none') return bill.payment_url ?? null;
  const description = `Bill ${bill.invoice_no || ''} ${bill.customer_name}`.replace(/\s+/g, ' ').trim().slice(0, 255);
  const link = await createPaymentLink(bill.org_id, null, {
    provider: s.link_provider, amount: Number(bill.amount), description, send: false, expires_in_hours: 24 * 90,
  });
  await db('whatsapp_payment_links').where('id', link.id).update({ phone_e164: bill.phone_e164, customer_name: bill.customer_name, contact_id: bill.contact_id });
  await db('bills').where('id', bill.id).update({ payment_link_id: link.id, payment_url: link.url });
  return link.url as string;
}

async function sendReminder(bill: any, s: BillReminders) {
  const now = new Date();
  const account = s.account_id ? await db('whatsapp_accounts').where({ id: s.account_id, org_id: bill.org_id }).first() : null;
  if (!account) throw new AppError(400, 'The WhatsApp number for reminders was removed. Choose another in the settings.');
  if (account.status !== 'connected') throw new AppError(400, `WhatsApp number "${account.name}" is not connected`);
  await checkWhatsAppLimit(bill.org_id, 1);

  let url: string | null = null;
  let linkError: string | null = null;
  try { url = await ensureLink(bill, s); } catch (err: any) { linkError = `Payment link not made: ${err.message}`; }

  const contactRow = bill.contact_id ? await db('contacts').where('id', bill.contact_id).first() : null;
  const vars = billVars({ ...bill, due_date: isoDate(bill.due_date), payment_url: url });
  const meta = account.provider === 'meta_cloud';
  const message = await queueOutbound({
    orgId: bill.org_id, account, phoneE164: bill.phone_e164,
    contact: { ...(contactRow || {}), ...vars },
    ...(meta ? { templateId: s.template_id, variableMapping: s.variable_mapping } : { body: s.message }),
    sentBy: 'automation',
  });
  if (bill.payment_link_id || url) {
    const linkId = bill.payment_link_id ?? (await db('bills').where('id', bill.id).first('payment_link_id'))?.payment_link_id;
    if (linkId) {
      await db('whatsapp_payment_links').where('id', linkId).whereNull('conversation_id')
        .update({ conversation_id: message.conversation_id, account_id: account.id, message_id: message.id });
    }
  }
  await db('bills').where('id', bill.id).update({
    reminders_sent: db.raw('reminders_sent + 1'), last_reminded_at: now, last_error: linkError,
    next_reminder_at: nextReminderAt(isoDate(bill.due_date), s.days, now, now),
    updated_at: now,
  });
}

/** The `bill-reminders` job (every 15 minutes): reminders that are due, then AI calls for long-overdue bills. */
export async function runBillReminders(now = new Date()) {
  const due = await db('bills as b').join('organizations as o', 'o.id', 'b.org_id')
    .where({ 'b.status': 'open', 'b.paused': false, 'o.status': 'active' })
    .where('b.next_reminder_at', '<=', now)
    .orderBy('b.next_reminder_at').limit(PER_TICK).select('b.*', 'o.settings as org_settings');
  const blocked = new Set<string>();
  for (const bill of due) {
    if (blocked.has(bill.org_id)) continue;
    const s = readBillReminders(bill.org_settings?.bill_reminders);
    if (!s.enabled) continue;
    try {
      await sendReminder(bill, s);
    } catch (err: any) {
      const msg = String(err.message || 'Reminder failed').slice(0, 300);
      if (/opted out/i.test(msg)) {
        await db('bills').where('id', bill.id).update({ paused: true, last_error: 'This customer replied STOP to WhatsApp messages', updated_at: now });
      } else {
        // Number down or monthly limit reached: try again in an hour, and skip the org's other bills this round
        if (/not connected|limit|removed/i.test(msg)) blocked.add(bill.org_id);
        await db('bills').where('id', bill.id).update({ last_error: msg, next_reminder_at: withinSendingHours(new Date(now.getTime() + 3600_000)), updated_at: now });
      }
    }
  }
  await queueOverdueCalls(now);
  return due.length;
}

async function queueOverdueCalls(now: Date) {
  const orgs = await db('organizations').where('status', 'active')
    .whereRaw(`settings->'bill_reminders'->'call'->>'enabled' = 'true'`).select('id', 'settings');
  for (const org of orgs) {
    const s = readBillReminders(org.settings?.bill_reminders);
    if (!s.enabled || !s.call.enabled || !s.call.agent_id || !s.call.number_id) continue;
    const cutoff = new Date(now.getTime() - s.call.after_days_overdue * 24 * 3600_000).toISOString().slice(0, 10);
    const bills = await db('bills').where({ org_id: org.id, status: 'open', paused: false }).whereNull('called_at')
      .where('due_date', '<=', cutoff).limit(50).select('*');
    for (const bill of bills) {
      if (daysOverdue(isoDate(bill.due_date), now) < s.call.after_days_overdue) continue;
      await db('bills').where('id', bill.id).update({ called_at: now });
      try {
        await queueCall({
          orgId: org.id, agentId: s.call.agent_id, numberId: s.call.number_id, contactId: bill.contact_id,
          to: bill.phone_e164, source: 'automation', scheduledAt: withinSendingHours(now),
        });
      } catch (err: any) {
        await db('bills').where('id', bill.id).update({ last_error: `AI call not booked: ${err.message}`.slice(0, 300) });
      }
    }
  }
}
