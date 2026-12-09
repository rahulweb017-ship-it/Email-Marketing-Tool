import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { getAiUsage, type AiUsage } from '../../api/ai';
import { isUnlimited } from '../../api/billing';

/** Small "x of y AI credits left" line; refreshes whenever `refreshKey` changes. */
export default function AiCreditsLine({ refreshKey = 0 }: { refreshKey?: number }) {
  const [usage, setUsage] = useState<AiUsage | null>(null);
  useEffect(() => { getAiUsage().then(setUsage).catch(() => setUsage(null)); }, [refreshKey]);
  if (!usage) return null;
  if (isUnlimited(usage.limit)) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <Sparkles className="h-3.5 w-3.5 text-rose-500" /> Unlimited AI credits
      </p>
    );
  }
  const left = Math.max(0, usage.limit - usage.used);
  const low = usage.limit <= 0 || left < usage.limit * 0.1;
  return (
    <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
      <Sparkles className="h-3.5 w-3.5 text-rose-500" />
      {usage.limit > 0 ? `${left.toLocaleString()} of ${usage.limit.toLocaleString()} AI credits left this month` : 'AI is not included in your plan'}
      {low && <Link to="/settings?tab=billing" className="text-primary-600 hover:underline">Get more</Link>}
    </p>
  );
}
