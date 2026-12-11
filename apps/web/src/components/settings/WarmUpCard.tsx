import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Flame, ShieldCheck, Ban, AlertTriangle, Info } from 'lucide-react';
import api from '../../api/client';
import Badge from '../ui/Badge';
import { ButtonSpinner } from '../ui/Spinner';
import { useToastStore } from '../../stores/toast.store';

interface WarmUp {
  enabled: boolean;
  started_at: string | null;
  day: number | null;
  finished: boolean;
  steps: number[];
  today: { provider: 'gmail' | 'yahoo' | 'outlook'; cap: number | null; sent: number }[];
  bounces: { invalid: number; blocked: number; other: number; suppressed_total: number };
}

const PROVIDER_LABEL = { gmail: 'Gmail', yahoo: 'Yahoo', outlook: 'Outlook / Hotmail' } as const;
const fmt = (n: number) => n.toLocaleString('en-IN');

/**
 * Warm-up: Gmail, Yahoo and Outlook each get a small number of emails a day that grows day by day,
 * so a new or damaged sender builds up trust. Also shows the bounces caught in the last 30 days.
 */
export default function WarmUpCard() {
  const addToast = useToastStore((s) => s.addToast);
  const [data, setData] = useState<WarmUp | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<WarmUp>('/sending-domains/warm-up');
      setData(data);
    } catch {
      // The card simply stays hidden if this can't load
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (enabled: boolean) => {
    setSaving(true);
    try {
      const { data } = await api.put<WarmUp>('/sending-domains/warm-up', { enabled });
      setData(data);
      addToast(enabled ? 'Warm-up started: day 1 of 7' : 'Warm-up switched off', 'success');
    } catch (err) {
      addToast((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not change warm-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!data) return null;
  const running = data.enabled && !data.finished;
  const b = data.bounces;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-orange-100 dark:bg-orange-900/30"><Flame className="h-5 w-5 text-orange-600" /></div>
          <div>
            <h2 className="text-lg font-semibold dark:text-gray-100 flex items-center gap-2">
              Warm-up
              {running && <Badge variant="warning">Day {data.day} of {data.steps.length}</Badge>}
              {data.enabled && data.finished && <Badge variant="success">Finished</Badge>}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">
              Gmail, Yahoo and Outlook block senders who suddenly send thousands of emails. Warm-up sends a small
              number to each of them per day and grows it every day ({data.steps.map(fmt).join(' → ')}), so they learn
              to trust your domain. Emails over the day's limit wait and go out automatically the next morning.
              Use it for a new domain, or when emails are being rejected or going to spam.
            </p>
          </div>
        </div>
        <button type="button" disabled={saving} onClick={() => toggle(!data.enabled || data.finished)}
          className={clsx('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50',
            running ? 'border dark:border-gray-600 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
              : 'bg-orange-600 text-white hover:bg-orange-700')}>
          {saving && <ButtonSpinner />}
          {running ? 'Switch off' : data.finished ? 'Start again' : 'Start warm-up'}
        </button>
      </div>

      {running && (
        <div className="grid sm:grid-cols-3 gap-3 mt-5">
          {data.today.map((t) => {
            const pct = t.cap ? Math.min(100, Math.round((t.sent / t.cap) * 100)) : 0;
            return (
              <div key={t.provider} className="p-3 rounded-lg border dark:border-gray-700">
                <p className="text-xs text-gray-500 dark:text-gray-400">{PROVIDER_LABEL[t.provider]} today</p>
                <p className="text-lg font-semibold dark:text-gray-100">{fmt(t.sent)} <span className="text-sm font-normal text-gray-500">/ {t.cap === null ? 'no limit' : fmt(t.cap)}</span></p>
                <div className="h-1.5 mt-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                  <div className={clsx('h-full rounded-full', pct >= 100 ? 'bg-amber-500' : 'bg-orange-500')} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {running && (
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 flex gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 mt-px" /> Company addresses (like name@company.com) aren't limited. A campaign shows "Sending" until its last email has gone out.
        </p>
      )}

      <div className="mt-5 pt-5 border-t dark:border-gray-700">
        <h3 className="text-sm font-semibold dark:text-gray-100">Bounces caught in the last 30 days</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          When an email can't be delivered, we read the bounce and stop emailing addresses that don't exist. Mailing dead addresses again and again is one of the fastest ways to get blocked.
        </p>
        <div className="grid sm:grid-cols-3 gap-3 mt-3">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-900/40">
            <Ban className="h-5 w-5 text-red-500" />
            <div>
              <p className="text-lg font-semibold dark:text-gray-100">{fmt(b.invalid)}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Address doesn't exist</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-900/40">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <div>
              <p className="text-lg font-semibold dark:text-gray-100">{fmt(b.blocked)}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Refused as spam / low reputation</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-900/40">
            <ShieldCheck className="h-5 w-5 text-green-600" />
            <div>
              <p className="text-lg font-semibold dark:text-gray-100">{fmt(b.suppressed_total)}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Dead addresses removed from sending (all time)</p>
            </div>
          </div>
        </div>
        {b.blocked > 0 && !running && (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-400 flex gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
            Some emails were refused because of your domain's reputation. Start warm-up and send only to people who opened recently until this stops.
          </p>
        )}
      </div>
    </div>
  );
}
