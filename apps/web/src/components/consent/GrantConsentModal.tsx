import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import Modal from '../ui/Modal';
import { ButtonSpinner } from '../ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import { bulkGrantConsent, type MarketingConsentType } from '../../api/consent';

const TYPES: { value: MarketingConsentType; label: string }[] = [
  { value: 'whatsapp_marketing', label: 'WhatsApp marketing messages' },
  { value: 'voice_marketing', label: 'AI marketing calls' },
  { value: 'email_marketing', label: 'Marketing emails' },
];

interface GrantConsentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDone?: () => void;
  /** Who to record consent for: every member of these lists, or these contacts. */
  listIds?: string[];
  contactIds?: string[];
  /** Short description of the target, e.g. "the list Leads" or "12 selected contacts". */
  targetLabel: string;
  defaultTypes?: MarketingConsentType[];
  /** Only offer these consent types (e.g. just WhatsApp from the WhatsApp campaign wizard). */
  types?: MarketingConsentType[];
}

/**
 * Records that people agreed to be contacted. The user must confirm they actually have that
 * consent: it is stored as an audit record (source "manual"), and people who replied STOP
 * or asked not to be called are skipped by the server.
 */
export default function GrantConsentModal({
  isOpen, onClose, onDone, listIds, contactIds, targetLabel, defaultTypes = ['whatsapp_marketing'], types,
}: GrantConsentModalProps) {
  const addToast = useToastStore((s) => s.addToast);
  const offered = TYPES.filter((t) => !types || types.includes(t.value));
  const [selected, setSelected] = useState<MarketingConsentType[]>(defaultTypes);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) { setSelected(defaultTypes); setConfirmed(false); }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setSaving(true);
    try {
      let granted = 0;
      for (const consent_type of selected) {
        if (contactIds?.length) {
          const { data } = await bulkGrantConsent({ consent_type, contact_ids: contactIds });
          granted += data.result.granted;
        }
        for (const list_id of listIds || []) {
          const { data } = await bulkGrantConsent({ consent_type, list_id });
          granted += data.result.granted;
        }
      }
      addToast(granted ? `Consent recorded for ${granted} contact record${granted === 1 ? '' : 's'}` : 'Everyone already had consent recorded', 'success');
      onDone?.();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data;
      addToast(msg?.message || msg?.error || 'Could not record consent', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Record consent" size="md" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-700 dark:text-gray-300">Cancel</button>
        <button onClick={submit} disabled={!confirmed || !selected.length || saving}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm disabled:opacity-50">
          {saving ? <ButtonSpinner /> : <ShieldCheck className="w-4 h-4" />}
          Record consent
        </button>
      </div>
    }>
      <div className="space-y-4 text-sm">
        <p className="text-gray-600 dark:text-gray-300">
          Record that the people in <strong>{targetLabel}</strong> agreed to receive:
        </p>
        <div className="space-y-2">
          {offered.map((t) => (
            <label key={t.value} className="flex items-center gap-2 cursor-pointer dark:text-gray-200">
              <input type="checkbox" checked={selected.includes(t.value)}
                onChange={(e) => setSelected(e.target.checked ? [...selected, t.value] : selected.filter((x) => x !== t.value))} />
              {t.label}
            </label>
          ))}
        </div>
        <label className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 cursor-pointer">
          <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>
            I confirm these people gave us permission to contact them this way (for example on a form, at purchase, or in a chat).
            Messaging people without consent can get your WhatsApp number banned.
          </span>
        </label>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          People who replied STOP or asked not to be called are skipped automatically.
        </p>
      </div>
    </Modal>
  );
}
