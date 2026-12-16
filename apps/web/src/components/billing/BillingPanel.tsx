import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, CalendarClock, CheckCircle2, Gift, Loader2 } from 'lucide-react';
import {
  billingApi, formatINR, isFreePlan, quote, requestKindLabel, STATE_LABELS,
  type BillingInfo, type Cycle, type ModuleKey, type Plan, type Selection,
} from '../../api/billing';
import { useAuthStore } from '../../stores/auth.store';
import PlanPicker, { CycleToggle, sameSelection } from './PlanPicker';
import PaymentCard from './PaymentCard';
import TopupPanel from './TopupPanel';
import UsageMeters from './UsageMeters';

const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;
const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** The organization's plan now, as a picker selection (null for old hand-given plans the picker doesn't sell). */
function currentSelection(b: BillingInfo): Selection | null {
  const bundle = b.plans.find((p) => p.kind === 'bundle');
  if (bundle) return { plan: bundle.name };
  const mods = b.plans.filter((p) => p.kind === 'module' && p.module_key).map((p) => p.module_key as ModuleKey);
  return mods.length ? { modules: mods } : null;
}

/** Plan & billing: state, usage, the pending payment, and choosing / renewing a plan. */
export default function BillingPanel({ paused = false }: { paused?: boolean }) {
  const user = useAuthStore((s) => s.user);
  const loadUser = useAuthStore((s) => s.loadUser);
  const isAdmin = user?.role === 'admin';
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'request' | 'trial'>('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [b, p] = await Promise.all([billingApi.get(), billingApi.plans()]);
      setBilling(b);
      setPlans(p);
      setSelection((s) => s ?? currentSelection(b) ?? { plan: 'pro' });
      if (b.cycle === 'yearly') setCycle('yearly');
    } catch (err) {
      setError(errMsg(err, 'Could not load your plan'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!billing) {
    return error
      ? <p className="text-sm text-red-600">{error}</p>
      : <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>;
  }

  const current = currentSelection(billing);
  const planName = billing.plans.map((p) => p.display_name).join(' + ') || user?.plan_display_name || 'No plan';
  const showPicker = isAdmin && !billing.pending_request && (picking || paused || billing.state === 'trial' || billing.state === 'free');
  const amount = selection ? quote(plans, selection, cycle) : 0;
  const freeChosen = !!selection && 'plan' in selection && isFreePlan(plans.find((p) => p.kind === 'bundle' && p.name === selection.plan));
  const onFree = billing.state === 'free';
  const canGoFree = freeChosen && !onFree && (billing.state === 'trial' || billing.state === 'paused');
  const validSelection = !!selection && ('plan' in selection || selection.modules.length > 0) && amount > 0;

  const request = async () => {
    if (!selection) return;
    setBusy('request'); setError(''); setMessage('');
    try {
      await billingApi.request(selection, cycle, note);
      setNote(''); setPicking(false);
      await load();
    } catch (err) { setError(errMsg(err, 'Could not send the request')); }
    finally { setBusy(''); }
  };

  const tryInstead = async () => {
    if (!selection) return;
    setBusy('trial'); setError(''); setMessage('');
    try {
      setBilling(await billingApi.switchTrial(selection));
      setMessage('Done. You are now trying this plan — free until your trial ends.');
      await loadUser();
    } catch (err) { setError(errMsg(err, 'Could not switch the trial')); }
    finally { setBusy(''); }
  };

  const goFree = async () => {
    setBusy('request'); setError(''); setMessage('');
    try {
      setBilling(await billingApi.switchFree());
      setMessage('Done. You are on the Free plan. Upgrade any time.');
      setPicking(false);
      await loadUser();
    } catch (err) { setError(errMsg(err, 'Could not switch to Free')); }
    finally { setBusy(''); }
  };

  const refresh = async () => { await load(); await loadUser(); };

  return (
    <div className="space-y-6">
      {/* State */}
      <div className={clsx('rounded-xl border p-5 flex flex-wrap items-start justify-between gap-4',
        billing.state === 'paused' ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-900/20'
          : billing.state === 'trial' ? 'border-primary-200 bg-primary-50 dark:border-primary-900 dark:bg-primary-900/20'
            : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800')}>
        <div className="flex gap-3">
          {billing.state === 'paused' ? <AlertTriangle className="h-6 w-6 text-red-600 shrink-0" />
            : billing.state === 'trial' ? <Gift className="h-6 w-6 text-primary-600 shrink-0" />
              : <CheckCircle2 className="h-6 w-6 text-green-600 shrink-0" />}
          <div>
            <div className="text-sm text-gray-500 dark:text-gray-400">{STATE_LABELS[billing.state]}{billing.cycle && billing.cycle !== 'trial' ? ` · ${billing.cycle === 'yearly' ? 'Yearly' : 'Monthly'}` : ''}</div>
            <div className="text-lg font-semibold text-gray-900 dark:text-gray-100">{planName}</div>
            <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
              {billing.state === 'trial' && <>Free trial: <b>{billing.days_left} day{billing.days_left === 1 ? '' : 's'} left</b> (until {fmtDate(billing.period_end)}). Pick a plan and pay before then to keep going without a break.</>}
              {billing.state === 'active' && <>Paid until <b>{fmtDate(billing.period_end)}</b>{billing.days_left !== null && billing.days_left <= 7 ? <> — {billing.days_left} day{billing.days_left === 1 ? '' : 's'} left. Renew to keep going.</> : '.'}</>}
              {billing.state === 'legacy' && <>Your plan has no end date.</>}
              {billing.state === 'free' && <>Free forever: 500 contacts and 2,000 emails a month. Upgrade for WhatsApp, AI calling and higher limits.</>}
              {billing.state === 'paused' && <>{billing.cycle === 'trial' ? 'Your free trial ended' : 'Your plan ended'} on {fmtDate(billing.period_end)}. The account is paused — nothing was deleted. Choose a plan and pay to continue.</>}
            </p>
            {billing.state === 'trial' && (
              <p className="mt-1 text-xs text-gray-500">During the trial: up to 500 WhatsApp messages, 15 AI call minutes and 200 AI credits.</p>
            )}
          </div>
        </div>
        {isAdmin && !showPicker && !billing.pending_request && (
          <button onClick={() => setPicking(true)}
            className="rounded-lg bg-primary-600 px-4 py-2 text-sm text-white hover:bg-primary-700">
            {billing.state === 'active' ? 'Renew or change plan' : billing.state === 'free' ? 'Upgrade' : 'Choose a plan'}
          </button>
        )}
      </div>

      {billing.pending_request && (
        <PaymentCard request={billing.pending_request} canAct={isAdmin} onChanged={refresh} online={!!billing.razorpay_enabled} />
      )}

      {!isAdmin && !billing.pending_request && billing.state !== 'legacy' && (
        <p className="text-sm text-gray-500">Only an admin of your organization can choose or pay for a plan.</p>
      )}

      {showPicker && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Choose your plan</h3>
            <CycleToggle cycle={cycle} onChange={setCycle} />
          </div>
          <PlanPicker plans={plans} value={selection} onChange={setSelection} cycle={cycle} current={current} />
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-[220px]">
              <span className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Note for us (optional): GST number, billing name…</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm" />
            </label>
            {billing.state === 'trial' && validSelection && !freeChosen && !sameSelection(selection, current) && (
              <button onClick={tryInstead} disabled={!!busy}
                className="rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50">
                {busy === 'trial' ? 'Switching…' : 'Try this free instead'}
              </button>
            )}
            {freeChosen ? (
              <button onClick={goFree} disabled={!!busy || !canGoFree}
                className="rounded-lg bg-primary-600 px-5 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
                {busy === 'request' ? 'Switching…' : onFree ? 'You are on Free' : canGoFree ? 'Switch to Free' : 'Free is available after your paid plan ends'}
              </button>
            ) : (
            <button onClick={request} disabled={!!busy || !validSelection}
              className="rounded-lg bg-primary-600 px-5 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
              {busy === 'request' ? 'Sending…' : validSelection ? `Continue to pay ${formatINR(amount)}` : 'Pick a plan or module'}
            </button>
            )}
            {picking && !paused && billing.state !== 'trial' && billing.state !== 'free' && (
              <button onClick={() => setPicking(false)} className="text-sm text-gray-500 hover:text-gray-700">Close</button>
            )}
          </div>
          <p className="text-xs text-gray-500 flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" />
            Pay by UPI or bank transfer. Nothing renews by itself — we remind you before your plan ends.
          </p>
        </div>
      )}

      {message && <p className="text-sm text-green-700">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {billing.state !== 'paused' && (
        <div>
          <h3 className="mb-3 text-base font-semibold text-gray-900 dark:text-gray-100">Usage</h3>
          <UsageMeters billing={billing} />
          <p className="mt-2 text-xs text-gray-500">WhatsApp messages sent through the official Meta API also have Meta's own per-message charge, paid directly to Meta.</p>
        </div>
      )}

      {billing.pending_topup && (
        <PaymentCard request={billing.pending_topup} canAct={isAdmin} onChanged={refresh} online={!!billing.razorpay_enabled} />
      )}

      {billing.state !== 'paused' && (
        <TopupPanel billing={billing} canBuy={isAdmin && !billing.pending_topup} onRequested={refresh} />
      )}

      {billing.recent_requests.length > 0 && (
        <div>
          <h3 className="mb-2 text-base font-semibold text-gray-900 dark:text-gray-100">Past requests</h3>
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 divide-y divide-gray-100 dark:divide-gray-700">
            {billing.recent_requests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-gray-200">{r.plan_names.join(' + ')} · {requestKindLabel(r)} · {formatINR(r.amount)}</span>
                <span className="flex items-center gap-3 text-xs text-gray-500">
                  {new Date(r.created_at).toLocaleDateString('en-IN')}
                  <span className={clsx('rounded-full px-2 py-0.5 font-medium',
                    r.status === 'approved' ? 'bg-green-100 text-green-700' : r.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600')}>
                    {r.status}
                  </span>
                </span>
                {r.status === 'rejected' && r.admin_note && <p className="w-full text-xs text-red-600">{r.admin_note}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
