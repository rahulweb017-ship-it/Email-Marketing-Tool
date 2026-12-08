import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  ShoppingBag, Plus, Copy, Pencil, Trash2, Send, ListChecks, Settings2, AlertTriangle, CheckCircle2, XCircle, ShoppingCart, IndianRupee, MessageSquare, X,
} from 'lucide-react';
import WhatsAppTabs from '../../components/whatsapp/WhatsAppTabs';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import {
  DEFAULT_STORE_SETTINGS, STORE_VARIABLES, apiError, createWaStore, deleteWaStore, formatPhone, getWaStoreActivity, listWaAccounts,
  listWaStores, listWaTemplates, templateQuickReplies, testWaStore, updateWaStore,
  type StoreCartStep, type StorePlatform, type StoreSettings, type StoreTemplateChoice, type WaAccount, type WaStore, type WaStoreBody,
  type WaStoreCart, type WaStoreOrder, type WaTemplate,
} from '../../api/whatsapp';

const num = (v: number) => v.toLocaleString('en-IN');
const money = (v: number | null, currency?: string | null) => {
  if (v === null || v === undefined) return '';
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(v); } catch { return `${currency || ''} ${v}`; }
};
const inputCls = 'w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100';
const labelCls = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';
const hintCls = 'text-xs text-gray-500 dark:text-gray-400 mt-1';
const PLATFORM_LABEL: Record<StorePlatform, string> = { shopify: 'Shopify', woocommerce: 'WooCommerce' };

const SAMPLE: Record<string, string> = {
  first_name: 'Asha', last_name: 'Rao', order_number: '#1042', order_total: '₹1,299', items: '2 × Cotton kurta',
  store_name: 'Your store', checkout_url: 'https://yourstore.com/checkout/…',
};

/** Same rules as the server: {{key}} or {{key|fallback}}. */
function renderSample(text: string, storeName: string): string {
  const vars: Record<string, string> = { ...SAMPLE, store_name: storeName || SAMPLE.store_name };
  return text.replace(/\{\{\s*([\w.]+)(?:\s*\|\s*([^}]*))?\s*\}\}/g, (_m, key: string, fallback?: string) => vars[key] || (fallback ?? '').trim());
}

function useCopy() {
  const addToast = useToastStore((s) => s.addToast);
  return (text: string, what: string) => navigator.clipboard.writeText(text)
    .then(() => addToast(`${what} copied`, 'success'))
    .catch(() => addToast('Could not copy. Select the text and copy it instead.', 'error'));
}

export default function WhatsAppStoresPage() {
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [stores, setStores] = useState<WaStore[]>([]);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [formFor, setFormFor] = useState<{ store: WaStore | null } | null>(null);
  const [setupFor, setSetupFor] = useState<WaStore | null>(null);
  const [testFor, setTestFor] = useState<WaStore | null>(null);
  const [activityFor, setActivityFor] = useState<WaStore | null>(null);
  const [deleting, setDeleting] = useState<WaStore | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([listWaStores(), listWaAccounts()]);
      setStores(s); setAccounts(a);
    } catch (err) { addToast(apiError(err, 'Failed to load stores'), 'error'); } finally { setLoading(false); }
  }, [addToast]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (s: WaStore) => {
    try { await updateWaStore(s.id, { is_active: !s.is_active }); load(); } catch (err) { addToast(apiError(err, 'Update failed'), 'error'); }
  };
  const remove = async () => {
    if (!deleting) return;
    try { await deleteWaStore(deleting.id); setDeleting(null); load(); addToast('Store disconnected', 'success'); }
    catch (err) { addToast(apiError(err, 'Delete failed'), 'error'); }
  };

  const actions = (
    <button onClick={() => setFormFor({ store: null })} disabled={!accounts.length}
      className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm disabled:opacity-50">
      <Plus className="h-4 w-4" /> Connect a store
    </button>
  );

  return (
    <div>
      <WhatsAppTabs title="WhatsApp" subtitle="Confirm cash-on-delivery orders and bring back abandoned carts from your Shopify or WooCommerce store" actions={actions} />

      {loading ? <TableSkeleton /> : !accounts.length ? (
        <EmptyState icon={ShoppingBag} title="Connect a WhatsApp number first"
          description="Order confirmations and cart reminders are sent from one of your numbers."
          action={{ label: 'Connect a number', onClick: () => navigate('/whatsapp/accounts') }} />
      ) : !stores.length ? (
        <EmptyState icon={ShoppingBag} title="No store connected yet"
          description="Connect Shopify or WooCommerce. Every COD order gets a WhatsApp message asking the buyer to confirm, and shoppers who don't finish paying get a reminder with their checkout link."
          action={{ label: 'Connect a store', onClick: () => setFormFor({ store: null }) }} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {stores.map((s) => (
            <StoreCard key={s.id} store={s} onToggle={() => toggle(s)} onEdit={() => setFormFor({ store: s })} onSetup={() => setSetupFor(s)}
              onTest={() => setTestFor(s)} onActivity={() => setActivityFor(s)} onDelete={() => setDeleting(s)} />
          ))}
        </div>
      )}

      {formFor && (
        <StoreFormModal store={formFor.store} accounts={accounts} onClose={() => setFormFor(null)}
          onSaved={(saved, created) => { setFormFor(null); load(); if (created) setSetupFor(saved); }} />
      )}
      <SetupModal store={setupFor} onClose={() => setSetupFor(null)} />
      {testFor && <TestModal store={testFor} onClose={() => setTestFor(null)} />}
      {activityFor && <ActivityModal store={activityFor} onClose={() => setActivityFor(null)} />}
      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} variant="danger"
        title="Disconnect this store?" confirmLabel="Disconnect"
        message="Webhooks from the store will be refused and no more confirmations or reminders go out. Its order and cart history here is deleted. Contacts it created are kept. Remove the webhooks in your store admin too." />
    </div>
  );
}

// ─── Card ───

function StoreCard({ store: s, onToggle, onEdit, onSetup, onTest, onActivity, onDelete }: {
  store: WaStore; onToggle: () => void; onEdit: () => void; onSetup: () => void; onTest: () => void; onActivity: () => void; onDelete: () => void;
}) {
  const answered = s.stat_cod_confirmed + s.stat_cod_cancelled;
  const confirmRate = s.stat_cod_sent ? Math.round((s.stat_cod_confirmed / s.stat_cod_sent) * 100) : null;
  const recoverRate = s.stat_cart_reminded ? Math.round((s.stat_cart_recovered / s.stat_cart_reminded) * 100) : null;
  const meta = s.account_provider === 'meta_cloud';
  const missingTemplate = meta && ((s.settings.cod.enabled && !s.settings.cod.template_id)
    || (s.settings.cart.enabled && s.settings.cart.steps.some((st) => !st.template_id)));

  return (
    <div className={clsx('bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4', !s.is_active && 'opacity-70')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{s.name}</h3>
            <span className={clsx('text-[11px] px-1.5 py-0.5 rounded font-medium',
              s.platform === 'shopify' ? 'bg-lime-100 text-lime-800 dark:bg-lime-900/40 dark:text-lime-300' : 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300')}>
              {PLATFORM_LABEL[s.platform]}
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {s.shop_url} · {s.account_name ? `${s.account_name}${s.account_phone ? ` (${formatPhone(s.account_phone)})` : ''}` : 'no number chosen'}
            {s.account_status && s.account_status !== 'connected' && <span className="text-amber-600"> · number {s.account_status.replace('_', ' ')}</span>}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 cursor-pointer shrink-0">
          <input type="checkbox" checked={s.is_active} onChange={onToggle} /> {s.is_active ? 'Active' : 'Off'}
        </label>
      </div>

      {s.last_error ? (
        <div className="mt-3 flex gap-2 text-xs rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 p-2">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{s.last_error}</span>
        </div>
      ) : !s.last_event_at ? (
        <div className="mt-3 flex gap-2 text-xs rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 p-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Nothing received from the store yet. <button onClick={onSetup} className="underline font-medium">Finish the setup</button> in your {PLATFORM_LABEL[s.platform]} admin.</span>
        </div>
      ) : (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Last update from the store {new Date(s.last_event_at).toLocaleString('en-IN')}</p>
      )}
      {missingTemplate && (
        <div className="mt-2 flex gap-2 text-xs rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 p-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>This is a Meta number: pick an approved template for each message under <button onClick={onEdit} className="underline font-medium">Edit</button>, or they can't be sent.</span>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 p-3">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">COD confirmation {!s.settings.cod.enabled && '(off)'}</div>
          <div className="text-sm text-gray-700 dark:text-gray-300 space-y-0.5">
            <div className="flex justify-between"><span>Asked</span><b>{num(s.stat_cod_sent)}</b></div>
            <div className="flex justify-between"><span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-green-600" />Confirmed</span><b>{num(s.stat_cod_confirmed)}</b></div>
            <div className="flex justify-between"><span className="flex items-center gap-1"><XCircle className="h-3.5 w-3.5 text-red-500" />Cancelled</span><b>{num(s.stat_cod_cancelled)}</b></div>
          </div>
          {confirmRate !== null && <div className="text-[11px] text-gray-500 mt-1">{confirmRate}% confirmed · {num(s.stat_cod_sent - answered)} not answered</div>}
        </div>
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 p-3">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Abandoned carts {!s.settings.cart.enabled && '(off)'}</div>
          <div className="text-sm text-gray-700 dark:text-gray-300 space-y-0.5">
            <div className="flex justify-between"><span className="flex items-center gap-1"><ShoppingCart className="h-3.5 w-3.5 text-gray-400" />Reminded</span><b>{num(s.stat_cart_reminded)}</b></div>
            <div className="flex justify-between"><span>Recovered</span><b>{num(s.stat_cart_recovered)}</b></div>
            <div className="flex justify-between"><span className="flex items-center gap-1"><IndianRupee className="h-3.5 w-3.5 text-green-600" />Sales</span><b>{money(s.stat_recovered_value)}</b></div>
          </div>
          {recoverRate !== null && <div className="text-[11px] text-gray-500 mt-1">{recoverRate}% of reminded carts bought</div>}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 flex flex-wrap gap-2">
        <ActionButton icon={Settings2} label="Setup steps" onClick={onSetup} />
        <ActionButton icon={Send} label="Send a test" onClick={onTest} />
        <ActionButton icon={ListChecks} label="Orders & carts" onClick={onActivity} />
        <ActionButton icon={Pencil} label="Edit" onClick={onEdit} />
        <button onClick={onDelete} className="ml-auto p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-red-500" title="Disconnect" aria-label="Disconnect">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function ActionButton({ icon: Icon, label, onClick }: { icon: typeof ShoppingBag; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
}

// ─── Create / edit ───

function StoreFormModal({ store, accounts, onClose, onSaved }: {
  store: WaStore | null; accounts: WaAccount[]; onClose: () => void; onSaved: (store: WaStore, created: boolean) => void;
}) {
  const [platform, setPlatform] = useState<StorePlatform>(store?.platform || 'shopify');
  const [name, setName] = useState(store?.name || '');
  const [shopUrl, setShopUrl] = useState(store?.shop_url || '');
  const [accountId, setAccountId] = useState<string | null>(store?.account_id ?? (accounts.find((a) => a.status === 'connected') || accounts[0])?.id ?? null);
  const [secret, setSecret] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [removeApi, setRemoveApi] = useState(false);
  const [settings, setSettings] = useState<StoreSettings>(() => structuredClone(store?.settings || DEFAULT_STORE_SETTINGS));
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const account = accounts.find((a) => a.id === accountId) || null;
  const isMeta = account?.provider === 'meta_cloud';
  useEffect(() => {
    if (!isMeta || !accountId) { setTemplates([]); return; }
    listWaTemplates(accountId).then((t) => setTemplates(t.filter((x) => x.source === 'meta' && x.status === 'APPROVED'))).catch(() => setTemplates([]));
  }, [isMeta, accountId]);

  const setCod = <K extends keyof StoreSettings['cod']>(key: K, value: StoreSettings['cod'][K]) =>
    setSettings((s) => ({ ...s, cod: { ...s.cod, [key]: value } }));
  const setCart = <K extends keyof StoreSettings['cart']>(key: K, value: StoreSettings['cart'][K]) =>
    setSettings((s) => ({ ...s, cart: { ...s.cart, [key]: value } }));
  const setStep = (i: number, patch: Partial<StoreCartStep>) =>
    setCart('steps', settings.cart.steps.map((st, j) => (j === i ? { ...st, ...patch } : st)));

  const save = async () => {
    setSaving(true); setError('');
    try {
      const body: WaStoreBody = { name: name.trim(), shop_url: shopUrl.trim(), account_id: accountId, settings, is_active: store?.is_active ?? true };
      if (platform === 'shopify' && secret.trim()) body.webhook_secret = secret.trim();
      if (removeApi) body.api_key = '';
      else if (apiKey.trim()) { body.api_key = apiKey.trim(); if (platform === 'woocommerce') body.api_secret = apiSecret.trim(); }
      const saved = store ? await updateWaStore(store.id, body) : await createWaStore({ ...body, platform });
      onSaved(saved, !store);
    } catch (err) { setError(apiError(err, 'Could not save the store')); } finally { setSaving(false); }
  };

  const footer = (
    <div className="flex justify-end gap-2">
      <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
      <button onClick={save} disabled={saving || !name.trim() || !shopUrl.trim() || !accountId}
        className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
        {saving ? 'Saving…' : store ? 'Save' : 'Connect store'}
      </button>
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} title={store ? `Edit ${store.name}` : 'Connect a store'} size="xl" footer={footer}>
      <div className="space-y-5">
        {!store && (
          <div className="grid grid-cols-2 gap-2">
            {(['shopify', 'woocommerce'] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPlatform(p)}
                className={clsx('rounded-lg border p-3 text-left', platform === p ? 'border-green-600 bg-green-50 dark:bg-green-900/20' : 'border-gray-200 dark:border-gray-600')}>
                <div className="font-medium text-gray-900 dark:text-gray-100">{PLATFORM_LABEL[p]}</div>
                <div className="text-xs text-gray-500 dark:text-gray-400">{p === 'shopify' ? 'COD confirmation and abandoned checkouts' : 'COD confirmation and unpaid online orders'}</div>
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelCls} htmlFor="st-name">Store name</label>
            <input id="st-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Kavya Fashions" className={inputCls} />
            <p className={hintCls}>Shown to buyers as {'{{store_name}}'}.</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="st-url">{platform === 'shopify' ? 'Shopify address' : 'Website address'}</label>
            <input id="st-url" value={shopUrl} onChange={(e) => setShopUrl(e.target.value)} className={inputCls}
              placeholder={platform === 'shopify' ? 'yourstore.myshopify.com' : 'https://yourstore.com'} />
          </div>
          <div>
            <label className={labelCls} htmlFor="st-number">Send from</label>
            <select id="st-number" value={accountId || ''} onChange={(e) => setAccountId(e.target.value || null)} className={inputCls}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.phone_e164 ? ` · ${formatPhone(a.phone_e164)}` : ''}</option>)}
            </select>
          </div>
        </div>

        {platform === 'shopify' && (
          <div>
            <label className={labelCls} htmlFor="st-secret">Webhook signing secret {store?.has_webhook_secret && <span className="font-normal text-green-700">(saved; leave empty to keep)</span>}</label>
            <input id="st-secret" value={secret} onChange={(e) => setSecret(e.target.value)} className={inputCls} autoComplete="off"
              placeholder={store?.has_webhook_secret ? '••••••••' : 'Paste it from Shopify after adding the webhooks'} />
            <p className={hintCls}>Shopify shows it under Settings → Notifications → Webhooks: "Your webhooks will be signed with …". You can add it after connecting.</p>
          </div>
        )}

        <details className="rounded-lg border border-gray-200 dark:border-gray-700 p-3" open={!!store?.has_api_credentials}>
          <summary className="text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            Update orders in the store (optional) {store?.has_api_credentials && <span className="text-green-700 font-normal">· connected</span>}
          </summary>
          <p className={clsx(hintCls, 'mt-2')}>
            {platform === 'shopify'
              ? 'With an Admin API access token we tag each order "COD confirmed", "COD cancelled" or "COD no response", so you can filter orders before shipping. Create it under Settings → Apps and sales channels → Develop apps, with the write_orders permission.'
              : 'With a REST API key we add an order note with the buyer\'s answer. Create it under WooCommerce → Settings → Advanced → REST API with Read/Write permission.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
            <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} className={inputCls} autoComplete="off" disabled={removeApi}
              placeholder={store?.has_api_credentials ? 'Saved; leave empty to keep' : platform === 'shopify' ? 'shpat_…' : 'Consumer key (ck_…)'} aria-label="API key" />
            {platform === 'woocommerce' && (
              <input value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} className={inputCls} autoComplete="off" disabled={removeApi}
                placeholder="Consumer secret (cs_…)" aria-label="API secret" />
            )}
          </div>
          {store?.has_api_credentials && (
            <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mt-2">
              <input type="checkbox" checked={removeApi} onChange={(e) => setRemoveApi(e.target.checked)} /> Remove the saved key
            </label>
          )}
          <div className="mt-3 space-y-2">
            <Check label={platform === 'shopify' ? 'Tag orders with the answer' : 'Add an order note with the answer'} checked={settings.cod.update_store} onChange={(v) => setCod('update_store', v)} />
            <Check label="Cancel the order in the store when the buyer cancels" checked={settings.cod.cancel_in_store} onChange={(v) => setCod('cancel_in_store', v)}
              hint="Off: you cancel it yourself after checking. Refunds don't apply to unpaid COD orders." />
          </div>
        </details>

        {/* COD */}
        <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-3">
          <Check label={<span className="font-semibold">Ask COD buyers to confirm their order</span>} checked={settings.cod.enabled} onChange={(v) => setCod('enabled', v)}
            hint="Sent as soon as a cash-on-delivery order is placed. Confirming before shipping cuts fake orders and returns." />
          {settings.cod.enabled && (
            <>
              {isMeta ? (
                <TemplateChoice templates={templates} value={settings.cod} onChange={(v) => setSettings((s) => ({ ...s, cod: { ...s.cod, ...v } }))} needButtons
                  hint="Meta only lets you message a buyer first with an approved template. Its first quick-reply button confirms the order and the second cancels it." />
              ) : (
                <>
                  <MessageEditor id="cod-msg" label="Message" value={settings.cod.message} onChange={(v) => setCod('message', v)} storeName={name} />
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls} htmlFor="cod-yes">Confirm option</label>
                      <input id="cod-yes" value={settings.cod.confirm_label} maxLength={20} onChange={(e) => setCod('confirm_label', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cod-no">Cancel option</label>
                      <input id="cod-no" value={settings.cod.cancel_label} maxLength={20} onChange={(e) => setCod('cancel_label', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <p className={hintCls}>On a QR-linked number the options arrive as "1. {settings.cod.confirm_label}  2. {settings.cod.cancel_label}"; buyers reply with a number. Replies like "yes", "haan" or "cancel" also count.</p>
                </>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MessageEditor id="cod-ok" label="Reply when confirmed" value={settings.cod.confirmed_reply} onChange={(v) => setCod('confirmed_reply', v)} storeName={name} rows={2} optional />
                <MessageEditor id="cod-cancel" label="Reply when cancelled" value={settings.cod.cancelled_reply} onChange={(v) => setCod('cancelled_reply', v)} storeName={name} rows={2} optional />
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <label htmlFor="cod-remind">If there's no answer, ask again after</label>
                <select id="cod-remind" value={settings.cod.reminder_after_hours} onChange={(e) => setCod('reminder_after_hours', Number(e.target.value))}
                  className="text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 bg-white dark:bg-gray-700">
                  <option value={0}>never</option>
                  {[2, 4, 6, 12, 24].map((h) => <option key={h} value={h}>{h} hours</option>)}
                </select>
                <span className="text-xs text-gray-500">then mark "no answer" a day later</span>
              </div>
            </>
          )}
        </section>

        {/* Carts */}
        <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-3">
          <Check label={<span className="font-semibold">Remind shoppers who didn't finish paying</span>} checked={settings.cart.enabled} onChange={(v) => setCart('enabled', v)}
            hint={platform === 'shopify'
              ? 'Shopify checkouts where the buyer entered a phone number but didn\'t place the order. The message links back to their filled-in checkout.'
              : 'WooCommerce orders left on "Pending payment" (online payment not finished). The message links to the order\'s payment page. WooCommerce doesn\'t report carts abandoned before the checkout form.'} />
          {settings.cart.enabled && (
            <>
              {settings.cart.steps.map((step, i) => (
                <div key={i} className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3 space-y-2">
                  <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <MessageSquare className="h-4 w-4 text-gray-400" />
                    <span className="font-medium">Reminder {i + 1}</span>
                    <span>after</span>
                    <DelayInput value={step.delay_minutes} onChange={(m) => setStep(i, { delay_minutes: m })} />
                    {settings.cart.steps.length > 1 && (
                      <button onClick={() => setCart('steps', settings.cart.steps.filter((_, j) => j !== i))} className="ml-auto p-1 text-gray-400 hover:text-red-500" aria-label={`Remove reminder ${i + 1}`}>
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {isMeta
                    ? <TemplateChoice templates={templates} value={step} onChange={(v) => setStep(i, v)} hint="Meta only allows an approved (Marketing) template here. Map a variable to the checkout link." />
                    : <MessageEditor id={`cart-${i}`} label="Message" value={step.message} onChange={(v) => setStep(i, { message: v })} storeName={name} rows={3} />}
                </div>
              ))}
              {settings.cart.steps.length < 3 && (
                <button onClick={() => {
                  const last = settings.cart.steps[settings.cart.steps.length - 1];
                  setCart('steps', [...settings.cart.steps, { ...last, delay_minutes: Math.min(10_080, last.delay_minutes * 4 || 1440), template_id: last.template_id ?? null, variable_mapping: { ...last.variable_mapping } }]);
                }} className="flex items-center gap-1 text-sm text-green-700 dark:text-green-400 hover:underline">
                  <Plus className="h-4 w-4" /> Add another reminder
                </button>
              )}
              <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <label htmlFor="cart-min">Skip carts under</label>
                <input id="cart-min" type="number" min={0} value={settings.cart.min_total} onChange={(e) => setCart('min_total', Math.max(0, Number(e.target.value) || 0))}
                  className="w-28 text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 bg-white dark:bg-gray-700" />
              </div>
              <p className={hintCls}>
                Each reminder counts from the shopper's last change to the checkout. Buying stops the reminders. A shopper is reminded about one cart at a time,
                and reminders follow the number's daily limit and quiet hours. Anyone who replied STOP is skipped.
                {account?.provider === 'web_qr' && ' On a QR-linked number, messages to people who never chatted with you carry ban risk; keep to one or two reminders.'}
              </p>
            </>
          )}
        </section>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

function Check({ label, checked, onChange, hint }: { label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}</span>
    </label>
  );
}

function DelayInput({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const unit = value % 1440 === 0 ? 1440 : value % 60 === 0 ? 60 : 1;
  const amount = value / unit;
  const clamp = (m: number) => Math.max(15, Math.min(10_080, m));
  return (
    <span className="flex items-center gap-1">
      <input type="number" min={1} value={amount} onChange={(e) => onChange(clamp((Number(e.target.value) || 1) * unit))}
        className="w-16 text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 bg-white dark:bg-gray-700" aria-label="Delay" />
      <select value={unit} onChange={(e) => onChange(clamp(amount * Number(e.target.value)))}
        className="text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 bg-white dark:bg-gray-700" aria-label="Delay unit">
        <option value={1}>minutes</option>
        <option value={60}>hours</option>
        <option value={1440}>days</option>
      </select>
    </span>
  );
}

function MessageEditor({ id, label, value, onChange, storeName, rows = 5, optional }: {
  id: string; label: string; value: string; onChange: (v: string) => void; storeName: string; rows?: number; optional?: boolean;
}) {
  return (
    <div>
      <label className={labelCls} htmlFor={id}>{label}{optional && <span className="font-normal text-gray-400"> (empty = don't send)</span>}</label>
      <textarea id={id} rows={rows} value={value} maxLength={1000} onChange={(e) => onChange(e.target.value)} className={inputCls} />
      <div className="flex flex-wrap gap-1 mt-1">
        {STORE_VARIABLES.map((v) => (
          <button key={v.key} type="button" onClick={() => onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}{{${v.key}}}`)}
            className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200">
            + {v.label}
          </button>
        ))}
      </div>
      {value.trim() && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 whitespace-pre-wrap rounded bg-green-50 dark:bg-green-900/10 p-2">
          <span className="font-medium">Example: </span>{renderSample(value, storeName)}
        </p>
      )}
    </div>
  );
}

function TemplateChoice({ templates, value, onChange, hint, needButtons }: {
  templates: WaTemplate[]; value: StoreTemplateChoice; onChange: (v: StoreTemplateChoice) => void; hint: string; needButtons?: boolean;
}) {
  const template = templates.find((t) => t.id === value.template_id) || null;
  const slots = useMemo(() => template ? [...new Set([...template.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1]))].sort((a, b) => Number(a) - Number(b)) : [], [template]);
  const quick = templateQuickReplies(template);
  return (
    <div className="space-y-2">
      <div>
        <label className={labelCls}>Approved template</label>
        <select value={value.template_id || ''} onChange={(e) => onChange({ template_id: e.target.value || null, variable_mapping: {} })} className={inputCls} aria-label="Template">
          <option value="">Choose a template…</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
        </select>
        <p className={hintCls}>{hint} {!templates.length && 'No approved templates yet: create one under Templates and sync.'}</p>
      </div>
      {template && (
        <>
          <p className="text-xs whitespace-pre-wrap rounded bg-gray-50 dark:bg-gray-900/40 p-2 text-gray-700 dark:text-gray-300">{template.body}</p>
          {slots.map((n) => (
            <div key={n} className="flex items-center gap-2 text-sm">
              <span className="w-12 text-gray-500">{`{{${n}}}`}</span>
              <select value={value.variable_mapping[n] || ''} onChange={(e) => onChange({ ...value, variable_mapping: { ...value.variable_mapping, [n]: e.target.value } })}
                className="flex-1 text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 bg-white dark:bg-gray-700" aria-label={`Variable ${n}`}>
                <option value="">Choose…</option>
                {STORE_VARIABLES.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
              </select>
            </div>
          ))}
          {needButtons && (quick.length >= 2
            ? <p className={hintCls}>"{quick[0]}" confirms, "{quick[1]}" cancels.</p>
            : <p className="text-xs text-amber-700">This template has no two quick-reply buttons. Buyers can still answer "yes" or "cancel" in words.</p>)}
        </>
      )}
    </div>
  );
}

// ─── Setup steps ───

function SetupModal({ store, onClose }: { store: WaStore | null; onClose: () => void }) {
  const copy = useCopy();
  if (!store) return null;
  const urlRow = (
    <div className="flex items-start gap-2">
      <code className="flex-1 block text-xs p-2 rounded bg-gray-900 text-green-300 break-all">{store.webhook_url}</code>
      <button onClick={() => copy(store.webhook_url, 'URL')} className="flex items-center gap-1 px-2 py-1.5 text-xs bg-green-600 text-white rounded-lg shrink-0"><Copy className="h-3.5 w-3.5" /> Copy</button>
    </div>
  );
  return (
    <Modal isOpen onClose={onClose} title={`Connect ${store.name} (${PLATFORM_LABEL[store.platform]})`} size="lg">
      {store.platform === 'shopify' ? (
        <ol className="list-decimal pl-5 space-y-3 text-sm text-gray-700 dark:text-gray-300">
          <li>In Shopify admin, open <b>Settings → Notifications</b>, scroll down to <b>Webhooks</b> and click <b>Create webhook</b>.</li>
          <li>
            Create four webhooks with this URL, format <b>JSON</b> and the latest API version, one for each event:
            <b> Order creation</b>, <b>Order cancellation</b>, <b>Checkout creation</b> and <b>Checkout update</b>.
            <div className="mt-2">{urlRow}</div>
          </li>
          <li>Under the list Shopify shows <i>"Your webhooks will be signed with …"</i>. Copy that key and paste it into <b>Edit → Webhook signing secret</b> here. {store.has_webhook_secret ? <span className="text-green-700">(Saved.)</span> : <span className="text-amber-700">(Not added yet: until then every webhook is refused.)</span>}</li>
          <li>Make sure checkout asks for a phone number: <b>Settings → Checkout</b>, then set the shipping address phone number to <b>Required</b>.</li>
          <li>Optional: to tag orders with the buyer's answer, add an Admin API access token under <b>Edit → Update orders in the store</b>.</li>
          <li>Then place a test COD order, or use <b>Send a test</b> on the store card.</li>
        </ol>
      ) : (
        <ol className="list-decimal pl-5 space-y-3 text-sm text-gray-700 dark:text-gray-300">
          <li>In WordPress, open <b>WooCommerce → Settings → Advanced → Webhooks</b> and click <b>Add webhook</b>.</li>
          <li>
            Status <b>Active</b>, topic <b>Order created</b>, API version <b>WP REST API Integration v3</b>, and this delivery URL:
            <div className="mt-2">{urlRow}</div>
          </li>
          <li>
            Paste this into <b>Secret</b>:
            <div className="mt-2 flex items-start gap-2">
              <code className="flex-1 block text-xs p-2 rounded bg-gray-900 text-green-300 break-all">{store.webhook_secret}</code>
              <button onClick={() => copy(store.webhook_secret || '', 'Secret')} className="flex items-center gap-1 px-2 py-1.5 text-xs bg-green-600 text-white rounded-lg shrink-0"><Copy className="h-3.5 w-3.5" /> Copy</button>
            </div>
          </li>
          <li>Save, then add a second webhook the same way with topic <b>Order updated</b>. It tells us when an unpaid order gets paid, so reminders stop.</li>
          <li>Optional: to add an order note with the buyer's answer, add a REST API key under <b>Edit → Update orders in the store</b>.</li>
          <li>Then place a test COD order, or use <b>Send a test</b> on the store card.</li>
        </ol>
      )}
    </Modal>
  );
}

// ─── Test ───

function TestModal({ store, onClose }: { store: WaStore; onClose: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState<'cod' | 'cart'>('cod');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      await testWaStore(store.id, { phone, kind });
      addToast(kind === 'cod' ? 'Test order sent. Reply to it from that phone to see the confirmation.' : 'Test reminder queued', 'success');
      onClose();
    } catch (err) { addToast(apiError(err, 'Could not send the test'), 'error'); } finally { setSending(false); }
  };
  const footer = (
    <div className="flex justify-end gap-2">
      <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
      <button onClick={send} disabled={sending || phone.trim().length < 5} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
        {sending ? 'Sending…' : 'Send test'}
      </button>
    </div>
  );
  return (
    <Modal isOpen onClose={onClose} title="Send a test" size="sm" footer={footer}>
      <div className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="t-phone">To phone</label>
          <input id="t-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className={inputCls} />
        </div>
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="radio" checked={kind === 'cod'} onChange={() => setKind('cod')} /> COD confirmation (a sample order #TEST you can answer)</label>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="radio" checked={kind === 'cart'} onChange={() => setKind('cart')} /> First cart reminder</label>
        </div>
        <p className={hintCls}>Uses sample details (₹999, "Sample product"). Nothing is changed in your store. QR-linked numbers wait 8–20 seconds between messages.</p>
      </div>
    </Modal>
  );
}

// ─── Orders & carts ───

const COD_BADGE: Record<WaStoreOrder['cod_status'], [string, string]> = {
  pending: ['Waiting for answer', 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'],
  confirmed: ['Confirmed', 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'],
  cancelled: ['Cancelled', 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'],
  no_response: ['No answer', 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'],
  not_sent: ['Not sent', 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'],
};
const CART_BADGE: Record<WaStoreCart['status'], [string, string]> = {
  open: ['Reminder scheduled', 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'],
  reminded: ['Reminded', 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'],
  recovered: ['Recovered', 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'],
  purchased: ['Bought (before a reminder)', 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'],
  skipped: ['Skipped', 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'],
};

function ActivityModal({ store, onClose }: { store: WaStore; onClose: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [tab, setTab] = useState<'orders' | 'carts'>('orders');
  const [data, setData] = useState<{ orders: WaStoreOrder[]; carts: WaStoreCart[] } | null>(null);
  useEffect(() => {
    getWaStoreActivity(store.id).then(setData).catch((err) => addToast(apiError(err, 'Failed to load'), 'error'));
  }, [store.id, addToast]);
  const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <Modal isOpen onClose={onClose} title={`${store.name}: latest orders and carts`} size="xl">
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 mb-3">
        {(['orders', 'carts'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx('px-3 py-2 text-sm border-b-2 -mb-px',
            tab === t ? 'border-green-600 text-green-700 dark:text-green-400' : 'border-transparent text-gray-500')}>
            {t === 'orders' ? 'COD orders' : 'Carts'}
          </button>
        ))}
      </div>
      {!data ? <TableSkeleton /> : tab === 'orders' ? (
        !data.orders.length ? <p className="text-sm text-gray-500 py-6 text-center">No COD orders yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-200 dark:border-gray-700">
                <th className="py-2 pr-3">Order</th><th className="pr-3">Buyer</th><th className="pr-3">Amount</th><th className="pr-3">Status</th><th>Store update</th>
              </tr></thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className="border-b border-gray-100 dark:border-gray-700/60 align-top">
                    <td className="py-2 pr-3"><div className="font-medium">{o.order_number}{o.is_test && <span className="ml-1 text-[10px] text-gray-400">test</span>}</div><div className="text-xs text-gray-500">{when(o.created_at)}</div></td>
                    <td className="pr-3"><div>{o.customer_name || '—'}</div><div className="text-xs text-gray-500">{formatPhone(o.phone_e164)}</div></td>
                    <td className="pr-3">{money(o.total, o.currency)}</td>
                    <td className="pr-3">
                      <span className={clsx('text-[11px] px-1.5 py-0.5 rounded', COD_BADGE[o.cod_status][1])}>{COD_BADGE[o.cod_status][0]}</span>
                      {o.reminded_at && o.cod_status === 'pending' && <div className="text-[11px] text-gray-500 mt-0.5">asked twice</div>}
                      {o.note && <div className="text-[11px] text-gray-500 mt-0.5">{o.note}</div>}
                    </td>
                    <td className="text-xs">{o.sync_status === 'ok' ? <span className="text-green-700">Updated</span> : o.sync_status === 'failed' ? <span className="text-red-600" title={o.sync_error || ''}>Failed: {o.sync_error}</span> : <span className="text-gray-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        !data.carts.length ? <p className="text-sm text-gray-500 py-6 text-center">No abandoned carts yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-200 dark:border-gray-700">
                <th className="py-2 pr-3">Started</th><th className="pr-3">Shopper</th><th className="pr-3">Cart</th><th>Status</th>
              </tr></thead>
              <tbody>
                {data.carts.map((c) => (
                  <tr key={c.id} className="border-b border-gray-100 dark:border-gray-700/60 align-top">
                    <td className="py-2 pr-3 text-xs text-gray-500">{when(c.created_at)}</td>
                    <td className="pr-3"><div>{c.customer_name || '—'}</div><div className="text-xs text-gray-500">{formatPhone(c.phone_e164) || 'no phone'}</div></td>
                    <td className="pr-3"><div>{money(c.total, c.currency)}</div><div className="text-xs text-gray-500 max-w-xs truncate" title={c.items || ''}>{c.items}</div></td>
                    <td>
                      <span className={clsx('text-[11px] px-1.5 py-0.5 rounded', CART_BADGE[c.status][1])}>{CART_BADGE[c.status][0]}</span>
                      {c.reminders_sent > 0 && <div className="text-[11px] text-gray-500 mt-0.5">{c.reminders_sent} reminder{c.reminders_sent > 1 ? 's' : ''} sent</div>}
                      {c.next_reminder_at && <div className="text-[11px] text-gray-500">next {when(c.next_reminder_at)}</div>}
                      {c.skip_reason && <div className="text-[11px] text-gray-500">{c.skip_reason}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </Modal>
  );
}
