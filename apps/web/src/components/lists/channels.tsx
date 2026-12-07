import { Mail, MessageCircle, PhoneCall } from 'lucide-react';

export type ListChannel = 'email' | 'whatsapp' | 'voice';

export const LIST_CHANNELS: { value: ListChannel; label: string; short: string; description: string; icon: typeof Mail; className: string }[] = [
  { value: 'email', label: 'Email marketing', short: 'Email', description: 'Email campaigns and automations', icon: Mail, className: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'whatsapp', label: 'WhatsApp marketing', short: 'WhatsApp', description: 'WhatsApp campaigns and automation steps', icon: MessageCircle, className: 'bg-green-50 text-green-700 border-green-200' },
  { value: 'voice', label: 'AI voice calls', short: 'AI calls', description: 'AI calling campaigns', icon: PhoneCall, className: 'bg-purple-50 text-purple-700 border-purple-200' },
];

/** Older API responses (or lists created before channels existed) count as email lists. */
export function listChannels(list: { channels?: unknown }): ListChannel[] {
  const raw = typeof list.channels === 'string' ? safeParse(list.channels) : list.channels;
  return Array.isArray(raw) && raw.length ? (raw as ListChannel[]) : ['email'];
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}

export function ChannelBadges({ channels }: { channels: ListChannel[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {LIST_CHANNELS.filter((c) => channels.includes(c.value)).map((c) => (
        <span key={c.value} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium ${c.className}`}>
          <c.icon className="w-3 h-3" />
          {c.short}
        </span>
      ))}
    </span>
  );
}
