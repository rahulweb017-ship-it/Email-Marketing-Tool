import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall } from 'lucide-react';
import Modal from '../ui/Modal';
import { useToastStore } from '../../stores/toast.store';
import { apiError, listVoiceAgents, listVoiceNumbers, startCall, type VoiceAgent, type VoiceNumber } from '../../api/voice';
import { inputCls, labelCls, primaryBtn, secondaryBtn } from './VoiceTabs';

/** Place one AI call: to a contact, or to any number (e.g. your own phone to test an agent). */
export default function CallContactModal({ open, onClose, contactId, phone, agentId, title }: {
  open: boolean; onClose: () => void; contactId?: string; phone?: string; agentId?: string; title?: string;
}) {
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [agents, setAgents] = useState<VoiceAgent[]>([]);
  const [numbers, setNumbers] = useState<VoiceNumber[]>([]);
  const [agent, setAgent] = useState(agentId || '');
  const [number, setNumber] = useState('');
  const [to, setTo] = useState(phone || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTo(phone || '');
    Promise.all([listVoiceAgents(), listVoiceNumbers()])
      .then(([a, n]) => {
        const activeAgents = a.filter((x) => x.is_active);
        const activeNumbers = n.filter((x) => x.is_active);
        setAgents(activeAgents);
        setNumbers(activeNumbers);
        setAgent((cur) => agentId || (activeAgents.some((x) => x.id === cur) ? cur : activeAgents[0]?.id || ''));
        setNumber((cur) => (activeNumbers.some((x) => x.id === cur) ? cur : activeNumbers[0]?.id || ''));
      })
      .catch((err) => addToast(apiError(err, 'Could not load agents and numbers'), 'error'));
  }, [open, agentId, phone, addToast]);

  const submit = async () => {
    setBusy(true);
    try {
      const call = await startCall({ agent_id: agent, number_id: number, ...(contactId ? { contact_id: contactId } : { to }) });
      addToast('Calling now. Follow it live in the call log.', 'success');
      onClose();
      navigate(`/calls/log/${call.id}`);
    } catch (err) {
      addToast(apiError(err, 'Could not start the call'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const ready = agent && number && (contactId || to.trim());
  return (
    <Modal isOpen={open} onClose={onClose} title={title || 'Call with AI agent'} size="sm"
      footer={<div className="flex justify-end gap-2">
        <button onClick={onClose} className={secondaryBtn}>Cancel</button>
        <button onClick={submit} disabled={!ready || busy} className={primaryBtn}><PhoneCall className="h-4 w-4" />{busy ? 'Starting…' : 'Call now'}</button>
      </div>}>
      {agents.length === 0 || numbers.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          You need {agents.length === 0 ? 'an AI agent' : ''}{agents.length === 0 && numbers.length === 0 ? ' and ' : ''}{numbers.length === 0 ? 'a calling number' : ''} first.{' '}
          <button className="text-violet-600 hover:underline" onClick={() => { onClose(); navigate(numbers.length === 0 ? '/calls/numbers' : '/calls/agents'); }}>Set it up</button>
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <label className={labelCls}>AI agent</label>
            <select className={inputCls} value={agent} onChange={(e) => setAgent(e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Call from</label>
            <select className={inputCls} value={number} onChange={(e) => setNumber(e.target.value)}>
              {numbers.map((n) => <option key={n.id} value={n.id}>{n.label ? `${n.label} · ` : ''}{n.phone_e164}</option>)}
            </select>
          </div>
          {!contactId && (
            <div>
              <label className={labelCls}>Phone number to call</label>
              <input className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} placeholder="98765 43210" inputMode="tel" />
              <p className="text-xs text-gray-500 mt-1">Indian numbers can be typed without +91. Tip: call your own phone to hear the agent.</p>
            </div>
          )}
          <p className="text-xs text-gray-500">The agent says it is an AI assistant if asked. People who ask not to be called are opted out automatically.</p>
        </div>
      )}
    </Modal>
  );
}
