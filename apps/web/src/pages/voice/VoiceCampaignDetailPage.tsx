import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pause, Pencil, Play, Rocket, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { CallStatusBadge, OutcomeBadge, VoiceCampaignBadge } from '../../components/voice/VoiceBadges';
import CampaignEditor from '../../components/voice/CampaignEditor';
import { cardCls, inputCls, primaryBtn, secondaryBtn } from '../../components/voice/VoiceTabs';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import GrantConsentModal from '../../components/consent/GrantConsentModal';
import Modal from '../../components/ui/Modal';
import Pagination from '../../components/ui/Pagination';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import {
  OUTCOME_LABELS, apiError, cancelVoiceCampaign, deleteVoiceCampaign, formatDuration, getVoiceCampaign, listCalls,
  pauseVoiceCampaign, previewVoiceCampaign, resumeVoiceCampaign, startVoiceCampaign,
  type CallRow, type VoiceCampaign,
} from '../../api/voice';
import { callerName } from './VoiceCallsPage';

const STATUS_FILTERS: Array<[string, string]> = [
  ['', 'All'], ['queued', 'Waiting'], ['in_progress', 'On call'], ['completed', 'Completed'], ['no_answer', 'No answer'], ['busy', 'Busy'], ['failed', 'Failed'],
];

export default function VoiceCampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [c, setC] = useState<VoiceCampaign | null>(null);
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewVoiceCampaign>> | null>(null);
  const [scheduleAt, setScheduleAt] = useState('');
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [camp, list] = await Promise.all([
        getVoiceCampaign(id),
        listCalls({ campaign_id: id, page, per_page: 25, status: status || undefined }),
      ]);
      setC(camp); setCalls(list.data); setTotal(list.total);
    } catch (err) { addToast(apiError(err, 'Could not load the campaign'), 'error'); }
  }, [id, page, status, addToast]);
  useEffect(() => { load(); }, [load]);

  const active = c ? ['queued', 'running'].includes(c.state) : false;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [active, load]);

  const openStart = async () => {
    if (!c) return;
    setStarting(true); setPreview(null); setScheduleAt('');
    try { setPreview(await previewVoiceCampaign(c.id)); }
    catch (err) { addToast(apiError(err, 'Could not count the audience'), 'error'); setStarting(false); }
  };

  const run = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try { await fn(); addToast(ok, 'success'); await load(); }
    catch (err) { addToast(apiError(err, fail), 'error'); }
    finally { setBusy(false); }
  };

  const start = () => run(async () => {
    await startVoiceCampaign(c!.id, scheduleAt ? new Date(scheduleAt).toISOString() : undefined);
    setStarting(false);
  }, scheduleAt ? 'Campaign scheduled' : 'Campaign started. Calls begin within a minute.', 'Could not start the campaign');

  const doConfirm = async () => {
    if (!c || !confirm) return;
    if (confirm === 'delete') {
      setBusy(true);
      try { await deleteVoiceCampaign(c.id); addToast('Campaign deleted', 'success'); navigate('/calls/campaigns'); }
      catch (err) { addToast(apiError(err, 'Could not delete the campaign'), 'error'); }
      finally { setBusy(false); setConfirm(null); }
      return;
    }
    await run(() => cancelVoiceCampaign(c.id), 'Campaign cancelled. Calls already in progress finish normally.', 'Could not cancel');
    setConfirm(null);
  };

  if (!c) return <PageLoader />;
  const s = c.stats || { queued: 0, live: 0, answered: 0, unanswered: 0, failed: 0, interested: 0, minutes: 0 };
  const done = s.answered + s.unanswered + s.failed;
  const pct = c.stat_total ? Math.round((done / c.stat_total) * 100) : 0;
  const editable = ['draft', 'scheduled'].includes(c.state);
  const tiles = [
    { label: 'People to call', value: c.stat_total },
    { label: 'Waiting', value: s.queued },
    { label: 'On call now', value: s.live },
    { label: 'Answered', value: s.answered },
    { label: 'No answer / busy', value: s.unanswered },
    { label: 'Interested', value: s.interested },
    { label: 'Minutes used', value: s.minutes },
  ];
  const outcomes = Object.entries(c.outcomes || {}).sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <Link to="/calls/campaigns" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-3"><ArrowLeft className="h-4 w-4" /> Campaigns</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{c.name}</h1>
            <VoiceCampaignBadge state={c.state} />
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {c.agent_name || 'No agent'} · from {c.number_e164 || 'no number'} · {c.window_start.slice(0, 5)}–{c.window_end.slice(0, 5)} IST
            {c.lists?.length ? ` · ${c.lists.map((l) => l.name).join(', ')}` : ''}
            {c.state === 'scheduled' && c.schedule_at ? ` · starts ${new Date(c.schedule_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
          </p>
          {c.failure_reason && <p className="text-sm text-red-600 mt-1">{c.failure_reason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && <button onClick={() => setEditing(true)} className={secondaryBtn}><Pencil className="h-4 w-4" /> Edit</button>}
          {c.state === 'draft' && <button onClick={openStart} className={primaryBtn}><Rocket className="h-4 w-4" /> Start</button>}
          {c.state === 'running' && <button disabled={busy} onClick={() => run(() => pauseVoiceCampaign(c.id), 'Paused. No new calls will start.', 'Could not pause')} className={secondaryBtn}><Pause className="h-4 w-4" /> Pause</button>}
          {c.state === 'paused' && <button disabled={busy} onClick={() => run(() => resumeVoiceCampaign(c.id), 'Resumed', 'Could not resume')} className={primaryBtn}><Play className="h-4 w-4" /> Resume</button>}
          {['scheduled', 'queued', 'running', 'paused'].includes(c.state) && <button onClick={() => setConfirm('cancel')} className={`${secondaryBtn} text-red-600`}><XCircle className="h-4 w-4" /> Cancel</button>}
          {!active && <button onClick={() => setConfirm('delete')} className="p-2 text-gray-400 hover:text-red-600" title="Delete"><Trash2 className="h-4 w-4" /></button>}
        </div>
      </div>

      {c.stat_total > 0 && (
        <div className={`${cardCls} p-4 mb-4`}>
          <div className="flex justify-between text-sm mb-2"><span className="text-gray-700 dark:text-gray-300">Progress</span><span className="text-gray-500">{done.toLocaleString('en-IN')} of {c.stat_total.toLocaleString('en-IN')} · {pct}%</span></div>
          <div className="h-2 bg-gray-100 dark:bg-gray-700 rounded-full"><div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
          {c.stat_skipped > 0 && <p className="text-xs text-gray-500 mt-2">{c.stat_skipped.toLocaleString('en-IN')} skipped (no phone number, opted out, or no call consent).</p>}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 mb-6">
        {tiles.map((t) => (
          <div key={t.label} className={`${cardCls} p-3`}>
            <div className="text-xs text-gray-500">{t.label}</div>
            <div className="text-xl font-semibold text-gray-900 dark:text-gray-100">{Number(t.value || 0).toLocaleString('en-IN')}</div>
          </div>
        ))}
      </div>

      {outcomes.length > 0 && (
        <div className={`${cardCls} p-4 mb-6 flex flex-wrap gap-4`}>
          {outcomes.map(([k, v]) => (
            <div key={k} className="text-sm"><span className="text-gray-500">{OUTCOME_LABELS[k] || k}:</span> <span className="font-medium text-gray-900 dark:text-gray-100">{v}</span></div>
          ))}
        </div>
      )}

      <div className={cardCls}>
        <div className="flex flex-wrap gap-1 p-3 border-b border-gray-100 dark:border-gray-700">
          {STATUS_FILTERS.map(([v, l]) => (
            <button key={v} onClick={() => { setStatus(v); setPage(1); }}
              className={`px-3 py-1 rounded-full text-xs ${status === v ? 'bg-violet-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>{l}</button>
          ))}
        </div>
        {calls.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">{c.state === 'draft' ? 'Calls appear here once the campaign starts.' : 'No calls in this view.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {calls.map((r) => (
                  <tr key={r.id} onClick={() => navigate(`/calls/log/${r.id}`)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40">
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100">{callerName(r)}<div className="text-xs font-normal text-gray-500">{r.to_e164}</div></td>
                    <td className="px-4 py-3"><CallStatusBadge status={r.status} />{r.attempt > 1 && <span className="ml-1 text-xs text-gray-400">try {r.attempt}</span>}</td>
                    <td className="px-4 py-3"><OutcomeBadge outcome={r.outcome} /></td>
                    <td className="px-4 py-3 hidden lg:table-cell max-w-md"><p className="truncate text-gray-600 dark:text-gray-300">{r.summary || r.error || ''}</p></td>
                    <td className="px-4 py-3 tabular-nums text-gray-500">{r.duration_s ? formatDuration(r.duration_s) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="p-3"><Pagination page={page} total={total} perPage={25} onPageChange={setPage} /></div>
      </div>

      <CampaignEditor open={editing} campaign={c} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />

      <Modal isOpen={starting} onClose={() => setStarting(false)} title="Start calling" size="sm"
        footer={<div className="flex justify-end gap-2">
          <button onClick={() => setStarting(false)} className={secondaryBtn}>Not yet</button>
          <button onClick={start} disabled={busy || !preview || preview.eligible === 0} className={primaryBtn}>
            <Rocket className="h-4 w-4" /> {scheduleAt ? 'Schedule' : 'Start now'}
          </button>
        </div>}>
        {!preview ? <p className="text-sm text-gray-500">Counting who will be called…</p> : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-700/40"><div className="text-xl font-semibold text-gray-900 dark:text-gray-100">{preview.list_members.toLocaleString('en-IN')}</div><div className="text-xs text-gray-500">in lists</div></div>
              <div className="p-3 rounded-lg bg-violet-50 dark:bg-violet-900/30"><div className="text-xl font-semibold text-violet-700 dark:text-violet-300">{preview.eligible.toLocaleString('en-IN')}</div><div className="text-xs text-gray-500">will be called</div></div>
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-700/40"><div className="text-xl font-semibold text-gray-900 dark:text-gray-100">{preview.skipped.toLocaleString('en-IN')}</div><div className="text-xs text-gray-500">skipped</div></div>
            </div>
            {preview.skipped_reasons && preview.skipped > 0 && (
              <p className="text-xs text-gray-500">
                Skipped: {[
                  preview.skipped_reasons.no_consent && `${preview.skipped_reasons.no_consent.toLocaleString('en-IN')} without call consent`,
                  preview.skipped_reasons.no_phone && `${preview.skipped_reasons.no_phone.toLocaleString('en-IN')} without a valid phone`,
                  preview.skipped_reasons.opted_out && `${preview.skipped_reasons.opted_out.toLocaleString('en-IN')} opted out`,
                  preview.skipped_reasons.duplicate_phone && `${preview.skipped_reasons.duplicate_phone.toLocaleString('en-IN')} sharing a number`,
                ].filter(Boolean).join(', ')}
              </p>
            )}
            {c.require_consent && (preview.skipped_reasons?.no_consent ?? 0) > 0 && (
              <button onClick={() => setConsentOpen(true)} className="flex items-center gap-1.5 text-violet-700 dark:text-violet-300 hover:underline">
                <ShieldCheck className="h-4 w-4" /> Record call consent for these lists
              </button>
            )}
            {preview.eligible === 0
              ? <p className="text-red-600">Nobody in these lists can be called. Check that contacts have phone numbers{c.require_consent ? ' and call consent' : ''}.</p>
              : <p className="text-gray-600 dark:text-gray-300">At {c.max_concurrent} calls at once this takes roughly {preview.estimated_hours < 1 ? 'under an hour' : `${Math.ceil(preview.estimated_hours)} calling hours`}. Calls pause outside {c.window_start.slice(0, 5)}–{c.window_end.slice(0, 5)} IST and continue the next day.</p>}
            <div>
              <label className="block text-xs text-gray-500 mb-1">Start later (optional)</label>
              <input type="datetime-local" className={inputCls} value={scheduleAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={(e) => setScheduleAt(e.target.value)} />
            </div>
          </div>
        )}
      </Modal>

      <GrantConsentModal isOpen={consentOpen} onClose={() => setConsentOpen(false)}
        onDone={async () => { try { setPreview(await previewVoiceCampaign(c.id)); } catch { /* keep old numbers */ } }}
        listIds={c.list_ids || c.lists?.map((l) => l.id) || []} types={['voice_marketing']} defaultTypes={['voice_marketing']}
        targetLabel={c.lists?.length === 1 ? `the list "${c.lists[0].name}"` : 'the lists in this campaign'} />

      <ConfirmDialog isOpen={!!confirm} onClose={() => setConfirm(null)} onConfirm={doConfirm} loading={busy}
        title={confirm === 'delete' ? 'Delete this campaign?' : 'Cancel this campaign?'}
        message={confirm === 'delete' ? 'The campaign is removed. Its calls stay in the call log.' : 'Calls that have not started yet will not be made. This cannot be undone.'}
        confirmLabel={confirm === 'delete' ? 'Delete' : 'Cancel campaign'} />
    </div>
  );
}
