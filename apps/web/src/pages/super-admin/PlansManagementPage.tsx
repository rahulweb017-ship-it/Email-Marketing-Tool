import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { listPlans, createPlan, updatePlan, deletePlan } from '../../api/super-admin';
import { useToastStore } from '../../stores/toast.store';

const FEATURE_FLAGS: { key: string; label: string }[] = [
  { key: 'email', label: 'Email marketing' },
  { key: 'automations', label: 'Automations' },
  { key: 'social', label: 'Social media' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'whatsapp_ai', label: 'WhatsApp AI replies' },
  { key: 'voice', label: 'AI calling' },
  { key: 'voice_ai', label: 'AI call agents' },
  { key: 'api_keys', label: 'API keys' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'whatsapp_api', label: 'WhatsApp sending API' },
  { key: 'ab_testing', label: 'A/B testing' },
];

/** email / automations / social count as included when the flag is missing (older plans) */
const DEFAULT_ON = new Set(['email', 'automations', 'social']);
const flagOn = (features: Record<string, boolean>, key: string) =>
  DEFAULT_ON.has(key) ? features[key] !== false : !!features[key];

interface Plan {
  id: string;
  name: string;
  display_name: string;
  kind?: 'bundle' | 'module' | 'legacy';
  module_key?: string | null;
  is_public?: boolean;
  is_active?: boolean;
  tagline?: string | null;
  highlights?: string[];
  max_contacts: number;
  max_emails_per_month: number;
  max_campaigns: number | null;
  max_automations: number | null;
  max_sending_configs: number;
  max_users: number;
  max_lists: number;
  max_whatsapp_messages_per_month?: number;
  max_whatsapp_accounts?: number;
  max_ai_credits_per_month?: number;
  max_call_minutes_per_month?: number;
  max_concurrent_calls?: number;
  max_voice_numbers?: number;
  price_monthly: number | string;
  price_yearly: number | string;
  features: Record<string, boolean>;
  is_default: boolean;
  sort_order: number;
  org_count: number;
}

const emptyForm = {
  name: '',
  display_name: '',
  kind: 'bundle' as 'bundle' | 'module' | 'legacy',
  module_key: '' as string,
  is_public: false,
  tagline: '',
  highlights: '',
  max_contacts: 500,
  max_emails_per_month: 1000,
  max_campaigns: null as number | null,
  max_automations: null as number | null,
  max_sending_configs: 1,
  max_users: 1,
  max_lists: 5,
  max_whatsapp_messages_per_month: 0,
  max_whatsapp_accounts: 0,
  max_ai_credits_per_month: 0,
  max_call_minutes_per_month: 0,
  max_concurrent_calls: 0,
  max_voice_numbers: 0,
  features: {} as Record<string, boolean>,
  price_monthly: 0,
  price_yearly: 0,
  is_default: false,
  sort_order: 0,
};

const inr = (v: number | string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(parseFloat(String(v)) || 0);
const num = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-IN');

const KIND_LABEL: Record<string, string> = { bundle: 'Bundle', module: 'Module', legacy: 'Legacy' };

export default function PlansManagementPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const addToast = useToastStore((s) => s.addToast);

  const fetchPlans = () => {
    listPlans()
      .then(({ data }) => setPlans(data.data))
      .catch(() => addToast('Failed to load plans', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchPlans(); }, []);

  const handleEdit = (plan: Plan) => {
    const features = plan.features && typeof plan.features === 'object' ? plan.features : {};
    setForm({
      name: plan.name,
      display_name: plan.display_name,
      kind: plan.kind || 'bundle',
      module_key: plan.module_key || '',
      is_public: !!plan.is_public,
      tagline: plan.tagline || '',
      highlights: (plan.highlights || []).join('\n'),
      max_contacts: Number(plan.max_contacts) || 0,
      max_emails_per_month: Number(plan.max_emails_per_month) || 0,
      max_campaigns: plan.max_campaigns != null ? Number(plan.max_campaigns) : null,
      max_automations: plan.max_automations != null ? Number(plan.max_automations) : null,
      max_sending_configs: Number(plan.max_sending_configs) || 0,
      max_users: Number(plan.max_users) || 1,
      max_lists: Number(plan.max_lists) || 0,
      max_whatsapp_messages_per_month: Number(plan.max_whatsapp_messages_per_month) || 0,
      max_whatsapp_accounts: Number(plan.max_whatsapp_accounts) || 0,
      max_ai_credits_per_month: Number(plan.max_ai_credits_per_month) || 0,
      max_call_minutes_per_month: Number(plan.max_call_minutes_per_month) || 0,
      max_concurrent_calls: Number(plan.max_concurrent_calls) || 0,
      max_voice_numbers: Number(plan.max_voice_numbers) || 0,
      // Show every flag explicitly so saving writes what the checkboxes say
      features: Object.fromEntries(FEATURE_FLAGS.map((f) => [f.key, flagOn(features, f.key)])),
      price_monthly: parseFloat(String(plan.price_monthly)) || 0,
      price_yearly: parseFloat(String(plan.price_yearly)) || 0,
      is_default: plan.is_default,
      sort_order: Number(plan.sort_order) || 0,
    });
    setEditingId(plan.id);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      module_key: form.kind === 'module' && form.module_key ? form.module_key : null,
      tagline: form.tagline.trim() || null,
      highlights: form.highlights.split('\n').map((h) => h.trim()).filter(Boolean).slice(0, 12),
      max_users: Math.max(1, Number(form.max_users) || 1),
      price_monthly: parseFloat(String(form.price_monthly)) || 0,
      price_yearly: parseFloat(String(form.price_yearly)) || 0,
    };
    try {
      if (editingId) {
        await updatePlan(editingId, payload);
        addToast('Plan updated', 'success');
      } else {
        await createPlan(payload);
        addToast('Plan created', 'success');
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      fetchPlans();
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Failed to save plan', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this plan?')) return;
    try {
      await deletePlan(id);
      addToast('Plan deleted', 'success');
      fetchPlans();
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Failed to delete plan', 'error');
    }
  };

  const set = <K extends keyof typeof emptyForm>(k: K) => (v: (typeof emptyForm)[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Plans</h1>
        <button
          onClick={() => { setForm({ ...emptyForm, features: Object.fromEntries(FEATURE_FLAGS.map((f) => [f.key, DEFAULT_ON.has(f.key)])) }); setEditingId(null); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium"
        >
          <Plus className="h-4 w-4" /> New Plan
        </button>
      </div>
      <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
        Bundles and modules marked public appear on the pricing page and at sign-up. An organization with several plans (Build your own) gets the highest limit of each and every feature any of them has.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {loading ? (
          <div className="text-gray-500 col-span-4">Loading...</div>
        ) : plans.map((plan) => {
          const f = plan.features || {};
          return (
            <div key={plan.id} className={`bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 ${plan.is_active === false ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">{plan.display_name}</h3>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className="text-xs text-gray-600 bg-gray-100 dark:bg-gray-700 dark:text-gray-300 px-1.5 py-0.5 rounded">{KIND_LABEL[plan.kind || 'bundle']}{plan.module_key ? `: ${plan.module_key}` : ''}</span>
                    {plan.is_public && <span className="text-xs text-green-700 bg-green-50 px-1.5 py-0.5 rounded">Public</span>}
                    {plan.is_default && <span className="text-xs text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">Default</span>}
                    {plan.is_active === false && <span className="text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">Inactive</span>}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => handleEdit(plan)} className="p-1.5 text-gray-400 hover:text-gray-600"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => handleDelete(plan.id)} className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                {inr(plan.price_monthly)}<span className="text-sm font-normal text-gray-400">/mo</span>
              </div>
              <div className="text-xs text-gray-500 mb-3">{inr(plan.price_yearly)}/yr</div>
              <div className="space-y-1.5 text-sm text-gray-600 dark:text-gray-300">
                <div>{num(plan.max_contacts)} contacts · {num(plan.max_users)} users</div>
                <div>{flagOn(f, 'email') ? `${num(plan.max_emails_per_month)} emails/month` : 'No email'}</div>
                <div>{f.whatsapp ? `WhatsApp: ${num(plan.max_whatsapp_accounts)} numbers, ${num(plan.max_whatsapp_messages_per_month)} msgs/month${f.whatsapp_ai ? ' + AI' : ''}` : 'No WhatsApp'}</div>
                <div>{f.voice ? `Calling: ${num(plan.max_call_minutes_per_month)} min/month, ${num(plan.max_concurrent_calls)} at once` : 'No AI calling'}</div>
                <div>{flagOn(f, 'social') ? 'Social media' : 'No social media'} · {flagOn(f, 'automations') ? 'Automations' : 'No automations'}</div>
                <div>AI: {num(plan.max_ai_credits_per_month)} credits/month</div>
              </div>
              <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-400">
                {plan.org_count} organization{plan.org_count !== 1 ? 's' : ''}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-2xl shadow-xl max-h-[90vh] overflow-auto">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              {editingId ? 'Edit Plan' : 'Create Plan'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Name (slug)" value={form.name} onChange={set('name')} required />
                <FormField label="Display Name" value={form.display_name} onChange={set('display_name')} required />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Kind</label>
                  <select value={form.kind} onChange={(e) => set('kind')(e.target.value as typeof form.kind)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white">
                    <option value="bundle">Bundle</option>
                    <option value="module">Module (Build your own)</option>
                    <option value="legacy">Legacy (hidden)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Module</label>
                  <select value={form.module_key} disabled={form.kind !== 'module'} onChange={(e) => set('module_key')(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-50">
                    <option value="">—</option>
                    <option value="email">Email</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="social">Social media</option>
                    <option value="voice">AI calling</option>
                  </select>
                </div>
                <NumberField label="Sort Order" value={form.sort_order} onChange={set('sort_order')} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FloatField label="Price Monthly (₹)" value={form.price_monthly} onChange={set('price_monthly')} />
                <FloatField label="Price Yearly (₹)" value={form.price_yearly} onChange={set('price_yearly')} />
              </div>
              <FormField label="Tagline (pricing page)" value={form.tagline} onChange={set('tagline')} />
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Highlights (one per line, up to 12)</label>
                <textarea rows={4} value={form.highlights} onChange={(e) => set('highlights')(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white" />
              </div>

              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Limits</div>
              <div className="grid grid-cols-3 gap-3">
                <NumberField label="Contacts" value={form.max_contacts} onChange={set('max_contacts')} />
                <NumberField label="Emails/Month" value={form.max_emails_per_month} onChange={set('max_emails_per_month')} />
                <NumberField label="Users" value={form.max_users} onChange={set('max_users')} />
                <NumberField label="Lists" value={form.max_lists} onChange={set('max_lists')} />
                <NumberField label="Sending Configs" value={form.max_sending_configs} onChange={set('max_sending_configs')} />
                <NumberField label="AI Credits/Month" value={form.max_ai_credits_per_month} onChange={set('max_ai_credits_per_month')} />
                <NullableNumberField label="Campaigns" value={form.max_campaigns} onChange={set('max_campaigns')} />
                <NullableNumberField label="Automations" value={form.max_automations} onChange={set('max_automations')} />
                <NumberField label="WhatsApp Numbers" value={form.max_whatsapp_accounts} onChange={set('max_whatsapp_accounts')} />
                <NumberField label="WhatsApp Msgs/Month" value={form.max_whatsapp_messages_per_month} onChange={set('max_whatsapp_messages_per_month')} />
                <NumberField label="Call Minutes/Month" value={form.max_call_minutes_per_month} onChange={set('max_call_minutes_per_month')} />
                <NumberField label="Calls at Once" value={form.max_concurrent_calls} onChange={set('max_concurrent_calls')} />
                <NumberField label="Phone Numbers (calling)" value={form.max_voice_numbers} onChange={set('max_voice_numbers')} />
              </div>

              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Included</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm text-gray-700 dark:text-gray-300">
                {FEATURE_FLAGS.map((f) => (
                  <label key={f.key} className="flex items-center gap-2">
                    <input type="checkbox" checked={flagOn(form.features, f.key)}
                      onChange={(e) => set('features')({ ...form.features, [f.key]: e.target.checked })} />
                    {f.label}
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap gap-6 text-sm text-gray-700 dark:text-gray-300">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.is_public} onChange={(e) => set('is_public')(e.target.checked)} className="rounded" />
                  On sale (pricing page and sign-up)
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.is_default} onChange={(e) => set('is_default')(e.target.checked)} className="rounded" />
                  Default plan
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-3">
                <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg">
                  {editingId ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function FormField({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</label>
      <input
        type="text"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      />
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value) || 0)}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      />
    </div>
  );
}

function FloatField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        step="0.01"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      />
    </div>
  );
}

function NullableNumberField({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  const isUnlimited = value === null;
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</label>
      <div className="flex gap-2 items-center">
        <input
          type="number"
          min={0}
          value={isUnlimited ? '' : value}
          disabled={isUnlimited}
          placeholder="Unlimited"
          onChange={(e) => onChange(e.target.value === '' ? null : parseInt(e.target.value) || 0)}
          className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-50"
        />
        <label className="flex items-center gap-1 text-xs text-gray-500 whitespace-nowrap">
          <input type="checkbox" checked={isUnlimited} onChange={(e) => onChange(e.target.checked ? null : 0)} className="rounded" />
          <span className="hidden sm:inline">Unlimited</span>
        </label>
      </div>
    </div>
  );
}
