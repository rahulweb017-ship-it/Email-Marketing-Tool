import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Headphones, Mic, PhoneOff } from 'lucide-react';
import Modal from '../ui/Modal';
import { useToastStore } from '../../stores/toast.store';
import { apiError, getCall, startBrowserTest, type CallDetail, type VoiceAgent } from '../../api/voice';
import { BrowserCall, type BrowserCallState } from '../../utils/browserCall';
import { inputCls, labelCls, primaryBtn, secondaryBtn } from './VoiceTabs';

type Phase = 'setup' | BrowserCallState;

/** Talk to an agent through the computer's mic and speakers, without a phone line. */
export default function BrowserTestModal({ agent, onClose }: { agent: VoiceAgent | null; onClose: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [phase, setPhase] = useState<Phase>('setup');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [callId, setCallId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [level, setLevel] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const callRef = useRef<BrowserCall | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  const hasWhatsApp = !!agent?.whatsapp_account_id && (agent?.whatsapp_messages.length || 0) > 0;

  // Fresh state each time the window opens; hang up if it closes mid-call.
  useEffect(() => {
    if (!agent) return;
    setPhase('setup'); setCallId(null); setDetail(null); setStartedAt(null); setLevel(0); setAgentSpeaking(false);
    return () => { callRef.current?.stop(); callRef.current = null; };
  }, [agent]);

  // Live transcript: the gateway writes each turn to the call record as it happens.
  const refresh = useCallback(async () => {
    if (!callId) return;
    try { setDetail(await getCall(callId)); } catch { /* keep the last copy */ }
  }, [callId]);
  useEffect(() => {
    if (!callId) return;
    void refresh();
    if (phase === 'ended') {
      // The summary is written a few seconds after hang-up.
      const t = window.setTimeout(refresh, 12_000);
      return () => window.clearTimeout(t);
    }
    const t = window.setInterval(refresh, 1500);
    return () => window.clearInterval(t);
  }, [callId, phase, refresh]);

  useEffect(() => {
    if (phase !== 'live') return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' });
  }, [detail?.turns.length]);

  const start = async () => {
    if (!agent) return;
    setBusy(true);
    let failed = false;
    const call = new BrowserCall({
      onState: (s) => {
        // A failure before the call exists goes back to the form instead of "Call ended"
        setPhase(s === 'ended' && failed ? 'setup' : s);
        if (s === 'live') setStartedAt(Date.now());
        if (s === 'ended') callRef.current = null;
      },
      onAgentSpeaking: setAgentSpeaking,
      onLevel: setLevel,
      onError: (msg) => addToast(msg, 'error'),
    });
    callRef.current = call;
    try {
      // Mic first: no call is created (or minutes held) if the browser refuses it
      failed = true;
      if (!(await call.prepare())) { setPhase('setup'); return; }
      const { call_id, stream_path } = await startBrowserTest(agent.id, hasWhatsApp ? phone : null);
      failed = false;
      setCallId(call_id);
      call.connect(stream_path);
    } catch (err) {
      addToast(apiError(err, 'Could not start the test'), 'error');
      call.stop();
      setPhase('setup');
    } finally {
      setBusy(false);
    }
  };

  const hangUp = () => callRef.current?.stop();

  const close = () => { callRef.current?.stop(); onClose(); };

  const seconds = startedAt ? Math.max(0, Math.floor(((phase === 'live' ? now : Date.now()) - startedAt) / 1000)) : 0;
  const turns = detail?.turns || [];

  return (
    <Modal isOpen={!!agent} onClose={close} title={`Talk to ${agent?.name || 'agent'}`} size="lg"
      footer={<div className="flex items-center justify-end gap-2">
        {phase === 'setup' && <>
          <button onClick={close} className={secondaryBtn}>Cancel</button>
          <button onClick={start} disabled={busy} className={primaryBtn}><Mic className="h-4 w-4" />{busy ? 'Starting…' : 'Start talking'}</button>
        </>}
        {(phase === 'connecting' || phase === 'live') && (
          <button onClick={hangUp} className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm">
            <PhoneOff className="h-4 w-4" /> Hang up
          </button>
        )}
        {phase === 'ended' && <>
          {callId && <Link to={`/calls/log/${callId}`} onClick={onClose} className={secondaryBtn}>Open call record</Link>}
          <button onClick={close} className={primaryBtn}>Done</button>
        </>}
      </div>}>
      {phase === 'setup' ? (
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Talk to the agent with your computer's microphone, the same way a customer would on the phone. It uses the real speech and AI,
            so it counts toward your monthly call minutes, but no phone line is needed and no lead is created.
          </p>
          <div className="flex gap-3 p-3 rounded-lg bg-violet-50 dark:bg-violet-900/20 text-sm text-violet-900 dark:text-violet-200">
            <Headphones className="h-5 w-5 shrink-0" />
            <span>Use headphones if you can. Through speakers the agent may hear itself and think you interrupted.</span>
          </div>
          {hasWhatsApp && (
            <div>
              <label className={labelCls}>Your WhatsApp number (optional)</label>
              <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" inputMode="tel" />
              <p className="text-xs text-gray-500 mt-1">
                This agent can send WhatsApp messages during calls. Add your number to receive them for real; leave it empty and they are only simulated.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${agentSpeaking ? 'bg-violet-600 text-white animate-pulse' : 'bg-violet-100 dark:bg-violet-900/40 text-violet-600'}`}>
              <Mic className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                {phase === 'connecting' ? 'Connecting…' : phase === 'live' ? (agentSpeaking ? `${agent?.agent_name || 'Agent'} is speaking` : 'Listening') : 'Call ended'}
              </div>
              <div className="text-xs text-gray-500">
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                {detail?.avg_latency_ms ? ` · replies in about ${(detail.avg_latency_ms / 1000).toFixed(1)} s` : ''}
              </div>
              {phase === 'live' && (
                <div className="mt-2 h-1.5 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden" title="Your microphone level">
                  <div className="h-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
                </div>
              )}
            </div>
          </div>

          <div ref={transcriptRef} className="h-72 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2 bg-gray-50 dark:bg-gray-900/40">
            {turns.length === 0 && <p className="text-sm text-gray-500 text-center mt-24">{phase === 'ended' ? 'Nothing was said.' : 'The conversation appears here as you talk.'}</p>}
            {turns.map((t) => t.role === 'tool' ? (
              <div key={t.id} className="text-center text-xs text-gray-500">⚙ {t.text}</div>
            ) : (
              <div key={t.id} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm ${t.role === 'user'
                  ? 'bg-violet-600 text-white rounded-br-sm'
                  : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded-bl-sm'}`}>
                  {t.text}{t.interrupted && <span className="opacity-60"> (cut off)</span>}
                </div>
              </div>
            ))}
          </div>

          {phase === 'ended' && (
            <div className="text-sm text-gray-600 dark:text-gray-300">
              {detail?.summary
                ? <><span className="font-medium">Summary:</span> {detail.summary}</>
                : 'The summary and collected details appear on the call record in a few seconds.'}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
