import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { GOALS, MODULES, modulesForGoals, type GoalKey, type ModuleKey } from '../config/modules';

// What to do first, per module, on the last step
const NEXT_STEPS: Record<ModuleKey | 'contacts', { text: string; to: string }> = {
  contacts: { text: 'Import your contacts (CSV or one by one)', to: '/contacts' },
  email: { text: 'Set up email sending and send your first campaign', to: '/settings?tab=email-setup' },
  automations: { text: 'Create a welcome automation', to: '/automations' },
  whatsapp: { text: 'Connect your WhatsApp number', to: '/whatsapp/accounts' },
  voice: { text: 'Create your first AI calling agent', to: '/calls/agents' },
  social: { text: 'Connect your social accounts', to: '/social/accounts' },
  leads: { text: 'Connect a lead source (website form or ads)', to: '/leads' },
  copilot: { text: 'Ask Copilot for a marketing plan', to: '/copilot' },
};

const errorText = (err: any) => err?.response?.data?.message || err?.response?.data?.error || 'Something went wrong. Please try again.';

/** First-time setup for a new organization: goals → modules → next steps. */
export default function OnboardingPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const loadUser = useAuthStore((s) => s.loadUser);
  const [step, setStep] = useState(1);
  const [goals, setGoals] = useState<GoalKey[]>([]);
  const [chosen, setChosen] = useState<Set<ModuleKey>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inPlan = (key: ModuleKey) => user?.modules?.[key]?.in_plan !== false;

  const toggleGoal = (g: GoalKey) => setGoals((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  const toggleModule = (k: ModuleKey) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });

  const toModules = () => {
    setChosen(new Set([...modulesForGoals(goals)].filter(inPlan)));
    setStep(2);
  };

  const finish = async (everything: boolean) => {
    setSaving(true);
    setError('');
    try {
      await api.post('/organization/onboarding', everything
        ? { goals }
        : { goals, modules: Object.fromEntries(MODULES.map((m) => [m.key, chosen.has(m.key)])) });
      // The setup screen replaces the old welcome pop-up
      if (user) localStorage.setItem(`rg_welcome_seen:${user.id}`, '1');
      await loadUser();
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  const steps = useMemo(() => [
    NEXT_STEPS.contacts,
    ...MODULES.filter((m) => chosen.has(m.key)).map((m) => NEXT_STEPS[m.key]),
  ], [chosen]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex justify-center px-4 py-10">
      <div className="w-full max-w-3xl">
        <img src="/brand/logo.png" alt="Rabbit Growth" className="h-8 w-auto dark:hidden" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        <div className="mt-6 flex items-center gap-2 text-xs text-gray-500">
          {[1, 2, 3].map((n) => (
            <span key={n} className={clsx('h-1.5 w-10 rounded-full', n <= step ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-700')} />
          ))}
          <span className="ml-2">Step {step} of 3</span>
        </div>

        {step === 1 && (
          <>
            <h1 className="mt-4 text-2xl font-bold text-gray-900 dark:text-gray-100">
              Welcome{user?.name ? `, ${user.name.split(' ')[0]}` : ''}! What do you want to do?
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Pick everything that fits. We'll set up your menu and dashboard around it.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {GOALS.map((g) => {
                const picked = goals.includes(g.key);
                return (
                  <button key={g.key} onClick={() => toggleGoal(g.key)}
                    className={clsx('relative flex items-start gap-3 p-4 rounded-xl border text-left transition',
                      picked ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40' : 'border-gray-200 bg-white hover:border-gray-300 dark:border-gray-700 dark:bg-gray-800')}>
                    <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                      picked ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300')}>
                      <g.icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{g.title}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">{g.description}</div>
                    </div>
                    {picked && <Check className="absolute right-3 top-3 h-4 w-4 text-primary-600" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex items-center justify-between">
              <button onClick={() => finish(true)} disabled={saving} className="text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
                Skip, show me everything
              </button>
              <button onClick={toModules} disabled={goals.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
                Next <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="mt-4 text-2xl font-bold text-gray-900 dark:text-gray-100">Your modules</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              We switched on what your goals need. Change anything you like; you can also do it later in Settings → Modules.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {MODULES.map((m) => {
                const locked = !inPlan(m.key);
                const on = chosen.has(m.key) && !locked;
                return (
                  <button key={m.key} onClick={() => !locked && toggleModule(m.key)} disabled={locked}
                    className={clsx('flex items-start gap-3 p-4 rounded-xl border text-left disabled:cursor-not-allowed',
                      on ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800',
                      locked && 'opacity-60')}>
                    <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                      on ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-400 dark:bg-gray-700')}>
                      <m.icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{m.label}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">{m.description}</div>
                      {locked && <div className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><Lock className="h-3 w-3" /> Not in your plan · you can add it after setup</div>}
                    </div>
                    <span className={clsx('mt-1 inline-flex h-5 w-9 shrink-0 rounded-full transition-colors', on ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600')}>
                      <span className={clsx('mt-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0.5')} />
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-gray-400">Contacts, lists and segments are always on.</p>
            <div className="mt-8 flex items-center justify-between">
              <button onClick={() => setStep(1)} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <button onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700">
                Next <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="mt-4 text-2xl font-bold text-gray-900 dark:text-gray-100">You're set. Here's where to start</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Do them in any order. Everything is in the menu on the left.</p>
            <ol className="mt-6 space-y-2">
              {steps.map((s, i) => (
                <li key={s.to} className="flex items-center gap-3 p-4 rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700 text-sm font-semibold dark:bg-primary-900/50 dark:text-primary-300">{i + 1}</span>
                  <span className="text-sm text-gray-800 dark:text-gray-200">{s.text}</span>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex items-center justify-between">
              <button onClick={() => setStep(2)} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <button onClick={() => finish(false)} disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
                {saving ? 'Setting up…' : 'Go to my dashboard'} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
