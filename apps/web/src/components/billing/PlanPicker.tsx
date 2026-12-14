import clsx from 'clsx';
import { Check, Mail, MessageCircle, Phone, Share2 } from 'lucide-react';
import {
  MODULE_ORDER, cheaperBundle, formatINR, isFreePlan, priceOf, quote,
  type Cycle, type ModuleKey, type Plan, type Selection,
} from '../../api/billing';

export const MODULE_ICONS: Record<ModuleKey, typeof Mail> = {
  email: Mail, whatsapp: MessageCircle, social: Share2, voice: Phone,
};

export function CycleToggle({ cycle, onChange }: { cycle: Cycle; onChange: (c: Cycle) => void }) {
  return (
    <div className="inline-flex rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-1 text-sm">
      {(['monthly', 'yearly'] as Cycle[]).map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)}
          className={clsx('rounded-full px-4 py-1.5 font-medium transition-colors',
            cycle === c ? 'bg-primary-600 text-white' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900')}>
          {c === 'monthly' ? 'Monthly' : 'Yearly'}
          {c === 'yearly' && <span className={clsx('ml-1.5 text-xs', cycle === c ? 'text-white/80' : 'text-green-600')}>2 months free</span>}
        </button>
      ))}
    </div>
  );
}

export const sameSelection = (a: Selection | null, b: Selection | null) => {
  if (!a || !b) return false;
  if ('plan' in a && 'plan' in b) return a.plan === b.plan;
  if ('modules' in a && 'modules' in b) return [...a.modules].sort().join() === [...b.modules].sort().join();
  return false;
};

/** Pick one bundle (Starter / Pro / Enterprise) or build your own from single modules. */
export default function PlanPicker({ plans, value, onChange, cycle, current }: {
  plans: Plan[];
  value: Selection | null;
  onChange: (s: Selection) => void;
  cycle: Cycle;
  /** What the organization has now, marked "Current" */
  current?: Selection | null;
}) {
  const bundles = plans.filter((p) => p.kind === 'bundle');
  const modulePlans = MODULE_ORDER.map((k) => plans.find((p) => p.kind === 'module' && p.module_key === k)).filter(Boolean) as Plan[];
  const picked: ModuleKey[] = value && 'modules' in value ? value.modules : [];
  const building = !!value && 'modules' in value;
  const per = cycle === 'yearly' ? '/yr' : '/mo';

  const toggleModule = (k: ModuleKey) => {
    const next = picked.includes(k) ? picked.filter((m) => m !== k) : [...picked, k];
    onChange({ modules: MODULE_ORDER.filter((m) => next.includes(m)) });
  };
  const hint = building ? cheaperBundle(plans, picked, cycle) : null;

  return (
    <div className="space-y-5">
      <div className={clsx('grid gap-3 md:grid-cols-2', bundles.length > 3 ? 'xl:grid-cols-4' : 'lg:grid-cols-3')}>
        {bundles.map((b) => {
          const selected = !!value && 'plan' in value && value.plan === b.name;
          const isCurrent = !!current && 'plan' in current && current.plan === b.name;
          return (
            <button key={b.id} type="button" onClick={() => onChange({ plan: b.name })}
              className={clsx('relative text-left rounded-xl border-2 p-4 transition-colors bg-white dark:bg-gray-800',
                selected ? 'border-primary-600 ring-2 ring-primary-100 dark:ring-primary-900' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300')}>
              {b.name === 'pro' && <span className="absolute -top-2.5 right-3 rounded-full bg-primary-600 px-2 py-0.5 text-[11px] font-semibold text-white">Most popular</span>}
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gray-900 dark:text-gray-100">{b.display_name}</span>
                {isCurrent && <span className="text-[11px] rounded-full bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-gray-600 dark:text-gray-300">Current</span>}
              </div>
              <div className="mt-1">
                <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{isFreePlan(b) ? 'Free' : formatINR(priceOf(b, cycle))}</span>
                {!isFreePlan(b) && <span className="text-sm text-gray-500">{per}</span>}
              </div>
              {b.tagline && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{b.tagline}</p>}
              <ul className="mt-3 space-y-1">
                {b.highlights.slice(0, 6).map((h) => (
                  <li key={h} className="flex gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                    <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-green-600" />{h}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {modulePlans.length > 0 && (
        <div className={clsx('rounded-xl border-2 p-4 bg-white dark:bg-gray-800',
          building ? 'border-primary-600' : 'border-dashed border-gray-200 dark:border-gray-700')}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="font-semibold text-gray-900 dark:text-gray-100">Build your own</div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Pay only for what you use. Leads and Copilot are always included.</p>
            </div>
            {building && picked.length > 0 && (
              <div className="text-right">
                <span className="text-xl font-bold text-gray-900 dark:text-gray-100">{formatINR(quote(plans, { modules: picked }, cycle))}</span>
                <span className="text-sm text-gray-500">{per}</span>
              </div>
            )}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {modulePlans.map((m) => {
              const key = m.module_key!;
              const Icon = MODULE_ICONS[key];
              const on = picked.includes(key);
              return (
                <button key={m.id} type="button" onClick={() => toggleModule(key)}
                  className={clsx('flex items-start gap-2 rounded-lg border p-3 text-left transition-colors',
                    on ? 'border-primary-600 bg-primary-50 dark:bg-primary-900/20' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300')}>
                  <span className={clsx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                    on ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-300 dark:border-gray-600')}>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-gray-100">
                      <Icon className="h-4 w-4 text-gray-400" />{m.display_name.replace(/ only$/i, '')}
                    </span>
                    <span className="block text-xs text-gray-500">{formatINR(priceOf(m, cycle))}{per}</span>
                    {m.tagline && <span className="block text-[11px] text-gray-400 mt-0.5">{m.tagline}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {hint && (
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
              {hint.display_name} costs {formatINR(priceOf(hint, cycle))}{per} and includes all of these, with higher limits.{' '}
              <button type="button" className="underline font-medium" onClick={() => onChange({ plan: hint.name })}>Choose {hint.display_name}</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
