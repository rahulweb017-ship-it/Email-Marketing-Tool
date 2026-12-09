import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, PhoneCall, PhoneIncoming, Timer, Gauge, Radio } from 'lucide-react';
import VoiceTabs, { cardCls, primaryBtn } from '../../components/voice/VoiceTabs';
import CallContactModal from '../../components/voice/CallContactModal';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import {
  LANGUAGES, OUTCOME_LABELS, apiError, formatDuration, getVoiceOverview, listVoiceAgents, listVoiceNumbers,
  type VoiceOverview,
} from '../../api/voice';

export default function VoiceDashboardPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [days, setDays] = useState(30);
  const [data, setData] = useState<VoiceOverview | null>(null);
  const [counts, setCounts] = useState({ agents: 0, numbers: 0 });
  const [calling, setCalling] = useState(false);

  useEffect(() => {
    Promise.all([getVoiceOverview(days), listVoiceAgents(), listVoiceNumbers()])
      .then(([o, a, n]) => { setData(o); setCounts({ agents: a.length, numbers: n.length }); })
      .catch((err) => addToast(apiError(err, 'Could not load AI calling overview'), 'error'));
  }, [days, addToast]);

  useEffect(() => {
    if (!data?.live_calls) return;
    const t = setInterval(() => getVoiceOverview(days).then(setData).catch(() => {}), 10_000);
    return () => clearInterval(t);
  }, [data?.live_calls, days]);

  if (!data) return <PageLoader />;
  const { totals, usage, setup } = data;
  const answerRate = totals.total ? Math.round((totals.answered / totals.total) * 100) : 0;
  const minutePct = usage.minutes_limit > 0 ? Math.min(100, Math.round((usage.minutes_used / usage.minutes_limit) * 100)) : 0;

  const steps = [
    { done: setup.speech_configured && setup.ai_configured, label: 'Voice and AI services are configured on the server', hint: !setup.speech_configured ? 'SARVAM_API_KEY is missing' : !setup.ai_configured ? 'AI key is missing' : undefined },
    { done: setup.public_url_ok, label: 'Server has a public https address for call webhooks', hint: setup.public_url_ok ? undefined : `Current: ${setup.public_url || 'not set'} (set PUBLIC_BASE_URL)` },
    { done: counts.numbers > 0, label: 'Connect a calling number', link: '/calls/numbers' },
    { done: counts.agents > 0, label: 'Create your first AI agent', link: '/calls/agents' },
  ];
  const setupDone = steps.every((s) => s.done);

  const tiles = [
    { label: 'Calls', value: totals.total.toLocaleString('en-IN'), icon: PhoneCall },
    { label: 'Answered', value: `${answerRate}%`, icon: PhoneIncoming },
    { label: 'Avg call', value: formatDuration(Math.round(totals.avg_duration_s)), icon: Timer },
    { label: 'Avg reply time', value: totals.avg_latency_ms ? `${(totals.avg_latency_ms / 1000).toFixed(1)}s` : '–', icon: Gauge },
    { label: 'Live now', value: String(data.live_calls), icon: Radio },
  ];

  const outcomes = Object.entries(data.by_outcome).sort((a, b) => b[1] - a[1]);
  const maxOutcome = Math.max(1, ...outcomes.map(([, v]) => v));
  const languages = Object.entries(data.by_language).sort((a, b) => b[1] - a[1]);
  const langTotal = languages.reduce((s, [, v]) => s + v, 0) || 1;

  return (
    <div>
      <VoiceTabs title="AI Calling" subtitle="Human-sounding AI phone calls in Hindi, English, Hinglish, Tamil, Telugu and Kannada"
        actions={<>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-sm">
            {[7, 30, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <button onClick={() => setCalling(true)} className={primaryBtn}><PhoneCall className="h-4 w-4" /> Test call</button>
        </>} />

      {!setupDone && (
        <div className={`${cardCls} p-5 mb-6`}>
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Get set up</h2>
          <ul className="space-y-2">
            {steps.map((s) => (
              <li key={s.label} className="flex items-start gap-2 text-sm">
                {s.done ? <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" /> : <Circle className="h-5 w-5 text-gray-300 shrink-0" />}
                <div>
                  {s.link && !s.done ? <Link to={s.link} className="text-violet-600 hover:underline">{s.label}</Link> : <span className={s.done ? 'text-gray-500' : 'text-gray-800 dark:text-gray-200'}>{s.label}</span>}
                  {!s.done && s.hint && <p className="text-xs text-gray-500">{s.hint}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        {tiles.map((t) => (
          <div key={t.label} className={`${cardCls} p-4`}>
            <div className="flex items-center gap-2 text-xs text-gray-500"><t.icon className="h-4 w-4 text-violet-500" /> {t.label}</div>
            <div className="text-2xl font-semibold text-gray-900 dark:text-gray-100 mt-1">{t.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`${cardCls} p-5`}>
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Minutes this month</h2>
          <div className="text-3xl font-semibold text-gray-900 dark:text-gray-100">
            {usage.minutes_used.toLocaleString('en-IN')}
            <span className="text-base font-normal text-gray-500"> / {usage.minutes_limit < 0 || usage.minutes_limit >= 1e11 ? 'unlimited' : usage.minutes_limit.toLocaleString('en-IN')}</span>
          </div>
          {usage.minutes_limit > 0 && usage.minutes_limit < 1e11 && (
            <div className="h-2 bg-gray-100 dark:bg-gray-700 rounded-full mt-3 overflow-hidden">
              <div className={`h-full ${minutePct > 90 ? 'bg-red-500' : 'bg-violet-500'}`} style={{ width: `${minutePct}%` }} />
            </div>
          )}
          <p className="text-xs text-gray-500 mt-3">Up to {usage.max_concurrent_calls} calls at once · {usage.max_voice_numbers} numbers on your plan. Billed per started minute.{' '}
            <Link to="/settings?tab=billing" className="text-primary-600 hover:underline">More minutes</Link></p>
        </div>

        <div className={`${cardCls} p-5`}>
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Outcomes</h2>
          {outcomes.length === 0 ? <p className="text-sm text-gray-500">No finished conversations yet.</p> : (
            <ul className="space-y-2">
              {outcomes.map(([k, v]) => (
                <li key={k}>
                  <div className="flex justify-between text-sm"><span className="text-gray-700 dark:text-gray-300">{OUTCOME_LABELS[k] || k}</span><span className="text-gray-500">{v}</span></div>
                  <div className="h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full mt-1"><div className="h-full bg-violet-500 rounded-full" style={{ width: `${(v / maxOutcome) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`${cardCls} p-5`}>
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Languages spoken</h2>
          {languages.length === 0 ? <p className="text-sm text-gray-500">No calls yet.</p> : (
            <ul className="space-y-2">
              {languages.map(([k, v]) => (
                <li key={k} className="flex justify-between text-sm">
                  <span className="text-gray-700 dark:text-gray-300">{LANGUAGES[k] || k}</span>
                  <span className="text-gray-500">{v} · {Math.round((v / langTotal) * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/calls/log" className="block text-sm text-violet-600 hover:underline mt-4">Open the call log →</Link>
        </div>
      </div>

      <CallContactModal open={calling} onClose={() => setCalling(false)} title="Test call" />
    </div>
  );
}
