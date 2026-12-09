import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Lock } from 'lucide-react';
import api from '../../api/client';
import Modal from '../ui/Modal';
import { useAuthStore } from '../../stores/auth.store';
import { useToastStore } from '../../stores/toast.store';
import { MODULES, type ModuleInfo, type ModuleKey } from '../../config/modules';

interface ModuleState { key: ModuleKey; enabled: boolean; in_plan: boolean; switched_on: boolean }
interface ActiveItem { label: string; count: number }

const errorText = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;

/** Settings → Modules: switch app modules on or off for the whole organization. */
export default function ModulesPanel() {
  const addToast = useToastStore((s) => s.addToast);
  const user = useAuthStore((s) => s.user);
  const loadUser = useAuthStore((s) => s.loadUser);
  const isAdmin = user?.role === 'admin';
  const [states, setStates] = useState<Record<string, ModuleState>>({});
  const [busy, setBusy] = useState<ModuleKey | null>(null);
  const [confirm, setConfirm] = useState<{ module: ModuleInfo; items: ActiveItem[] } | null>(null);

  useEffect(() => {
    api.get<{ data: ModuleState[] }>('/organization/modules')
      .then((r) => setStates(Object.fromEntries(r.data.data.map((m) => [m.key, m]))))
      .catch((err) => addToast(errorText(err, 'Could not load modules'), 'error'));
  }, [addToast]);

  const save = async (key: ModuleKey, on: boolean) => {
    setBusy(key);
    try {
      const r = await api.put<{ data: ModuleState[] }>('/organization/modules', { [key]: on });
      setStates(Object.fromEntries(r.data.data.map((m) => [m.key, m])));
      await loadUser(); // sidebar and dashboard follow
      addToast(`${MODULES.find((m) => m.key === key)?.label} switched ${on ? 'on' : 'off'}`, 'success');
    } catch (err) {
      addToast(errorText(err, 'Could not change this module'), 'error');
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const toggle = async (m: ModuleInfo) => {
    const state = states[m.key];
    if (!state) return;
    if (state.switched_on) {
      // Before switching off, show what keeps running
      setBusy(m.key);
      try {
        const r = await api.get<{ data: ActiveItem[] }>(`/organization/modules/${m.key}/active`);
        setConfirm({ module: m, items: r.data.data });
      } catch {
        setConfirm({ module: m, items: [] });
      } finally {
        setBusy(null);
      }
    } else {
      save(m.key, true);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm p-6">
      <h2 className="text-lg font-semibold dark:text-gray-100">Modules</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
        Switch off what your team doesn't use. It disappears from the menu and dashboard for everyone. Nothing is deleted, and you can switch it back on any time.
        {!isAdmin && ' Only admins can change this.'}
      </p>
      <p className="text-xs text-gray-400 mt-1">Contacts, lists, segments and settings are always on.</p>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {MODULES.map((m) => {
          const s = states[m.key];
          const locked = s && !s.in_plan;
          const on = !!s?.switched_on && !locked;
          return (
            <div key={m.key} className={clsx('flex items-start gap-3 p-4 rounded-xl border',
              on ? 'border-primary-200 dark:border-primary-900 bg-primary-50/40 dark:bg-primary-950/20' : 'border-gray-200 dark:border-gray-700')}>
              <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                on ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300' : 'bg-gray-100 text-gray-400 dark:bg-gray-700')}>
                <m.icon className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{m.label}</div>
                <div className="text-xs text-gray-500 dark:text-gray-400">{m.description}</div>
                {locked && <div className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><Lock className="h-3 w-3" /> Not in your plan · <Link to="/settings?tab=billing" className="underline">Upgrade</Link></div>}
              </div>
              <button
                role="switch"
                aria-checked={on}
                aria-label={`${m.label} ${on ? 'on' : 'off'}`}
                disabled={!s || locked || !isAdmin || busy !== null}
                onClick={() => toggle(m)}
                className={clsx('relative mt-1 inline-flex h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                  on ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600')}>
                <span className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-5' : 'translate-x-0.5')} />
              </button>
            </div>
          );
        })}
      </div>

      <Modal isOpen={!!confirm} onClose={() => setConfirm(null)} title={confirm ? `Switch off ${confirm.module.label}?` : ''}
        footer={confirm ? (
          <div className="flex justify-end gap-2">
            <button onClick={() => setConfirm(null)} className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Keep it on</button>
            <button onClick={() => save(confirm.module.key, false)} disabled={busy !== null}
              className="px-4 py-2 text-sm rounded-lg bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900 disabled:opacity-50">
              Switch off
            </button>
          </div>
        ) : undefined}>
        {confirm && (
          <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            <p>It will be hidden from the menu and dashboard for your whole team, and nobody can create anything new in it. Your data stays, and switching it back on brings everything back.</p>
            {confirm.items.length > 0 ? (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200">
                <div className="font-medium mb-1">These keep running:</div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {confirm.items.map((i) => <li key={i.label}>{i.count} {i.label}</li>)}
                </ul>
                <div className="mt-2 text-xs">To stop them, pause or cancel them first, or switch the module back on later to manage them.</div>
              </div>
            ) : (
              <p className="text-gray-500">Nothing is running in it right now.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
