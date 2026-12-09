import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Copy } from 'lucide-react';
import Modal from '../ui/Modal';
import { TextInput, TextArea } from '../ui/FormField';
import { useToastStore } from '../../stores/toast.store';
import {
  apiError, createPaymentLink, formatInr, getPaymentSettings, listPayments, markPaymentPaid,
  type PaymentLink, type PaymentProvider, type PaymentSettings, type WaConversation,
} from '../../api/whatsapp';
import { PaymentStatusBadge } from './PaymentStatusBadge';

const EXPIRY = [
  { hours: 1, label: '1 hour' },
  { hours: 24, label: '1 day' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '7 days' },
  { hours: 720, label: '30 days' },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** The chat to send it to; without one the link is only created, to copy */
  conversation?: WaConversation | null;
  onCreated?: (link: PaymentLink) => void;
}

export default function RequestPaymentModal({ isOpen, onClose, conversation, onCreated }: Props) {
  const addToast = useToastStore((s) => s.addToast);
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>('razorpay');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expiry, setExpiry] = useState(168);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<PaymentLink | null>(null);
  const [earlier, setEarlier] = useState<PaymentLink[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setCreated(null); setAmount(''); setDescription('');
    getPaymentSettings().then((s) => {
      setSettings(s);
      setMessage(s.request_message);
      setProvider(s.razorpay_ready ? 'razorpay' : 'upi');
    }).catch((err) => addToast(apiError(err, 'Could not load payment settings'), 'error'));
    if (conversation) listPayments({ conversation_id: conversation.id, per_page: 5 }).then((r) => setEarlier(r.data)).catch(() => {});
    else setEarlier([]);
  }, [isOpen, conversation, addToast]);

  const ready = settings && (settings.razorpay_ready || settings.upi_ready);
  const value = Number(amount);
  const name = conversation ? ([conversation.first_name, conversation.last_name].filter(Boolean).join(' ') || conversation.profile_name || '') : '';
  const preview = message
    .replace(/\{\{\s*amount[^}]*\}\}/g, value > 0 ? formatInr(value) : '₹…')
    .replace(/\{\{\s*description[^}]*\}\}/g, description || '…')
    .replace(/\{\{\s*link[^}]*\}\}/g, provider === 'razorpay' ? 'https://rzp.io/…' : `${window.location.origin}/pay/…`)
    .replace(/\{\{\s*first_name\s*(?:\|\s*([^}]*))?\}\}/g, (_m, fb) => name.split(' ')[0] || (fb ?? '').trim());

  const create = async () => {
    setSaving(true);
    try {
      const link = await createPaymentLink({
        provider, amount: value, description: description.trim(), expires_in_hours: expiry,
        ...(conversation ? { conversation_id: conversation.id, send: true, message } : { send: false }),
      });
      if (link.send_error) addToast(`Link created, but the message was not sent: ${link.send_error}`, 'error');
      else if (conversation) addToast('Payment link sent', 'success');
      onCreated?.(link);
      if (conversation && !link.send_error) onClose();
      else setCreated(link);
    } catch (err) {
      addToast(apiError(err, 'Could not create the payment link'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async (p: PaymentLink) => {
    if (!confirm(`Mark ${formatInr(p.amount)} as paid? Only do this if the money has reached you.`)) return;
    try {
      const updated = await markPaymentPaid(p.id);
      setEarlier((rows) => rows.map((r) => (r.id === p.id ? updated : r)));
      onCreated?.(updated);
    } catch (err) { addToast(apiError(err, 'Could not update'), 'error'); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={conversation ? 'Request a payment' : 'Create a payment link'} size="lg"
      footer={ready && !created ? (
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Cancel</button>
          <button onClick={create} disabled={saving || !(value >= 1) || !description.trim()}
            className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg disabled:opacity-50">
            {saving ? 'Creating…' : conversation ? 'Send payment link' : 'Create link'}
          </button>
        </div>
      ) : undefined}>
      {!settings ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : !ready ? (
        <div className="text-sm text-gray-600 dark:text-gray-300 space-y-2">
          <p>Connect Razorpay or add your UPI ID before sending payment links.</p>
          <Link to="/whatsapp/payments" className="text-green-600 hover:underline">Open payment settings →</Link>
        </div>
      ) : created ? (
        <div className="space-y-3">
          <p className="text-sm text-gray-700 dark:text-gray-300">Link for {formatInr(created.amount)} is ready. Share it with your customer:</p>
          <div className="flex items-center gap-2">
            <input readOnly value={created.url} className="flex-1 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100" />
            <button onClick={() => { navigator.clipboard.writeText(created.url); addToast('Copied', 'success'); }}
              className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300"><Copy className="h-4 w-4" /> Copy</button>
          </div>
          <div className="flex justify-end"><button onClick={onClose} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg">Done</button></div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['razorpay', 'upi'] as const).map((p) => {
              const ok = p === 'razorpay' ? settings.razorpay_ready : settings.upi_ready;
              return (
                <button key={p} disabled={!ok} onClick={() => setProvider(p)}
                  className={clsx('p-3 rounded-lg border text-left disabled:opacity-50',
                    provider === p ? 'border-green-500 bg-green-50 dark:bg-green-900/20' : 'border-gray-200 dark:border-gray-700')}>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{p === 'razorpay' ? 'Razorpay' : 'UPI'}</div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {!ok ? 'Not set up yet'
                      : p === 'razorpay' ? `Cards, UPI, netbanking. Marked paid automatically.${settings.razorpay_test_mode ? ' (test mode)' : ''}`
                        : `Straight to ${settings.upi_id}. You mark it paid.`}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextInput label="Amount (₹)" name="amount" type="number" value={amount} onChange={setAmount} placeholder="499" />
            <div>
              <label htmlFor="expiry" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Link works for</label>
              <select id="expiry" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100">
                {EXPIRY.map((e) => <option key={e.hours} value={e.hours}>{e.label}</option>)}
              </select>
            </div>
          </div>
          <TextInput label="What it's for" name="description" value={description} onChange={setDescription} placeholder="Order #1042, 2 kurtas" />
          {conversation && (
            <>
              <TextArea label="Message" name="message" rows={3} value={message} onChange={setMessage} />
              <div className="text-xs text-gray-500">
                <div className="mb-1">Preview</div>
                <div className="p-2.5 rounded-lg bg-[#d9fdd3] dark:bg-green-900/60 text-gray-900 dark:text-gray-100 whitespace-pre-wrap text-sm">{preview}</div>
              </div>
            </>
          )}
          {provider === 'upi' && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              UPI money goes straight to your UPI ID, so we can't see it arrive. Check your bank or UPI app, then mark the link paid.
            </p>
          )}
          {earlier.length > 0 && (
            <div>
              <div className="text-xs font-medium text-gray-500 mb-1">Earlier links in this chat</div>
              <div className="space-y-1">
                {earlier.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-xs text-gray-700 dark:text-gray-300">
                    <span className="truncate">{formatInr(p.amount)} · {p.description}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <PaymentStatusBadge status={p.status} />
                      {(p.status === 'created' || p.status === 'partially_paid') && (
                        <button onClick={() => markPaid(p)} className="text-green-600 hover:underline">Mark paid</button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
