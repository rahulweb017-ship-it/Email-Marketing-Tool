// Kanban board: one column per pipeline stage. Drag a card to move it; Lost asks why, Won asks the value.
import { useState } from 'react';
import { CalendarClock, Flame, User } from 'lucide-react';
import clsx from 'clsx';
import { useToastStore } from '../../stores/toast.store';
import { aiErrorMessage } from '../../api/ai';
import { LEAD_STAGES, TEMPERATURE_STYLES, formatMoney, updateLead, type Lead, type LeadStatus, type LeadUpdate } from '../../api/leads';
import { LostReasonModal, WonValueModal } from './LeadDrawer';
import { SourceBadge, isOverdue, leadName } from './leadUi';

export default function LeadBoard({ leads, onOpen, onMoved }: { leads: Lead[]; onOpen: (id: string) => void; onMoved: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [items, setItems] = useState<Lead[]>(leads);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<LeadStatus | null>(null);
  const [pending, setPending] = useState<{ lead: Lead; to: LeadStatus } | null>(null);
  const [prevLeads, setPrevLeads] = useState(leads);
  if (leads !== prevLeads) { setPrevLeads(leads); setItems(leads); }

  const move = async (lead: Lead, to: LeadStatus, extra: Partial<LeadUpdate> = {}) => {
    const before = items;
    setItems((list) => list.map((l) => (l.id === lead.id ? { ...l, status: to, ...(extra.value !== undefined ? { value: extra.value } : {}) } : l)));
    try {
      await updateLead(lead.id, { status: to, ...extra });
      onMoved();
    } catch (err) {
      setItems(before);
      addToast(aiErrorMessage(err, 'Could not move the lead'), 'error');
    }
  };

  const drop = (to: LeadStatus) => {
    const lead = items.find((l) => l.id === dragId);
    setDragId(null); setOverStage(null);
    if (!lead || lead.status === to) return;
    if (to === 'lost' || to === 'won') setPending({ lead, to });
    else move(lead, to);
  };

  return (
    <div className="flex gap-3 overflow-x-auto p-4">
      {LEAD_STAGES.map((stage) => {
        const cards = items.filter((l) => l.status === stage.value);
        const sum = cards.reduce((s, l) => s + (l.value != null ? Number(l.value) : 0), 0);
        return (
          <section key={stage.value} aria-label={`${stage.label} column`}
            onDragOver={(e) => { e.preventDefault(); setOverStage(stage.value); }}
            onDragLeave={() => setOverStage((s) => (s === stage.value ? null : s))}
            onDrop={(e) => { e.preventDefault(); drop(stage.value); }}
            className={clsx('flex w-64 shrink-0 flex-col rounded-xl bg-gray-50 dark:bg-gray-900/50 border',
              overStage === stage.value ? 'border-primary-400 ring-2 ring-primary-200 dark:ring-primary-800' : 'border-transparent')}>
            <header className="flex items-center justify-between px-3 py-2">
              <span className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold', stage.color)}>{stage.label} · {cards.length}</span>
              {sum > 0 && <span className="text-xs font-medium text-gray-500">{formatMoney(sum)}</span>}
            </header>
            <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
              {cards.map((l) => (
                <li key={l.id} draggable onDragStart={(e) => { setDragId(l.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDragId(null); setOverStage(null); }}
                  className={clsx('rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm cursor-grab active:cursor-grabbing', dragId === l.id && 'opacity-50')}>
                  <button type="button" onClick={() => onOpen(l.id)} className="block w-full p-2.5 text-left">
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-medium text-gray-900 dark:text-white">{leadName(l)}</span>
                      {l.temperature && (
                        <span title={TEMPERATURE_STYLES[l.temperature].label} className={clsx('mt-1 inline-flex h-2.5 w-2.5 shrink-0 rounded-full', TEMPERATURE_STYLES[l.temperature].dot)} />
                      )}
                    </div>
                    {l.company && <p className="truncate text-xs text-gray-500">{l.company}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <SourceBadge source={l.source} detail={l.source_detail} />
                      {l.value != null && <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{formatMoney(l.value, l.currency)}</span>}
                      {l.temperature === 'hot' && <Flame className="h-3.5 w-3.5 text-red-500" aria-label="Hot" />}
                    </div>
                    {(l.assigned_name || l.follow_up_at) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                        {l.assigned_name && <span className="inline-flex items-center gap-0.5"><User className="h-3 w-3" />{l.assigned_name}</span>}
                        {l.follow_up_at && stage.value !== 'won' && stage.value !== 'lost' && (
                          <span className={clsx('inline-flex items-center gap-0.5', isOverdue(l.follow_up_at) && 'font-medium text-red-600')}>
                            <CalendarClock className="h-3 w-3" />{new Date(l.follow_up_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                </li>
              ))}
              {cards.length === 0 && <li className="rounded-lg border border-dashed border-gray-200 dark:border-gray-700 p-3 text-center text-xs text-gray-400">Drop leads here</li>}
            </ul>
          </section>
        );
      })}
      <LostReasonModal isOpen={pending?.to === 'lost'} onClose={() => setPending(null)}
        onSave={(reason) => { if (pending) move(pending.lead, 'lost', { lost_reason: reason }); setPending(null); }} />
      <WonValueModal isOpen={pending?.to === 'won'} initial={pending?.lead.value != null ? String(Number(pending.lead.value)) : ''}
        onClose={() => setPending(null)}
        onSave={(value) => { if (pending) move(pending.lead, 'won', { value }); setPending(null); }} />
    </div>
  );
}
