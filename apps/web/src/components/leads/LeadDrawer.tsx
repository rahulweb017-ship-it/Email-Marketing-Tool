// The lead side panel: stage, temperature, value, owner, tags, follow-up, AI qualification, reply and history.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle, Mail, Sparkles, X, Loader2, UserPlus, Trash2, Copy, Send, RefreshCw, ExternalLink, CalendarClock, Tag, Megaphone,
} from 'lucide-react';
import clsx from 'clsx';
import api from '../../api/client';
import Modal from '../ui/Modal';
import AiCreditsLine from '../ai/AiCreditsLine';
import { useToastStore } from '../../stores/toast.store';
import { aiErrorMessage } from '../../api/ai';
import {
  LEAD_STAGES, addLeadNote, convertLead, deleteLead, formatMoney, getLead, qualifyLead, replyLeadWhatsApp, stageLabel, updateLead,
  type LeadDetail, type LeadStatus, type LeadUpdate, type TeamMember,
} from '../../api/leads';
import {
  SourceBadge, TemperatureChooser, TemperaturePill, followUpPresets, fromLocalInput, isOverdue, leadName, toLocalInput, when,
} from './leadUi';

const errMsg = (err: unknown, fallback: string) => aiErrorMessage(err, fallback);
const SUGGESTED: Record<string, LeadStatus> = { qualified: 'interested', unqualified: 'lost' };

export default function LeadDrawer({ id, team, onClose, onChanged }: { id: string; team: TeamMember[]; onClose: () => void; onChanged: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [convertOpen, setConvertOpen] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [runs, setRuns] = useState(0);
  const [value, setValue] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [followNote, setFollowNote] = useState('');

  useEffect(() => {
    setLead(null);
    getLead(id).then((l) => {
      setLead(l);
      setReply(l.ai_qualification?.reply_draft || '');
      setValue(l.value != null ? String(Number(l.value)) : '');
      setFollowNote(l.follow_up_note || '');
    }).catch((err) => { addToast(errMsg(err, 'Could not load the lead'), 'error'); onClose(); });
  }, [id, addToast, onClose]);

  const act = async (key: string, fn: () => Promise<LeadDetail>, ok?: string) => {
    setBusy(key);
    try {
      const l = await fn();
      setLead(l);
      if (key === 'qualify') { setReply(l.ai_qualification?.reply_draft || ''); setRuns((n) => n + 1); }
      if (ok) addToast(ok, 'success');
      onChanged();
      return l;
    } catch (err) {
      addToast(errMsg(err, 'Something went wrong'), 'error');
      return null;
    } finally {
      setBusy('');
    }
  };
  const patch = (input: Partial<LeadUpdate>, ok?: string) => act('patch', () => updateLead(id, input), ok);

  const setStage = (status: LeadStatus) => {
    if (status === 'lost') { setLostOpen(true); return; }
    patch({ status });
  };

  const saveValue = () => {
    const amount = value.trim() === '' ? null : Number(value);
    if (amount !== null && !Number.isFinite(amount)) { addToast('Enter a valid amount', 'error'); return; }
    const current = lead?.value != null ? Number(lead.value) : null;
    if (amount !== current) patch({ value: amount });
  };

  const addTag = () => {
    const t = tagInput.trim().toLowerCase();
    if (!t || !lead) return;
    setTagInput('');
    if (!lead.tags.includes(t)) patch({ tags: [...lead.tags, t] });
  };

  const remove = async () => {
    if (!window.confirm('Delete this lead and its history?')) return;
    try { await deleteLead(id); onChanged(); onClose(); } catch (err) { addToast(errMsg(err, 'Could not delete the lead'), 'error'); }
  };

  const q = lead?.ai_qualification;
  const suggested = q ? (SUGGESTED[q.suggested_status] ?? q.suggested_status) as LeadStatus : null;
  const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200';

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white dark:bg-gray-800 shadow-2xl" aria-label="Lead details">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 dark:border-gray-700 p-5">
          {lead ? (
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-gray-900 dark:text-white">{leadName(lead)}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-500">
                <SourceBadge source={lead.source} detail={lead.source_detail} />
                {lead.source_detail && <span>{lead.source_detail}</span>}
                <TemperaturePill lead={lead} />
              </div>
            </div>
          ) : <div className="h-10" />}
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>

        {!lead ? (
          <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Pipeline */}
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-medium text-gray-500">Stage</p>
                <div className="flex flex-wrap gap-1">
                  {LEAD_STAGES.map((s) => (
                    <button key={s.value} type="button" disabled={!!busy} onClick={() => s.value !== lead.status && setStage(s.value)}
                      aria-pressed={lead.status === s.value}
                      className={clsx('rounded-lg px-2.5 py-1 text-xs font-medium border disabled:opacity-60',
                        lead.status === s.value ? clsx(s.color, 'border-transparent ring-2 ring-offset-1 ring-primary-400 dark:ring-offset-gray-800')
                          : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700')}>
                      {s.label}
                    </button>
                  ))}
                </div>
                {lead.status === 'lost' && lead.lost_reason && <p className="mt-1.5 text-xs text-gray-500">Lost: {lead.lost_reason}</p>}
                {lead.status === 'won' && lead.won_at && <p className="mt-1.5 text-xs text-green-700 dark:text-green-300">Won on {when(lead.won_at)}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-gray-500">
                    How warm? {lead.temperature && <span className="font-normal">({lead.temperature_set_by === 'user' ? 'set by your team' : 'Rabbit AI'})</span>}
                  </p>
                  <TemperatureChooser value={lead.temperature} disabled={!!busy} onChange={(t) => patch({ temperature: t })} />
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-500">Deal value (₹)</span>
                  <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))}
                    onBlur={saveValue} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    placeholder="e.g. 25000" className={clsx(input, 'w-full py-1.5')} />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-500">Owner</span>
                  <select value={lead.assigned_to || ''} disabled={!!busy} onChange={(e) => patch({ assigned_to: e.target.value || null })}
                    className={clsx(input, 'w-full py-1.5')}>
                    <option value="">Unassigned</option>
                    {team.map((m) => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
                  </select>
                </label>
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-gray-500"><Tag className="h-3 w-3" /> Tags</p>
                  <div className="flex flex-wrap items-center gap-1">
                    {lead.tags.map((t) => (
                      <span key={t} className="inline-flex items-center gap-1 rounded-full bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-xs text-gray-700 dark:text-gray-200">
                        {t}
                        <button type="button" aria-label={`Remove tag ${t}`} onClick={() => patch({ tags: lead.tags.filter((x) => x !== t) })}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                    <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Add tag" aria-label="Add tag"
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} onBlur={addTag}
                      className="w-20 min-w-0 flex-1 border-0 bg-transparent px-1 py-0.5 text-xs focus:ring-0 dark:text-gray-200" />
                  </div>
                </div>
              </div>
              <div>
                <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-gray-500">
                  <CalendarClock className="h-3.5 w-3.5" /> Follow up
                  {lead.follow_up_at && isOverdue(lead.follow_up_at) && lead.status !== 'won' && lead.status !== 'lost' && <span className="text-red-600">· overdue</span>}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="datetime-local" aria-label="Follow-up time" value={toLocalInput(lead.follow_up_at)}
                    onChange={(e) => patch({ follow_up_at: fromLocalInput(e.target.value) })} className={clsx(input, 'py-1.5')} />
                  {followUpPresets().map((p) => (
                    <button key={p.label} type="button" onClick={() => patch({ follow_up_at: p.iso }, `Follow-up set: ${p.label.toLowerCase()}`)}
                      className="rounded-full border border-gray-200 dark:border-gray-600 px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">{p.label}</button>
                  ))}
                  {lead.follow_up_at && <button type="button" onClick={() => patch({ follow_up_at: null })} className="text-xs text-gray-500 hover:underline">Clear</button>}
                </div>
                {lead.follow_up_at && (
                  <input value={followNote} onChange={(e) => setFollowNote(e.target.value)} placeholder="What to follow up about (optional)"
                    onBlur={() => followNote !== (lead.follow_up_note || '') && patch({ follow_up_note: followNote.trim() || null })}
                    className={clsx(input, 'mt-2 w-full py-1.5')} />
                )}
                <p className="mt-1 text-xs text-gray-400">You'll get a notification when it's due.</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              {[['Email', lead.email], ['Phone', lead.phone], ['Company', lead.company], ['First seen', when(lead.created_at)]].map(([k, v]) => (
                <div key={k}><p className="text-xs text-gray-500">{k}</p><p className="truncate text-gray-900 dark:text-gray-100">{v || '-'}</p></div>
              ))}
            </div>
            {lead.campaign_name && (
              <p className="flex items-center gap-1.5 text-xs text-gray-500"><Megaphone className="h-3.5 w-3.5" /> From {lead.campaign_type === 'email' ? 'email' : 'WhatsApp'} campaign “{lead.campaign_name}”</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {lead.contact_id ? (
                <Link to={`/contacts/${lead.contact_id}`} className="flex items-center gap-1.5 px-3 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200">
                  <ExternalLink className="h-4 w-4" /> View contact
                </Link>
              ) : (
                <button onClick={() => setConvertOpen(true)} className="flex items-center gap-1.5 px-3 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200">
                  <UserPlus className="h-4 w-4" /> Save as contact
                </button>
              )}
              {lead.conversation_id && (
                <Link to={`/whatsapp/inbox?c=${lead.conversation_id}`} className="flex items-center gap-1.5 px-3 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200">
                  <MessageCircle className="h-4 w-4" /> Open chat
                </Link>
              )}
              <button onClick={remove} aria-label="Delete lead" className="ml-auto rounded-lg p-2 text-gray-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </div>

            {lead.message && (
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Latest message</p>
                <p className="whitespace-pre-wrap rounded-lg bg-gray-50 dark:bg-gray-900 p-3 text-sm text-gray-800 dark:text-gray-200">{lead.message}</p>
              </div>
            )}

            {(lead.sequence_next_at || lead.sequence_ended) && (
              <p className="rounded-lg bg-gray-50 dark:bg-gray-900 px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                {lead.sequence_next_at
                  ? `Follow-up messages: ${lead.sequence_step ?? 0} sent, next on ${new Date(lead.sequence_next_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
                  : `Follow-up messages stopped: ${lead.sequence_ended}`}
              </p>
            )}

            {lead.fields && Object.keys(lead.fields).length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">What we know</p>
                <dl className="divide-y divide-gray-100 dark:divide-gray-700 rounded-lg border border-gray-200 dark:border-gray-700 text-sm">
                  {Object.entries(lead.fields).map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-3 py-2">
                      <dt className="w-1/2 text-gray-500">{k}</dt>
                      <dd className="w-1/2 font-medium text-gray-900 dark:text-gray-100">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-900/10 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-800 dark:text-rose-200"><Sparkles className="h-4 w-4" /> AI qualification</p>
                <button onClick={() => act('qualify', () => qualifyLead(id), 'Lead qualified')} disabled={!!busy}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
                  {busy === 'qualify' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {q ? 'Re-qualify' : 'Qualify now'}
                </button>
              </div>
              {q ? (
                <div className="mt-3 space-y-3 text-sm text-gray-800 dark:text-gray-200">
                  <p>{q.summary}</p>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {[['Need', q.need], ['Budget', q.budget], ['Timeline', q.timeline]].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-white dark:bg-gray-800 p-2"><p className="text-gray-500">{k}</p><p className="font-medium">{v || 'Unknown'}</p></div>
                    ))}
                  </div>
                  <p><span className="font-medium">Next step:</span> {q.next_step}</p>
                  {q.missing_info.length > 0 && (
                    <div><p className="font-medium">Still to find out</p><ul className="mt-1 list-disc pl-5">{q.missing_info.map((m) => <li key={m}>{m}</li>)}</ul></div>
                  )}
                  {suggested && LEAD_STAGES.some((s) => s.value === suggested) && suggested !== lead.status && lead.status !== 'won' && (
                    <button onClick={() => setStage(suggested)} className="text-xs font-medium text-rose-700 dark:text-rose-300 hover:underline">
                      Rabbit AI suggests: move to {stageLabel(suggested).toLowerCase()}
                    </button>
                  )}
                  {lead.temperature_set_by === 'user' && <p className="text-xs text-gray-500">You set how warm this lead is, so Rabbit AI won't change it.</p>}
                </div>
              ) : (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Rabbit AI reads the enquiry, scores how likely they are to buy and drafts your reply. New leads with a message are qualified automatically.</p>
              )}
              <div className="mt-2"><AiCreditsLine refreshKey={runs} /></div>
            </div>

            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Reply</p>
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} placeholder="Write a follow-up message..."
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
              <div className="mt-2 flex flex-wrap gap-2">
                {lead.conversation_id && (
                  <button disabled={!reply.trim() || !!busy} onClick={() => act('reply', () => replyLeadWhatsApp(id, reply.trim()), 'Reply queued on WhatsApp')}
                    className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm text-white disabled:opacity-50">
                    <Send className="h-4 w-4" /> Send on WhatsApp
                  </button>
                )}
                {lead.email && (
                  <a href={`mailto:${lead.email}?body=${encodeURIComponent(reply)}`}
                    className="flex items-center gap-1.5 rounded-lg border dark:border-gray-600 px-3 py-2 text-sm text-gray-700 dark:text-gray-200">
                    <Mail className="h-4 w-4" /> Open in email
                  </a>
                )}
                <button disabled={!reply.trim()} onClick={() => { navigator.clipboard.writeText(reply).catch(() => {}); addToast('Reply copied', 'success'); }}
                  className="flex items-center gap-1.5 rounded-lg border dark:border-gray-600 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 disabled:opacity-50">
                  <Copy className="h-4 w-4" /> Copy
                </button>
              </div>
            </div>

            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Activity</p>
              <div className="flex gap-2">
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note..."
                  onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) act('note', () => addLeadNote(id, note.trim())).then(() => setNote('')); }}
                  className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
                <button disabled={!note.trim() || !!busy} onClick={() => act('note', () => addLeadNote(id, note.trim())).then(() => setNote(''))}
                  className="rounded-lg border dark:border-gray-600 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 disabled:opacity-50">Add</button>
              </div>
              <ol className="mt-3 space-y-3">
                {lead.events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <p className="text-xs text-gray-500">{eventLabel(e.type, e.body)} · {when(e.created_at)}{e.user_name ? ` · ${e.user_name}` : ''}</p>
                    {e.body && !['status', 'temperature', 'follow_up', 'assigned'].includes(e.type) && <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-200">{e.body}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </aside>
      {lead && (
        <>
          <ConvertModal isOpen={convertOpen} onClose={() => setConvertOpen(false)}
            onConvert={(lists) => act('convert', () => convertLead(id, lists), 'Saved as a contact').then(() => setConvertOpen(false))} />
          <LostReasonModal isOpen={lostOpen} onClose={() => setLostOpen(false)}
            onSave={(reason) => patch({ status: 'lost', lost_reason: reason }).then((l) => { if (l) setLostOpen(false); })} />
        </>
      )}
    </div>
  );
}

export function eventLabel(type: string, body: string | null) {
  switch (type) {
    case 'created': return 'Lead created';
    case 'message': return 'New message';
    case 'status': return body?.startsWith('lost:') ? `Marked lost (${body.slice(5).trim()})` : `Moved to ${stageLabel(body || 'new').toLowerCase()}`;
    case 'temperature': return body === 'cleared' ? 'Temperature cleared' : `Marked ${body}`;
    case 'assigned': return body || 'Owner changed';
    case 'follow_up': return body && body !== 'cleared' ? `Follow-up set for ${when(body)}` : 'Follow-up cleared';
    case 'qualified': return 'Qualified by Rabbit AI';
    case 'note': return 'Note';
    case 'converted': return 'Saved as a contact';
    case 'campaign': return 'Campaign';
    case 'automation': return 'Automation';
    case 'call': return 'AI call';
    default: return type;
  }
}

const LOST_REASONS = ['Too expensive', 'Went with a competitor', 'Not a fit', 'No response', 'Not interested now'];

export function LostReasonModal({ isOpen, onClose, onSave }: { isOpen: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (isOpen) setReason(''); }, [isOpen]);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Why was this lead lost?" size="sm" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={() => onSave(reason.trim())} disabled={!reason.trim()} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">Mark lost</button>
      </div>
    }>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {LOST_REASONS.map((r) => (
            <button key={r} type="button" onClick={() => setReason(r)}
              className={clsx('rounded-full border px-2.5 py-1 text-xs', reason === r ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-200' : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300')}>
              {r}
            </button>
          ))}
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type a reason" aria-label="Reason"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
        <p className="text-xs text-gray-500">Reasons show up on the lead so the team can learn from them.</p>
      </div>
    </Modal>
  );
}

export function WonValueModal({ isOpen, initial, onClose, onSave }: { isOpen: boolean; initial: string; onClose: () => void; onSave: (value: number | null) => void }) {
  const [value, setValue] = useState(initial);
  useEffect(() => { if (isOpen) setValue(initial); }, [isOpen, initial]);
  const amount = value.trim() === '' ? null : Number(value);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Mark as won" size="sm" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={() => onSave(amount)} disabled={amount !== null && !Number.isFinite(amount)} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm disabled:opacity-50">Mark won</button>
      </div>
    }>
      <label className="block text-sm">
        <span className="mb-1 block text-gray-700 dark:text-gray-300">Deal value (₹)</span>
        <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Optional"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
        {amount !== null && Number.isFinite(amount) && <span className="mt-1 block text-xs text-gray-500">{formatMoney(amount)}</span>}
      </label>
    </Modal>
  );
}

function ConvertModal({ isOpen, onClose, onConvert }: { isOpen: boolean; onClose: () => void; onConvert: (lists: string[]) => void }) {
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => {
    if (!isOpen) return;
    api.get('/lists', { params: { per_page: 100 } }).then(({ data }) => setLists(data.data || data || [])).catch(() => setLists([]));
  }, [isOpen]);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Save as contact" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={() => onConvert(chosen)} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm">Save contact</button>
      </div>
    }>
      <div className="space-y-3">
        <p className="text-sm text-gray-600 dark:text-gray-300">Creates a contact from this lead, or links the existing contact with the same email or phone. The lead stays in its stage. Only add them to marketing lists if they agreed to receive marketing.</p>
        {lists.length > 0 && (
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {lists.map((l) => (
              <label key={l.id} className="flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
                <input type="checkbox" checked={chosen.includes(l.id)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, l.id] : c.filter((x) => x !== l.id)))} />
                {l.name}
              </label>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
