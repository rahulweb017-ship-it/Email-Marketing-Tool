import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Clock, Copy, CreditCard, ExternalLink, X } from 'lucide-react';
import { billingApi, formatINR, loadRazorpay, requestKindLabel, type PlanRequest } from '../../api/billing';

const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

/** A plan request waiting for payment: how to pay (UPI QR / link, bank transfer), "I've paid", cancel. */
export default function PaymentCard({ request, canAct, onChanged, online = false }: {
  request: PlanRequest;
  canAct: boolean;
  onChanged: () => void;
  /** Razorpay checkout is set up on the server */
  online?: boolean;
}) {
  const [ref, setRef] = useState(request.payment_ref || '');
  const [busy, setBusy] = useState<'' | 'paid' | 'cancel' | 'online'>('');
  const [paidOnline, setPaidOnline] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const pay = request.payment;
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const copy = (text: string, what: string) => {
    navigator.clipboard.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(''), 2000); });
  };

  const markPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('paid'); setError('');
    try { await billingApi.markPaid(request.id, ref.trim()); onChanged(); }
    catch (err) { setError(errMsg(err, 'Could not save that')); }
    finally { setBusy(''); }
  };

  const payOnline = async () => {
    setBusy('online'); setError('');
    try {
      const [Razorpay, order] = await Promise.all([loadRazorpay(), billingApi.razorpayOrder(request.id)]);
      const checkout = new Razorpay({
        key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
        name: order.name, description: order.description, prefill: order.prefill, notes: order.notes,
        theme: { color: '#e11d48' },
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          setBusy('online');
          try { await billingApi.razorpayConfirm(resp); setPaidOnline(true); onChanged(); }
          catch (err) { setError(errMsg(err, 'Payment received, but we could not confirm it yet. It will switch on within a few minutes; contact us if not.')); }
          finally { setBusy(''); }
        },
        modal: { ondismiss: () => setBusy('') },
      });
      checkout.on('payment.failed', (r: any) => setError(r?.error?.description || 'The payment failed. Please try again.'));
      checkout.open();
    } catch (err) {
      setError(errMsg(err, 'Could not start the payment'));
      setBusy('');
    }
  };

  const cancel = async () => {
    setBusy('cancel'); setError('');
    try { await billingApi.cancel(request.id); onChanged(); }
    catch (err) { setError(errMsg(err, 'Could not cancel')); }
    finally { setBusy(''); }
  };

  return (
    <div className="rounded-xl border border-primary-200 dark:border-primary-800 bg-white dark:bg-gray-800 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-primary-700 dark:text-primary-300">Waiting for payment</div>
          <div className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">
            {request.plan_names.join(' + ')} · {requestKindLabel(request)}
          </div>
          <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{formatINR(request.amount)}</div>
          <div className="mt-1 text-xs text-gray-500">Reference <span className="font-mono">{request.reference}</span> · asked on {new Date(request.created_at).toLocaleDateString('en-IN')}</div>
        </div>
        {canAct && (
          <button onClick={cancel} disabled={!!busy}
            className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-red-600 disabled:opacity-50">
            <X className="h-4 w-4" /> {busy === 'cancel' ? 'Cancelling…' : 'Cancel request'}
          </button>
        )}
      </div>

      {online && canAct && !request.paid_marked_at && (
        <div className="mt-4 rounded-lg border border-primary-200 bg-primary-50 p-4 dark:border-primary-800 dark:bg-primary-900/20">
          {paidOnline ? (
            <p className="flex items-center gap-2 text-sm font-medium text-green-700"><CheckCircle2 className="h-4 w-4" /> Paid. Your plan is active now.</p>
          ) : (
            <>
              <button onClick={payOnline} disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
                <CreditCard className="h-4 w-4" /> {busy === 'online' ? 'Opening…' : `Pay ${formatINR(request.amount)} now`}
              </button>
              <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">UPI, cards, netbanking or wallets, through Razorpay. Your plan starts as soon as the payment goes through.</p>
            </>
          )}
        </div>
      )}
      {online && !request.paid_marked_at && pay && (pay.upi_uri || pay.bank_details) && (
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-gray-500">Or pay by bank transfer / UPI and tell us</p>
      )}

      {request.paid_marked_at ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-green-50 dark:bg-green-900/20 p-3 text-sm text-green-800 dark:text-green-300">
          <Clock className="h-4 w-4 mt-0.5 shrink-0" />
          <span>Thanks! You told us you paid (reference <b>{request.payment_ref}</b>). We'll check it and switch your plan on, usually within a few hours on working days.</span>
        </div>
      ) : pay && (pay.upi_uri || pay.bank_details) ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {pay.upi_uri && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 text-center">
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Pay by UPI</div>
              <div className="mx-auto mt-3 w-fit rounded-lg bg-white p-2"><QRCodeSVG value={pay.upi_uri} size={160} /></div>
              <p className="mt-2 text-xs text-gray-500">Scan with any UPI app (GPay, PhonePe, Paytm…)</p>
              {pay.upi_id && (
                <button onClick={() => copy(pay.upi_id!, 'upi')} className="mt-2 inline-flex items-center gap-1 text-sm font-mono text-gray-700 dark:text-gray-200 hover:text-primary-600">
                  {pay.upi_id} <Copy className="h-3.5 w-3.5" /> {copied === 'upi' && <span className="font-sans text-xs text-green-600">Copied</span>}
                </button>
              )}
              {isMobile && (
                <a href={pay.upi_uri} className="mt-3 inline-flex items-center gap-1 rounded-lg bg-primary-600 px-4 py-2 text-sm text-white">
                  Open UPI app <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}
          {pay.bank_details && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Bank transfer (NEFT / IMPS / RTGS)</span>
                <button onClick={() => copy(pay.bank_details!, 'bank')} className="text-xs text-gray-500 hover:text-primary-600 inline-flex items-center gap-1">
                  <Copy className="h-3.5 w-3.5" /> {copied === 'bank' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-gray-700 dark:text-gray-300">{pay.bank_details}</pre>
              <p className="mt-2 text-xs text-gray-500">Please write <span className="font-mono">{request.reference}</span> in the payment remarks.</p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">
          We'll send you payment details shortly{pay?.contact_email ? <> — or write to <a className="text-primary-600 underline" href={`mailto:${pay.contact_email}`}>{pay.contact_email}</a></> : ''}.
        </p>
      )}

      {canAct && !request.paid_marked_at && (
        <form onSubmit={markPaid} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[220px]">
            <span className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Paid? Enter the UPI / bank transaction ID</span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. 412345678901" minLength={3} maxLength={120} required
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm" />
          </label>
          <button type="submit" disabled={!!busy || ref.trim().length < 3}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm text-white hover:bg-primary-700 disabled:opacity-50">
            <CheckCircle2 className="h-4 w-4" /> {busy === 'paid' ? 'Saving…' : "I've paid"}
          </button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <p className="mt-3 text-xs text-gray-400">Your plan starts when we confirm the payment. If you renew a paid plan early, the new period starts when the current one ends.</p>
    </div>
  );
}
