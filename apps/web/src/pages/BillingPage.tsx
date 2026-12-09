import { Link } from 'react-router-dom';
import { ArrowLeft, LogOut } from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import BillingPanel from '../components/billing/BillingPanel';

/**
 * Full-screen Plan & billing, where a paused organization (trial or paid period over) lands.
 * Only billing works while paused; nothing in the account is deleted.
 */
export default function BillingPage() {
  const { user, logout, isImpersonating, stopImpersonation } = useAuthStore();
  const paused = user?.billing?.state === 'paused';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <header className="border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <img src="/brand/logo.png" alt="Rabbit Growth" className="h-8 w-auto" />
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden sm:inline text-gray-500">{user?.org_name}</span>
            {isImpersonating ? (
              <button onClick={stopImpersonation} className="inline-flex items-center gap-1 text-amber-700 hover:underline">
                <ArrowLeft className="h-4 w-4" /> Return to Admin
              </button>
            ) : (
              <button onClick={logout} className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-800">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        {paused ? (
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Choose a plan to continue</h1>
            <p className="mt-1 text-gray-600 dark:text-gray-400">Your contacts, campaigns, chats and settings are all safe. Everything comes back the moment your plan is switched on.</p>
          </div>
        ) : (
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Plan & billing</h1>
            <Link to="/" className="inline-flex items-center gap-1 text-sm text-primary-600 hover:underline">
              <ArrowLeft className="h-4 w-4" /> Back to the app
            </Link>
          </div>
        )}
        <BillingPanel paused={paused} />
      </main>
    </div>
  );
}
