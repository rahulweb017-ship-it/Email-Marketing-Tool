import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Power } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { MODULES, moduleForPath, useModules } from '../config/modules';

/**
 * Shows a "switched off" page instead of a module's pages when the organization turned that module off
 * (or the plan doesn't include it). Admins can switch it back on from here.
 */
export default function ModuleGate({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { modules, isOn } = useModules();
  const user = useAuthStore((s) => s.user);
  const loadUser = useAuthStore((s) => s.loadUser);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const key = moduleForPath(pathname);
  if (!key || isOn(key)) return <>{children}</>;

  const info = MODULES.find((m) => m.key === key)!;
  const inPlan = modules?.[key]?.in_plan !== false;
  const isAdmin = user?.role === 'admin';

  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      await api.put('/organization/modules', { [key]: true });
      await loadUser();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Could not switch it on');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto mt-16 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 dark:bg-gray-800">
        <info.icon className="h-7 w-7 text-gray-400" />
      </div>
      <h1 className="mt-4 text-xl font-semibold text-gray-900 dark:text-gray-100">
        {inPlan ? `${info.label} is switched off` : `${info.label} isn't in your plan`}
      </h1>
      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
        {!inPlan
          ? 'Choose a plan that includes it to use it. Nothing you made here was deleted.'
          : isAdmin
            ? 'Your organization switched this off to keep the app simple. Nothing in it was deleted, and anything already scheduled kept running.'
            : 'An admin in your organization switched this off. Ask them to turn it on in Settings → Modules.'}
      </p>
      {inPlan && isAdmin && (
        <div className="mt-5 flex justify-center gap-2">
          <button onClick={turnOn} disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
            <Power className="h-4 w-4" /> {busy ? 'Switching on…' : `Switch ${info.label} on`}
          </button>
          <Link to="/settings?tab=modules" className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300">
            All modules
          </Link>
        </div>
      )}
      {!inPlan && (
        <div className="mt-5 flex justify-center">
          <Link to="/settings?tab=billing" className="px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700">
            {isAdmin ? 'See plans' : 'Plan & billing'}
          </Link>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
