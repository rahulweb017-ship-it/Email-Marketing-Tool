// Small shared pieces for leads: source badge, stage pill, temperature pill and chooser.
import { Inbox, MessageCircle, Mail, Globe, Share2, Megaphone, PenLine, Webhook, Flame, Phone, Store } from 'lucide-react';
import clsx from 'clsx';
import { TEMPERATURE_STYLES, stageColor, stageLabel, type Lead, type LeadSource, type Temperature } from '../../api/leads';

export const SOURCES: Record<LeadSource, { label: string; icon: typeof Inbox; color: string }> = {
  whatsapp: { label: 'WhatsApp', icon: MessageCircle, color: 'text-green-600 bg-green-50 dark:bg-green-900/30' },
  call: { label: 'AI call', icon: Phone, color: 'text-violet-600 bg-violet-50 dark:bg-violet-900/30' },
  email: { label: 'Email marketing', icon: Mail, color: 'text-blue-600 bg-blue-50 dark:bg-blue-900/30' },
  website: { label: 'Website', icon: Globe, color: 'text-sky-600 bg-sky-50 dark:bg-sky-900/30' },
  social: { label: 'Social', icon: Share2, color: 'text-pink-600 bg-pink-50 dark:bg-pink-900/30' },
  ads: { label: 'Ads', icon: Megaphone, color: 'text-orange-600 bg-orange-50 dark:bg-orange-900/30' },
  manual: { label: 'Added by team', icon: PenLine, color: 'text-gray-600 bg-gray-100 dark:bg-gray-700' },
  api: { label: 'Webhook / API', icon: Webhook, color: 'text-primary-600 bg-primary-50 dark:bg-primary-900/30' },
  indiamart: { label: 'IndiaMART', icon: Store, color: 'text-red-700 bg-red-50 dark:bg-red-900/30' },
  tradeindia: { label: 'TradeIndia', icon: Store, color: 'text-teal-700 bg-teal-50 dark:bg-teal-900/30' },
  justdial: { label: 'JustDial', icon: Store, color: 'text-orange-700 bg-orange-50 dark:bg-orange-900/30' },
};

export const leadName = (l: Pick<Lead, 'name' | 'email' | 'phone'>) => l.name || l.email || l.phone || 'Unknown';
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "2026-12-10T15:30" for a datetime-local input, in the browser's time zone */
export const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

/** Quick follow-up picks: later today, tomorrow 10am, in 3 days, next week */
export function followUpPresets(): { label: string; iso: string }[] {
  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const inHours = new Date(Date.now() + 3 * 3600_000);
  inHours.setMinutes(0, 0, 0);
  return [
    { label: 'In 3 hours', iso: inHours.toISOString() },
    { label: 'Tomorrow 10am', iso: at(1, 10) },
    { label: 'In 3 days', iso: at(3, 10) },
    { label: 'Next week', iso: at(7, 10) },
  ];
}

export const isOverdue = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() < Date.now();

export function SourceBadge({ source, detail }: { source: LeadSource; detail?: string | null }) {
  const s = SOURCES[source] || SOURCES.api;
  const Icon = s.icon;
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', s.color)} title={detail || undefined}>
      <Icon className="h-3 w-3" /> {s.label}
    </span>
  );
}

export function StagePill({ status }: { status: string }) {
  return <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', stageColor(status))}>{stageLabel(status)}</span>;
}

export function TemperaturePill({ lead }: { lead: Pick<Lead, 'score' | 'temperature'> & { temperature_set_by?: string | null } }) {
  if (!lead.temperature) return <span className="text-xs text-gray-400">Not scored</span>;
  const tone: Record<Temperature, string> = {
    hot: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200',
    warm: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200',
    cold: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-200',
  };
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold', tone[lead.temperature])}
      title={lead.temperature_set_by === 'user' ? 'Set by your team' : 'Suggested by Rabbit AI'}>
      {lead.temperature === 'hot' && <Flame className="h-3 w-3" />}
      {TEMPERATURE_STYLES[lead.temperature].label}{lead.score !== null && lead.temperature_set_by !== 'user' ? ` · ${lead.score}` : ''}
    </span>
  );
}

export function TemperatureChooser({ value, onChange, disabled }: { value: Temperature | null; onChange: (t: Temperature | null) => void; disabled?: boolean }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Temperature">
      {(Object.keys(TEMPERATURE_STYLES) as Temperature[]).map((t) => (
        <button key={t} type="button" disabled={disabled} aria-pressed={value === t}
          onClick={() => onChange(value === t ? null : t)}
          className={clsx('flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium disabled:opacity-50',
            value === t ? TEMPERATURE_STYLES[t].active : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700')}>
          {t === 'hot' && <Flame className="h-3 w-3" />}{TEMPERATURE_STYLES[t].label}
        </button>
      ))}
    </div>
  );
}
