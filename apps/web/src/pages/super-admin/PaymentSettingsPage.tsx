// Super admin: Razorpay keys for "Pay now" on plans and top-ups (Softdeviser's account).
import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, CreditCard, Loader2 } from 'lucide-react';
import api from '../../api/client';
import { useToastStore } from '../../stores/toast.store';

interface Settings { key_id: string | null; has_key_secret: boolean; has_webhook_secret: boolean; live: boolean; webhook_url: string }
const input = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200 font-mono';
const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

export default function PaymentSettingsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [s, setS] = useState<Settings | null>(null);
  const [keyId, setKeyId] = useState('');
  const [secret, setSecret] = useState('');
  const [hook, setHook] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Settings>('/super-admin/payment-settings').then((r) => { setS(r.data); setKeyId(r.data.key_id || ''); })
      .catch((err) => addToast(errMsg(err, 'Could not load payment settings'), 'error'));
  }, [addToast]);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api.put<Settings>('/super-admin/payment-settings', { key_id: keyId, key_secret: secret, webhook_secret: hook });
      setS(r.data); setSecret(''); setHook('');
      addToast('Saved. Razorpay accepted the keys.', 'success');
    } catch (err) { addToast(errMsg(err, 'Could not save'), 'error'); }
    finally { setBusy(false); }
  };

  const ready = !!(s?.key_id && s.has_key_secret);
  return (
    <div className="max-w-3xl">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white"><CreditCard className="h-6 w-6" /> Payment settings</h1>
      <p className="mt-1 text-sm text-gray-500">Razorpay keys for customers paying for plans and top-ups online. Payments go to Softdeviser's Razorpay account.</p>

      {!s ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div> : (
        <div className="mt-6 space-y-5">
          <div className={`rounded-xl border p-4 text-sm ${ready ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            {ready ? (
              <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> Online payment is on ({s.live ? 'live mode: real money' : 'test mode'}). Customers see "Pay now" on Plan &amp; billing.</span>
            ) : 'Online payment is off. Customers can only pay by UPI or bank transfer and wait for approval.'}
            {ready && !s.has_webhook_secret && <span className="mt-1 block">Add the webhook secret too, so payments still count if the customer closes the page while paying.</span>}
          </div>

          <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">1. API keys</p>
            <p className="text-xs text-gray-500">Razorpay Dashboard → Account &amp; Settings → API Keys. Generate (or regenerate) a key and paste both parts here.</p>
            <label className="block text-xs text-gray-500">Key ID
              <input className={`${input} mt-1`} value={keyId} onChange={(e) => setKeyId(e.target.value)} placeholder="rzp_live_…" autoComplete="off" />
            </label>
            <label className="block text-xs text-gray-500">Key Secret {s.has_key_secret && <span className="text-green-700">(saved; leave blank to keep it)</span>}
              <input type="password" className={`${input} mt-1`} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={s.has_key_secret ? '••••••••••••' : 'Key Secret'} autoComplete="new-password" />
            </label>

            <p className="pt-2 text-sm font-semibold text-gray-900 dark:text-white">2. Webhook</p>
            <p className="text-xs text-gray-500">
              Razorpay Dashboard → Account &amp; Settings → Webhooks → Add new webhook. Paste this URL, make up a secret (any long random text), and tick the events <b>payment.captured</b> and <b>order.paid</b>. Then enter the same secret below.
            </p>
            <div className="flex gap-2">
              <input readOnly className={input} value={s.webhook_url} />
              <button type="button" onClick={() => { navigator.clipboard.writeText(s.webhook_url); addToast('Copied', 'success'); }} className="rounded-lg border px-3 dark:border-gray-600"><Copy className="h-4 w-4" /></button>
            </div>
            <label className="block text-xs text-gray-500">Webhook secret {s.has_webhook_secret && <span className="text-green-700">(saved; leave blank to keep it)</span>}
              <input type="password" className={`${input} mt-1`} value={hook} onChange={(e) => setHook(e.target.value)} placeholder={s.has_webhook_secret ? '••••••••••••' : 'Webhook secret'} autoComplete="new-password" />
            </label>

            <div className="flex justify-end">
              <button onClick={save} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-primary-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}Save and check with Razorpay
              </button>
            </div>
          </div>
          <p className="text-xs text-gray-500">Secrets are stored encrypted and never shown again. To turn online payment off, clear the Key ID and save.</p>
        </div>
      )}
    </div>
  );
}
