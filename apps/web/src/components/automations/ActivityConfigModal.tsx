import { useState, useEffect } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import api from '../../api/client';
import { listVoiceAgents, listVoiceNumbers, type VoiceAgent, type VoiceNumber } from '../../api/voice';
import { apiError, listWaAccounts, listWaTemplates, templateQuickReplies, type WaAccount, type WaTemplate } from '../../api/whatsapp';
import MediaUrlInput from '../media/MediaUrlInput';
import { useModules } from '../../config/modules';

interface Activity {
  id: string;
  name: string;
  activity_type: string;
  trigger_type: string;
  parent_id: string | null;
  parent_handle: string | null;
  interval_number: number;
  interval_unit: string;
  position_x: number;
  position_y: number;
  email_template_id: string | null;
  action_config: Record<string, unknown>;
  activity_filter: unknown;
}

interface Props {
  activity: Activity;
  onClose: () => void;
  onSaved: () => void;
  /** Reply buttons used by this automation's WhatsApp steps, offered in Condition rules */
  buttonOptions?: string[];
}

interface FilterRule {
  field: string;
  operator: string;
  value: string;
}

const CONTACT_FIELDS = [
  { value: 'email', label: 'Email' },
  { value: 'first_name', label: 'First Name' },
  { value: 'last_name', label: 'Last Name' },
  { value: 'company_name', label: 'Company' },
  { value: 'phone', label: 'Phone' },
  { value: 'country_code', label: 'Country' },
  { value: 'is_blacklisted', label: 'Is Blacklisted' },
  { value: 'source', label: 'Source' },
];

const ENGAGEMENT_FIELDS = [
  { value: 'last_email_opened', label: 'Opened previous email' },
  { value: 'last_email_clicked', label: 'Clicked previous email' },
];
// About the most recent WhatsApp message this automation sent the contact
const WHATSAPP_FIELDS = [
  { value: 'last_whatsapp_replied', label: 'Replied to previous WhatsApp' },
  { value: 'last_whatsapp_read', label: 'Read previous WhatsApp' },
  { value: 'last_whatsapp_delivered', label: 'Previous WhatsApp delivered' },
  { value: 'last_whatsapp_failed', label: 'Previous WhatsApp failed or skipped' },
];
const BUTTON_FIELD = 'last_whatsapp_button';
const isEngagement = (f: string) => ENGAGEMENT_FIELDS.some((e) => e.value === f) || WHATSAPP_FIELDS.some((e) => e.value === f);
const isWhatsAppField = (f: string) => f === BUTTON_FIELD || WHATSAPP_FIELDS.some((e) => e.value === f);

const OPERATORS = [
  { value: 'eq', label: 'equals' },
  { value: 'neq', label: 'not equals' },
  { value: 'contains', label: 'contains' },
  { value: 'not_empty', label: 'is set' },
];

const ACTION_TYPES = [
  { value: 'add_tag', label: 'Add Tag' },
  { value: 'remove_tag', label: 'Remove Tag' },
  { value: 'add_to_list', label: 'Add to List' },
  { value: 'remove_from_list', label: 'Remove from List' },
  { value: 'update_field', label: 'Update Field' },
  { value: 'webhook', label: 'Webhook' },
  { value: 'ai_call', label: 'AI phone call' },
];

const INTERVAL_UNITS = ['minutes', 'hours', 'days', 'weeks'];

export default function ActivityConfigModal({ activity, onClose, onSaved, buttonOptions }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b dark:border-gray-700">
          <h2 className="text-lg font-semibold dark:text-gray-100">
            Configure {activity.activity_type === 'condition' ? 'Condition' : activity.activity_type === 'action' ? 'Action' : activity.activity_type === 'email' ? 'Email' : activity.activity_type === 'whatsapp' ? 'WhatsApp message' : 'Wait'}
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded">
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>
        <div className="p-6">
          {activity.activity_type === 'condition' && <ConditionConfig activity={activity} onClose={onClose} onSaved={onSaved} buttonOptions={buttonOptions} />}
          {activity.activity_type === 'action' && <ActionConfig activity={activity} onClose={onClose} onSaved={onSaved} />}
          {activity.activity_type === 'email' && <EmailConfig activity={activity} onClose={onClose} onSaved={onSaved} />}
          {activity.activity_type === 'wait' && <WaitConfig activity={activity} onClose={onClose} onSaved={onSaved} />}
          {activity.activity_type === 'whatsapp' && <WhatsAppConfig activity={activity} onClose={onClose} onSaved={onSaved} />}
        </div>
      </div>
    </div>
  );
}

function ConditionConfig({ activity, onClose, onSaved, buttonOptions = [] }: Props) {
  const existingFilter = parseFilter(activity.activity_filter);
  const [match, setMatch] = useState<'all' | 'any'>(existingFilter.match || 'all');
  const [rules, setRules] = useState<FilterRule[]>(existingFilter.rules.length > 0 ? existingFilter.rules : [{ field: 'last_email_opened', operator: 'eq', value: 'yes' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fieldDefaults = (field: string): Partial<FilterRule> => {
    if (field === BUTTON_FIELD) return { field, operator: 'eq', value: buttonOptions[0] || '' };
    if (isEngagement(field)) return { field, operator: 'eq', value: 'yes' };
    return { field };
  };

  const addRule = () => setRules([...rules, { field: 'email', operator: 'eq', value: '' }]);

  const updateRule = (idx: number, updates: Partial<FilterRule>) => {
    setRules(rules.map((r, i) => i === idx ? { ...r, ...updates } : r));
  };

  const removeRule = (idx: number) => {
    if (rules.length > 1) setRules(rules.filter((_, i) => i !== idx));
  };

  const save = async () => {
    setSaving(true); setError('');
    try {
      await api.patch(`/automations/activities/${activity.id}`, {
        activity_filter: { match, rules },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err, 'Could not save the condition'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-600 dark:text-gray-300">Match</span>
        <select value={match} onChange={(e) => setMatch(e.target.value as 'all' | 'any')}
          className="text-sm border rounded px-2 py-1 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
          <option value="all">All rules (AND)</option>
          <option value="any">Any rule (OR)</option>
        </select>
      </div>

      <div className="space-y-3">
        {rules.map((rule, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <select value={rule.field}
              onChange={(e) => updateRule(idx, fieldDefaults(e.target.value))}
              className="text-sm border rounded px-2 py-1.5 max-w-[48%] dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
              <optgroup label="Email">
                {ENGAGEMENT_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </optgroup>
              <optgroup label="WhatsApp">
                {WHATSAPP_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                <option value={BUTTON_FIELD}>Button picked in previous WhatsApp</option>
              </optgroup>
              <optgroup label="Contact">
                {CONTACT_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </optgroup>
            </select>
            {rule.field === BUTTON_FIELD ? (<>
              <select value={rule.operator === 'neq' ? 'neq' : 'eq'} onChange={(e) => updateRule(idx, { operator: e.target.value })}
                className="text-sm border rounded px-2 py-1.5 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
                <option value="eq">is</option>
                <option value="neq">is not</option>
              </select>
              <input list={`buttons-${idx}`} value={rule.value} onChange={(e) => updateRule(idx, { value: e.target.value })}
                placeholder="Button text" className="text-sm border rounded px-2 py-1.5 flex-1 min-w-0 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" />
              <datalist id={`buttons-${idx}`}>{buttonOptions.map((b) => <option key={b} value={b} />)}</datalist>
            </>) : isEngagement(rule.field) ? (
              <select value={rule.value || 'yes'} onChange={(e) => updateRule(idx, { operator: 'eq', value: e.target.value })}
                className="text-sm border rounded px-2 py-1.5 flex-1 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
                <option value="yes">yes</option>
                <option value="no">no</option>
              </select>
            ) : (<>
            <select value={rule.operator} onChange={(e) => updateRule(idx, { operator: e.target.value })}
              className="text-sm border rounded px-2 py-1.5 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
              {OPERATORS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {rule.operator !== 'not_empty' && (
              <input type="text" value={rule.value} onChange={(e) => updateRule(idx, { value: e.target.value })}
                placeholder="Value" className="text-sm border rounded px-2 py-1.5 flex-1 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" />
            )}
            </>)}
            <button onClick={() => removeRule(idx)} className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
              disabled={rules.length <= 1}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <button onClick={addRule} className="flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700">
        <Plus className="h-4 w-4" /> Add rule
      </button>

      {rules.some((r) => isWhatsAppField(r.field)) && (
        <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/40 rounded-lg p-2">
          WhatsApp rules look at the last WhatsApp message this automation sent the contact. Put a Wait step before this
          condition (for example 1 day) so people have time to read and reply. Contacts who match go down the Yes branch.
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-700">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function ActionConfig({ activity, onClose, onSaved }: Props) {
  const { isOn } = useModules();
  const config = (activity.action_config || {}) as Record<string, unknown>;
  const [actionType, setActionType] = useState<string>((config.action_type as string) || '');
  const [tagId, setTagId] = useState<string>((config.tag_id as string) || '');
  const [listId, setListId] = useState<string>((config.list_id as string) || '');
  const [field, setField] = useState<string>((config.field as string) || '');
  const [value, setValue] = useState<string>((config.value as string) || '');
  const [webhookUrl, setWebhookUrl] = useState<string>((config.webhook_url as string) || '');
  const [agentId, setAgentId] = useState<string>((config.agent_id as string) || '');
  const [numberId, setNumberId] = useState<string>((config.number_id as string) || '');
  const [voiceAgents, setVoiceAgents] = useState<VoiceAgent[]>([]);
  const [voiceNumbers, setVoiceNumbers] = useState<VoiceNumber[]>([]);
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/automations/tags').then((r) => setTags(r.data)).catch(() => {});
    api.get('/automations/lists').then((r) => setLists(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (actionType !== 'ai_call') return;
    Promise.all([listVoiceAgents(), listVoiceNumbers()]).then(([a, n]) => {
      setVoiceAgents(a.filter((x) => x.is_active));
      setVoiceNumbers(n.filter((x) => x.is_active));
    }).catch(() => {});
  }, [actionType]);

  const save = async () => {
    setSaving(true);
    try {
      const actionConfig: Record<string, unknown> = { action_type: actionType };
      if (actionType === 'add_tag' || actionType === 'remove_tag') actionConfig.tag_id = tagId;
      if (actionType === 'add_to_list' || actionType === 'remove_from_list') actionConfig.list_id = listId;
      if (actionType === 'update_field') { actionConfig.field = field; actionConfig.value = value; }
      if (actionType === 'webhook') actionConfig.webhook_url = webhookUrl;
      if (actionType === 'ai_call') { actionConfig.agent_id = agentId; actionConfig.number_id = numberId; }

      await api.patch(`/automations/activities/${activity.id}`, { action_config: actionConfig });
      onSaved();
      onClose();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Action Type</label>
        <select value={actionType} onChange={(e) => setActionType(e.target.value)}
          className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
          <option value="">Select action...</option>
          {/* AI calls aren't offered when that module is off (a step that already has one keeps it) */}
          {ACTION_TYPES.filter((a) => a.value !== 'ai_call' || isOn('voice') || actionType === 'ai_call').map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </div>

      {(actionType === 'add_tag' || actionType === 'remove_tag') && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tag</label>
          <select value={tagId} onChange={(e) => setTagId(e.target.value)}
            className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
            <option value="">Select tag...</option>
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}

      {(actionType === 'add_to_list' || actionType === 'remove_from_list') && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">List</label>
          <select value={listId} onChange={(e) => setListId(e.target.value)}
            className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
            <option value="">Select list...</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
      )}

      {actionType === 'update_field' && (
        <>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Field</label>
            <select value={field} onChange={(e) => setField(e.target.value)}
              className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
              <option value="">Select field...</option>
              {CONTACT_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Value</label>
            <input type="text" value={value} onChange={(e) => setValue(e.target.value)}
              className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" />
          </div>
        </>
      )}

      {actionType === 'webhook' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Webhook URL</label>
          <input type="url" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://..." className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" />
        </div>
      )}

      {actionType === 'ai_call' && (
        <>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">AI agent</label>
            <select value={agentId} onChange={(e) => setAgentId(e.target.value)}
              className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
              <option value="">Select an agent...</option>
              {voiceAgents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Call from</label>
            <select value={numberId} onChange={(e) => setNumberId(e.target.value)}
              className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
              <option value="">Select a number...</option>
              {voiceNumbers.map((n) => <option key={n.id} value={n.id}>{n.label ? `${n.label} · ` : ''}{n.phone_e164}</option>)}
            </select>
          </div>
          <p className="text-xs text-gray-500">The contact is called once they reach this step (between 9 AM and 9 PM IST). Contacts without a phone number or who opted out of calls are skipped.</p>
        </>
      )}

      <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-700">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
        <button onClick={save} disabled={saving || !actionType || (actionType === 'ai_call' && (!agentId || !numberId))}
          className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function EmailConfig({ activity, onClose, onSaved }: Props) {
  const [templateId, setTemplateId] = useState<string>(activity.email_template_id || '');
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/templates', { params: { per_page: 100 } }).then((r) => {
      setTemplates((r.data.data || r.data).map((t: Record<string, unknown>) => ({ id: t.id, name: t.name })));
    }).catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/automations/activities/${activity.id}`, { email_template_id: templateId || null });
      onSaved();
      onClose();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email Template</label>
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}
          className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
          <option value="">Select template...</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>

      <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-700">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

const WA_FIELD_OPTIONS = [
  { value: 'first_name', label: 'First name' },
  { value: 'last_name', label: 'Last name' },
  { value: 'full_name', label: 'Full name' },
  { value: 'company_name', label: 'Company' },
  { value: 'email', label: 'Email' },
  { value: '=', label: 'Fixed text…' },
];

type WaMedia = { type: 'image' | 'document' | 'video'; url: string; filename?: string };

function WhatsAppConfig({ activity, onClose, onSaved }: Props) {
  const initial = (activity.action_config || {}) as {
    account_id?: string; template_id?: string | null; body?: string | null; media?: WaMedia | null;
    variable_mapping?: Record<string, string>; require_consent?: boolean; buttons?: string[];
  };
  const [name, setName] = useState(activity.name || 'Send WhatsApp');
  const [accountId, setAccountId] = useState(initial.account_id || '');
  const [templateId, setTemplateId] = useState(initial.template_id || '');
  const [body, setBody] = useState(initial.body || '');
  const [media, setMedia] = useState<WaMedia | null>(initial.media || null);
  const [mapping, setMapping] = useState<Record<string, string>>(initial.variable_mapping || {});
  const [requireConsent, setRequireConsent] = useState(initial.require_consent !== false);
  const [buttons, setButtons] = useState<string[]>(initial.buttons || []);
  const [accounts, setAccounts] = useState<WaAccount[] | null>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listWaAccounts().then((a) => {
      setAccounts(a);
      if (!initial.account_id && a.length) setAccountId((a.find((x) => x.status === 'connected') || a[0]).id);
    }).catch((err) => setLoadError(apiError(err, 'WhatsApp is not available on your plan')));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (accountId) listWaTemplates(accountId).then(setTemplates).catch(() => setTemplates([]));
  }, [accountId]);

  const account = accounts?.find((a) => a.id === accountId);
  const isMeta = account?.provider === 'meta_cloud';
  const usable = templates.filter((t) => t.status === 'APPROVED' && (isMeta ? t.source === 'meta' : t.source === 'local'));
  const template = templates.find((t) => t.id === templateId);
  const metaVars = template?.source === 'meta'
    ? [...new Set([...template.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1]))].sort((a, b) => Number(a) - Number(b))
    : [];

  const save = async () => {
    setSaving(true); setError('');
    try {
      await api.patch(`/automations/activities/${activity.id}`, {
        name: name.trim() || 'Send WhatsApp',
        action_config: {
          account_id: accountId,
          template_id: templateId || null,
          body: templateId ? null : body,
          media: media?.url ? media : null,
          variable_mapping: templateId ? mapping : {},
          require_consent: requireConsent,
          // Meta templates carry their own quick replies; QR messages get these as numbered options
          buttons: isMeta ? [] : buttons.map((b) => b.trim()).filter(Boolean),
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err, 'Could not save this step'));
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200';

  if (loadError) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-amber-700 bg-amber-50 rounded-lg p-3">{loadError}. Upgrade your plan to use WhatsApp steps.</p>
        <div className="flex justify-end"><button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Close</button></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Step name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Send from</label>
        {accounts && accounts.length === 0 ? (
          <p className="text-sm text-gray-500">Connect a WhatsApp number first (WhatsApp → Numbers).</p>
        ) : (
          <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setTemplateId(''); setMapping({}); }} className={inputCls}>
            <option value="">Select a number...</option>
            {(accounts || []).map((a) => (
              <option key={a.id} value={a.id}>{a.name} ({a.provider === 'meta_cloud' ? 'Meta' : 'QR'}){a.status !== 'connected' ? ` · ${a.status}` : ''}</option>
            ))}
          </select>
        )}
      </div>

      {(isMeta || usable.length > 0) && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {isMeta ? 'Approved template (required for Meta numbers)' : 'Saved message (optional)'}
          </label>
          <select value={templateId} onChange={(e) => { setTemplateId(e.target.value); setMapping({}); }} className={inputCls}>
            <option value="">{isMeta ? 'Pick a template...' : 'Write a message instead'}</option>
            {usable.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
          </select>
          {isMeta && usable.length === 0 && <p className="text-xs text-amber-600 mt-1">No approved templates for this number yet.</p>}
        </div>
      )}

      {metaVars.length > 0 && (
        <div className="space-y-2">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Template variables</span>
          {metaVars.map((n) => {
            const v = mapping[n] || '';
            const isFixed = v.startsWith('=');
            return (
              <div key={n} className="flex items-center gap-2">
                <span className="text-xs font-mono w-10 text-gray-500">{`{{${n}}}`}</span>
                <select value={isFixed ? '=' : v} onChange={(e) => setMapping({ ...mapping, [n]: e.target.value })} className={inputCls}>
                  <option value="">Choose a field</option>
                  {WA_FIELD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {isFixed && <input value={v.slice(1)} onChange={(e) => setMapping({ ...mapping, [n]: '=' + e.target.value })} placeholder="Text" className={inputCls} />}
              </div>
            );
          })}
        </div>
      )}

      {!isMeta && !templateId && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Message</label>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} className={inputCls}
            placeholder="Hi {{first_name|there}}, thanks for signing up! ..." />
          <p className="text-xs text-gray-500 mt-1">Personalise with {'{{first_name|there}}'}, {'{{company_name}}'} or {'{{custom.your_field}}'}.</p>
        </div>
      )}

      {!isMeta && accountId && (
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Reply buttons (optional)</label>
          <div className="space-y-2">
            {buttons.map((b, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-gray-500 w-4">{i + 1}.</span>
                <input value={b} maxLength={20} placeholder={['Yes, interested', 'Call me', 'Not now'][i]}
                  onChange={(e) => setButtons(buttons.map((x, j) => (j === i ? e.target.value : x)))} className={inputCls} />
                <button type="button" onClick={() => setButtons(buttons.filter((_, j) => j !== i))}
                  className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded" aria-label="Remove button">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {buttons.length < 3 && (
              <button type="button" onClick={() => setButtons([...buttons, ''])}
                className="flex items-center gap-1 text-sm text-green-700 hover:text-green-800">
                <Plus className="h-4 w-4" /> Add button
              </button>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            QR numbers can't show real buttons, so these are added as a numbered list ("Reply with a number: 1. Yes …").
            Customers can reply with the number or the words. Then add a Wait and a Condition on "Button picked in previous WhatsApp" to branch.
          </p>
        </div>
      )}

      {isMeta && template && (() => {
        const quick = templateQuickReplies(template);
        return (
          <div className="text-xs text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/40 rounded-lg p-2">
            {quick.length ? (<>
              <span className="font-medium">This template's buttons: </span>
              {quick.map((b) => <span key={b} className="inline-block mr-1 px-1.5 py-px rounded border border-green-300 text-green-700 bg-white dark:bg-gray-800">{b}</span>)}
              <span className="block mt-1">Branch on them with a Condition on "Button picked in previous WhatsApp".</span>
            </>) : 'This template has no quick-reply buttons. Add them in Meta (WhatsApp Manager → Message templates) to branch on what people tap.'}
          </div>
        );
      })()}

      <div className="grid grid-cols-3 gap-2 items-start">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Attachment</label>
          <select value={media?.type || ''} className={inputCls}
            onChange={(e) => setMedia(e.target.value ? { type: e.target.value as WaMedia['type'], url: media?.url || '' } : null)}>
            <option value="">None</option>
            <option value="image">Image</option>
            <option value="document">PDF / document</option>
            <option value="video">Video</option>
          </select>
        </div>
        {media && (
          <div className="col-span-2">
            <MediaUrlInput label={isMeta ? 'Header file' : 'File'} value={media.url} kinds={[media.type]} compact
              fileName={media.type === 'document' ? media.filename : undefined}
              onChange={(url, asset) => setMedia({ ...media, url, filename: asset?.kind === 'document' ? asset.name : (url ? media.filename : undefined) })} />
          </div>
        )}
      </div>

      <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
        <input type="checkbox" className="mt-0.5" checked={requireConsent} onChange={(e) => setRequireConsent(e.target.checked)} />
        <span>
          Only message contacts with WhatsApp consent (recommended)
          <span className="block text-xs text-gray-500">Contacts without consent, without a mobile number, or who replied STOP are skipped and continue to the next step.</span>
        </span>
      </label>
      {!requireConsent && (
        <p className="text-xs text-red-700 bg-red-50 rounded-lg p-2">Messaging people who never agreed gets WhatsApp numbers reported and banned.</p>
      )}
      {account && account.provider !== 'meta_cloud' && (
        <p className="text-xs text-gray-500">QR numbers send at a safe pace (8–20 s apart, within the number's daily limit), so messages may arrive a little after the step runs.</p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-700">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
        <button onClick={save} disabled={saving || !accountId || (isMeta ? !templateId : !templateId && !body.trim() && !media?.url)
          || buttons.some((b) => b.trim().length > 20)}
          className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function WaitConfig({ activity, onClose, onSaved }: Props) {
  const [intervalNumber, setIntervalNumber] = useState(activity.interval_number || 1);
  const [intervalUnit, setIntervalUnit] = useState(activity.interval_unit || 'hours');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/automations/activities/${activity.id}`, {
        interval_number: intervalNumber,
        interval_unit: intervalUnit,
      });
      onSaved();
      onClose();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Duration</label>
          <input type="number" min={1} value={intervalNumber} onChange={(e) => setIntervalNumber(Number(e.target.value))}
            className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" />
        </div>
        <div className="flex-1">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Unit</label>
          <select value={intervalUnit} onChange={(e) => setIntervalUnit(e.target.value)}
            className="w-full text-sm border rounded-lg px-3 py-2 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200">
            {INTERVAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-700">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function parseFilter(raw: unknown): { match: 'all' | 'any'; rules: FilterRule[] } {
  if (!raw) return { match: 'all', rules: [] };
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (obj && typeof obj === 'object' && 'match' in obj && 'rules' in obj) {
    return obj as { match: 'all' | 'any'; rules: FilterRule[] };
  }
  // Legacy array format
  if (Array.isArray(obj) && obj.length > 0) {
    return { match: 'all', rules: obj as FilterRule[] };
  }
  return { match: 'all', rules: [] };
}
