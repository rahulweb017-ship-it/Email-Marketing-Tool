import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Inbox, Plus, Search, MessageCircle, Mail, Megaphone, Webhook, Flame, Loader2, Copy, RefreshCw,
  List, LayoutGrid, Zap, CalendarClock, User, Phone, Store,
} from 'lucide-react';
import clsx from 'clsx';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import { useToastStore } from '../stores/toast.store';
import { aiErrorMessage } from '../api/ai';
import {
  LEAD_STAGES, createLead, formatMoney, getLeadBoard, getLeadStats, getLeadTeam, getLeadWebhook, listLeads, rotateLeadWebhook,
  type Lead, type LeadDetail, type LeadFilters, type LeadStats, type TeamMember,
} from '../api/leads';
import LeadDrawer from '../components/leads/LeadDrawer';
import LeadBoard from '../components/leads/LeadBoard';
import AutoCaptureModal from '../components/leads/AutoCaptureModal';
import LeadIntakeModal from '../components/leads/LeadIntakeModal';
import { SOURCES, SourceBadge, StagePill, TemperaturePill, isOverdue, leadName, when } from '../components/leads/leadUi';

const errMsg = (err: unknown, fallback: string) => aiErrorMessage(err, fallback);
const VIEW_KEY = 'leads:view';
const selectCls = 'px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200';

export default function LeadsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'list' | 'board'>(() => (localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list'));
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LeadStats | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [temperature, setTemperature] = useState('');
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState('');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const intakeOpen = params.get('settings') === 'sources';
  const setIntakeOpen = (open: boolean) => setParams((p) => { const n = new URLSearchParams(p); if (open) n.set('settings', 'sources'); else n.delete('settings'); return n; });
  const activeId = params.get('lead');
  const openLead = useCallback((id: string | null) => {
    setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('lead', id); else n.delete('lead'); return n; }, { replace: !id });
  }, [setParams]);
  const closeLead = useCallback(() => openLead(null), [openLead]);

  useEffect(() => { getLeadTeam().then(setTeam).catch(() => setTeam([])); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const filters: LeadFilters = {
      source: source || undefined, temperature: temperature || undefined, search: search || undefined,
      owner: owner || undefined, due: due || undefined, tag: tag.trim() || undefined, sort: sort || undefined,
    };
    try {
      if (view === 'board') {
        const [rows, st] = await Promise.all([getLeadBoard(filters), getLeadStats()]);
        setLeads(rows); setTotal(rows.length); setStats(st);
      } else {
        const [res, st] = await Promise.all([listLeads({ ...filters, page, status: status || undefined }), getLeadStats()]);
        setLeads(res.data); setTotal(res.total); setStats(st);
      }
    } catch (err) {
      addToast(errMsg(err, 'Could not load leads'), 'error');
    } finally {
      setLoading(false);
    }
  }, [view, page, status, source, temperature, owner, due, tag, sort, search, addToast]);

  useEffect(() => { const t = setTimeout(load, search || tag ? 300 : 0); return () => clearTimeout(t); }, [load, search, tag]);

  const switchView = (v: 'list' | 'board') => { setView(v); localStorage.setItem(VIEW_KEY, v); setPage(1); };
  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(1); };

  const totalAll = stats ? Object.values(stats.by_status).reduce((s, n) => s + (n || 0), 0) : 0;
  const tab = (value: string, label: string, count?: number) => (
    <button key={value || 'all'} onClick={() => { setStatus(value); setPage(1); }}
      className={clsx('px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap', status === value
        ? 'bg-primary-600 text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
      {label}{count !== undefined && <span className="ml-1.5 opacity-75">{count}</span>}
    </button>
  );

  const cards = stats ? [
    { label: 'Follow-ups due', value: (stats.due_today || 0).toLocaleString(), sub: stats.overdue ? `${stats.overdue} overdue` : undefined, icon: CalendarClock, onClick: () => { setDue('today'); setPage(1); } },
    { label: 'Hot and open', value: stats.hot_open.toLocaleString(), icon: Flame, hot: true, onClick: () => { setTemperature('hot'); setPage(1); } },
    { label: 'Open pipeline', value: formatMoney(stats.pipeline_value) || '₹0', icon: LayoutGrid },
    { label: 'Won, last 30 days', value: formatMoney(stats.won_value) || '₹0', icon: Zap },
  ] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Leads</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Every enquiry from WhatsApp, calls, email, your website, social and ads, from first message to won deal. Rabbit AI scores each lead and drafts the follow-up.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setRulesOpen(true)} className="flex items-center gap-2 px-4 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
            <Zap className="h-4 w-4" /> Auto-capture
          </button>
          <button onClick={() => setIntakeOpen(true)} className="flex items-center gap-2 px-4 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
            <Store className="h-4 w-4" /> IndiaMART &amp; instant reply
          </button>
          <button onClick={() => setSourcesOpen(true)} className="flex items-center gap-2 px-4 py-2 border dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
            <Webhook className="h-4 w-4" /> Connect sources
          </button>
          <button onClick={() => setAddOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">
            <Plus className="h-4 w-4" /> Add lead
          </button>
        </div>
      </div>

      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {cards.map((c) => {
            const Icon = c.icon;
            const body = (
              <>
                <p className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400"><Icon className={clsx('h-3.5 w-3.5', c.hot && 'text-red-500')} />{c.label}</p>
                <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{c.value}</p>
                {c.sub && <p className="text-xs font-medium text-red-600">{c.sub}</p>}
              </>
            );
            return c.onClick ? (
              <button key={c.label} onClick={c.onClick} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-left hover:border-primary-300">{body}</button>
            ) : (
              <div key={c.label} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">{body}</div>
            );
          })}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
        <div className="space-y-3 border-b border-gray-200 dark:border-gray-700 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-600 p-0.5" role="group" aria-label="View">
              {([['list', List, 'List'], ['board', LayoutGrid, 'Board']] as const).map(([v, Icon, label]) => (
                <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                  className={clsx('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm', view === v ? 'bg-gray-100 dark:bg-gray-700 font-medium text-gray-900 dark:text-white' : 'text-gray-500')}>
                  <Icon className="h-4 w-4" />{label}
                </button>
              ))}
            </div>
            {view === 'list' && (
              <div className="flex gap-1 overflow-x-auto">
                {tab('', 'All', totalAll)}
                {LEAD_STAGES.map((s) => tab(s.value, s.label, stats?.by_status[s.value] || 0))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search leads..." aria-label="Search leads"
                className="pl-9 pr-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200" />
            </div>
            <select aria-label="Owner" value={owner} onChange={(e) => reset(setOwner)(e.target.value)} className={selectCls}>
              <option value="">Anyone</option>
              <option value="me">Mine</option>
              <option value="unassigned">Unassigned</option>
              {team.map((m) => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
            </select>
            <select aria-label="Temperature" value={temperature} onChange={(e) => reset(setTemperature)(e.target.value)} className={selectCls}>
              <option value="">Hot, warm or cold</option>
              <option value="hot">Hot</option>
              <option value="warm">Warm</option>
              <option value="cold">Cold</option>
            </select>
            <select aria-label="Follow-up" value={due} onChange={(e) => reset(setDue)(e.target.value)} className={selectCls}>
              <option value="">Any follow-up</option>
              <option value="today">Due today</option>
              <option value="overdue">Overdue</option>
            </select>
            <select aria-label="Source" value={source} onChange={(e) => reset(setSource)(e.target.value)} className={selectCls}>
              <option value="">All sources</option>
              {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <input value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }} placeholder="Tag" aria-label="Tag" className={clsx(selectCls, 'w-28')} />
            <select aria-label="Sort" value={sort} onChange={(e) => reset(setSort)(e.target.value)} className={selectCls}>
              <option value="">Latest activity</option>
              <option value="follow_up">Follow-up date</option>
              <option value="value">Deal value</option>
              <option value="score">AI score</option>
              <option value="created">Newest</option>
            </select>
          </div>
        </div>

        {loading && leads.length === 0 ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : leads.length === 0 && view === 'list' ? (
          <div className="flex flex-col items-center py-16 text-center px-6">
            <Inbox className="h-10 w-10 text-gray-300" />
            <p className="mt-3 font-semibold text-gray-900 dark:text-white">No leads here</p>
            <p className="mt-1 max-w-md text-sm text-gray-500 dark:text-gray-400">
              Buying conversations on WhatsApp, AI calls and signup forms appear here automatically. You can also mark people as leads from a chat, a contact or a campaign's results, or switch on auto-capture.
            </p>
            <button onClick={() => setRulesOpen(true)} className="mt-4 text-sm font-medium text-primary-600 hover:underline">Set up auto-capture</button>
          </div>
        ) : view === 'board' ? (
          <LeadBoard leads={leads} onOpen={openLead} onMoved={load} />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {leads.map((l) => (
              <li key={l.id}>
                <button onClick={() => openLead(l.id)} className="flex w-full items-start gap-4 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/40">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-900 dark:text-white">{leadName(l)}</span>
                      {l.company && <span className="text-sm text-gray-500">· {l.company}</span>}
                      <SourceBadge source={l.source} detail={l.source_detail} />
                      <StagePill status={l.status} />
                      {l.value != null && <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{formatMoney(l.value, l.currency)}</span>}
                      {l.tags?.map((t) => <span key={t} className="rounded-full bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300">{t}</span>)}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-gray-600 dark:text-gray-400">{l.ai_summary || l.message || [l.email, l.phone].filter(Boolean).join(' · ')}</p>
                    {(l.assigned_name || (l.follow_up_at && l.status !== 'won' && l.status !== 'lost')) && (
                      <p className="mt-0.5 flex flex-wrap gap-3 text-xs text-gray-500">
                        {l.assigned_name && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />{l.assigned_name}</span>}
                        {l.follow_up_at && l.status !== 'won' && l.status !== 'lost' && (
                          <span className={clsx('inline-flex items-center gap-1', isOverdue(l.follow_up_at) && 'font-medium text-red-600')}>
                            <CalendarClock className="h-3 w-3" />Follow up {when(l.follow_up_at)}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <TemperaturePill lead={l} />
                    <span className="text-xs text-gray-400">{when(l.last_activity_at)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
        {view === 'list' && total > 25 && (
          <div className="border-t border-gray-200 dark:border-gray-700 p-3">
            <Pagination page={page} total={total} perPage={25} onPageChange={setPage} />
          </div>
        )}
        {view === 'board' && total >= 500 && (
          <p className="border-t border-gray-200 dark:border-gray-700 p-3 text-xs text-gray-500">Showing the 500 most recent leads. Use the filters to narrow the board.</p>
        )}
      </div>

      {activeId && <LeadDrawer id={activeId} team={team} onClose={closeLead} onChanged={load} />}
      <AddLeadModal isOpen={addOpen} onClose={() => setAddOpen(false)} onCreated={(l) => { load(); openLead(l.id); }} />
      <SourcesModal isOpen={sourcesOpen} onClose={() => setSourcesOpen(false)} />
      <AutoCaptureModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} team={team} />
      <LeadIntakeModal isOpen={intakeOpen} onClose={() => { setIntakeOpen(false); load(); }} team={team} />
    </div>
  );
}

function AddLeadModal({ isOpen, onClose, onCreated }: { isOpen: boolean; onClose: () => void; onCreated: (l: LeadDetail) => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const empty = { name: '', email: '', phone: '', company: '', message: '' };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const lead = await createLead(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || undefined])));
      setForm(empty); onClose(); onCreated(lead);
    } catch (err) {
      addToast(errMsg(err, 'Could not add the lead'), 'error');
    } finally {
      setSaving(false);
    }
  };
  const field = (key: keyof typeof empty, label: string, placeholder: string) => (
    <div>
      <label htmlFor={`lead-${key}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      {key === 'message' ? (
        <textarea id={`lead-${key}`} rows={3} value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
      ) : (
        <input id={`lead-${key}`} value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-sm dark:text-gray-100" />
      )}
    </div>
  );
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add a lead" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={save} disabled={saving || !(form.name.trim() || form.email.trim() || form.phone.trim())}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">{saving ? 'Saving...' : 'Add lead'}</button>
      </div>
    }>
      <div className="space-y-3">
        {field('name', 'Name', 'Asha Rao')}
        <div className="grid grid-cols-2 gap-3">{field('email', 'Email', 'asha@example.com')}{field('phone', 'Phone', '+91 98765 43210')}</div>
        {field('company', 'Company', 'Optional')}
        {field('message', 'What do they want?', 'e.g. Asked for a quote for 50 units, delivery in December')}
      </div>
    </Modal>
  );
}

function SourcesModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (isOpen) getLeadWebhook().then((r) => setUrl(r.url)).catch((err) => addToast(errMsg(err, 'Could not load the webhook'), 'error'));
  }, [isOpen, addToast]);
  const rotate = async () => {
    if (!window.confirm('Create a new webhook link? The old link stops working straight away.')) return;
    try { setUrl((await rotateLeadWebhook()).url); addToast('New webhook link created', 'success'); }
    catch (err) { addToast(errMsg(err, 'Only admins can change the webhook link'), 'error'); }
  };
  const example = `curl -X POST ${url || 'https://.../webhooks/leads/TOKEN'} \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Asha Rao","email":"asha@example.com","phone":"+919876543210","message":"Need a quote","source":"ads","campaign":"Diwali offer"}'`;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Where leads come from" size="lg">
      <div className="space-y-5 text-sm text-gray-700 dark:text-gray-300">
        <div className="space-y-2">
          <p className="flex items-start gap-2"><MessageCircle className="mt-0.5 h-4 w-4 text-green-600" /><span><b>WhatsApp:</b> automatic. Conversations Smart Inbox marks as a sales enquiry, pricing question, booking or hot lead become leads.</span></p>
          <p className="flex items-start gap-2"><Phone className="mt-0.5 h-4 w-4 text-violet-600" /><span><b>AI calls:</b> automatic. Every answered AI call adds or updates the caller's lead.</span></p>
          <p className="flex items-start gap-2"><Mail className="mt-0.5 h-4 w-4 text-blue-600" /><span><b>Email marketing:</b> automatic. Every signup form submission is added as a lead.</span></p>
          <p className="flex items-start gap-2"><Zap className="mt-0.5 h-4 w-4 text-primary-600" /><span><b>Campaigns:</b> mark people from a campaign's results, or switch on <b>Auto-capture</b> so replies, button taps and clicks become leads.</span></p>
          <p className="flex items-start gap-2"><Megaphone className="mt-0.5 h-4 w-4 text-orange-600" /><span><b>Ads, social and website forms:</b> send them to the webhook below, directly or through Zapier, Make or your website. Facebook and Google lead ads work through Zapier or Make today.</span></p>
        </div>
        <div>
          <p className="mb-1 font-medium text-gray-900 dark:text-white">Your lead webhook</p>
          <div className="flex gap-2">
            <input readOnly value={url} aria-label="Lead webhook URL" className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 font-mono text-xs" />
            <button onClick={() => { navigator.clipboard.writeText(url).catch(() => {}); addToast('Webhook link copied', 'success'); }} className="rounded-lg border dark:border-gray-600 px-3 py-2"><Copy className="h-4 w-4" /></button>
            <button onClick={rotate} title="Create a new link" className="rounded-lg border dark:border-gray-600 px-3 py-2"><RefreshCw className="h-4 w-4" /></button>
          </div>
          <p className="mt-1 text-xs text-gray-500">Keep this link private. Anyone with it can add leads to your account.</p>
        </div>
        <div>
          <p className="mb-1 font-medium text-gray-900 dark:text-white">What to send</p>
          <p className="text-xs text-gray-500 mb-2">POST JSON with any of: name (or first_name and last_name), email, phone, company, message, source (website, social, ads or api), campaign, external_id. Re-sending the same external_id updates the lead instead of adding a new one.</p>
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">{example}</pre>
        </div>
      </div>
    </Modal>
  );
}
