import { useCallback, useEffect, useState } from 'react';
import { Bot, Mic, Pencil, PhoneCall, Plus, Trash2 } from 'lucide-react';
import VoiceTabs, { cardCls, primaryBtn, secondaryBtn } from '../../components/voice/VoiceTabs';
import AgentEditor from '../../components/voice/AgentEditor';
import CallContactModal from '../../components/voice/CallContactModal';
import BrowserTestModal from '../../components/voice/BrowserTestModal';
import Badge from '../../components/ui/Badge';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { CardGridSkeleton } from '../../components/ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import { LANGUAGES, VOICES, apiError, deleteVoiceAgent, listVoiceAgents, type VoiceAgent } from '../../api/voice';

export default function VoiceAgentsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [agents, setAgents] = useState<VoiceAgent[] | null>(null);
  const [editing, setEditing] = useState<VoiceAgent | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [testAgent, setTestAgent] = useState<string | null>(null);
  const [talkAgent, setTalkAgent] = useState<VoiceAgent | null>(null);
  const [removing, setRemoving] = useState<VoiceAgent | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listVoiceAgents().then(setAgents).catch((err) => { addToast(apiError(err, 'Could not load agents'), 'error'); setAgents([]); });
  }, [addToast]);
  useEffect(() => { load(); }, [load]);

  const open = (a: VoiceAgent | null) => { setEditing(a); setEditorOpen(true); };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try { await deleteVoiceAgent(removing.id); addToast('Agent deleted', 'success'); setRemoving(null); load(); }
    catch (err) { addToast(apiError(err, 'Could not delete the agent'), 'error'); }
    finally { setBusy(false); }
  };

  const voiceName = (id: string) => VOICES.find((v) => v.id === id)?.label.split(' ')[0] || id;

  return (
    <div>
      <VoiceTabs title="AI agents" subtitle="Each agent has its own script, knowledge, languages and voice"
        actions={<button onClick={() => open(null)} className={primaryBtn}><Plus className="h-4 w-4" /> New agent</button>} />

      {agents === null ? <CardGridSkeleton count={3} /> : agents.length === 0 ? (
        <div className={cardCls}>
          <EmptyState icon={Bot} title="No AI agents yet" description="Create an agent, pick its languages and voice, then talk to it right here in the browser."
            action={{ label: 'Create an agent', onClick: () => open(null) }} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {agents.map((a) => (
            <div key={a.id} className={`${cardCls} p-5 flex flex-col`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center"><Bot className="h-5 w-5 text-violet-600" /></div>
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">{a.name}</h3>
                    <p className="text-xs text-gray-500">Speaks as {a.agent_name} · {voiceName(a.voices[a.default_language] || 'priya')}'s voice</p>
                  </div>
                </div>
                {!a.is_active && <Badge variant="neutral">Off</Badge>}
              </div>
              {a.goal && <p className="text-sm text-gray-600 dark:text-gray-300 mt-3 line-clamp-3">{a.goal}</p>}
              <div className="flex flex-wrap gap-1 mt-3">
                {a.languages.map((l) => (
                  <span key={l} className={`text-xs px-2 py-0.5 rounded-full ${l === a.default_language ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
                    {LANGUAGES[l] || l}
                  </span>
                ))}
              </div>
              <div className="text-xs text-gray-500 mt-3">{(a.calls || 0).toLocaleString('en-IN')} calls · up to {Math.round(a.max_duration_s / 60)} min{a.transfer_number ? ' · can transfer' : ''}</div>
              <div className="flex gap-2 mt-4 pt-4 border-t border-gray-100 dark:border-gray-700 mt-auto">
                <button onClick={() => setTalkAgent(a)} className={primaryBtn} title="Talk to the agent with your computer's mic"><Mic className="h-4 w-4" /> Talk</button>
                <button onClick={() => setTestAgent(a.id)} disabled={!a.is_active} className={secondaryBtn} title="Ring a real phone"><PhoneCall className="h-4 w-4" /> Call</button>
                <button onClick={() => open(a)} className={secondaryBtn}><Pencil className="h-4 w-4" /> Edit</button>
                <button onClick={() => setRemoving(a)} className="ml-auto p-2 text-gray-400 hover:text-red-600 rounded-lg" title="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <AgentEditor open={editorOpen} agent={editing} onClose={() => setEditorOpen(false)}
        onSaved={() => { setEditorOpen(false); load(); }} />
      <BrowserTestModal agent={talkAgent} onClose={() => setTalkAgent(null)} />
      <CallContactModal open={!!testAgent} onClose={() => setTestAgent(null)} agentId={testAgent || undefined} title="Test call" />
      <ConfirmDialog isOpen={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} loading={busy}
        title="Delete this agent?" message={`"${removing?.name}" will be removed. Past calls and their transcripts are kept.`} confirmLabel="Delete" />
    </div>
  );
}
