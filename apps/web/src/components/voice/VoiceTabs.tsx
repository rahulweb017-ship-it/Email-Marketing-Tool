import { NavLink } from 'react-router-dom';
import { LayoutDashboard, PhoneCall, Bot, Megaphone, Smartphone } from 'lucide-react';
import clsx from 'clsx';

const tabs = [
  { to: '/calls', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/calls/log', label: 'Call log', icon: PhoneCall },
  { to: '/calls/agents', label: 'AI agents', icon: Bot },
  { to: '/calls/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/calls/numbers', label: 'Numbers', icon: Smartphone },
];

/** Section header + sub-navigation shared by every AI calling page. */
export default function VoiceTabs({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-700">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => clsx(
              'flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors',
              isActive
                ? 'border-violet-600 text-violet-700 dark:text-violet-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export const primaryBtn = 'flex items-center gap-2 px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 text-sm disabled:opacity-50';
export const secondaryBtn = 'flex items-center gap-2 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50';
export const inputCls = 'w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-violet-500';
export const labelCls = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';
export const cardCls = 'bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700';
