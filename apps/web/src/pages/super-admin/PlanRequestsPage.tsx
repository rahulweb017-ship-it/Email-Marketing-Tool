import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Check, Loader2, X } from 'lucide-react';
import { formatINR, planRequestsAdminApi, requestKindLabel, type Cycle, type PlanRequest } from '../../api/billing';
import { useToastStore } from '../../stores/toast.store';

const STATUS_TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: '', label: 'All' },
];

const STATUS_TONE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  approved: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  rejected: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  cancelled: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
};

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

/** Customers ask for a plan and pay by UPI / bank; a super admin checks the money arrived and approves. */
export default function PlanRequestsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState<PlanRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<{ id: string; kind: 'approve' | 'reject' } | null>(null);
  const [form, setForm] = useState({ payment_ref: '', cycle: 'monthly' as Cycle, note: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    planRequestsAdminApi.list(status || undefined)
      .then((r) => setRows(r.data))
      .catch(() => addToast('Failed to load plan requests', 'error'))
      .finally(() => setLoading(false));
  }, [status, addToast]);

  useEffect(() => { load(); }, [load]);

  const open = (r: PlanRequest, kind: 'approve' | 'reject') => {
    setActing({ id: r.id, kind });
    setForm({ payment_ref: r.payment_ref || '', cycle: r.cycle || 'monthly', note: '' });
  };

  const submit = async (r: PlanRequest) => {
    if (!acting) return;
    setBusy(true);
    try {
      if (acting.kind === 'approve') {
        await planRequestsAdminApi.approve(r.id, {
          payment_ref: form.payment_ref.trim() || undefined,
          cycle: form.cycle,
          admin_note: form.note.trim() || undefined,
        });
        addToast(`Approved: ${r.org_name} is on ${r.plan_names.join(' + ')}`, 'success');
      } else {
        await planRequestsAdminApi.reject(r.id, form.note.trim());
        addToast('Request rejected', 'success');
      }
      setActing(null);
      load();
    } catch (err) {
      addToast(errMsg(err, 'Could not save'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Plan requests</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Customers pick a plan and pay by UPI or bank transfer. Check the money reached the account, then approve to switch the plan on.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button key={t.value || 'all'} type="button" onClick={() => setStatus(t.value)}
            className={clsx('rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              status === t.value ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700')}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 py-16 text-center text-sm text-gray-500">
          {status === 'pending' ? 'Nothing waiting. New requests show up here.' : 'No requests.'}
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/super-admin/tenants/${r.org_id}`} className="font-semibold text-gray-900 hover:text-primary-600 dark:text-gray-100">{r.org_name}</Link>
                    <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_TONE[r.status])}>{r.status}</span>
                    {r.status === 'pending' && r.paid_marked_at && (
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">Customer says paid</span>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-gray-700 dark:text-gray-300">
                    {r.plan_names.join(' + ')} · {requestKindLabel(r)} · <b>{formatINR(r.amount)}</b>
                  </div>
                  <div className="mt-1 text-xs text-gray-500 space-x-3">
                    <span>Ref <span className="font-mono">{r.reference}</span></span>
                    <span>Asked {fmt(r.created_at)}{r.user_name ? ` by ${r.user_name}` : ''}{r.user_email ? ` (${r.user_email})` : ''}</span>
                  </div>
                  <div className="mt-1 text-xs text-gray-500 space-x-3">
                    <span>Now: {r.org_cycle === 'trial' ? `trial until ${fmt(r.org_trial_ends_at)}` : r.org_expires_at ? `${r.org_cycle} until ${fmt(r.org_expires_at)}` : 'no end date'}</span>
                    {r.payment_ref && <span>Transaction ID: <span className="font-mono text-gray-800 dark:text-gray-200">{r.payment_ref}</span></span>}
                  </div>
                  {r.customer_note && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Note: {r.customer_note}</p>}
                  {r.admin_note && <p className="mt-1 text-xs text-gray-500">Admin note: {r.admin_note}</p>}
                </div>
                {r.status === 'pending' && acting?.id !== r.id && (
                  <div className="flex gap-2">
                    <button onClick={() => open(r, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700">
                      <Check className="h-4 w-4" /> Approve
                    </button>
                    <button onClick={() => open(r, 'reject')} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
                      <X className="h-4 w-4" /> Reject
                    </button>
                  </div>
                )}
              </div>

              {acting?.id === r.id && (
                <div className="mt-4 rounded-lg bg-gray-50 p-3 dark:bg-gray-900/50">
                  {acting.kind === 'approve' ? (
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="text-sm">
                        <span className="mb-1 block text-xs text-gray-500">Transaction ID</span>
                        <input value={form.payment_ref} onChange={(e) => setForm({ ...form, payment_ref: e.target.value })}
                          className="w-56 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800" />
                      </label>
                      {r.kind !== 'topup' && <label className="text-sm">
                        <span className="mb-1 block text-xs text-gray-500">Period</span>
                        <select value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value as Cycle })}
                          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800">
                          <option value="monthly">1 month</option>
                          <option value="yearly">1 year</option>
                        </select>
                      </label>}
                      <label className="flex-1 min-w-[200px] text-sm">
                        <span className="mb-1 block text-xs text-gray-500">Note (optional)</span>
                        <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
                          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800" />
                      </label>
                    </div>
                  ) : (
                    <label className="block text-sm">
                      <span className="mb-1 block text-xs text-gray-500">Why? The customer sees this.</span>
                      <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. We didn't receive the payment"
                        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800" />
                    </label>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => submit(r)} disabled={busy || (acting.kind === 'reject' && !form.note.trim())}
                      className={clsx('rounded-lg px-4 py-1.5 text-sm text-white disabled:opacity-50',
                        acting.kind === 'approve' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700')}>
                      {busy ? 'Saving…' : acting.kind === 'approve' ? 'Approve and switch on' : 'Reject'}
                    </button>
                    <button onClick={() => setActing(null)} className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-800">Cancel</button>
                  </div>
                  {acting.kind === 'approve' && (
                    <p className="mt-2 text-xs text-gray-500">
                      Switches the plan on now. A paid plan that hasn't ended is extended from its end date; otherwise the period starts today.
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
