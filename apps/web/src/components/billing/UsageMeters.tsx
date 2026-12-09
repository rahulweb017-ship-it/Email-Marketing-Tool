import clsx from 'clsx';
import { formatCount, isUnlimited, type BillingInfo } from '../../api/billing';

const METERS: { key: keyof BillingInfo['usage']; label: string; module?: string }[] = [
  { key: 'contacts', label: 'Contacts' },
  { key: 'emails', label: 'Emails this month', module: 'email' },
  { key: 'whatsapp', label: 'WhatsApp messages this month', module: 'whatsapp' },
  { key: 'call_minutes', label: 'AI call minutes this month', module: 'voice' },
  { key: 'ai_credits', label: 'AI credits this month' },
  { key: 'users', label: 'Team members' },
];

/** Usage against the plan's limits. Meters for modules outside the plan are left out. */
export default function UsageMeters({ billing }: { billing: BillingInfo }) {
  const shown = METERS.filter((m) => !m.module || billing.modules?.[m.module]?.in_plan !== false);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {shown.map((m) => {
        const { used, limit } = billing.usage[m.key];
        const unlimited = isUnlimited(limit);
        const pct = unlimited || !limit ? 0 : Math.min(100, Math.round((used / limit) * 100));
        return (
          <div key={m.key} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
            <div className="text-xs text-gray-500 dark:text-gray-400">{m.label}</div>
            <div className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">
              {formatCount(used)} <span className="text-gray-400 font-normal">/ {unlimited ? 'Unlimited' : formatCount(limit)}</span>
            </div>
            {!unlimited && (
              <div className="mt-2 h-1.5 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                <div className={clsx('h-full rounded-full', pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-primary-500')}
                  style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
