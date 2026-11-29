import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, PhoneOff, User, Wrench } from 'lucide-react';
import clsx from 'clsx';
import { CallStatusBadge, OutcomeBadge } from '../../components/voice/VoiceBadges';
import { cardCls, secondaryBtn } from '../../components/voice/VoiceTabs';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import { LANGUAGES, apiError, displayPhone, formatDuration, getCall, hangupCall, type CallDetail } from '../../api/voice';
import { callerName } from './VoiceCallsPage';

const LIVE = new Set(['queued', 'dialing', 'ringing', 'in_progress']);
const FLAG_LABELS: Record<string, string> = {
  opt_out: 'Asked not to be called again',
  transferred: 'Transferred to your team',
  transfer_failed: 'Transfer failed',
  callback: 'Callback requested',
  lead_status: 'Lead status set to',
  temperature: 'Lead temperature',
  notes: 'Notes for your team',
};
const END_REASONS: Record<string, string> = {
  agent_ended: 'The agent ended the call',
  caller_hung_up: 'The caller hung up',
  stream_closed: 'Call disconnected',
  time_limit: 'Reached the longest allowed call time',
  caller_requested: 'Transferred to a person',
  hung_up_by_user: 'Ended from the dashboard',
  canceled_by_user: 'Cancelled before it connected',
  campaign_deleted: 'Campaign was deleted before this call',
};

function flagValue(key: string, v: unknown): string {
  if (v === true) return 'Yes';
  if (Array.isArray(v)) return v.join(' · ');
  if (key === 'callback' && v && typeof v === 'object') {
    const cb = v as { when?: string; notes?: string | null };
    return [cb.when, cb.notes].filter(Boolean).join(' · ');
  }
  return String(v);
}

function at(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function VoiceCallDetailPage() {
  const { id } = useParams<{ id: string }>();
  const addToast = useToastStore((s) => s.addToast);
  const [call, setCall] = useState<CallDetail | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [ending, setEnding] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try { setCall(await getCall(id)); } catch (err) { addToast(apiError(err, 'Could not load the call'), 'error'); }
  }, [id, addToast]);

  useEffect(() => { load(); }, [load]);
  const live = call ? LIVE.has(call.status) : false;
  // Keep polling for a while after hang-up too: the summary arrives a few seconds later.
  const awaitingSummary = call ? call.status === 'completed' && !call.summary && call.ended_at && Date.now() - new Date(call.ended_at).getTime() < 120_000 : false;
  useEffect(() => {
    if (!live && !awaitingSummary) return;
    const t = setInterval(load, live ? 2500 : 5000);
    return () => clearInterval(t);
  }, [live, awaitingSummary, load]);

  const end = async () => {
    if (!call) return;
    setEnding(true);
    try { await hangupCall(call.id); addToast('Ending the call', 'success'); await load(); }
    catch (err) { addToast(apiError(err, 'Could not end the call'), 'error'); }
    finally { setEnding(false); setConfirm(false); }
  };

  if (!call) return <PageLoader />;
  const c = call;
  const extracted = Object.entries(c.extracted || {}).filter(([, v]) => v !== null && v !== '');
  const flags = Object.entries(c.flags || {}).filter(([k, v]) => FLAG_LABELS[k] && v !== null && v !== false && v !== '');
  const details: Array<[string, React.ReactNode]> = [
    ['Direction', c.direction === 'inbound' ? 'Incoming' : 'Outgoing'],
    ['From', displayPhone(c.from_e164)],
    ['To', displayPhone(c.to_e164)],
    ['Agent', c.agent_name || '–'],
    ['Language', c.language ? LANGUAGES[c.language] || c.language : '–'],
    ['Length', formatDuration(c.duration_s)],
    ['Billed', `${c.billed_minutes || 0} min`],
    ['Avg reply time', c.avg_latency_ms ? `${(c.avg_latency_ms / 1000).toFixed(1)}s` : '–'],
    ['Attempt', String(c.attempt)],
    ['Ended', c.end_reason ? END_REASONS[c.end_reason] || c.end_reason.replace(/_/g, ' ') : '–'],
  ];

  return (
    <div>
      <Link to="/calls/log" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-3"><ArrowLeft className="h-4 w-4" /> Call log</Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{callerName(c)}</h1>
            <CallStatusBadge status={c.status} />
            <OutcomeBadge outcome={c.outcome} />
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {new Date(c.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            {c.campaign_name && c.campaign_id && <> · <Link to={`/calls/campaigns/${c.campaign_id}`} className="text-violet-600 hover:underline">{c.campaign_name}</Link></>}
            {c.contact_id && <> · <Link to={`/contacts/${c.contact_id}`} className="text-violet-600 hover:underline">Contact</Link></>}
            {c.lead_id && <> · <Link to="/leads" className="text-violet-600 hover:underline">Lead</Link></>}
          </p>
        </div>
        {live && c.source !== 'browser_test' && (
          <button onClick={() => setConfirm(true)} className={`${secondaryBtn} text-red-600 border-red-300`}><PhoneOff className="h-4 w-4" /> End call</button>
        )}
      </div>

      {c.error && <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-sm text-red-700 dark:text-red-300">{c.error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {(c.summary || awaitingSummary) && (
            <div className={`${cardCls} p-5`}>
              <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">Summary</h2>
              {c.summary ? <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">{c.summary}</p> : <p className="text-sm text-gray-500 animate-pulse">Writing the summary…</p>}
              {c.sentiment && <p className="text-xs text-gray-500 mt-2">Caller mood: {c.sentiment}</p>}
            </div>
          )}

          {c.recording_url && (
            <div className={`${cardCls} p-5`}>
              <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">Recording</h2>
              <audio controls src={c.recording_url} className="w-full" preload="none" />
            </div>
          )}

          <div className={`${cardCls} p-5`}>
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Conversation {live && <span className="ml-2 text-xs font-normal text-green-600 animate-pulse">live</span>}</h2>
            {c.turns.length === 0 ? (
              <p className="text-sm text-gray-500">{live ? 'Waiting for the call to connect…' : 'Nothing was said on this call.'}</p>
            ) : (
              <div className="space-y-3">
                {c.turns.map((t) => t.role === 'tool' ? (
                  <div key={t.id} className="flex items-center gap-2 text-xs text-gray-500 justify-center">
                    <Wrench className="h-3 w-3" /> {t.text} <span className="text-gray-400">{at(t.at_ms)}</span>
                  </div>
                ) : (
                  <div key={t.id} className={clsx('flex gap-2', t.role === 'user' && 'flex-row-reverse')}>
                    <div className={clsx('h-7 w-7 rounded-full flex items-center justify-center shrink-0', t.role === 'agent' ? 'bg-violet-100 text-violet-600 dark:bg-violet-900/40' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300')}>
                      {t.role === 'agent' ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                    </div>
                    <div className={clsx('max-w-[80%] rounded-2xl px-3 py-2 text-sm', t.role === 'agent' ? 'bg-violet-50 dark:bg-violet-900/20 text-gray-800 dark:text-gray-100' : 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100')}>
                      <p>{t.text}{t.interrupted && <span className="text-xs text-gray-400"> (interrupted)</span>}</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {at(t.at_ms)}{t.language && t.language !== c.language ? ` · ${LANGUAGES[t.language] || t.language}` : ''}{t.latency_ms ? ` · replied in ${(t.latency_ms / 1000).toFixed(1)}s` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {(extracted.length > 0 || flags.length > 0) && (
            <div className={`${cardCls} p-5`}>
              <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Collected on the call</h2>
              <dl className="space-y-2 text-sm">
                {extracted.map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-gray-500">{k.replace(/_/g, ' ')}</dt><dd className="text-gray-900 dark:text-gray-100">{String(v)}</dd></div>
                ))}
                {flags.map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-gray-500">{FLAG_LABELS[k]}</dt><dd className="text-gray-900 dark:text-gray-100">{flagValue(k, v)}</dd></div>
                ))}
              </dl>
            </div>
          )}

          <div className={`${cardCls} p-5`}>
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Details</h2>
            <dl className="space-y-2 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-gray-500">{k}</dt><dd className="text-gray-900 dark:text-gray-100 text-right">{v}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <ConfirmDialog isOpen={confirm} onClose={() => setConfirm(false)} onConfirm={end} loading={ending}
        title="End this call?" message="The caller will be disconnected right away." confirmLabel="End call" />
    </div>
  );
}
