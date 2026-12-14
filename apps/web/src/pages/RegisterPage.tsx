import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Gift } from 'lucide-react';
import clsx from 'clsx';
import { useAuthStore } from '../stores/auth.store';
import { MODULE_ORDER, billingApi, formatINR, isFreePlan, quote, type ModuleKey, type Plan } from '../api/billing';

const MODULE_LABELS: Record<ModuleKey, string> = { email: 'Email', whatsapp: 'WhatsApp', social: 'Social media', voice: 'AI calling' };

export default function RegisterPage() {
  const [orgName, setOrgName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const register = useAuthStore((s) => s.register);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // The plan to try free for 14 days: from the pricing page link (?plan= or ?modules=), else Pro
  const initialModules = (params.get('modules') || '').split(',').filter((m): m is ModuleKey => (MODULE_ORDER as string[]).includes(m));
  const [planChoice, setPlanChoice] = useState<string>(initialModules.length ? 'custom' : (params.get('plan') || 'pro'));
  const [modules, setModules] = useState<ModuleKey[]>(initialModules.length ? initialModules : ['email', 'whatsapp']);
  const [plans, setPlans] = useState<Plan[]>([]);

  useEffect(() => { billingApi.plans().then(setPlans).catch(() => {}); }, []);
  const bundles = plans.filter((p) => p.kind === 'bundle');
  const custom = planChoice === 'custom';
  const choice = custom ? { modules } : { plan: planChoice };
  const toggleModule = (k: ModuleKey) =>
    setModules((m) => MODULE_ORDER.filter((x) => (x === k ? !m.includes(k) : m.includes(x))));
  const freeChoice = !custom && isFreePlan(bundles.find((b) => b.name === planChoice));
  const afterTrial = plans.length && (!custom || modules.length) ? quote(plans, choice, 'monthly') : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(orgName, name, email, password, choice);
      navigate('/welcome');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Registration failed';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 via-white to-brand-50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8"
      >
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.1 }}
          className="flex items-center justify-center gap-2 mb-8"
        >
          <h1><img src="/brand/logo.png" alt="Rabbit Growth" className="h-10 w-auto" /></h1>
        </motion.div>

        <h2 className="text-xl font-semibold text-center mb-6">Create your account</h2>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm"
          >
            {error}
          </motion.div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Organization name</label>
            <input type="text" value={orgName} onChange={(e) => setOrgName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Your name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500" required minLength={8} />
          </div>
          <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-3">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1">
              <Gift className="h-4 w-4 text-brand-600" /> {freeChoice ? 'Your plan' : 'Your 14-day free trial'}
            </label>
            <select value={planChoice} onChange={(e) => setPlanChoice(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-brand-500">
              {(bundles.length ? bundles : [{ name: 'starter', display_name: 'Starter' }, { name: 'pro', display_name: 'Pro' }, { name: 'enterprise', display_name: 'Enterprise' }] as Plan[]).map((b) => (
                <option key={b.name} value={b.name}>{b.display_name}{isFreePlan(b) ? ' — free forever, no trial needed' : b.price_monthly ? ` — ${formatINR(b.price_monthly)}/month after the trial` : ''}</option>
              ))}
              <option value="custom">Build your own — pick modules</option>
            </select>
            {custom && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {MODULE_ORDER.map((k) => (
                  <button key={k} type="button" onClick={() => toggleModule(k)}
                    className={clsx('rounded-full border px-3 py-1 text-xs font-medium',
                      modules.includes(k) ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 bg-white text-gray-600')}>
                    {MODULE_LABELS[k]}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1.5 text-xs text-gray-500">
              {freeChoice ? 'Free forever: 500 contacts and 2,000 emails a month. Upgrade any time.' : <>Free for 14 days, no card needed{afterTrial ? `; then ${formatINR(afterTrial)}/month if you continue` : ''}.</>} <Link to="/pricing" className="text-brand-600 hover:underline">Compare plans</Link>
            </p>
          </div>
          <motion.button
            type="submit"
            disabled={loading || (custom && modules.length === 0)}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            className="w-full py-2.5 bg-gradient-to-r from-brand-600 to-rose-600 text-white rounded-lg hover:from-brand-700 hover:to-rose-700 disabled:opacity-50 font-medium shadow-lg shadow-brand-200"
          >
            {loading ? 'Creating account...' : freeChoice ? 'Create free account' : 'Start free trial'}
          </motion.button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-6">
          Already have an account? <Link to="/login" className="text-brand-600 hover:underline font-medium">Sign in</Link>
        </p>
      </motion.div>
    </div>
  );
}
