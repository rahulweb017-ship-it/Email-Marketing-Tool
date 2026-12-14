import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, BadgeCheck, Loader2, Pause, Play, ShieldAlert, X } from 'lucide-react';
import { senderHealthApi, type SenderAccount, type SenderAlert } from '../../api/senderHealth';
import { useToastStore } from '../../stores/toast.store';

const TABS = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const KIND_LABEL: Record<SenderAlert['kind'], string> = {
  bounce_rate: 'High bounce rate',
  complaint_rate: 'Spam complaints',
  block_rate: 'Blocked by receivers',
  new_account_review: 'New account: big send',
  list_quality: 'List looks bought',
};

const LEVEL_TONE = {
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  ok: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
};

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const num = (n: number) => n.toLocaleString('en-IN');
const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

/**
 * Accounts whose email is hurting the shared sending reputation. The check runs every 15 minutes:
 * a warning raises an alert here, a critical level also pauses the account's email.
 */
export default function SenderHealthPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [status, setStatus] = useState('open');
  const [alerts, setAlerts] = useState<SenderAlert[]>([]);
  const [accounts, setAccounts] = useState<SenderAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    senderHealthApi.get(status)
      .then((r) => { setAlerts(r.alerts); setAccounts(r.accounts); })
      .catch(() => addToast('Failed to load sender health', 'error'))
      .finally(() => setLoading(false));
  }, [status, addToast]);

  useEffect(() => { load(); }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try { await fn(); addToast(done, 'success'); load(); } catch (err) { addToast(errMsg(err, 'Could not save'), 'error'); } finally { setBusy(null); }
  };

  const pause = (orgId: string, name: string) => {
    const reason = window.prompt(`Pause all email from ${name}? The customer sees this reason:`, 'Too many bounces or spam complaints');
    if (reason === null) return;
    act(`pause:${orgId}`, () => senderHealthApi.pause(orgId, reason), `Email paused for ${name}`);
  };
  const resume = (orgId: string, name: string) => {
    if (!window.confirm(`Turn email back on for ${name}? Only emails sent from now on will count towards their rates.`)) return;
    act(`resume:${orgId}`, () => senderHealthApi.resume(orgId), `Email is back on for ${name}`);
  };
  const trust = (orgId: string, name: string) =>
    act(`trust:${orgId}`, () => senderHealthApi.trust(orgId), `${name} can now send to their whole list`);

  const Actions = ({ orgId, name, hold, trusted }: { orgId: string; name: string; hold: boolean; trusted: boolean }) => (
    <div className="flex flex-wrap gap-2">
      {hold ? (
        <button disabled={!!busy} onClick={() => resume(orgId, name)} className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 disabled:opacity-50">
          <Play className="h-4 w-4" /> Resume email
        </button>
      ) : (
        <button disabled={!!busy} onClick={() => pause(orgId, name)} className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40">
          <Pause className="h-4 w-4" /> Pause email
        </button>
      )}
      {!trusted && (
        <button disabled={!!busy} onClick={() => trust(orgId, name)} className="inline-flex items-center gap-1 rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white hover:bg-primary-700 disabled:opacity-50">
          <BadgeCheck className="h-4 w-4" /> Trust account
        </button>
      )}
    </div>
  );

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Sender health</h1>
        <p className="mt-1 max-w-3xl text-sm text-gray-500 dark:text-gray-400">
          All customers share our sending reputation, so one bad list can get everyone's email blocked. Every 15 minutes we check each
          account's last 24 hours and 7 days. Warnings show up here; at a critical level the account's email is paused until you resume it.
          New accounts need your OK before sending one campaign to more than 2,000 people.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-600 dark:text-gray-300">
          <span className="rounded-lg bg-white px-2 py-1 dark:bg-gray-800">Bounces: warn 2%, pause 5%</span>
          <span className="rounded-lg bg-white px-2 py-1 dark:bg-gray-800">Spam complaints: warn 0.1%, pause 0.3%</span>
          <span className="rounded-lg bg-white px-2 py-1 dark:bg-gray-800">Blocked: warn 5%, pause 15%</span>
        </div>
      </div>

      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white"><ShieldAlert className="h-5 w-5 text-red-500" /> Alerts</h2>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.value} type="button" onClick={() => setStatus(t.value)}
            className={clsx('rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              status === t.value ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700')}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : (
        <>
          {alerts.length === 0 ? (
            <div className="mb-8 rounded-xl border border-dashed border-gray-300 py-10 text-center text-sm text-gray-500 dark:border-gray-700">
              {status === 'open' ? 'No problems right now.' : 'Nothing here.'}
            </div>
          ) : (
            <div className="mb-8 space-y-3">
              {alerts.map((a) => (
                <div key={a.id} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/super-admin/tenants/${a.org_id}`} className="font-semibold text-gray-900 hover:text-primary-600 dark:text-gray-100">{a.org_name}</Link>
                        <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', LEVEL_TONE[a.level])}>{KIND_LABEL[a.kind] || a.kind}</span>
                        {a.email_hold && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-medium text-white">Email paused</span>}
                        {!a.email_trusted_at && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">New account</span>}
                      </div>
                      <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{a.message}</p>
                      {a.email_hold && <p className="mt-1 text-xs text-red-600 dark:text-red-400">Paused {fmt(a.email_hold.at)} {a.email_hold.by === 'auto' ? 'automatically' : 'by an admin'}: {a.email_hold.reason}</p>}
                      <p className="mt-1 text-xs text-gray-500">First seen {fmt(a.created_at)} · last update {fmt(a.updated_at)}</p>
                    </div>
                    {a.status === 'open' && (
                      <div className="flex flex-wrap gap-2">
                        <Actions orgId={a.org_id} name={a.org_name} hold={!!a.email_hold} trusted={!!a.email_trusted_at} />
                        <button disabled={!!busy} onClick={() => act(`dismiss:${a.id}`, () => senderHealthApi.dismiss(a.id), 'Alert dismissed')}
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
                          <X className="h-4 w-4" /> Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white"><AlertTriangle className="h-5 w-5 text-amber-500" /> Accounts (last 7 days)</h2>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-900/50">
                <tr>
                  <th className="px-4 py-2">Account</th>
                  <th className="px-4 py-2">State</th>
                  <th className="px-4 py-2 text-right">Sent 24h</th>
                  <th className="px-4 py-2 text-right">Sent 7d</th>
                  <th className="px-4 py-2 text-right">Bounced</th>
                  <th className="px-4 py-2 text-right">Spam</th>
                  <th className="px-4 py-2 text-right">Blocked</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {accounts.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-500">No email sent in the last 7 days.</td></tr>
                )}
                {accounts.map((a) => (
                  <tr key={a.org_id}>
                    <td className="px-4 py-2">
                      <Link to={`/super-admin/tenants/${a.org_id}`} className="font-medium text-gray-900 hover:text-primary-600 dark:text-gray-100">{a.org_name}</Link>
                      {!a.trusted && <span className="ml-2 rounded-full bg-blue-100 px-1.5 text-[11px] text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">new</span>}
                    </td>
                    <td className="px-4 py-2">
                      {a.hold
                        ? <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-medium text-white" title={a.hold.reason}>Paused</span>
                        : <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', LEVEL_TONE[a.level])}>{a.level === 'ok' ? 'Healthy' : a.level === 'warning' ? 'Watch' : 'Critical'}</span>}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{num(a.day.sent)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{num(a.week.sent)}</td>
                    <td className="px-4 py-2 text-right tabular-nums" title={`${num(a.week.bounced)} emails`}>{a.bounce_rate}</td>
                    <td className="px-4 py-2 text-right tabular-nums" title={`${num(a.week.complaints)} emails`}>{a.complaint_rate}</td>
                    <td className="px-4 py-2 text-right tabular-nums" title={`${num(a.week.blocked)} emails`}>{a.block_rate}</td>
                    <td className="px-4 py-2"><Actions orgId={a.org_id} name={a.org_name} hold={!!a.hold} trusted={a.trusted} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
