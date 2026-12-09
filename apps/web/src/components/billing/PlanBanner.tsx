import { Link } from 'react-router-dom';
import { Gift, CalendarClock } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';

const DAY = 24 * 60 * 60 * 1000;

/** Thin bar over every page: days left in the free trial, or in a paid plan's last week. */
export default function PlanBanner() {
  const billing = useAuthStore((s) => s.user?.billing);
  if (!billing?.period_end || (billing.state !== 'trial' && billing.state !== 'active')) return null;
  const left = Math.max(0, Math.ceil((new Date(billing.period_end).getTime() - Date.now()) / DAY));
  if (billing.state === 'active' && left > 7) return null;

  const trial = billing.state === 'trial';
  const urgent = left <= 3;
  const name = billing.plan_display_name || billing.addon_names?.join(' + ');
  const days = `${left} day${left === 1 ? '' : 's'}`;
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-sm ${urgent ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' : 'bg-primary-50 text-primary-900 dark:bg-primary-950/50 dark:text-primary-100'}`}>
      <span className="inline-flex items-center gap-1.5">
        {trial ? <Gift className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}
        {trial
          ? <>Free trial{name ? ` of ${name}` : ''}: <b>{left ? `${days} left` : 'ends today'}</b></>
          : <>Your plan ends in <b>{left ? days : 'less than a day'}</b></>}
      </span>
      <Link to="/settings?tab=billing" className="font-medium underline underline-offset-2">
        {trial ? 'Choose a plan' : 'Renew now'}
      </Link>
    </div>
  );
}
