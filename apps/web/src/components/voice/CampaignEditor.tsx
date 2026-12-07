import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../ui/Modal';
import api from '../../api/client';
import { useToastStore } from '../../stores/toast.store';
import {
  apiError, createVoiceCampaign, listVoiceAgents, listVoiceNumbers, updateVoiceCampaign,
  type CampaignInput, type VoiceAgent, type VoiceCampaign, type VoiceNumber,
} from '../../api/voice';
import { inputCls, labelCls, primaryBtn, secondaryBtn } from './VoiceTabs';

const BLANK: CampaignInput = {
  name: '', agent_id: '', number_id: '', list_ids: [], call_type: 'transactional', require_consent: true,
  window_start: '10:00', window_end: '19:00', max_concurrent: 2, max_attempts: 2, retry_delay_min: 60,
};

export default function CampaignEditor({ open, campaign, onClose, onSaved }: {
  open: boolean; campaign: VoiceCampaign | null; onClose: () => void; onSaved: (c: VoiceCampaign) => void;
}) {
  const addToast = useToastStore((s) => s.addToast);
  const [form, setForm] = useState<CampaignInput>(BLANK);
  const [agents, setAgents] = useState<VoiceAgent[]>([]);
  const [numbers, setNumbers] = useState<VoiceNumber[]>([]);
  const [lists, setLists] = useState<Array<{ id: string; name: string; contact_count?: number; contact_count_phone?: number }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.all([listVoiceAgents(), listVoiceNumbers(), api.get('/lists', { params: { per_page: 100, channel: 'voice' } })])
      .then(([a, n, l]) => {
        const activeAgents = a.filter((x) => x.is_active);
        const activeNumbers = n.filter((x) => x.is_active);
        setAgents(activeAgents);
        setNumbers(activeNumbers);
        setLists(l.data?.data || l.data || []);
        setForm(campaign ? {
          name: campaign.name, agent_id: campaign.agent_id || '', number_id: campaign.number_id || '',
          list_ids: campaign.list_ids || campaign.lists?.map((x) => x.id) || [], call_type: campaign.call_type,
          require_consent: campaign.require_consent, window_start: campaign.window_start.slice(0, 5), window_end: campaign.window_end.slice(0, 5),
          max_concurrent: campaign.max_concurrent, max_attempts: campaign.max_attempts, retry_delay_min: campaign.retry_delay_min,
        } : { ...BLANK, agent_id: activeAgents[0]?.id || '', number_id: activeNumbers[0]?.id || '' });
      })
      .catch((err) => addToast(apiError(err, 'Could not load agents, numbers and lists'), 'error'));
  }, [open, campaign, addToast]);

  const set = <K extends keyof CampaignInput>(k: K, v: CampaignInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const number = numbers.find((n) => n.id === form.number_id);
  const promoWarning = form.call_type === 'promotional' && number && number.caller_id_type !== '140';

  const save = async () => {
    setSaving(true);
    try {
      const saved = campaign ? await updateVoiceCampaign(campaign.id, form) : await createVoiceCampaign(form);
      addToast(campaign ? 'Campaign saved' : 'Campaign created. Review it and press Start.', 'success');
      onSaved(saved);
    } catch (err) { addToast(apiError(err, 'Could not save the campaign'), 'error'); }
    finally { setSaving(false); }
  };

  const ready = form.name.trim() && form.agent_id && form.number_id && form.list_ids.length > 0 && form.window_start < form.window_end;
  return (
    <Modal isOpen={open} onClose={onClose} title={campaign ? 'Edit call campaign' : 'New call campaign'} size="lg"
      footer={<div className="flex justify-end gap-2">
        <button onClick={onClose} className={secondaryBtn}>Cancel</button>
        <button onClick={save} disabled={!ready || saving} className={primaryBtn}>{saving ? 'Saving…' : campaign ? 'Save' : 'Create campaign'}</button>
      </div>}>
      <div className="space-y-5">
        <div>
          <label className={labelCls}>Campaign name</label>
          <input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Diwali offer follow-up" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>AI agent</label>
            <select className={inputCls} value={form.agent_id} onChange={(e) => set('agent_id', e.target.value)}>
              <option value="">Choose an agent</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Call from</label>
            <select className={inputCls} value={form.number_id} onChange={(e) => set('number_id', e.target.value)}>
              <option value="">Choose a number</option>
              {numbers.map((n) => <option key={n.id} value={n.id}>{n.label ? `${n.label} · ` : ''}{n.phone_e164}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls}>Who to call</label>
          {lists.length === 0 ? <p className="text-sm text-gray-500">No lists are set up for AI calls yet. On the Lists page, edit a list and tick AI calls.</p> : (
            <div className="max-h-44 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg divide-y divide-gray-100 dark:divide-gray-700">
              {lists.map((l) => (
                <label key={l.id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40">
                  <input type="checkbox" className="accent-violet-600" checked={form.list_ids.includes(l.id)}
                    onChange={(e) => set('list_ids', e.target.checked ? [...form.list_ids, l.id] : form.list_ids.filter((x) => x !== l.id))} />
                  <span className="text-gray-800 dark:text-gray-200">{l.name}</span>
                  {(l.contact_count_phone ?? l.contact_count) !== undefined && <span className="ml-auto text-xs text-gray-500">{Number(l.contact_count_phone ?? l.contact_count).toLocaleString('en-IN')} with a phone</span>}
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-500 mt-1">Only contacts with a phone number are called. People who opted out of calls are always skipped.</p>
        </div>

        <div>
          <label className={labelCls}>Type of call</label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {([['transactional', 'Service / transactional', 'Reminders, follow-ups on enquiries, feedback'], ['promotional', 'Promotional', 'Offers and sales calls to people who have not enquired']] as const).map(([v, t, d]) => (
              <button key={v} onClick={() => set('call_type', v)}
                className={`text-left p-3 rounded-lg border ${form.call_type === v ? 'border-violet-500 bg-violet-50 dark:bg-violet-900/30' : 'border-gray-300 dark:border-gray-600'}`}>
                <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{t}</div>
                <div className="text-xs text-gray-500">{d}</div>
              </button>
            ))}
          </div>
          {promoWarning && (
            <div className="mt-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-900 dark:text-amber-200 flex gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              TRAI rules require promotional calls to come from a DLT-registered 140-series number. The number you picked is not marked as 140-series.
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 mt-3">
            <input type="checkbox" className="accent-violet-600" checked={form.require_consent} onChange={(e) => set('require_consent', e.target.checked)} />
            Only call contacts who agreed to receive calls
          </label>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div>
            <label className={labelCls}>Call from</label>
            <input type="time" min="09:00" max="21:00" className={inputCls} value={form.window_start} onChange={(e) => set('window_start', e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Until</label>
            <input type="time" min="09:00" max="21:00" className={inputCls} value={form.window_end} onChange={(e) => set('window_end', e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Calls at once</label>
            <input type="number" min={1} max={50} className={inputCls} value={form.max_concurrent} onChange={(e) => set('max_concurrent', Math.max(1, Number(e.target.value)))} />
          </div>
          <div>
            <label className={labelCls}>Tries per person</label>
            <select className={inputCls} value={form.max_attempts} onChange={(e) => set('max_attempts', Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Retry after</label>
            <select className={inputCls} value={form.retry_delay_min} onChange={(e) => set('retry_delay_min', Number(e.target.value))}>
              {[[30, '30 min'], [60, '1 hour'], [180, '3 hours'], [1440, 'next day']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-gray-500 -mt-2">Times are IST and always kept inside 9 AM – 9 PM. Unanswered and busy calls are retried. Your plan's limit on calls at once also applies.</p>
      </div>
    </Modal>
  );
}
