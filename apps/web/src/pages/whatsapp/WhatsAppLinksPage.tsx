import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { QRCodeCanvas } from 'qrcode.react';
import { Link2, Plus, Copy, QrCode, Code2, Pencil, Trash2, Download, MousePointerClick, MessageCircle, UserPlus, ShieldCheck } from 'lucide-react';
import WhatsAppTabs from '../../components/whatsapp/WhatsAppTabs';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import api from '../../api/client';
import {
  apiError, createWaLink, deleteWaLink, formatPhone, listWaAccounts, listWaLinks, updateWaLink,
  type WaAccount, type WaLink, type WaLinkBody, type WaLinkWidget,
} from '../../api/whatsapp';

const num = (v: number) => v.toLocaleString('en-IN');
const inputCls = 'w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100';
const labelCls = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';

const DEFAULT_WIDGET: WaLinkWidget = {
  color: '#25D366', position: 'right', greeting: 'Hi! How can we help you?', button_text: 'Chat on WhatsApp', delay_sec: 3,
};

function useCopy() {
  const addToast = useToastStore((s) => s.addToast);
  return (text: string, what: string) => navigator.clipboard.writeText(text)
    .then(() => addToast(`${what} copied`, 'success'))
    .catch(() => addToast('Could not copy. Select the text and copy it instead.', 'error'));
}

export default function WhatsAppLinksPage() {
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const copy = useCopy();
  const [links, setLinks] = useState<WaLink[]>([]);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<WaLink | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [qrFor, setQrFor] = useState<WaLink | null>(null);
  const [widgetFor, setWidgetFor] = useState<WaLink | null>(null);
  const [deleting, setDeleting] = useState<WaLink | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([listWaLinks(), listWaAccounts()]);
      setLinks(l); setAccounts(a);
    } catch (err) { addToast(apiError(err, 'Failed to load chat links'), 'error'); } finally { setLoading(false); }
  }, [addToast]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (l: WaLink) => {
    try { await updateWaLink(l.id, { is_active: !l.is_active }); load(); } catch (err) { addToast(apiError(err, 'Update failed'), 'error'); }
  };
  const remove = async () => {
    if (!deleting) return;
    try { await deleteWaLink(deleting.id); setDeleting(null); load(); addToast('Chat link deleted', 'success'); }
    catch (err) { addToast(apiError(err, 'Delete failed'), 'error'); }
  };

  const actions = (
    <button onClick={() => { setEditing(null); setFormOpen(true); }} disabled={!accounts.length}
      className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm disabled:opacity-50">
      <Plus className="h-4 w-4" /> New chat link
    </button>
  );

  return (
    <div>
      <WhatsAppTabs title="WhatsApp" subtitle="Links, QR codes and a website button that start a WhatsApp chat with you" actions={actions} />

      {loading ? <TableSkeleton /> : !accounts.length ? (
        <EmptyState icon={Link2} title="Connect a WhatsApp number first"
          description="Chat links open a chat with one of your numbers."
          action={{ label: 'Connect a number', onClick: () => navigate('/whatsapp/accounts') }} />
      ) : !links.length ? (
        <EmptyState icon={Link2} title="No chat links yet"
          description="Make a link for a poster, Instagram bio or your website. Everyone who messages you through it is added as a contact, with where they came from."
          action={{ label: 'New chat link', onClick: () => { setEditing(null); setFormOpen(true); } }} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {links.map((l) => {
            const rate = l.stat_clicks ? Math.round((l.stat_chats / l.stat_clicks) * 100) : null;
            return (
              <div key={l.id} className={clsx('bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4', !l.is_active && 'opacity-70')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{l.name}</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {l.account_name}{l.account_phone ? ` · ${formatPhone(l.account_phone)}` : ''}
                      {l.account_status !== 'connected' && <span className="text-amber-600"> · number {l.account_status.replace('_', ' ')}</span>}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 cursor-pointer shrink-0">
                    <input type="checkbox" checked={l.is_active} onChange={() => toggle(l)} /> {l.is_active ? 'Active' : 'Off'}
                  </label>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate text-sm px-2 py-1.5 rounded bg-gray-50 dark:bg-gray-900 text-green-700 dark:text-green-400">{l.url}</code>
                  <button onClick={() => copy(l.url, 'Link')} title="Copy link" aria-label="Copy link"
                    className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"><Copy className="h-4 w-4" /></button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <Stat icon={MousePointerClick} label="Clicks" value={num(l.stat_clicks)} />
                  <Stat icon={MessageCircle} label="Chats started" value={num(l.stat_chats)} hint={rate !== null ? `${rate}% of clicks` : undefined} />
                  <Stat icon={UserPlus} label="New contacts" value={num(l.stat_new_contacts)} />
                </div>

                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                  {l.list_name && <span>Adds to list <b className="font-medium text-gray-700 dark:text-gray-300">{l.list_name}</b></span>}
                  {l.tag_name && <span>Tags <b className="font-medium text-gray-700 dark:text-gray-300">{l.tag_name}</b></span>}
                  {l.record_consent && <span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-green-600" /> Records WhatsApp consent</span>}
                  {l.welcome_message && <span>Sends a welcome reply</span>}
                </div>

                <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 flex flex-wrap gap-2">
                  <ActionButton icon={QrCode} label="QR code" onClick={() => setQrFor(l)} />
                  <ActionButton icon={Code2} label="Website button" onClick={() => setWidgetFor(l)} />
                  <ActionButton icon={Pencil} label="Edit" onClick={() => { setEditing(l); setFormOpen(true); }} />
                  <button onClick={() => setDeleting(l)} className="ml-auto p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-red-500" title="Delete" aria-label="Delete">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formOpen && <LinkFormModal link={editing} accounts={accounts} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); load(); }} />}
      <QrModal link={qrFor} onClose={() => setQrFor(null)} />
      <WidgetModal link={widgetFor} onClose={() => setWidgetFor(null)} />
      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} variant="danger"
        title="Delete this chat link?" confirmLabel="Delete"
        message="The link, its QR code and website button stop working straight away. Contacts and chats it brought in are kept." />
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Link2; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 py-2">
      <div className="flex items-center justify-center gap-1 text-lg font-bold text-gray-900 dark:text-gray-100"><Icon className="h-4 w-4 text-gray-400" />{value}</div>
      <div className="text-[11px] text-gray-500 dark:text-gray-400">{label}</div>
      {hint && <div className="text-[10px] text-gray-400">{hint}</div>}
    </div>
  );
}

function ActionButton({ icon: Icon, label, onClick }: { icon: typeof Link2; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
}

// ─── Create / edit ───

function LinkFormModal({ link, accounts, onClose, onSaved }: { link: WaLink | null; accounts: WaAccount[]; onClose: () => void; onSaved: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [form, setForm] = useState<WaLinkBody>(() => link ? {
    name: link.name, account_id: link.account_id, message: link.message, list_id: link.list_id, tag_id: link.tag_id,
    record_consent: link.record_consent, welcome_message: link.welcome_message, widget: { ...DEFAULT_WIDGET, ...link.widget }, is_active: link.is_active,
  } : {
    name: '', account_id: (accounts.find((a) => a.status === 'connected') || accounts[0])?.id || '',
    message: 'Hi! I would like to know more.', list_id: null, tag_id: null, record_consent: true,
    welcome_message: 'Hi {{first_name|there}}, thanks for messaging us! How can we help?', widget: DEFAULT_WIDGET, is_active: true,
  });
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/automations/lists').then((r) => setLists(r.data || [])).catch(() => {});
    api.get('/automations/tags').then((r) => setTags(r.data || [])).catch(() => {});
  }, []);

  const set = <K extends keyof WaLinkBody>(key: K, value: WaLinkBody[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setWidget = <K extends keyof WaLinkWidget>(key: K, value: WaLinkWidget[K]) => setForm((f) => ({ ...f, widget: { ...f.widget, [key]: value } }));

  const save = async () => {
    setSaving(true); setError('');
    try {
      const body = { ...form, welcome_message: form.welcome_message?.trim() || null };
      if (link) await updateWaLink(link.id, body); else await createWaLink(body);
      addToast(link ? 'Chat link saved' : 'Chat link created', 'success');
      onSaved();
    } catch (err) { setError(apiError(err, 'Could not save the link')); } finally { setSaving(false); }
  };

  const usable = accounts.filter((a) => a.phone_e164);
  const footer = (
    <div className="flex justify-end gap-2">
      <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Cancel</button>
      <button onClick={save} disabled={saving || !form.name.trim() || !form.account_id || !form.message.trim()}
        className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
        {saving ? 'Saving…' : link ? 'Save' : 'Create link'}
      </button>
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} title={link ? 'Edit chat link' : 'New chat link'} size="lg" footer={footer}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="link-name">Name (only you see this)</label>
            <input id="link-name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Shop counter poster" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="link-number">Opens a chat with</label>
            <select id="link-number" value={form.account_id} onChange={(e) => set('account_id', e.target.value)} className={inputCls}>
              {usable.map((a) => <option key={a.id} value={a.id}>{a.name} · {formatPhone(a.phone_e164!)}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="link-message">Message the customer sends</label>
          <textarea id="link-message" rows={2} value={form.message} onChange={(e) => set('message', e.target.value)} maxLength={500} className={inputCls} />
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            WhatsApp opens with this already typed, plus a line like "Ref: {link?.code || 'K7PX2M'}". That reference is how we know the chat came from this link,
            so ask people not to delete it. Write it as their words, e.g. "Hi! Please send me your price list."
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="link-list">Add new chats to list</label>
            <select id="link-list" value={form.list_id || ''} onChange={(e) => set('list_id', e.target.value || null)} className={inputCls}>
              <option value="">Don't add to a list</option>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="link-tag">Tag them</label>
            <select id="link-tag" value={form.tag_id || ''} onChange={(e) => set('tag_id', e.target.value || null)} className={inputCls}>
              <option value="">No tag</option>
              {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
          <input type="checkbox" className="mt-0.5" checked={form.record_consent} onChange={(e) => set('record_consent', e.target.checked)} />
          <span>
            Record WhatsApp marketing consent when someone messages through this link
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              They can then receive your WhatsApp campaigns. Only turn this on if the poster, page or button says they'll get offers or updates on WhatsApp.
              Anyone who replies STOP is still opted out.
            </span>
          </span>
        </label>

        <div>
          <label className={labelCls} htmlFor="link-welcome">Welcome reply (optional)</label>
          <textarea id="link-welcome" rows={2} value={form.welcome_message || ''} onChange={(e) => set('welcome_message', e.target.value)} maxLength={1000} className={inputCls}
            placeholder="Hi {{first_name|there}}, thanks for messaging us!" />
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Sent once, straight after their first message. If the AI Assistant is on, it answers from their next message.</p>
        </div>

        <details className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
          <summary className="text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">Website button look</summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <label className={labelCls} htmlFor="w-greeting">Greeting bubble (leave empty for none)</label>
              <input id="w-greeting" value={form.widget.greeting} maxLength={200} onChange={(e) => setWidget('greeting', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="w-button">Button text</label>
              <input id="w-button" value={form.widget.button_text} maxLength={40} onChange={(e) => setWidget('button_text', e.target.value)} className={inputCls} />
            </div>
            <div className="flex gap-3">
              <div>
                <label className={labelCls} htmlFor="w-color">Colour</label>
                <input id="w-color" type="color" value={form.widget.color} onChange={(e) => setWidget('color', e.target.value)} className="h-9 w-16 rounded border border-gray-300 dark:border-gray-600" />
              </div>
              <div className="flex-1">
                <label className={labelCls} htmlFor="w-pos">Corner</label>
                <select id="w-pos" value={form.widget.position} onChange={(e) => setWidget('position', e.target.value as 'left' | 'right')} className={inputCls}>
                  <option value="right">Bottom right</option>
                  <option value="left">Bottom left</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="w-delay">Show greeting after (seconds)</label>
              <input id="w-delay" type="number" min={0} max={120} value={form.widget.delay_sec}
                onChange={(e) => setWidget('delay_sec', Math.max(0, Math.min(120, Number(e.target.value) || 0)))} className={inputCls} />
            </div>
          </div>
        </details>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

// ─── QR code ───

function QrModal({ link, onClose }: { link: WaLink | null; onClose: () => void }) {
  const copy = useCopy();
  const wrap = useRef<HTMLDivElement>(null);
  const download = () => {
    const canvas = wrap.current?.querySelector('canvas');
    if (!canvas || !link) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `whatsapp-${link.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || link.code}.png`;
    a.click();
  };
  return (
    <Modal isOpen={!!link} onClose={onClose} title="QR code" size="sm">
      {link && (
        <div className="space-y-3 text-center">
          <div ref={wrap} className="inline-block p-3 bg-white rounded-lg border border-gray-200">
            <QRCodeCanvas value={link.url} size={1024} level="M" marginSize={2} style={{ width: 240, height: 240 }} />
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">Scanning it opens a WhatsApp chat with {link.account_name}. Print it on posters, bills, packaging or your shop counter.</p>
          <div className="flex justify-center gap-2">
            <button onClick={download} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700">
              <Download className="h-4 w-4" /> Download PNG
            </button>
            <button onClick={() => copy(link.url, 'Link')} className="flex items-center gap-1.5 px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
              <Copy className="h-4 w-4" /> Copy link
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─── Website widget ───

function WidgetModal({ link, onClose }: { link: WaLink | null; onClose: () => void }) {
  const copy = useCopy();
  const w = link?.widget;
  return (
    <Modal isOpen={!!link} onClose={onClose} title="Website chat button" size="lg">
      {link && w && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Paste this line into your website, just before <code>&lt;/body&gt;</code>. On WordPress, use a plugin such as "Insert Headers and Footers"; on Shopify,
            add it to <i>theme.liquid</i>. A WhatsApp button appears in the corner of every page.
          </p>
          <div className="flex items-start gap-2">
            <code className="flex-1 block text-xs p-3 rounded-lg bg-gray-900 text-green-300 break-all">{link.widget_snippet}</code>
            <button onClick={() => copy(link.widget_snippet, 'Code')} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 shrink-0">
              <Copy className="h-4 w-4" /> Copy
            </button>
          </div>

          <div>
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Preview</span>
            <div className="relative h-56 mt-1 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 overflow-hidden">
              <div className={clsx('absolute bottom-4 flex flex-col gap-3', w.position === 'left' ? 'left-4 items-start' : 'right-4 items-end')}>
                {w.greeting && (
                  <div className="w-60 bg-white text-gray-900 rounded-xl shadow-lg p-3 text-sm">
                    <p className="mb-2 whitespace-pre-wrap">{w.greeting}</p>
                    <div className="rounded-lg py-2 text-center text-white font-semibold" style={{ background: w.color }}>{w.button_text}</div>
                  </div>
                )}
                <div className="w-14 h-14 rounded-full flex items-center justify-center text-white shadow-lg" style={{ background: w.color }} aria-hidden>
                  <MessageCircle className="h-7 w-7" />
                </div>
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">Change the colour, greeting or corner under Edit → Website button look. Sites already using the code update within about 5 minutes.</p>
        </div>
      )}
    </Modal>
  );
}
