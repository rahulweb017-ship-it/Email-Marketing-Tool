import { useEffect, useState } from 'react';
import { Bot, PhoneCall, Plus } from 'lucide-react';
import { billingApi, formatINR, type BillingInfo, type TopupPack } from '../../api/billing';

const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

/** Extra AI credits / AI calling minutes for this month, paid by UPI or bank like a plan. */
export default function TopupPanel({ billing, canBuy, onRequested }: {
  billing: BillingInfo;
  canBuy: boolean;
  onRequested: () => void;
}) {
  const [packs, setPacks] = useState<TopupPack[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (billing.topup_packs?.length) setPacks(billing.topup_packs);
    else billingApi.topups().then(setPacks).catch(() => setPacks([]));
  }, [billing.topup_packs]);

  const hasCalling = !!billing.modules?.voice?.in_plan;
  if (billing.state === 'free') return null;
  const shown = packs.filter((p) => p.call_minutes === 0 || hasCalling);
  if (!shown.length) return null;

  const buy = async (key: string) => {
    setBusy(key); setError('');
    try { await billingApi.requestTopup(key); onRequested(); }
    catch (err) { setError(errMsg(err, 'Could not start the top-up')); }
    finally { setBusy(''); }
  };

  return (
    <div>
      <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Need more this month?</h3>
      <p className="mt-0.5 mb-3 text-sm text-gray-500 dark:text-gray-400">
        Top-ups add to this month's allowance as soon as your payment is confirmed. They end with the month.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((p) => {
          const Icon = p.call_minutes ? PhoneCall : Bot;
          const per = p.call_minutes ? `${formatINR(p.price / p.call_minutes)} a minute` : `${formatINR((p.price / p.ai_credits) * 100)} per 100 credits`;
          return (
            <div key={p.key} className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <Icon className="h-5 w-5 text-primary-600" />
              <div className="mt-2 font-semibold text-gray-900 dark:text-gray-100">{p.label}</div>
              <div className="text-xl font-bold text-gray-900 dark:text-gray-100">{formatINR(p.price)}</div>
              <div className="mb-3 text-xs text-gray-500">{per}</div>
              {canBuy && (
                <button onClick={() => buy(p.key)} disabled={!!busy}
                  className="mt-auto inline-flex items-center justify-center gap-1 rounded-lg border border-primary-300 px-3 py-1.5 text-sm font-medium text-primary-700 hover:bg-primary-50 disabled:opacity-50 dark:border-primary-700 dark:text-primary-300 dark:hover:bg-primary-950/40">
                  <Plus className="h-4 w-4" /> {busy === p.key ? 'Starting…' : 'Buy'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {billing.topups_this_month.length > 0 && (
        <p className="mt-2 text-xs text-gray-500">Added this month: {billing.topups_this_month.map((t) => t.label).join(', ')}</p>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
