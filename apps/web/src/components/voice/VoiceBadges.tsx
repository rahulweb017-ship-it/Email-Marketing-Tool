import Badge from '../ui/Badge';
import { OUTCOME_LABELS } from '../../api/voice';

type Variant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const callStatus: Record<string, { label: string; variant: Variant; pulse?: boolean }> = {
  queued: { label: 'Queued', variant: 'neutral' },
  dialing: { label: 'Dialing', variant: 'info', pulse: true },
  ringing: { label: 'Ringing', variant: 'info', pulse: true },
  in_progress: { label: 'On call', variant: 'success', pulse: true },
  completed: { label: 'Completed', variant: 'success' },
  no_answer: { label: 'No answer', variant: 'warning' },
  busy: { label: 'Busy', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
  canceled: { label: 'Cancelled', variant: 'neutral' },
};

export function CallStatusBadge({ status }: { status: string }) {
  const s = callStatus[status] || { label: status, variant: 'neutral' as const };
  return <Badge variant={s.variant} pulse={s.pulse}>{s.label}</Badge>;
}

const outcomeVariant: Record<string, Variant> = {
  interested: 'success', callback_requested: 'info', transferred: 'info', completed: 'success',
  not_interested: 'neutral', no_conversation: 'neutral', voicemail: 'neutral', wrong_number: 'warning', do_not_call: 'danger',
};

export function OutcomeBadge({ outcome }: { outcome: string | null }) {
  if (!outcome) return <span className="text-xs text-gray-400">–</span>;
  return <Badge variant={outcomeVariant[outcome] || 'neutral'}>{OUTCOME_LABELS[outcome] || outcome}</Badge>;
}

const campaignState: Record<string, { label: string; variant: Variant; pulse?: boolean }> = {
  draft: { label: 'Draft', variant: 'neutral' },
  scheduled: { label: 'Scheduled', variant: 'info' },
  queued: { label: 'Preparing', variant: 'info', pulse: true },
  running: { label: 'Calling', variant: 'info', pulse: true },
  paused: { label: 'Paused', variant: 'warning' },
  done: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
  failed: { label: 'Failed', variant: 'danger' },
};

export function VoiceCampaignBadge({ state }: { state: string }) {
  const s = campaignState[state] || { label: state, variant: 'neutral' as const };
  return <Badge variant={s.variant} pulse={s.pulse}>{s.label}</Badge>;
}
