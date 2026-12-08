import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ReactFlow, {
  Background, Controls, Handle, Position, useEdgesState, useNodesState, useUpdateNodeInternals,
  type Connection, type Edge, type Node, type NodeProps,
} from 'reactflow';
import 'reactflow/dist/style.css';
import clsx from 'clsx';
import { ArrowLeft, Save, Play, MessageSquare, Cog, Plus, Trash2, Send, RotateCcw, FlaskConical, SlidersHorizontal } from 'lucide-react';
import { ButtonSpinner, PageLoader } from '../../components/ui/Spinner';
import MediaUrlInput from '../../components/media/MediaUrlInput';
import { useToastStore } from '../../stores/toast.store';
import api from '../../api/client';
import {
  apiError, createWaBot, getWaBot, listWaAccounts, simulateWaBot, updateWaBot,
  type BotAction, type BotFlow, type BotNodeData, type BotOutput, type BotState, type WaAccount,
} from '../../api/whatsapp';
import { AccountScopeSelect, parseKeywords } from './WhatsAppBotsPage';

const inputCls = 'w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100';
const labelCls = 'block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1';
const MAX_OPTIONS = 10;
const EDGE_STYLE = { strokeWidth: 2, stroke: '#16a34a' };

const ACTION_LABELS: Record<BotAction, string> = {
  add_tag: 'Add a tag',
  add_to_list: 'Add to a list',
  handoff: 'Pass to my team',
  ai: 'Let the AI Assistant answer',
  end: 'End the chatbot',
};

const NEW_FLOW: BotFlow = {
  nodes: [
    { id: 'start', type: 'start', position: { x: 300, y: 20 }, data: {} },
    { id: 'menu', type: 'message', position: { x: 260, y: 140 }, data: { text: 'Hi {{first_name|there}}! How can we help?', options: ['Prices', 'Timings', 'Talk to us'] } },
  ],
  edges: [{ id: 'e-start-menu', source: 'start', target: 'menu', sourceHandle: 'next' }],
};

// ─── Canvas nodes ───

function StartNode({ selected }: NodeProps<BotNodeData>) {
  return (
    <div className={clsx('px-4 py-2 rounded-lg border-2 border-green-500 bg-white shadow-sm', selected && 'ring-2 ring-green-300')}>
      <div className="flex items-center gap-2 text-xs font-medium text-green-700"><Play className="h-4 w-4" /> Keyword received</div>
      <Handle type="source" id="next" position={Position.Bottom} className="!bg-green-500 !w-3 !h-3" />
    </div>
  );
}

function MessageNode({ id, data, selected }: NodeProps<BotNodeData>) {
  const options = (data.options || []).filter((o) => o !== undefined);
  const updateInternals = useUpdateNodeInternals();
  // Handles change with the options; React Flow has to re-measure them
  useEffect(() => { updateInternals(id); }, [id, options.length, updateInternals]);
  return (
    <div className={clsx('w-60 rounded-lg border-2 border-sky-500 bg-white shadow-sm', selected && 'ring-2 ring-sky-300')}>
      <Handle type="target" position={Position.Top} className="!bg-sky-500 !w-3 !h-3" />
      <div className="px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700"><MessageSquare className="h-3.5 w-3.5" /> Message</div>
        <p className="text-[11px] text-gray-600 mt-1 line-clamp-3 whitespace-pre-wrap">{data.text || (data.media?.url ? `[${data.media.type}]` : 'Click to write the message')}</p>
      </div>
      {options.length > 0 ? (
        <div className="border-t border-gray-100">
          {options.map((o, i) => (
            <div key={i} className="relative px-3 py-1 text-[11px] text-gray-700 border-b last:border-0 border-gray-100">
              <span className="text-gray-400 mr-1">{i + 1}.</span>{o || <i className="text-gray-400">empty</i>}
              <Handle type="source" id={`opt-${i}`} position={Position.Right} className="!bg-sky-500 !w-2.5 !h-2.5" style={{ top: '50%' }} />
            </div>
          ))}
        </div>
      ) : (
        <Handle type="source" id="next" position={Position.Bottom} className="!bg-sky-500 !w-3 !h-3" />
      )}
    </div>
  );
}

function ActionNode({ data, selected }: NodeProps<BotNodeData & { tagName?: string; listName?: string }>) {
  const ends = data.action === 'handoff' || data.action === 'ai' || data.action === 'end';
  const detail = data.action === 'add_tag' ? data.tagName : data.action === 'add_to_list' ? data.listName : undefined;
  return (
    <div className={clsx('w-52 px-3 py-2 rounded-lg border-2 border-gray-500 bg-white shadow-sm', selected && 'ring-2 ring-gray-300')}>
      <Handle type="target" position={Position.Top} className="!bg-gray-500 !w-3 !h-3" />
      <div className="flex items-center gap-1.5 text-xs font-medium text-gray-700"><Cog className="h-3.5 w-3.5" /> {data.action ? ACTION_LABELS[data.action] : 'Action'}</div>
      {detail && <p className="text-[11px] text-gray-500 mt-0.5 truncate">{detail}</p>}
      {!data.action && <p className="text-[11px] text-gray-400 mt-0.5">Select to choose</p>}
      {!ends && <Handle type="source" id="next" position={Position.Bottom} className="!bg-gray-500 !w-3 !h-3" />}
    </div>
  );
}

const nodeTypes = { start: StartNode, message: MessageNode, action: ActionNode };

// ─── Flow <-> canvas ───

function toCanvas(flow: BotFlow): { nodes: Node<BotNodeData>[]; edges: Edge[] } {
  return {
    nodes: flow.nodes.map((n, i) => ({
      id: n.id, type: n.type, position: n.position || { x: 260, y: 20 + i * 140 }, data: { ...n.data },
      deletable: n.type !== 'start',
    })),
    edges: flow.edges.map((e) => ({ ...e, sourceHandle: e.sourceHandle || 'next', animated: true, style: EDGE_STYLE })),
  };
}

function toFlow(nodes: Node<BotNodeData>[], edges: Edge[]): BotFlow {
  return {
    nodes: nodes.map((n) => {
      const { text, media, options, action, tag_id, list_id } = n.data;
      const data: BotNodeData = n.type === 'message'
        ? { text: text || '', media: media?.url ? media : null, options: (options || []).map((o) => o.trim()) }
        : n.type === 'action' ? { action, tag_id: action === 'add_tag' ? tag_id || null : null, list_id: action === 'add_to_list' ? list_id || null : null } : {};
      return { id: n.id, type: n.type as 'start' | 'message' | 'action', position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, data };
    }),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle || 'next' })),
  };
}

let idSeq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(idSeq++).toString(36)}`;

// ─── Page ───

export default function WhatsAppBotEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('New chatbot');
  const [keywords, setKeywords] = useState('hi, hello, menu');
  const [matchType, setMatchType] = useState<'exact' | 'contains'>('exact');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [nodes, setNodes, onNodesChange] = useNodesState<BotNodeData>(toCanvas(NEW_FLOW).nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(toCanvas(NEW_FLOW).edges);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'step' | 'test'>('step');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    listWaAccounts().then(setAccounts).catch(() => {});
    api.get('/automations/tags').then((r) => setTags(r.data || [])).catch(() => {});
    api.get('/automations/lists').then((r) => setLists(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (isNew || !id) return;
    getWaBot(id).then((b) => {
      setName(b.name); setKeywords(b.keywords.join(', ')); setMatchType(b.match_type); setAccountId(b.account_id); setIsActive(b.is_active);
      const c = toCanvas(b.flow);
      setNodes(c.nodes); setEdges(c.edges);
    }).catch((err) => { addToast(apiError(err, 'Chatbot not found'), 'error'); navigate('/whatsapp/bots'); })
      .finally(() => setLoading(false));
  }, [id, isNew, navigate, addToast, setNodes, setEdges]);

  // Show tag / list names on action nodes
  const displayNodes = useMemo(() => nodes.map((n) => (n.type === 'action'
    ? { ...n, data: { ...n.data, tagName: tags.find((t) => t.id === n.data.tag_id)?.name, listName: lists.find((l) => l.id === n.data.list_id)?.name } }
    : n)), [nodes, tags, lists]);

  const selected = nodes.find((n) => n.id === selectedId) || null;

  const updateData = useCallback((nodeId: string, patch: Partial<BotNodeData>) => {
    setNodes((ns) => ns.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
    setDirty(true);
  }, [setNodes]);

  /** Removing option i drops its connection and shifts the ones after it down. */
  const removeOption = (nodeId: string, index: number) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    updateData(nodeId, { options: (node.data.options || []).filter((_, i) => i !== index) });
    setEdges((es) => es.filter((e) => !(e.source === nodeId && e.sourceHandle === `opt-${index}`)).map((e) => {
      const m = e.source === nodeId ? /^opt-(\d+)$/.exec(e.sourceHandle || '') : null;
      return m && Number(m[1]) > index ? { ...e, sourceHandle: `opt-${Number(m[1]) - 1}` } : e;
    }));
  };

  const setOptionCount = (nodeId: string, options: string[]) => {
    // Going from options to none: connections from the options no longer exist
    if (!options.length) setEdges((es) => es.filter((e) => !(e.source === nodeId && e.sourceHandle?.startsWith('opt-'))));
    else setEdges((es) => es.filter((e) => !(e.source === nodeId && e.sourceHandle === 'next')));
    updateData(nodeId, { options });
  };

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    // One connection per output: a new one replaces the old
    setEdges((es) => [
      ...es.filter((e) => !(e.source === c.source && (e.sourceHandle || 'next') === (c.sourceHandle || 'next'))),
      { id: newId('e'), source: c.source!, target: c.target!, sourceHandle: c.sourceHandle || 'next', animated: true, style: EDGE_STYLE },
    ]);
    setDirty(true);
  }, [setEdges]);

  const addNode = (type: 'message' | 'action') => {
    const base = selected?.position || { x: 260, y: 140 };
    const node: Node<BotNodeData> = {
      id: newId(type === 'message' ? 'msg' : 'act'), type,
      position: { x: base.x + 40, y: base.y + 180 },
      data: type === 'message' ? { text: '', options: [] } : { action: undefined },
    };
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...node, selected: true }]);
    setSelectedId(node.id); setPanel('step'); setDirty(true);
  };

  const deleteSelected = () => {
    if (!selected || selected.type === 'start') return;
    setNodes((ns) => ns.filter((n) => n.id !== selected.id));
    setEdges((es) => es.filter((e) => e.source !== selected.id && e.target !== selected.id));
    setSelectedId(null); setDirty(true);
  };

  const save = async () => {
    const kw = parseKeywords(keywords);
    if (!kw.length) { addToast('Add at least one keyword that starts the chatbot', 'error'); return; }
    setSaving(true);
    try {
      const body = { name: name.trim() || 'Chatbot', kind: 'flow' as const, keywords: kw, match_type: matchType, account_id: accountId, flow: toFlow(nodes, edges), is_active: isActive };
      if (isNew) {
        const created = await createWaBot(body);
        addToast('Chatbot saved', 'success');
        setDirty(false);
        navigate(`/whatsapp/bots/${created.id}/edit`, { replace: true });
      } else {
        await updateWaBot(id!, body);
        addToast('Chatbot saved', 'success');
        setDirty(false);
      }
    } catch (err) { addToast(apiError(err, 'Could not save the chatbot'), 'error'); } finally { setSaving(false); }
  };

  const leave = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave anyway?')) return;
    navigate('/whatsapp/bots');
  };

  if (loading) return <PageLoader />;

  return (
    <div className="flex flex-col h-screen dark:bg-gray-900">
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-gray-800 border-b dark:border-gray-700 shadow-sm z-10">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={leave} className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="h-6 w-px bg-gray-300 dark:bg-gray-600" />
          <input aria-label="Chatbot name" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }}
            className="font-semibold bg-transparent border-b border-transparent hover:border-gray-300 focus:border-green-500 outline-none dark:text-gray-100 min-w-0" />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
            <input type="checkbox" checked={isActive} onChange={(e) => { setIsActive(e.target.checked); setDirty(true); }} /> Active
          </label>
          <button onClick={save} disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm disabled:opacity-50">
            {saving ? <ButtonSpinner /> : <Save className="h-4 w-4" />} Save
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Left: trigger + palette */}
        <div className="w-64 shrink-0 bg-white dark:bg-gray-800 border-r dark:border-gray-700 p-4 space-y-4 overflow-y-auto">
          <div>
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-2">Starts when a message is</h3>
            <input aria-label="Keywords" value={keywords} onChange={(e) => { setKeywords(e.target.value); setDirty(true); }} placeholder="hi, hello, menu" className={inputCls} />
            <p className="text-[11px] text-gray-400 mt-1">Separate keywords with commas.</p>
            <div className="mt-2 space-y-1 text-sm text-gray-700 dark:text-gray-300">
              <label className="flex items-center gap-1.5"><input type="radio" checked={matchType === 'exact'} onChange={() => { setMatchType('exact'); setDirty(true); }} /> Exactly a keyword</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={matchType === 'contains'} onChange={() => { setMatchType('contains'); setDirty(true); }} /> Contains a keyword</label>
            </div>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-2">On</h3>
            <AccountScopeSelect id="bot-account" value={accountId} accounts={accounts} onChange={(v) => { setAccountId(v); setDirty(true); }} />
          </div>
          <div className="pt-3 border-t dark:border-gray-700 space-y-2">
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Add a step</h3>
            <button onClick={() => addNode('message')} className="w-full flex items-center gap-2 p-2.5 rounded-lg border dark:border-gray-600 bg-sky-50 dark:bg-sky-900/20 text-sm hover:border-sky-400">
              <MessageSquare className="h-4 w-4 text-sky-600" /> Message
            </button>
            <button onClick={() => addNode('action')} className="w-full flex items-center gap-2 p-2.5 rounded-lg border dark:border-gray-600 bg-gray-50 dark:bg-gray-700/40 text-sm hover:border-gray-400">
              <Cog className="h-4 w-4 text-gray-600" /> Action
            </button>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 pt-3 border-t dark:border-gray-700">
            Drag from a dot to the top of another step to connect them. Each option of a message gets its own dot.
            A message without options goes straight on to the next step. If someone answers something that isn't an option twice,
            the chatbot stops and the AI Assistant (if on) or your team takes over.
          </p>
        </div>

        {/* Canvas */}
        <div className="flex-1 h-full">
          <ReactFlow
            nodes={displayNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={(c) => { onNodesChange(c); if (c.some((x) => x.type === 'position' || x.type === 'remove')) setDirty(true); }}
            onEdgesChange={(c) => { onEdgesChange(c); if (c.some((x) => x.type === 'remove')) setDirty(true); }}
            onConnect={onConnect}
            onSelectionChange={({ nodes: sel }) => { setSelectedId(sel[0]?.id ?? null); if (sel[0]) setPanel('step'); }}
            onNodesDelete={() => setSelectedId(null)}
            deleteKeyCode={['Delete']}
            fitView
            fitViewOptions={{ padding: 0.3 }}
          >
            <Controls />
            <Background gap={20} size={1} />
          </ReactFlow>
        </div>

        {/* Right: step editor / test */}
        <div className="w-80 shrink-0 bg-white dark:bg-gray-800 border-l dark:border-gray-700 flex flex-col min-h-0">
          <div className="flex border-b dark:border-gray-700">
            {([['step', 'Step', SlidersHorizontal], ['test', 'Test', FlaskConical]] as const).map(([key, label, Icon]) => (
              <button key={key} onClick={() => setPanel(key)}
                className={clsx('flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium border-b-2 -mb-px',
                  panel === key ? 'border-green-600 text-green-700 dark:text-green-400' : 'border-transparent text-gray-500')}>
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {panel === 'step' ? (
              <StepPanel node={selected} tags={tags} lists={lists} onChange={updateData} onRemoveOption={removeOption}
                onSetOptions={setOptionCount} onDelete={deleteSelected} />
            ) : (
              <TestPanel flow={toFlow(nodes, edges)} firstKeyword={parseKeywords(keywords)[0] || 'hi'} tags={tags} lists={lists} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Step editor ───

function StepPanel({ node, tags, lists, onChange, onRemoveOption, onSetOptions, onDelete }: {
  node: Node<BotNodeData> | null;
  tags: { id: string; name: string }[];
  lists: { id: string; name: string }[];
  onChange: (id: string, patch: Partial<BotNodeData>) => void;
  onRemoveOption: (id: string, index: number) => void;
  onSetOptions: (id: string, options: string[]) => void;
  onDelete: () => void;
}) {
  if (!node) return <p className="p-4 text-sm text-gray-500 dark:text-gray-400">Click a step on the canvas to edit it.</p>;
  if (node.type === 'start') {
    return <p className="p-4 text-sm text-gray-600 dark:text-gray-400">This is where the chatbot begins: when a message matches one of the keywords on the left. Connect it to the first message.</p>;
  }
  const d = node.data;
  const options = d.options || [];
  const limit = options.length > 3 ? 24 : 20;
  return (
    <div className="p-4 space-y-4">
      {node.type === 'message' ? (<>
        <div>
          <label className={labelCls} htmlFor="step-text">Message</label>
          <textarea id="step-text" rows={5} value={d.text || ''} onChange={(e) => onChange(node.id, { text: e.target.value })} maxLength={4000} className={inputCls}
            placeholder="Hi {{first_name|there}}! …" />
        </div>
        <div>
          <span className={labelCls}>Options the customer picks from</span>
          <div className="space-y-1.5">
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <span className="text-xs text-gray-400 w-5">{i + 1}.</span>
                <input aria-label={`Option ${i + 1}`} value={o} maxLength={24}
                  onChange={(e) => onChange(node.id, { options: options.map((x, j) => (j === i ? e.target.value : x)) })}
                  className={clsx(inputCls, o.trim().length > limit && 'border-red-500')} />
                <button onClick={() => onRemoveOption(node.id, i)} className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded" aria-label={`Remove option ${i + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {options.length < MAX_OPTIONS && (
            <button onClick={() => onSetOptions(node.id, [...options, ''])} className="mt-2 flex items-center gap-1 text-sm text-green-700 dark:text-green-400">
              <Plus className="h-4 w-4" /> Add option
            </button>
          )}
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            Up to 3 options show as buttons on Meta numbers (20 characters each); 4–10 show as a list (24 characters).
            QR numbers show a numbered list. People can answer with the number or the words.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 items-start">
          <div>
            <label className={labelCls} htmlFor="step-media">File</label>
            <select id="step-media" value={d.media?.type || ''} className={inputCls}
              onChange={(e) => onChange(node.id, { media: e.target.value ? { type: e.target.value as 'image', url: d.media?.url || '' } : null })}>
              <option value="">None</option>
              <option value="image">Image</option>
              <option value="document">PDF</option>
              <option value="video">Video</option>
            </select>
          </div>
          {d.media && (
            <div className="col-span-2">
              <MediaUrlInput label="URL" value={d.media.url} kinds={[d.media.type]} compact fileName={d.media.type === 'document' ? d.media.filename : undefined}
                onChange={(url, asset) => onChange(node.id, { media: { ...d.media!, url, filename: asset?.kind === 'document' ? asset.name : (url ? d.media!.filename : undefined) } })} />
            </div>
          )}
        </div>
      </>) : (<>
        <div>
          <label className={labelCls} htmlFor="step-action">Action</label>
          <select id="step-action" value={d.action || ''} onChange={(e) => onChange(node.id, { action: (e.target.value || undefined) as BotAction | undefined })} className={inputCls}>
            <option value="">Choose…</option>
            {(Object.keys(ACTION_LABELS) as BotAction[]).map((a) => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
          </select>
        </div>
        {d.action === 'add_tag' && (
          <select aria-label="Tag" value={d.tag_id || ''} onChange={(e) => onChange(node.id, { tag_id: e.target.value || null })} className={inputCls}>
            <option value="">Pick a tag…</option>
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        {d.action === 'add_to_list' && (
          <select aria-label="List" value={d.list_id || ''} onChange={(e) => onChange(node.id, { list_id: e.target.value || null })} className={inputCls}>
            <option value="">Pick a list…</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          {d.action === 'handoff' && 'The chat is marked "needs a person", you get a notification, and the AI stays quiet in it.'}
          {d.action === 'ai' && 'The chatbot stops and the AI Assistant answers from the customer’s next message (if the AI is on for this number).'}
          {d.action === 'end' && 'The chatbot stops. The next message is handled as usual.'}
          {(d.action === 'add_tag' || d.action === 'add_to_list') && 'Only works for chats linked to a contact. Then the chatbot carries on to the next step.'}
        </p>
      </>)}
      <button onClick={onDelete} className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700">
        <Trash2 className="h-4 w-4" /> Delete this step
      </button>
    </div>
  );
}

// ─── Test chat ───

type ChatLine = { from: 'customer' | 'bot' | 'note'; text: string; options?: string[] };

function TestPanel({ flow, firstKeyword, tags, lists }: { flow: BotFlow; firstKeyword: string; tags: { id: string; name: string }[]; lists: { id: string; name: string }[] }) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [state, setState] = useState<BotState | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [lines]);

  const describe = (o: BotOutput): ChatLine => {
    if (o.kind === 'message') return { from: 'bot', text: [o.media?.url ? `[${o.media.type}]` : '', o.text].filter(Boolean).join('\n'), options: o.options };
    if (o.kind === 'add_tag') return { from: 'note', text: `Tag added: ${tags.find((t) => t.id === o.tag_id)?.name || 'tag'}` };
    if (o.kind === 'add_to_list') return { from: 'note', text: `Added to list: ${lists.find((l) => l.id === o.list_id)?.name || 'list'}` };
    if (o.kind === 'handoff') return { from: 'note', text: 'Passed to your team (chat marked "needs a person")' };
    return { from: 'note', text: 'The AI Assistant takes over from the next message' };
  };

  const send = async (message: string, starting = false) => {
    setBusy(true); setError('');
    const next: ChatLine[] = [...lines, { from: 'customer', text: message }];
    try {
      const turn = await simulateWaBot(flow, starting ? null : state, message);
      const out = turn.outputs.map(describe);
      if (!turn.handled) out.push({ from: 'note', text: 'The chatbot has nothing to say here, so the AI Assistant or your team would answer.' });
      else if (!turn.state && !out.some((l) => l.from === 'note')) out.push({ from: 'note', text: 'The chatbot is finished.' });
      setLines([...next, ...out]);
      setState(turn.state);
    } catch (err) {
      setLines(next);
      setError(apiError(err, 'Could not run the test'));
    } finally { setBusy(false); setText(''); }
  };

  const restart = () => { setLines([]); setState(null); setError(''); };
  const started = lines.length > 0;

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[#efeae2] dark:bg-gray-900">
        {!started && (
          <div className="text-center text-sm text-gray-600 dark:text-gray-400 py-6">
            <p className="mb-3">Try the chatbot as a customer. Nothing is sent; unsaved changes are included.</p>
            <button onClick={() => send(firstKeyword, true)} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm">Send "{firstKeyword}"</button>
          </div>
        )}
        {lines.map((l, i) => l.from === 'note' ? (
          <p key={i} className="text-center text-[11px] text-gray-600 dark:text-gray-400 bg-white/60 dark:bg-gray-800 rounded px-2 py-1">{l.text}</p>
        ) : (
          <div key={i} className={clsx('flex', l.from === 'customer' ? 'justify-end' : 'justify-start')}>
            <div className={clsx('max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm whitespace-pre-wrap',
              l.from === 'customer' ? 'bg-[#d9fdd3] text-gray-900' : 'bg-white text-gray-900')}>
              {l.text}
              {!!l.options?.length && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {l.options.map((o, j) => (
                    <button key={j} onClick={() => send(o)} disabled={busy || i !== lines.length - 1 && lines.slice(i + 1).some((x) => x.from === 'customer')}
                      className="px-2 py-0.5 text-xs rounded-full border border-green-400 text-green-800 bg-green-50 disabled:opacity-50">
                      {j + 1}. {o}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && <p className="px-3 py-1 text-xs text-red-600">{error}</p>}
      {started && (
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text.trim(), !state); }} className="flex items-center gap-1.5 p-2 border-t dark:border-gray-700">
          <button type="button" onClick={restart} title="Start over" aria-label="Start over" className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"><RotateCcw className="h-4 w-4" /></button>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={state ? 'Reply as the customer…' : 'Type a keyword to start again'} className={inputCls} />
          <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="p-2 bg-green-600 text-white rounded-lg disabled:opacity-50"><Send className="h-4 w-4" /></button>
        </form>
      )}
    </div>
  );
}
