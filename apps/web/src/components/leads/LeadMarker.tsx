// "Mark as lead" button / lead badge with a quick editor. Used in the WhatsApp inbox, contact pages
// and campaign result rows.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Target, Loader2, ExternalLink, X } from 'lucide-react';
import clsx from 'clsx';
import { useToastStore } from '../../stores/toast.store';
import { aiErrorMessage } from '../../api/ai';
import {
  LEAD_STAGES, TEMPERATURE_STYLES, formatMoney, lookupLeads, markLead, stageLabel,
  type LeadBadge, type LeadStatus, type Temperature,
} from '../../api/leads';
import { TemperatureChooser, followUpPresets, fromLocalInput, toLocalInput } from './leadUi';

interface Props {
  contactId?: string | null;
  conversationId?: string | null;
  campaign?: { type: 'email' | 'whatsapp'; id: string };
  /** Pass the lead from a batch lookup; undefined = look it up here */
  badge?: LeadBadge | null;
  onChange?: (badge: LeadBadge) => void;
  size?: 'sm' | 'md';
}

export default function LeadMarker({ contactId, conversationId, campaign, badge: given, onChange, size = 'md' }: Props) {
  const addToast = useToastStore((s) => s.addToast);
  const [badge, setBadge] = useState<LeadBadge | null>(given ?? null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const [temperature, setTemperature] = useState<Temperature | null>(null);
  const [status, setStatus] = useState<LeadStatus>('interested');
  const [value, setValue] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => { if (given !== undefined) setBadge(given); }, [given]);

  // Look up the person's lead when the parent didn't
  useEffect(() => {
    if (given !== undefined || (!contactId && !conversationId)) return;
    let cancelled = false;
    lookupLeads({ contact_ids: contactId ? [contactId] : [], conversation_ids: conversationId ? [conversationId] : [] })
      .then((rows) => { if (!cancelled) setBadge(rows[0] ?? null); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [contactId, conversationId, given]);

  const openEditor = () => {
    setTemperature(badge?.temperature ?? 'hot');
    setStatus(badge && badge.status !== 'won' && badge.status !== 'lost' ? badge.status : 'interested');
    setValue(badge?.value != null ? String(Number(badge.value)) : '');
    setFollowUp(toLocalInput(badge?.follow_up_at));
    setNote('');
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const place = () => {
      const r = btnRef.current!.getBoundingClientRect();
      const width = 320;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const height = popRef.current?.offsetHeight ?? 420;
      const below = r.bottom + 6;
      const top = below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 6) : below;
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current?.contains(e.target as Node) || btnRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const save = async () => {
    setSaving(true);
    try {
      const amount = value.trim() === '' ? null : Number(value);
      if (amount !== null && (!Number.isFinite(amount) || amount < 0)) throw new Error('Enter a valid amount');
      const lead = await markLead({
        contact_id: contactId || undefined,
        conversation_id: conversationId || undefined,
        temperature: temperature ?? undefined,
        status,
        value: amount,
        follow_up_at: followUp ? fromLocalInput(followUp) : null,
        note: note.trim() || undefined,
        campaign_type: campaign?.type,
        campaign_id: campaign?.id,
      });
      const next: LeadBadge = {
        id: lead.id, status: lead.status, temperature: lead.temperature, value: lead.value,
        contact_id: lead.contact_id, conversation_id: lead.conversation_id, follow_up_at: lead.follow_up_at,
      };
      setBadge(next);
      onChange?.(next);
      setOpen(false);
      addToast(badge ? 'Lead updated' : 'Marked as a lead', 'success');
    } catch (err) {
      addToast(err instanceof Error && err.message === 'Enter a valid amount' ? err.message : aiErrorMessage(err, 'Could not save the lead'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const small = size === 'sm';
  return (
    <>
      <button ref={btnRef} type="button" onClick={() => (open ? setOpen(false) : openEditor())}
        aria-expanded={open} aria-haspopup="dialog"
        className={clsx('inline-flex items-center gap-1.5 rounded-lg border font-medium whitespace-nowrap',
          small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1.5 text-sm',
          badge
            ? 'border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700'
            : 'border-dashed border-primary-400 text-primary-700 dark:text-primary-300 hover:bg-primary-50 dark:hover:bg-primary-900/20')}>
        {badge ? (
          <>
            {badge.temperature && <span className={clsx('h-2 w-2 rounded-full', TEMPERATURE_STYLES[badge.temperature].dot)} />}
            {badge.temperature ? `${TEMPERATURE_STYLES[badge.temperature].label} · ` : ''}{stageLabel(badge.status)}
          </>
        ) : (
          <><Target className={small ? 'h-3 w-3' : 'h-4 w-4'} /> Mark as lead</>
        )}
      </button>

      {open && (
        <div ref={popRef} role="dialog" aria-label={badge ? 'Edit lead' : 'Mark as lead'}
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: 320 }}
          className="z-50 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 shadow-xl text-left">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{badge ? 'Lead' : 'Mark as lead'}</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-gray-400 hover:text-gray-600"><X className="h-4 w-4" /></button>
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <p className="mb-1 text-xs text-gray-500">How warm?</p>
              <TemperatureChooser value={temperature} onChange={setTemperature} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">Stage</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as LeadStatus)}
                  className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200">
                  {LEAD_STAGES.filter((s) => s.value !== 'lost').map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">Deal value (₹)</span>
                <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Optional"
                  className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200" />
              </label>
            </div>
            <div>
              <label htmlFor="lm-follow" className="mb-1 block text-xs text-gray-500">Follow up</label>
              <input id="lm-follow" type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)}
                className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200" />
              <div className="mt-1 flex flex-wrap gap-1">
                {followUpPresets().map((p) => (
                  <button key={p.label} type="button" onClick={() => setFollowUp(toLocalInput(p.iso))}
                    className="rounded-full border border-gray-200 dark:border-gray-600 px-2 py-0.5 text-[11px] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">{p.label}</button>
                ))}
                {followUp && <button type="button" onClick={() => setFollowUp('')} className="px-1 text-[11px] text-gray-500 hover:underline">Clear</button>}
              </div>
            </div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Note for the team (optional)"
              className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-100" />
            {badge?.value != null && <p className="text-xs text-gray-500">Current value {formatMoney(badge.value)}</p>}
            {badge && (badge.status === 'won' || badge.status === 'lost') && (
              <p className="text-xs text-amber-700 dark:text-amber-300">Their last lead is {stageLabel(badge.status).toLowerCase()}. Saving starts a new lead.</p>
            )}
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            {badge ? (
              <Link to={`/leads?lead=${badge.id}`} className="flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline">
                <ExternalLink className="h-3.5 w-3.5" /> Open lead
              </Link>
            ) : <span />}
            <button type="button" onClick={save} disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{badge ? 'Save' : 'Mark as lead'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
