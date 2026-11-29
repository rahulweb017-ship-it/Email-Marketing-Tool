import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Copy, Plus, Smartphone, Trash2, Unplug } from 'lucide-react';
import VoiceTabs, { cardCls, inputCls, labelCls, primaryBtn, secondaryBtn } from '../../components/voice/VoiceTabs';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import {
  apiError, createVoiceAccount, createVoiceNumber, deleteVoiceAccount, deleteVoiceNumber, listVoiceAccounts,
  listVoiceAgents, listVoiceNumbers, updateVoiceNumber,
  type VoiceAccount, type VoiceAgent, type VoiceNumber, type VoiceProvider,
} from '../../api/voice';

const PROVIDERS: Record<VoiceProvider, { label: string; idKey: string; idLabel: string; help: string }> = {
  plivo: { label: 'Plivo', idKey: 'auth_id', idLabel: 'Auth ID', help: 'Plivo console → Overview → Account. Recommended for India: lowest per-minute price.' },
  twilio: { label: 'Twilio', idKey: 'account_sid', idLabel: 'Account SID', help: 'Twilio console → Account info.' },
};

const CALLER_TYPES: Record<string, string> = {
  regular: 'Regular number (service and transactional calls)',
  '160': '160-series (service and transactional calls)',
  '140': '140-series (promotional calls)',
};

export default function VoiceNumbersPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [accounts, setAccounts] = useState<VoiceAccount[] | null>(null);
  const [numbers, setNumbers] = useState<VoiceNumber[]>([]);
  const [agents, setAgents] = useState<VoiceAgent[]>([]);
  const [accountModal, setAccountModal] = useState(false);
  const [numberModal, setNumberModal] = useState(false);
  const [removing, setRemoving] = useState<{ kind: 'account' | 'number'; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [acc, setAcc] = useState({ provider: 'plivo' as VoiceProvider, name: '', id: '', token: '' });
  const [num, setNum] = useState({ account_id: '', phone: '', label: '', caller_id_type: 'regular', inbound_agent_id: '' });

  const load = useCallback(async () => {
    try {
      const [a, n, ag] = await Promise.all([listVoiceAccounts(), listVoiceNumbers(), listVoiceAgents()]);
      setAccounts(a); setNumbers(n); setAgents(ag);
    } catch (err) {
      addToast(apiError(err, 'Could not load numbers'), 'error');
      setAccounts([]);
    }
  }, [addToast]);
  useEffect(() => { load(); }, [load]);

  const saveAccount = async () => {
    setBusy(true);
    try {
      const p = PROVIDERS[acc.provider];
      await createVoiceAccount({ provider: acc.provider, name: acc.name.trim() || p.label, credentials: { [p.idKey]: acc.id.trim(), auth_token: acc.token.trim() } });
      addToast(`${p.label} connected`, 'success');
      setAccountModal(false);
      setAcc({ provider: 'plivo', name: '', id: '', token: '' });
      await load();
    } catch (err) { addToast(apiError(err, 'Could not connect the account. Check the credentials.'), 'error'); }
    finally { setBusy(false); }
  };

  const openNumber = () => {
    setNum({ account_id: accounts?.[0]?.id || '', phone: '', label: '', caller_id_type: 'regular', inbound_agent_id: '' });
    setNumberModal(true);
  };

  const saveNumber = async () => {
    setBusy(true);
    try {
      await createVoiceNumber({ ...num, label: num.label.trim() || undefined, inbound_agent_id: num.inbound_agent_id || null });
      addToast('Number added', 'success');
      setNumberModal(false);
      await load();
    } catch (err) { addToast(apiError(err, 'Could not add the number'), 'error'); }
    finally { setBusy(false); }
  };

  const patchNumber = async (n: VoiceNumber, body: Parameters<typeof updateVoiceNumber>[1]) => {
    try {
      const updated = await updateVoiceNumber(n.id, body);
      setNumbers((list) => list.map((x) => (x.id === n.id ? { ...x, ...updated } : x)));
    } catch (err) { addToast(apiError(err, 'Could not update the number'), 'error'); }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      if (removing.kind === 'account') await deleteVoiceAccount(removing.id); else await deleteVoiceNumber(removing.id);
      addToast(removing.kind === 'account' ? 'Account disconnected' : 'Number removed', 'success');
      setRemoving(null);
      await load();
    } catch (err) { addToast(apiError(err, 'Could not remove it'), 'error'); }
    finally { setBusy(false); }
  };

  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => addToast('Copied', 'success'));

  if (accounts === null) return <PageLoader />;
  const provider = PROVIDERS[acc.provider];

  return (
    <div>
      <VoiceTabs title="Calling numbers" subtitle="Connect your telephony account and the numbers your AI agents call from and answer"
        actions={<>
          <button onClick={() => setAccountModal(true)} className={secondaryBtn}><Plus className="h-4 w-4" /> Connect account</button>
          <button onClick={openNumber} disabled={accounts.length === 0} className={primaryBtn}><Plus className="h-4 w-4" /> Add number</button>
        </>} />

      <div className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-200 flex gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium">Indian calling rules (TRAI)</p>
          <p className="mt-1">Promotional calls must come from a 140-series number registered on DLT, and only to people who have not opted out. Service and transactional calls can use a regular or 160-series number. Calls are only placed between 9 AM and 9 PM IST, and anyone who says "don't call me" is opted out automatically.</p>
        </div>
      </div>

      <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Telephony accounts</h2>
      {accounts.length === 0 ? (
        <div className={`${cardCls} mb-8`}>
          <EmptyState icon={Unplug} title="No telephony account connected"
            description="Connect a Plivo or Twilio account. You pay them directly for numbers and minutes; we never mark that up."
            action={{ label: 'Connect account', onClick: () => setAccountModal(true) }} />
        </div>
      ) : (
        <div className={`${cardCls} divide-y divide-gray-100 dark:divide-gray-700 mb-8`}>
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 p-4">
              <div>
                <div className="font-medium text-gray-900 dark:text-gray-100">{a.name}</div>
                <div className="text-xs text-gray-500">{PROVIDERS[a.provider]?.label || a.provider}{a.last_error ? ` · ${a.last_error}` : ''}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={a.status === 'active' ? 'success' : 'danger'}>{a.status === 'active' ? 'Connected' : a.status}</Badge>
                <button onClick={() => setRemoving({ kind: 'account', id: a.id, name: a.name })} className="p-2 text-gray-400 hover:text-red-600" title="Disconnect"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Numbers</h2>
      {numbers.length === 0 ? (
        <div className={cardCls}>
          <EmptyState icon={Smartphone} title="No numbers yet"
            description={accounts.length ? 'Add a number you have bought in your telephony account.' : 'Connect a telephony account first.'}
            action={accounts.length ? { label: 'Add number', onClick: openNumber } : undefined} />
        </div>
      ) : (
        <div className="space-y-4">
          {numbers.map((n) => (
            <div key={n.id} className={`${cardCls} p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{n.phone_e164}{n.label && <span className="ml-2 font-normal text-gray-500">{n.label}</span>}</div>
                  <div className="text-xs text-gray-500">{n.account_name} · {CALLER_TYPES[n.caller_id_type]}</div>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                    <input type="checkbox" className="accent-violet-600" checked={n.is_active} onChange={(e) => patchNumber(n, { is_active: e.target.checked })} /> In use
                  </label>
                  <button onClick={() => setRemoving({ kind: 'number', id: n.id, name: n.phone_e164 })} className="p-2 text-gray-400 hover:text-red-600" title="Remove"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div>
                  <label className={labelCls}>Answer incoming calls with</label>
                  <select className={inputCls} value={n.inbound_agent_id || ''} onChange={(e) => patchNumber(n, { inbound_agent_id: e.target.value || null })}>
                    <option value="">Don't answer (outgoing only)</option>
                    {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Number type</label>
                  <select className={inputCls} value={n.caller_id_type} onChange={(e) => patchNumber(n, { caller_id_type: e.target.value as VoiceNumber['caller_id_type'] })}>
                    {Object.entries(CALLER_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              </div>
              {n.inbound_agent_id && (
                <div className="mt-4">
                  <label className={labelCls}>Incoming call URL</label>
                  <div className="flex gap-2">
                    <input readOnly className={`${inputCls} font-mono text-xs`} value={n.inbound_url} onFocus={(e) => e.target.select()} />
                    <button onClick={() => copy(n.inbound_url)} className={secondaryBtn}><Copy className="h-4 w-4" /> Copy</button>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    {n.provider === 'plivo'
                      ? 'In Plivo, create an Application with this as the Answer URL (method POST) and attach this number to it.'
                      : 'In Twilio, open this number → Voice configuration → "A call comes in" → Webhook, paste this URL (HTTP POST).'}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={accountModal} onClose={() => setAccountModal(false)} title="Connect telephony account" size="sm"
        footer={<div className="flex justify-end gap-2">
          <button onClick={() => setAccountModal(false)} className={secondaryBtn}>Cancel</button>
          <button onClick={saveAccount} disabled={busy || acc.id.trim().length < 5 || acc.token.trim().length < 5} className={primaryBtn}>{busy ? 'Checking…' : 'Connect'}</button>
        </div>}>
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Provider</label>
            <div className="flex gap-2">
              {(Object.keys(PROVIDERS) as VoiceProvider[]).map((p) => (
                <button key={p} onClick={() => setAcc((a) => ({ ...a, provider: p }))}
                  className={`flex-1 px-3 py-2 rounded-lg border text-sm ${acc.provider === p ? 'border-violet-500 bg-violet-50 dark:bg-violet-900/30 text-violet-800 dark:text-violet-200' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
                  {PROVIDERS[p].label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-1">{provider.help}</p>
          </div>
          <div>
            <label className={labelCls}>Name</label>
            <input className={inputCls} value={acc.name} onChange={(e) => setAcc((a) => ({ ...a, name: e.target.value }))} placeholder={`${provider.label} main`} />
          </div>
          <div>
            <label className={labelCls}>{provider.idLabel}</label>
            <input className={`${inputCls} font-mono`} value={acc.id} onChange={(e) => setAcc((a) => ({ ...a, id: e.target.value }))} autoComplete="off" />
          </div>
          <div>
            <label className={labelCls}>Auth token</label>
            <input type="password" className={`${inputCls} font-mono`} value={acc.token} onChange={(e) => setAcc((a) => ({ ...a, token: e.target.value }))} autoComplete="new-password" />
            <p className="text-xs text-gray-500 mt-1">Stored encrypted. We check it with {provider.label} before saving.</p>
          </div>
        </div>
      </Modal>

      <Modal isOpen={numberModal} onClose={() => setNumberModal(false)} title="Add a calling number" size="sm"
        footer={<div className="flex justify-end gap-2">
          <button onClick={() => setNumberModal(false)} className={secondaryBtn}>Cancel</button>
          <button onClick={saveNumber} disabled={busy || !num.account_id || !num.phone.trim()} className={primaryBtn}>{busy ? 'Adding…' : 'Add number'}</button>
        </div>}>
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Account</label>
            <select className={inputCls} value={num.account_id} onChange={(e) => setNum((n) => ({ ...n, account_id: e.target.value }))}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Phone number</label>
            <input className={inputCls} value={num.phone} onChange={(e) => setNum((n) => ({ ...n, phone: e.target.value }))} placeholder="+91 80 4567 8900" inputMode="tel" />
            <p className="text-xs text-gray-500 mt-1">A number you have bought or verified in this account.</p>
          </div>
          <div>
            <label className={labelCls}>Label (optional)</label>
            <input className={inputCls} value={num.label} onChange={(e) => setNum((n) => ({ ...n, label: e.target.value }))} placeholder="Sales line" />
          </div>
          <div>
            <label className={labelCls}>Number type</label>
            <select className={inputCls} value={num.caller_id_type} onChange={(e) => setNum((n) => ({ ...n, caller_id_type: e.target.value }))}>
              {Object.entries(CALLER_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Answer incoming calls with</label>
            <select className={inputCls} value={num.inbound_agent_id} onChange={(e) => setNum((n) => ({ ...n, inbound_agent_id: e.target.value }))}>
              <option value="">Don't answer (outgoing only)</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
      </Modal>

      <ConfirmDialog isOpen={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} loading={busy}
        title={removing?.kind === 'account' ? 'Disconnect this account?' : 'Remove this number?'}
        message={removing?.kind === 'account'
          ? `"${removing?.name}" and its numbers will stop working for AI calls. Call history is kept.`
          : `${removing?.name} will no longer be used for AI calls. Call history is kept.`}
        confirmLabel={removing?.kind === 'account' ? 'Disconnect' : 'Remove'} />
    </div>
  );
}
