import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Plus, Pencil, Trash2, Workflow, MessageSquareReply } from 'lucide-react';
import WhatsAppTabs from '../../components/whatsapp/WhatsAppTabs';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/Skeleton';
import MediaUrlInput from '../../components/media/MediaUrlInput';
import { useToastStore } from '../../stores/toast.store';
import {
  apiError, createWaBot, deleteWaBot, listWaAccounts, listWaBots, simpleReplyFlow, updateWaBot,
  type BotMedia, type WaAccount, type WaBot,
} from '../../api/whatsapp';

const inputCls = 'w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100';
const labelCls = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';

export const parseKeywords = (s: string) => [...new Set(s.split(',').map((k) => k.trim()).filter(Boolean))];

export default function WhatsAppBotsPage() {
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [bots, setBots] = useState<WaBot[]>([]);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyFor, setReplyFor] = useState<WaBot | 'new' | null>(null);
  const [deleting, setDeleting] = useState<WaBot | null>(null);

  const load = useCallback(async () => {
    try {
      const [b, a] = await Promise.all([listWaBots(), listWaAccounts()]);
      setBots(b); setAccounts(a);
    } catch (err) { addToast(apiError(err, 'Failed to load chatbots'), 'error'); } finally { setLoading(false); }
  }, [addToast]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (b: WaBot) => {
    try { await updateWaBot(b.id, { is_active: !b.is_active }); load(); } catch (err) { addToast(apiError(err, 'Update failed'), 'error'); }
  };
  const remove = async () => {
    if (!deleting) return;
    try { await deleteWaBot(deleting.id); setDeleting(null); load(); addToast('Deleted', 'success'); }
    catch (err) { addToast(apiError(err, 'Delete failed'), 'error'); }
  };
  const edit = (b: WaBot) => (b.kind === 'reply' ? setReplyFor(b) : navigate(`/whatsapp/bots/${b.id}/edit`));

  const actions = (
    <>
      <button onClick={() => setReplyFor('new')}
        className="flex items-center gap-2 px-4 py-2 text-sm border border-green-600 text-green-700 dark:text-green-400 rounded-lg hover:bg-green-50 dark:hover:bg-green-900/20">
        <MessageSquareReply className="h-4 w-4" /> New keyword reply
      </button>
      <button onClick={() => navigate('/whatsapp/bots/new/edit')}
        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm">
        <Plus className="h-4 w-4" /> New chatbot
      </button>
    </>
  );

  return (
    <div>
      <WhatsAppTabs title="WhatsApp" subtitle="Automatic answers to keywords, and menu-style chatbots" actions={actions} />

      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        When a message matches a keyword, its reply or chatbot answers straight away, before the AI Assistant.
        Chatbots stay quiet for 30 minutes after someone on your team replies in a chat, and in chats waiting for a person.
      </p>

      {loading ? <TableSkeleton /> : !bots.length ? (
        <EmptyState icon={Bot} title="No keyword replies or chatbots yet"
          description='Start with a keyword reply, e.g. "price" → your price list. Or build a menu: "Hi" → 1. Prices 2. Timings 3. Talk to us.'
          action={{ label: 'New keyword reply', onClick: () => setReplyFor('new') }} />
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700">
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Keywords</th>
                <th className="px-4 py-2 font-medium">Number</th>
                <th className="px-4 py-2 font-medium">Started</th>
                <th className="px-4 py-2 font-medium">Active</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {bots.map((b) => (
                <tr key={b.id} className="border-b last:border-0 border-gray-100 dark:border-gray-700">
                  <td className="px-4 py-3">
                    <button onClick={() => edit(b)} className="font-medium text-gray-900 dark:text-gray-100 hover:underline text-left">{b.name}</button>
                    <div className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
                      {b.kind === 'reply' ? <><MessageSquareReply className="h-3 w-3" /> Keyword reply</> : <><Workflow className="h-3 w-3" /> Chatbot · {b.flow.nodes.length - 1} steps</>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1 max-w-xs">
                      {b.keywords.map((k) => <span key={k} className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-xs text-gray-700 dark:text-gray-300">{k}</span>)}
                    </div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{b.match_type === 'exact' ? 'whole message' : 'anywhere in the message'}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{b.account_name || 'All numbers'}</td>
                  <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{b.stat_triggered.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3"><input type="checkbox" aria-label={`${b.name} active`} checked={b.is_active} onChange={() => toggle(b)} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => edit(b)} className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300" title="Edit" aria-label="Edit"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => setDeleting(b)} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-red-500" title="Delete" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {replyFor && <KeywordReplyModal bot={replyFor === 'new' ? null : replyFor} accounts={accounts} onClose={() => setReplyFor(null)} onSaved={() => { setReplyFor(null); load(); }} />}
      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} variant="danger"
        title={`Delete "${deleting?.name}"?`} confirmLabel="Delete" message="Its keywords stop working straight away. Past chats are kept." />
    </div>
  );
}

export function AccountScopeSelect({ value, accounts, onChange, id }: { value: string | null; accounts: WaAccount[]; onChange: (v: string | null) => void; id: string }) {
  return (
    <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value || null)} className={inputCls}>
      <option value="">All my WhatsApp numbers</option>
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
}

function KeywordReplyModal({ bot, accounts, onClose, onSaved }: { bot: WaBot | null; accounts: WaAccount[]; onClose: () => void; onSaved: () => void }) {
  const msg = bot?.flow.nodes.find((n) => n.type === 'message');
  const [name, setName] = useState(bot?.name || '');
  const [keywords, setKeywords] = useState((bot?.keywords || []).join(', '));
  const [matchType, setMatchType] = useState<'exact' | 'contains'>(bot?.match_type || 'contains');
  const [accountId, setAccountId] = useState<string | null>(bot?.account_id ?? null);
  const [text, setText] = useState(msg?.data.text || '');
  const [media, setMedia] = useState<BotMedia>(msg?.data.media || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true); setError('');
    const kw = parseKeywords(keywords);
    try {
      const body = {
        name: name.trim() || kw[0] || 'Keyword reply', kind: 'reply' as const, keywords: kw, match_type: matchType,
        account_id: accountId, flow: simpleReplyFlow(text, media?.url ? media : null), is_active: bot?.is_active ?? true,
      };
      if (bot) await updateWaBot(bot.id, body); else await createWaBot(body);
      onSaved();
    } catch (err) { setError(apiError(err, 'Could not save')); } finally { setSaving(false); }
  };

  const footer = (
    <div className="flex justify-end gap-2">
      <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
      <button onClick={save} disabled={saving || !parseKeywords(keywords).length || (!text.trim() && !media?.url)}
        className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} title={bot ? 'Edit keyword reply' : 'New keyword reply'} size="lg" footer={footer}>
      <div className="space-y-4">
        <div>
          <label className={labelCls} htmlFor="kr-keywords">When a message has these words (separate with commas)</label>
          <input id="kr-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="price, rate, kitna, cost" className={inputCls} />
          <div className="flex gap-4 mt-2 text-sm text-gray-700 dark:text-gray-300">
            <label className="flex items-center gap-1.5"><input type="radio" checked={matchType === 'contains'} onChange={() => setMatchType('contains')} /> Anywhere in the message</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={matchType === 'exact'} onChange={() => setMatchType('exact')} /> The whole message</label>
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="kr-text">Reply with</label>
          <textarea id="kr-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} className={inputCls}
            placeholder="Hi {{first_name|there}}! Our plans start at ₹999/month. Full price list: https://…" />
          <p className="text-xs text-gray-500 mt-1">Personalise with {'{{first_name|there}}'}.</p>
        </div>
        <div className="grid grid-cols-3 gap-2 items-start">
          <div>
            <label className={labelCls} htmlFor="kr-media">Attachment</label>
            <select id="kr-media" value={media?.type || ''} onChange={(e) => setMedia(e.target.value ? { type: e.target.value as 'image', url: media?.url || '' } : null)} className={inputCls}>
              <option value="">None</option>
              <option value="image">Image</option>
              <option value="document">PDF / document</option>
              <option value="video">Video</option>
            </select>
          </div>
          {media && (
            <div className="col-span-2">
              <MediaUrlInput label="File" value={media.url} kinds={[media.type]} compact fileName={media.type === 'document' ? media.filename : undefined}
                onChange={(url, asset) => setMedia({ ...media, url, filename: asset?.kind === 'document' ? asset.name : (url ? media.filename : undefined) })} />
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="kr-name">Name (optional)</label>
            <input id="kr-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Price question" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="kr-account">On</label>
            <AccountScopeSelect id="kr-account" value={accountId} accounts={accounts} onChange={setAccountId} />
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
