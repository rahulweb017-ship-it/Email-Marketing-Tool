import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { addSubscribers } from '../lists/list.service.js';
import { upsertLead } from '../leads/leads.service.js';
import { setContactCustomFieldValues } from '../custom-fields/custom-fields.service.js';
import { grantConsent } from '../consent/consent.service.js';
import type { CreateFormInput, UpdateFormInput, SubmitFormInput } from './forms.schema.js';

export async function listForms(orgId: string) {
  return db('signup_forms')
    .where('org_id', orgId)
    .orderBy('created_at', 'desc');
}

export async function getForm(orgId: string, formId: string) {
  const form = await db('signup_forms').where({ id: formId, org_id: orgId }).first();
  if (!form) throw new AppError(404, 'Signup form not found');
  return form;
}

export async function createForm(orgId: string, input: CreateFormInput) {
  const id = uuidv4();
  await db('signup_forms').insert({
    id,
    org_id: orgId,
    name: input.name,
    description: input.description || null,
    list_ids: JSON.stringify(input.list_ids),
    custom_field_ids: JSON.stringify(input.custom_field_ids || []),
    success_message: input.success_message || 'Thank you for subscribing!',
    redirect_url: input.redirect_url || null,
    style: JSON.stringify(input.style || {}),
    honeypot_enabled: input.honeypot_enabled ?? true,
    double_optin: input.double_optin ?? true,
    status: input.status || 'active',
  });
  return db('signup_forms').where('id', id).first();
}

export async function updateForm(orgId: string, formId: string, input: UpdateFormInput) {
  const form = await db('signup_forms').where({ id: formId, org_id: orgId }).first();
  if (!form) throw new AppError(404, 'Signup form not found');

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description || null;
  if (input.list_ids !== undefined) updates.list_ids = JSON.stringify(input.list_ids);
  if (input.custom_field_ids !== undefined) updates.custom_field_ids = JSON.stringify(input.custom_field_ids);
  if (input.success_message !== undefined) updates.success_message = input.success_message;
  if (input.redirect_url !== undefined) updates.redirect_url = input.redirect_url || null;
  if (input.style !== undefined) updates.style = JSON.stringify(input.style);
  if (input.honeypot_enabled !== undefined) updates.honeypot_enabled = input.honeypot_enabled;
  if (input.double_optin !== undefined) updates.double_optin = input.double_optin;
  if (input.status !== undefined) updates.status = input.status;

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date();
    await db('signup_forms').where({ id: formId }).update(updates);
  }

  return db('signup_forms').where('id', formId).first();
}

export async function deleteForm(orgId: string, formId: string) {
  const deleted = await db('signup_forms').where({ id: formId, org_id: orgId }).del();
  if (!deleted) throw new AppError(404, 'Signup form not found');
}

export async function getPublicForm(formId: string) {
  const form = await db('signup_forms').where({ id: formId, status: 'active' }).first();
  if (!form) throw new AppError(404, 'Form not found or inactive');

  // Get custom fields info for the form
  const customFieldIds = typeof form.custom_field_ids === 'string'
    ? JSON.parse(form.custom_field_ids)
    : (form.custom_field_ids || []);

  let customFields: Array<Record<string, unknown>> = [];
  if (customFieldIds.length > 0) {
    customFields = await db('custom_fields')
      .where('org_id', form.org_id)
      .whereIn('id', customFieldIds)
      .select('id', 'name', 'field_key', 'field_type', 'options', 'is_required')
      .orderBy('sort_order', 'asc');
  }

  // Get list names
  const listIds = typeof form.list_ids === 'string'
    ? JSON.parse(form.list_ids)
    : (form.list_ids || []);

  let lists: Array<Record<string, unknown>> = [];
  if (listIds.length > 0) {
    lists = await db('mailing_lists')
      .where('org_id', form.org_id)
      .whereIn('id', listIds)
      .select('id', 'name');
  }

  return {
    id: form.id,
    name: form.name,
    description: form.description,
    success_message: form.success_message,
    redirect_url: form.redirect_url,
    style: typeof form.style === 'string' ? JSON.parse(form.style) : (form.style || {}),
    honeypot_enabled: form.honeypot_enabled,
    custom_fields: customFields,
    lists,
  };
}

export async function submitForm(formId: string, input: SubmitFormInput, meta: { ip?: string | null } = {}) {
  const form = await db('signup_forms').where({ id: formId, status: 'active' }).first();
  if (!form) throw new AppError(404, 'Form not found or inactive');

  // Honeypot check
  if (form.honeypot_enabled && input.hp_field) {
    // Silently accept but don't process (bot detected)
    return { success: true, message: form.success_message, redirect_url: form.redirect_url };
  }

  const orgId = form.org_id;
  const listIds: string[] = typeof form.list_ids === 'string'
    ? JSON.parse(form.list_ids)
    : (form.list_ids || []);

  // Find or create contact
  const emailNormalized = input.email.toLowerCase().trim();
  let contact = await db('contacts')
    .where({ org_id: orgId, email_normalized: emailNormalized })
    .first();

  if (!contact) {
    const contactId = uuidv4();
    await db('contacts').insert({
      id: contactId,
      org_id: orgId,
      email: input.email.trim(),
      email_normalized: emailNormalized,
      first_name: input.first_name || null,
      last_name: input.last_name || null,
      status: 'subscribed',
    });
    contact = await db('contacts').where('id', contactId).first();
  } else {
    // Update name if provided and currently empty
    const nameUpdates: Record<string, unknown> = {};
    if (input.first_name && !contact.first_name) nameUpdates.first_name = input.first_name;
    if (input.last_name && !contact.last_name) nameUpdates.last_name = input.last_name;
    if (Object.keys(nameUpdates).length > 0) {
      nameUpdates.updated_at = new Date();
      await db('contacts').where('id', contact.id).update(nameUpdates);
    }
  }

  // Subscribe to each list (with double opt-in on, a confirmation email goes out first)
  for (const listId of listIds) {
    try {
      await addSubscribers(orgId, listId, [contact.id], { requireConfirm: !!form.double_optin });
    } catch {
      // If a list doesn't exist or subscription fails, continue with others
    }
  }

  // Record that this person asked for email marketing (kept as proof of consent)
  await grantConsent(orgId, contact.id, 'email_marketing', `signup_form:${form.name}`.slice(0, 100), meta.ip || undefined)
    .catch((err) => console.error('[forms] could not record consent', err.message));

  // Save custom field values, but only for the fields this form shows
  const allowedIds: string[] = typeof form.custom_field_ids === 'string'
    ? JSON.parse(form.custom_field_ids)
    : (form.custom_field_ids || []);
  const customFieldValues = input.custom_fields || {};
  if (allowedIds.length > 0 && Object.keys(customFieldValues).length > 0) {
    const allowedKeys = new Set<string>(await db('custom_fields').where('org_id', orgId).whereIn('id', allowedIds).pluck('field_key'));
    const values = Object.fromEntries(Object.entries(customFieldValues).filter(([k]) => allowedKeys.has(k)));
    if (Object.keys(values).length > 0) await setContactCustomFieldValues(contact.id, orgId, values);
  }

  // Increment submit count
  await db('signup_forms').where('id', formId).update({
    submit_count: db.raw('submit_count + 1'),
  });

  await upsertLead(orgId, {
    source: 'email',
    source_detail: `Signup form: ${form.name}`.slice(0, 200),
    name: [input.first_name, input.last_name].filter(Boolean).join(' ') || undefined,
    email: emailNormalized,
    contact_id: contact.id,
  }).catch((err) => console.error('[forms] could not record lead', err.message));

  const thanks = typeof form.success_message === 'string' && form.success_message ? form.success_message : 'Thank you for subscribing!';
  return {
    success: true,
    message: form.double_optin ? `${thanks} Please check your inbox to confirm your email address.` : thanks,
    redirect_url: form.redirect_url || null,
  };
}

/** The custom fields a form shows, in display order. */
export async function getFormFields(orgId: string, form: Record<string, unknown>) {
  const ids: string[] = typeof form.custom_field_ids === 'string'
    ? JSON.parse(form.custom_field_ids as string)
    : ((form.custom_field_ids as string[]) || []);
  if (ids.length === 0) return [];
  return db('custom_fields').where('org_id', orgId).whereIn('id', ids)
    .select('id', 'name', 'field_key', 'field_type', 'options', 'is_required')
    .orderBy('sort_order', 'asc');
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const safeColor = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : fallback);

const INPUT_STYLE = 'width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 14px; box-sizing: border-box;';
const LABEL_STYLE = 'display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px; color: #374151;';

function fieldHtml(f: Record<string, any>): string {
  const name = `cf_${esc(f.field_key)}`;
  const req = f.is_required ? ' required' : '';
  const label = `${esc(f.name)}${f.is_required ? ' *' : ''}`;
  if (f.field_type === 'boolean') {
    return `
      <div style="margin-bottom: 12px;">
        <label style="display: flex; gap: 8px; align-items: center; font-size: 14px; color: #374151;">
          <input type="checkbox" name="${name}" value="true"${req} /> ${label}
        </label>
      </div>`;
  }
  let input: string;
  if (f.field_type === 'dropdown') {
    const options = (typeof f.options === 'string' ? JSON.parse(f.options) : f.options || []) as string[];
    input = `<select name="${name}"${req} style="${INPUT_STYLE}"><option value="">Choose...</option>${options.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
  } else {
    const type = f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text';
    input = `<input type="${type}" name="${name}"${req} style="${INPUT_STYLE}" />`;
  }
  return `
      <div style="margin-bottom: 12px;">
        <label style="${LABEL_STYLE}">${label}</label>
        ${input}
      </div>`;
}

export function generateEmbedHtml(form: Record<string, unknown>, apiBaseUrl: string, fields: Array<Record<string, any>> = []): string {
  const formId = esc(form.id);
  const style = (typeof form.style === 'string' ? JSON.parse(form.style as string) : (form.style || {})) as Record<string, string>;
  const primaryColor = safeColor(style.primary_color, '#4f46e5');
  const bgColor = safeColor(style.background_color, '#ffffff');
  const submitUrl = `${apiBaseUrl.replace(/\/$/, '')}/api/v1/public/forms/${formId}/submit`;

  let fieldsHtml = `
      <div style="margin-bottom: 12px;">
        <label style="${LABEL_STYLE}">Email *</label>
        <input type="email" name="email" required autocomplete="email" style="${INPUT_STYLE}" />
      </div>
      <div style="margin-bottom: 12px;">
        <label style="${LABEL_STYLE}">First Name</label>
        <input type="text" name="first_name" autocomplete="given-name" style="${INPUT_STYLE}" />
      </div>
      <div style="margin-bottom: 12px;">
        <label style="${LABEL_STYLE}">Last Name</label>
        <input type="text" name="last_name" autocomplete="family-name" style="${INPUT_STYLE}" />
      </div>`;
  fieldsHtml += fields.map(fieldHtml).join('');

  const honeypotHtml = form.honeypot_enabled
    ? `\n      <div style="position: absolute; left: -9999px;" aria-hidden="true"><input type="text" name="hp_field" tabindex="-1" autocomplete="off" /></div>`
    : '';

  return `<!-- Rabbit Growth Signup Form -->
<div id="mf-form-${formId}" style="max-width: 420px; margin: 0 auto; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <form action="${submitUrl}" method="POST" style="position: relative; background: ${bgColor}; padding: 24px; border-radius: 8px; border: 1px solid #e5e7eb;">
    ${form.name ? `<h3 style="margin: 0 0 4px 0; font-size: 18px; color: #111827;">${esc(form.name)}</h3>` : ''}
    ${form.description ? `<p style="margin: 0 0 16px 0; font-size: 14px; color: #6b7280;">${esc(form.description)}</p>` : '<div style="margin-bottom: 16px;"></div>'}
${fieldsHtml}${honeypotHtml}
      <button type="submit"
        style="width: 100%; padding: 10px 16px; background: ${primaryColor}; color: #ffffff; border: none; border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer;">
        Subscribe
      </button>
    <div id="mf-msg-${formId}" style="margin-top: 12px; font-size: 14px; display: none;"></div>
  </form>
</div>
<script>
(function(){
  var form = document.querySelector('#mf-form-${formId} form');
  var msg = document.getElementById('mf-msg-${formId}');
  var btn = form.querySelector('button[type=submit]');
  function show(text, ok){ msg.style.display = 'block'; msg.style.color = ok ? '#059669' : '#dc2626'; msg.textContent = text; }
  form.addEventListener('submit', function(e) {
    e.preventDefault();
    var body = {}, cf = {};
    new FormData(form).forEach(function(v,k){
      if (k.indexOf('cf_') === 0) { cf[k.substring(3)] = String(v); } else { body[k] = v; }
    });
    form.querySelectorAll('input[type=checkbox][name^="cf_"]').forEach(function(el){ cf[el.name.substring(3)] = el.checked ? 'true' : 'false'; });
    if (Object.keys(cf).length) body.custom_fields = cf;
    btn.disabled = true;
    fetch('${submitUrl}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, data: d }; }); })
      .then(function(res){
        btn.disabled = false;
        if (!res.ok) { show((res.data && res.data.message) || 'Something went wrong. Please try again.', false); return; }
        if (res.data.redirect_url) { window.location.href = res.data.redirect_url; return; }
        show(res.data.message || 'Thank you for subscribing!', true);
        form.reset();
      })
      .catch(function(){ btn.disabled = false; show('Something went wrong. Please try again.', false); });
  });
})();
</script>`;
}
