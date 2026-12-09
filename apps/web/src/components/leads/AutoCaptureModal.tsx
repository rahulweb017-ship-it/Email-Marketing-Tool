// Auto-capture: people who reply to a WhatsApp campaign, tap one of its buttons, or click a link in an
// email campaign become leads by themselves.
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { useAuthStore } from '../../stores/auth.store';
import { useToastStore } from '../../stores/toast.store';
import { useModules } from '../../config/modules';
import { aiErrorMessage } from '../../api/ai';
import { getLeadRules, saveLeadRules, type LeadRules, type TeamMember } from '../../api/leads';
import { TemperatureChooser } from './leadUi';

export default function AutoCaptureModal({ isOpen, onClose, team }: { isOpen: boolean; onClose: () => void; team: TeamMember[] }) {
  const addToast = useToastStore((s) => s.addToast);
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const { isOn } = useModules();
  const [rules, setRules] = useState<LeadRules | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRules(null);
    getLeadRules().then(setRules).catch((err) => addToast(aiErrorMessage(err, 'Could not load auto-capture settings'), 'error'));
  }, [isOpen, addToast]);

  const save = async () => {
    if (!rules) return;
    setSaving(true);
    try {
      setRules(await saveLeadRules(rules));
      addToast('Auto-capture saved', 'success');
      onClose();
    } catch (err) {
      addToast(aiErrorMessage(err, 'Only admins can change auto-capture'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: 'wa_reply' | 'wa_button' | 'email_click', label: string, help: string, show: boolean) => show && rules && (
    <label key={key} className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
      <input type="checkbox" className="mt-0.5" checked={rules[key]} disabled={!isAdmin} onChange={(e) => setRules({ ...rules, [key]: e.target.checked })} />
      <span>
        <span className="block text-sm font-medium text-gray-900 dark:text-white">{label}</span>
        <span className="block text-xs text-gray-500">{help}</span>
      </span>
    </label>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Auto-capture leads from campaigns" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">{isAdmin ? 'Cancel' : 'Close'}</button>
        {isAdmin && (
          <button onClick={save} disabled={!rules || saving} className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}Save
          </button>
        )}
      </div>
    }>
      {!rules ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Turn interest into leads without marking each person by hand. Someone who already has an open lead gets a line in its history instead of a second lead.
            {!isAdmin && ' Only admins can change these settings.'}
          </p>
          <div className="space-y-2">
            {toggle('wa_reply', 'Replies to a WhatsApp campaign', 'Anyone who writes back after a campaign message (STOP replies are never counted).', isOn('whatsapp'))}
            {toggle('wa_button', 'Taps a button in a WhatsApp campaign', 'For example "Yes, call me" or "Send price list".', isOn('whatsapp'))}
            {toggle('email_click', 'Clicks a link in an email campaign', 'The first click from each person.', isOn('email'))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-gray-500">Start them as</p>
              <TemperatureChooser value={rules.temperature} disabled={!isAdmin} onChange={(t) => setRules({ ...rules, temperature: t ?? 'warm' })} />
              <p className="mt-1 text-xs text-gray-400">Rabbit AI can still raise or lower this as they chat.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-gray-500">Give them to</span>
              <select value={rules.assign_to || ''} disabled={!isAdmin} onChange={(e) => setRules({ ...rules, assign_to: e.target.value || null })}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200">
                <option value="">Nobody (unassigned)</option>
                {team.map((m) => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}
    </Modal>
  );
}
