import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, IndianRupee, MessagesSquare, Plus, RefreshCw, Search, Settings, XCircle } from 'lucide-react';
import WhatsAppTabs from '../../components/whatsapp/WhatsAppTabs';
import RequestPaymentModal from '../../components/whatsapp/RequestPaymentModal';
import { PaymentStatusBadge } from '../../components/whatsapp/PaymentStatusBadge';
import Modal from '../../components/ui/Modal';
import EmptyState from '../../components/ui/EmptyState';
import Pagination from '../../components/ui/Pagination';
import { TextInput, TextArea } from '../../components/ui/FormField';
import { useToastStore } from '../../stores/toast.store';
import { useAuthStore } from '../../stores/auth.store';
import {
  apiError, cancelPayment, formatInr, formatPhone, getPaymentSettings, getPaymentStats, listPayments, markPaymentPaid, refreshPayment,
  savePaymentSettings, DEFAULT_PAYMENT_MESSAGE,
  type PaymentLink, type PaymentSettings, type PaymentStats,
} from '../../api/whatsapp';

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'created', label: 'Waiting' },
  { key: 'paid', label: 'Paid' },
  { key: 'expired', label: 'Expired' },
  { key: 'cancelled', label: 'Cancelled' },
];

const RAZORPAY_EVENTS = ['payment_link.paid', 'payment_link.partially_paid', 'payment_link.expired', 'payment_link.cancelled'];

function dateLabel(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

export default function WhatsAppPaymentsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState<PaymentStats | null>(null);
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const perPage = 25;

  const load = useCallback(async () => {
    try {
      const [res, st, s] = await Promise.all([
        listPayments({ page, per_page: perPage, status: filter || undefined, search: search || undefined }),
        getPaymentStats(),
        getPaymentSettings(),
      ]);
      setLinks(res.data); setTotal(res.total); setStats(st); setSettings(s);
    } catch (err) {
      addToast(apiError(err, 'Could not load payments'), 'error');
    }
  }, [page, filter, search, addToast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const act = async (p: PaymentLink, action: 'paid' | 'cancel' | 'refresh') => {
    if (action === 'paid' && !confirm(`Mark ${formatInr(p.amount)} as paid? Only do this if the money has reached you.`)) return;
    if (action === 'cancel' && !confirm('Cancel this link? The customer will no longer be able to pay with it.')) return;
    setBusy(p.id);
    try {
      const updated = action === 'paid' ? await markPaymentPaid(p.id) : action === 'cancel' ? await cancelPayment(p.id) : await refreshPayment(p.id);
      setLinks((rows) => rows.map((r) => (r.id === p.id ? updated : r)));
      if (action === 'refresh') addToast(updated.status === p.status ? 'No change from Razorpay' : 'Status updated', 'success');
      getPaymentStats().then(setStats).catch(() => {});
    } catch (err) {
      addToast(apiError(err, 'Could not update the link'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const nothingSetUp = settings && !settings.razorpay_ready && !settings.upi_ready;

  return (
    <div>
      <WhatsAppTabs title="Payments" subtitle="Send payment links in WhatsApp chats and see who has paid"
        actions={<>
          <button onClick={() => setSettingsOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300">
            <Settings className="h-4 w-4" /> Settings
          </button>
          <button onClick={() => setCreateOpen(true)} disabled={!!nothingSetUp} className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg bg-green-600 text-white disabled:opacity-50">
            <Plus className="h-4 w-4" /> Create link
          </button>
        </>} />

      {nothingSetUp && (
        <div className="mb-4 p-4 rounded-xl border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-900/20 text-sm text-gray-700 dark:text-gray-300">
          <div className="font-medium text-gray-900 dark:text-gray-100 mb-1">Set up payments first</div>
          Connect <b>Razorpay</b> (customers pay by card, UPI or netbanking, and links are marked paid automatically), or add your <b>UPI ID</b>
          {' '}(money comes straight to you, and you mark links paid yourself).
          <div><button onClick={() => setSettingsOpen(true)} className="mt-2 text-green-700 dark:text-green-400 font-medium hover:underline">Open settings →</button></div>
        </div>
      )}
      {settings?.last_error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-sm text-red-700 dark:text-red-300 flex gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /> {settings.last_error}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {[
            { label: 'Links sent', value: String(stats.requested) },
            { label: 'Amount requested', value: formatInr(stats.requested_amount) },
            { label: 'Paid', value: `${stats.paid}${stats.requested ? ` (${Math.round((stats.paid / stats.requested) * 100)}%)` : ''}` },
            { label: 'Collected', value: formatInr(stats.collected) },
          ].map((s) => (
            <div key={s.label} className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <div className="text-xs text-gray-500">{s.label} · last {stats.days} days</div>
              <div className="text-xl font-semibold text-gray-900 dark:text-gray-100 mt-1">{s.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="p-3 flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-700">
          <div className="flex gap-1">
            {FILTERS.map((f) => (
              <button key={f.key} onClick={() => { setFilter(f.key); setPage(1); }}
                className={clsx('px-2.5 py-1 text-xs rounded-full', filter === f.key ? 'bg-green-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300')}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative ml-auto">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search customer or description"
              className="pl-8 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100" />
          </div>
        </div>

        {links.length === 0 ? (
          <div className="p-8">
            <EmptyState icon={IndianRupee} title="No payment links yet" description="Open a chat in the inbox and press the ₹ button to send one." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b border-gray-200 dark:border-gray-700">
                  <th className="px-4 py-2 font-medium">Customer</th>
                  <th className="px-4 py-2 font-medium">For</th>
                  <th className="px-4 py-2 font-medium text-right">Amount</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {links.map((p) => {
                  const open = p.status === 'created' || p.status === 'partially_paid';
                  return (
                    <tr key={p.id} className="border-b border-gray-100 dark:border-gray-700/60 last:border-0">
                      <td className="px-4 py-3">
                        <div className="text-gray-900 dark:text-gray-100">{p.customer_name || (p.phone_e164 ? formatPhone(p.phone_e164) : '—')}</div>
                        {p.customer_name && p.phone_e164 && <div className="text-xs text-gray-500">{formatPhone(p.phone_e164)}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-700 dark:text-gray-300 max-w-xs truncate">{p.description}</div>
                        <div className="text-xs text-gray-500">{p.provider === 'razorpay' ? 'Razorpay' : 'UPI'}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-gray-900 dark:text-gray-100">
                        {formatInr(p.amount)}
                        {p.status === 'partially_paid' && <div className="text-xs text-gray-500">{formatInr(p.amount_paid)} paid</div>}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={p.status} />
                        {p.paid_at && <div className="text-[11px] text-gray-500 mt-0.5">{dateLabel(p.paid_at)}{p.paid_via === 'manual' ? ' · marked by hand' : ''}</div>}
                        {open && p.expires_at && <div className="text-[11px] text-gray-500 mt-0.5">until {dateLabel(p.expires_at)}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {dateLabel(p.created_at)}
                        {p.created_by_name && <div>by {p.created_by_name}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => { navigator.clipboard.writeText(p.url); addToast('Link copied', 'success'); }} title="Copy link" className="p-1.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><Copy className="h-4 w-4" /></button>
                          <a href={p.url} target="_blank" rel="noreferrer" title="Open link" className="p-1.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><ExternalLink className="h-4 w-4" /></a>
                          {p.conversation_id && <Link to={`/whatsapp/inbox?c=${p.conversation_id}`} title="Open chat" className="p-1.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><MessagesSquare className="h-4 w-4" /></Link>}
                          {p.provider === 'razorpay' && open && (
                            <button onClick={() => act(p, 'refresh')} disabled={busy === p.id} title="Check with Razorpay" className="p-1.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-50"><RefreshCw className={clsx('h-4 w-4', busy === p.id && 'animate-spin')} /></button>
                          )}
                          {open && (
                            <>
                              <button onClick={() => act(p, 'paid')} disabled={busy === p.id} title="Mark paid" className="p-1.5 text-green-600 hover:text-green-700 disabled:opacity-50"><CheckCircle2 className="h-4 w-4" /></button>
                              <button onClick={() => act(p, 'cancel')} disabled={busy === p.id} title="Cancel link" className="p-1.5 text-gray-500 hover:text-red-600 disabled:opacity-50"><XCircle className="h-4 w-4" /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {total > perPage && (
          <div className="p-3 border-t border-gray-200 dark:border-gray-700">
            <Pagination page={page} total={total} perPage={perPage} onPageChange={setPage} />
          </div>
        )}
      </div>

      <RequestPaymentModal isOpen={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => load()} />
      {settings && (
        <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} canEdit={isAdmin}
          onSaved={(s) => { setSettings(s); setSettingsOpen(false); }} />
      )}
    </div>
  );
}

function SettingsModal({ isOpen, onClose, settings, canEdit, onSaved }: {
  isOpen: boolean; onClose: () => void; settings: PaymentSettings; canEdit: boolean; onSaved: (s: PaymentSettings) => void;
}) {
  const addToast = useToastStore((s) => s.addToast);
  const [form, setForm] = useState({
    razorpay_key_id: '', razorpay_key_secret: '', razorpay_webhook_secret: '', upi_id: '', upi_payee_name: '', request_message: '', paid_reply: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      razorpay_key_id: settings.razorpay_key_id || '', razorpay_key_secret: '', razorpay_webhook_secret: '',
      upi_id: settings.upi_id || '', upi_payee_name: settings.upi_payee_name || '',
      request_message: settings.request_message, paid_reply: settings.paid_reply,
    });
  }, [isOpen, settings]);

  const save = async () => {
    setSaving(true);
    try {
      const body: Parameters<typeof savePaymentSettings>[0] = {
        upi_id: form.upi_id, upi_payee_name: form.upi_payee_name,
        request_message: form.request_message.trim() === DEFAULT_PAYMENT_MESSAGE ? '' : form.request_message,
        paid_reply: form.paid_reply,
      };
      // Only changed keys are sent (and checked with Razorpay). Blank secret boxes keep what's saved; removing the key id removes the secret too.
      if (form.razorpay_key_id !== (settings.razorpay_key_id || '')) body.razorpay_key_id = form.razorpay_key_id;
      if (form.razorpay_key_secret) body.razorpay_key_secret = form.razorpay_key_secret;
      if (!form.razorpay_key_id) body.razorpay_key_secret = '';
      if (form.razorpay_webhook_secret) body.razorpay_webhook_secret = form.razorpay_webhook_secret;
      onSaved(await savePaymentSettings(body));
      addToast('Payment settings saved', 'success');
    } catch (err) {
      addToast(apiError(err, 'Could not save'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const copy = (v: string) => { navigator.clipboard.writeText(v); addToast('Copied', 'success'); };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Payment settings" size="xl"
      footer={canEdit ? (
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Cancel</button>
          <button onClick={save} disabled={saving} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg disabled:opacity-50">{saving ? 'Checking…' : 'Save'}</button>
        </div>
      ) : undefined}>
      <div className="space-y-6">
        {!canEdit && <p className="text-sm text-amber-700 dark:text-amber-400">Only admins can change payment settings.</p>}

        <section className="space-y-3">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">Razorpay</h3>
          <p className="text-xs text-gray-500">
            Razorpay → Account &amp; Settings → API keys. Use <code>rzp_test_</code> keys to try it without real money. We check the keys when you save.
          </p>
          <div className="grid md:grid-cols-2 gap-3">
            <TextInput label="Key id" name="rzp_key" value={form.razorpay_key_id} onChange={(v) => setForm({ ...form, razorpay_key_id: v.trim() })} placeholder="rzp_live_…" disabled={!canEdit} />
            <TextInput label="Key secret" name="rzp_secret" type="password" value={form.razorpay_key_secret} onChange={(v) => setForm({ ...form, razorpay_key_secret: v })}
              placeholder={settings.has_razorpay_secret ? 'Saved. Type to replace it.' : ''} disabled={!canEdit} />
          </div>
          <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-900/40 text-xs text-gray-600 dark:text-gray-400 space-y-2">
            <div className="font-medium text-gray-800 dark:text-gray-200">So links are marked paid automatically, add a webhook in Razorpay</div>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Razorpay → Account &amp; Settings → Webhooks → Add new webhook.</li>
              <li className="flex flex-wrap items-center gap-1">Webhook URL:
                <code className="px-1.5 py-0.5 rounded bg-white dark:bg-gray-800 break-all">{settings.webhook_url}</code>
                <button onClick={() => copy(settings.webhook_url)} title="Copy" className="text-gray-500 hover:text-gray-800"><Copy className="h-3.5 w-3.5" /></button>
              </li>
              <li>Make up a secret, type it in Razorpay, and paste the same secret below.</li>
              <li>Tick these events: {RAZORPAY_EVENTS.map((e) => <code key={e} className="mx-0.5">{e}</code>)}</li>
            </ol>
            <div>Without the webhook, use the refresh button on a link to check it.</div>
          </div>
          <TextInput label="Webhook secret" name="rzp_webhook" type="password" value={form.razorpay_webhook_secret}
            onChange={(v) => setForm({ ...form, razorpay_webhook_secret: v })}
            placeholder={settings.has_webhook_secret ? 'Saved. Type to replace it.' : 'The secret you typed in Razorpay'} disabled={!canEdit} />
          {settings.last_webhook_at && <p className="text-xs text-gray-500">Last webhook from Razorpay: {dateLabel(settings.last_webhook_at)}</p>}
        </section>

        <section className="space-y-3">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">UPI (no gateway)</h3>
          <p className="text-xs text-gray-500">
            Customers get a page with a "Pay with UPI app" button and a QR code. Money goes straight to this UPI ID, with no fees, but we can't see it arrive: mark links paid yourself.
            Some UPI apps limit payment requests to personal UPI IDs, so a business (merchant) UPI ID works best.
          </p>
          <div className="grid md:grid-cols-2 gap-3">
            <TextInput label="UPI ID" name="upi_id" value={form.upi_id} onChange={(v) => setForm({ ...form, upi_id: v.trim() })} placeholder="yourshop@okaxis" disabled={!canEdit} />
            <TextInput label="Name shown to the customer" name="upi_name" value={form.upi_payee_name} onChange={(v) => setForm({ ...form, upi_payee_name: v })} placeholder="Asha Stores" disabled={!canEdit} />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">Messages</h3>
          <TextArea label="Payment request (you can edit it each time)" name="request_message" rows={3} value={form.request_message}
            onChange={(v) => setForm({ ...form, request_message: v })} />
          <TextArea label="Thank-you reply when a link is paid (leave empty to send nothing)" name="paid_reply" rows={2} value={form.paid_reply}
            onChange={(v) => setForm({ ...form, paid_reply: v })} />
          <p className="text-xs text-gray-500">
            Placeholders: <code>{'{{amount}}'}</code> <code>{'{{description}}'}</code> <code>{'{{link}}'}</code> <code>{'{{first_name|there}}'}</code>.
            On a Meta number the thank-you only goes out if the customer wrote to you in the last 24 hours.
          </p>
        </section>
      </div>
    </Modal>
  );
}
