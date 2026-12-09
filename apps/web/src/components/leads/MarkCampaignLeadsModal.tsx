// Mark a campaign's engaged people (replied, clicked, tapped a button…) as leads in one go.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, CheckCircle2 } from 'lucide-react';
import clsx from 'clsx';
import Modal from '../ui/Modal';
import { useToastStore } from '../../stores/toast.store';
import { aiErrorMessage } from '../../api/ai';
import { markCampaignLeads, type Temperature } from '../../api/leads';
import { TemperatureChooser } from './leadUi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  campaignType: 'email' | 'whatsapp';
  campaignId: string;
  /** WhatsApp reply buttons on the campaign message */
  buttons?: string[];
  onDone?: () => void;
}

export default function MarkCampaignLeadsModal({ isOpen, onClose, campaignType, campaignId, buttons = [], onDone }: Props) {
  const addToast = useToastStore((s) => s.addToast);
  const options = campaignType === 'email'
    ? [{ value: 'clicked', label: 'Clicked a link' }, { value: 'opened', label: 'Opened the email' }]
    : [
      { value: 'replied', label: 'Replied' },
      ...buttons.map((b) => ({ value: `button:${b}`, label: `Tapped “${b}”` })),
      { value: 'read', label: 'Read it' },
    ];
  const firstOption = options[0].value;
  const [who, setWho] = useState(firstOption);
  const [temperature, setTemperature] = useState<Temperature>('warm');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number; total: number; capped: boolean } | null>(null);

  useEffect(() => { if (isOpen) { setResult(null); setWho(firstOption); } }, [isOpen, firstOption]);

  const run = async () => {
    setBusy(true);
    try {
      const r = await markCampaignLeads({ campaign_type: campaignType, campaign_id: campaignId, who, temperature });
      setResult(r);
      onDone?.();
    } catch (err) {
      addToast(aiErrorMessage(err, 'Could not mark leads'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Mark people as leads" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">{result ? 'Close' : 'Cancel'}</button>
        {!result && (
          <button onClick={run} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}Mark as leads
          </button>
        )}
      </div>
    }>
      {result ? (
        <div className="space-y-3 text-sm text-gray-700 dark:text-gray-200">
          <p className="flex items-center gap-2 font-medium text-green-700 dark:text-green-300"><CheckCircle2 className="h-5 w-5" /> {result.created.toLocaleString()} new {result.created === 1 ? 'lead' : 'leads'}</p>
          {result.skipped > 0 && <p>{result.skipped.toLocaleString()} skipped: they already have an open lead, or there was no phone or email to reach them.</p>}
          {result.total === 0 && <p>Nobody in this campaign matched that choice yet.</p>}
          {result.capped && <p className="text-amber-700 dark:text-amber-300">Up to 5,000 people are marked at a time. Run it again to mark the rest.</p>}
          <Link to="/leads" className="inline-block font-medium text-primary-600 hover:underline">Go to leads</Link>
        </div>
      ) : (
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">Who?</legend>
            <div className="flex flex-wrap gap-1.5">
              {options.map((o) => (
                <button key={o.value} type="button" onClick={() => setWho(o.value)} aria-pressed={who === o.value}
                  className={clsx('rounded-full border px-3 py-1 text-sm', who === o.value
                    ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-200'
                    : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300')}>
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <p className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">Mark them as</p>
            <TemperatureChooser value={temperature} onChange={(t) => setTemperature(t ?? 'warm')} />
          </div>
          <p className="text-xs text-gray-500">People who already have an open lead are left as they are. New leads start in the New stage and are linked to this campaign.</p>
        </div>
      )}
    </Modal>
  );
}
