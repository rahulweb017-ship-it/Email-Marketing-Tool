// Payment reminders: upload unpaid bills; WhatsApp reminders with a payment link go out before and
// after the due date until the bill is paid.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { BellRing, CheckCircle2, Copy, Loader2, Pause, Play, Plus, Search, Send, Settings, Trash2, Upload, XCircle } from 'lucide-react';
import WhatsAppTabs from '../../components/whatsapp/WhatsAppTabs';
import Modal from '../../components/ui/Modal';
import EmptyState from '../../components/ui/EmptyState';
import Pagination from '../../components/ui/Pagination';
import { useToastStore } from '../../stores/toast.store';
import { useAuthStore } from '../../stores/auth.store';
import { useModules } from '../../config/modules';
import { aiErrorMessage } from '../../api/ai';
import {
  addBill, billAction, deleteBill, getBillSettings, getBillStats, importBills, listBills, listWaAccounts, listWaTemplates, saveBillSettings,
  type Bill, type BillSettings, type BillStats, type WaAccount, type WaTemplate,
} from '../../api/whatsapp';
import { listVoiceAgents, listVoiceNumbers, type VoiceNumber } from '../../api/voice';
import { parseCsv } from '../../utils/csv';

const inr = (v: number | string) => `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const input = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200';
const help = 'text-xs text-gray-500 dark:text-gray-400';
const VARS = ['bill_name', 'bill_amount', 'bill_invoice', 'bill_due', 'bill_link'];
const FILTERS = [
  { value: '', label: 'All' }, { value: 'overdue', label: 'Overdue' }, { value: 'due', label: 'Not due yet' },
  { value: 'paid', label: 'Paid' }, { value: 'cancelled', label: 'Cancelled' },
];

function todayIso() { return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); }

function StatusPill({ b }: { b: Bill }) {
  if (b.status === 'paid') return <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700">Paid{b.paid_via === 'link' ? ' online' : ''}</span>;
  if (b.status === 'cancelled') return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Cancelled</span>;
  if (b.paused) return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Paused</span>;
  const overdue = String(b.due_date).slice(0, 10) < todayIso();
  return <span className={clsx('rounded-full px-2 py-0.5 text-xs', overdue ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>{overdue ? 'Overdue' : 'Due'}</span>;
}

export default function WhatsAppBillsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const [bills, setBills] = useState<Bill[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState<BillStats | null>(null);
  const [settings, setSettings] = useState<BillSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const perPage = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, s] = await Promise.all([listBills({ page, per_page: perPage, status: filter || undefined, search: search || undefined }), getBillStats()]);
      setBills(list.data); setTotal(list.total); setStats(s);
    } catch (err) { addToast(aiErrorMessage(err, 'Could not load bills'), 'error'); }
    finally { setLoading(false); }
  }, [page, filter, search, addToast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { getBillSettings().then(setSettings).catch(() => undefined); }, []);

  const act = async (id: string, action: Parameters<typeof billAction>[1], ok: string) => {
    setBusy(id + action);
    try { await billAction(id, action); addToast(ok, 'success'); await load(); }
    catch (err) { addToast(aiErrorMessage(err, 'Something went wrong'), 'error'); }
    finally { setBusy(''); }
  };

  const upload = async (file: File) => {
    setBusy('upload');
    try {
      const parsed = parseCsv(await file.text());
      const rows = parsed.rows.map((r) => Object.fromEntries(parsed.headers.map((h, i) => [h, r[i] ?? ''])));
      if (!rows.length) throw new Error('The file has no rows');
      const res = await importBills(rows);
      const parts = [`${res.added} added`, res.updated ? `${res.updated} updated` : '', res.error_count ? `${res.error_count} skipped` : ''].filter(Boolean).join(', ');
      addToast(`Bills uploaded: ${parts}`, res.error_count ? 'warning' : 'success');
      if (res.errors.length) addToast(`Skipped rows: ${res.errors.slice(0, 5).map((e) => `row ${e.row} (${e.error})`).join('; ')}`, 'warning');
      setPage(1); await load();
    } catch (err) { addToast(aiErrorMessage(err, 'Could not read the file. Save it from Excel as CSV.'), 'error'); }
    finally { setBusy(''); if (fileRef.current) fileRef.current.value = ''; }
  };

  const sampleCsv = 'Name,Phone,Invoice No,Amount,Due Date\nShiv Medicals,9876543210,INV-101,12500,20/12/2026\n';

  return (
    <div>
      <WhatsAppTabs title="Payment reminders" subtitle="Upload unpaid bills. Reminders with a payment link go out on WhatsApp until each bill is paid."
        actions={(
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <button onClick={() => setSettingsOpen(true)} className="flex items-center gap-2 px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-200">
                <Settings className="h-4 w-4" /> Settings
              </button>
            )}
            <button onClick={() => setAddOpen(true)} className="flex items-center gap-2 px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-200">
              <Plus className="h-4 w-4" /> Add bill
            </button>
            <button onClick={() => fileRef.current?.click()} disabled={busy === 'upload'} className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
              {busy === 'upload' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload bills (CSV)
            </button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </div>
        )} />

      {settings && !settings.enabled && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          Reminders are off. {isAdmin ? <button onClick={() => setSettingsOpen(true)} className="font-semibold underline">Turn them on</button> : 'Ask an admin to turn them on.'} and choose the WhatsApp number that sends them.
        </div>
      )}

      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Outstanding', value: inr(stats.outstanding), sub: `${stats.open_count} bills` },
            { label: 'Overdue', value: inr(stats.overdue), sub: `${stats.overdue_count} bills`, red: stats.overdue_count > 0 },
            { label: 'Collected this month', value: inr(stats.paid_this_month), sub: `${stats.paid_by_link} paid online` },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-xs text-gray-500">{c.label}</p>
              <p className={clsx('mt-1 text-xl font-bold', c.red ? 'text-red-600' : 'text-gray-900 dark:text-white')}>{c.value}</p>
              <p className="text-xs text-gray-500">{c.sub}</p>
            </div>
          ))}
          <div className="rounded-xl border border-dashed border-gray-300 p-4 text-xs text-gray-500 dark:border-gray-600">
            CSV columns: Name, Phone, Invoice No, Amount, Due Date (e.g. 20/12/2026). The same invoice number again updates that bill.
            <button className="mt-1 block font-medium text-primary-600 hover:underline" onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([sampleCsv], { type: 'text/csv' }));
              a.download = 'bills-sample.csv'; a.click();
            }}>Download a sample</button>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.value} onClick={() => { setFilter(f.value); setPage(1); }}
            className={clsx('rounded-full px-3 py-1 text-sm', filter === f.value ? 'bg-primary-600 text-white' : 'border border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300')}>
            {f.label}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Name, invoice or phone" className={`${input} pl-8 w-64`} />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : bills.length === 0 ? (
        <EmptyState icon={BellRing} title="No bills yet" description="Upload a CSV of unpaid bills from Tally, Busy or Excel, or add one by hand." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-900">
              <tr><th className="px-4 py-2">Customer</th><th className="px-4 py-2">Bill</th><th className="px-4 py-2">Amount</th><th className="px-4 py-2">Due</th><th className="px-4 py-2">Reminders</th><th className="px-4 py-2"></th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700 dark:text-gray-200">
              {bills.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3"><div className="font-medium">{b.customer_name}</div><div className="text-xs text-gray-500">{b.phone_e164}</div></td>
                  <td className="px-4 py-3">{b.invoice_no || '—'}</td>
                  <td className="px-4 py-3 font-medium">{inr(b.amount)}</td>
                  <td className="px-4 py-3"><div>{day(b.due_date)}</div><StatusPill b={b} /></td>
                  <td className="px-4 py-3 text-xs">
                    <div>{b.reminders_sent} sent{b.last_reminded_at ? `, last ${stamp(b.last_reminded_at)}` : ''}</div>
                    {b.status === 'open' && !b.paused && b.next_reminder_at && <div className="text-gray-500">Next {stamp(b.next_reminder_at)}</div>}
                    {b.called_at && <div className="text-gray-500">AI call booked</div>}
                    {b.last_error && <div className="text-red-600">{b.last_error}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {b.payment_url && (
                        <button title="Copy payment link" onClick={() => { navigator.clipboard.writeText(b.payment_url!); addToast('Link copied', 'success'); }} className="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"><Copy className="h-4 w-4" /></button>
                      )}
                      {b.status === 'open' && (
                        <>
                          <button title="Send a reminder now" disabled={!!busy} onClick={() => act(b.id, 'remind', 'Reminder queued')} className="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"><Send className="h-4 w-4" /></button>
                          <button title="Mark paid" disabled={!!busy} onClick={() => act(b.id, 'paid', 'Marked paid')} className="rounded p-1.5 text-green-700 hover:bg-gray-100 dark:hover:bg-gray-700"><CheckCircle2 className="h-4 w-4" /></button>
                          <button title={b.paused ? 'Resume reminders' : 'Pause reminders'} disabled={!!busy} onClick={() => act(b.id, b.paused ? 'resume' : 'pause', b.paused ? 'Reminders resumed' : 'Reminders paused')} className="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700">
                            {b.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                          </button>
                          <button title="Cancel bill" disabled={!!busy} onClick={() => act(b.id, 'cancel', 'Bill cancelled')} className="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"><XCircle className="h-4 w-4" /></button>
                        </>
                      )}
                      {b.status !== 'open' && (
                        <button title="Delete" disabled={!!busy} onClick={async () => { if (!confirm('Delete this bill?')) return; await deleteBill(b.id).catch(() => undefined); load(); }} className="rounded p-1.5 text-red-600 hover:bg-gray-100 dark:hover:bg-gray-700"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3"><Pagination page={page} total={total} perPage={perPage} onPageChange={setPage} /></div>
        </div>
      )}

      <AddBillModal isOpen={addOpen} onClose={() => setAddOpen(false)} onAdded={load} />
      {settings && <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} initial={settings} onSaved={(s) => { setSettings(s); load(); }} />}
    </div>
  );
}

function AddBillModal({ isOpen, onClose, onAdded }: { isOpen: boolean; onClose: () => void; onAdded: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const empty = { name: '', phone: '', invoice_no: '', amount: '', due_date: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await addBill(f); addToast('Bill added', 'success'); setF(empty); onClose(); onAdded(); }
    catch (err) { addToast(aiErrorMessage(err, 'Could not add the bill'), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add a bill" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={save} disabled={busy || !f.name || !f.phone || !f.amount || !f.due_date} className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}Add
        </button>
      </div>
    }>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={input} placeholder="Customer name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className={input} placeholder="WhatsApp number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className={input} placeholder="Invoice no (optional)" value={f.invoice_no} onChange={(e) => setF({ ...f, invoice_no: e.target.value })} />
        <input className={input} placeholder="Amount (₹)" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <label className="sm:col-span-2 text-xs text-gray-500">Due date
          <input type="date" className={`${input} mt-1`} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
        </label>
      </div>
    </Modal>
  );
}

function SettingsModal({ isOpen, onClose, initial, onSaved }: { isOpen: boolean; onClose: () => void; initial: BillSettings; onSaved: (s: BillSettings) => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const { isOn } = useModules();
  const [s, setS] = useState<BillSettings>(initial);
  const [daysText, setDaysText] = useState(initial.days.join(', '));
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [numbers, setNumbers] = useState<VoiceNumber[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setS(initial); setDaysText(initial.days.join(', '));
    listWaAccounts().then(setAccounts).catch(() => undefined);
    if (isOn('voice')) {
      listVoiceAgents().then((a) => setAgents(a.map((x: any) => ({ id: x.id, name: x.name })))).catch(() => undefined);
      listVoiceNumbers().then(setNumbers).catch(() => undefined);
    }
  }, [isOpen, initial, isOn]);
  useEffect(() => {
    if (!s.account_id) { setTemplates([]); return; }
    listWaTemplates(s.account_id).then(setTemplates).catch(() => setTemplates([]));
  }, [s.account_id]);

  const account = accounts.find((a) => a.id === s.account_id);
  const meta = account?.provider === 'meta_cloud';
  const template = templates.find((t) => t.id === s.template_id);
  const days = daysText.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n));

  const save = async () => {
    setBusy(true);
    try { const saved = await saveBillSettings({ ...s, days }); onSaved(saved); addToast('Settings saved', 'success'); onClose(); }
    catch (err) { addToast(aiErrorMessage(err, 'Could not save'), 'error'); }
    finally { setBusy(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" title="Payment reminder settings" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">Cancel</button>
        <button onClick={save} disabled={busy || !days.length} className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}Save
        </button>
      </div>
    }>
      <div className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium dark:text-gray-200">
          <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> Send payment reminders
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-gray-500">WhatsApp number
            <select className={`${input} mt-1`} value={s.account_id || ''} onChange={(e) => setS({ ...s, account_id: e.target.value || null, template_id: null, variable_mapping: {} })}>
              <option value="">Choose…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.phone_e164})</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500">Payment link in the message
            <select className={`${input} mt-1`} value={s.link_provider} onChange={(e) => setS({ ...s, link_provider: e.target.value as BillSettings['link_provider'] })}>
              <option value="upi">UPI page (you mark it paid)</option>
              <option value="razorpay">Razorpay (marked paid automatically)</option>
              <option value="none">No link</option>
            </select>
          </label>
        </div>
        <p className={help}>UPI ID and Razorpay keys are set in <Link to="/whatsapp/payments" className="text-primary-600 hover:underline">WhatsApp → Payments → Settings</Link>. Razorpay closes the bill by itself when the customer pays.</p>

        {meta ? (
          <div className="space-y-2">
            <label className="text-xs text-gray-500">Approved template (Meta only allows templates here)
              <select className={`${input} mt-1`} value={s.template_id || ''} onChange={(e) => {
                const t = templates.find((x) => x.id === e.target.value);
                setS({ ...s, template_id: e.target.value || null, variable_mapping: Object.fromEntries((t?.variables || []).map((v, i) => [v, VARS[i] || ''])) });
              }}>
                <option value="">Choose…</option>
                {templates.filter((t) => t.source === 'meta' && t.status === 'APPROVED').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            {template?.variables.map((v) => (
              <div key={v} className="flex items-center gap-2">
                <span className="w-14 text-xs text-gray-500">{`{{${v}}}`}</span>
                <select className={input} value={s.variable_mapping[v] || ''} onChange={(e) => setS({ ...s, variable_mapping: { ...s.variable_mapping, [v]: e.target.value } })}>
                  <option value="">—</option>
                  {VARS.map((x) => <option key={x} value={x}>{x.replace('bill_', '').replace('invoice', 'invoice no').replace('due', 'due date')}</option>)}
                </select>
              </div>
            ))}
          </div>
        ) : (
          <label className="block text-xs text-gray-500">Message
            <textarea rows={5} className={`${input} mt-1`} value={s.message} onChange={(e) => setS({ ...s, message: e.target.value })} />
            <span className={help}>You can use {'{{bill_name}} {{bill_amount}} {{bill_invoice}} {{bill_due}} {{bill_link}}'}.</span>
          </label>
        )}

        <label className="block text-xs text-gray-500">Days to remind, counted from the due date
          <input className={`${input} mt-1`} value={daysText} onChange={(e) => setDaysText(e.target.value)} />
          <span className={help}>-3 = three days before, 0 = on the due date, 7 = a week late. Reminders go out at 10 am, never at night, and stop as soon as the bill is paid.</span>
        </label>

        {isOn('voice') && (
          <div className="space-y-2 border-t pt-3 dark:border-gray-700">
            <label className="flex items-center gap-2 text-sm font-medium dark:text-gray-200">
              <input type="checkbox" checked={s.call.enabled} onChange={(e) => setS({ ...s, call: { ...s.call, enabled: e.target.checked } })} /> AI call when a bill is long overdue
            </label>
            {s.call.enabled && (
              <div className="grid gap-2 sm:grid-cols-3">
                <select className={input} value={s.call.agent_id || ''} onChange={(e) => setS({ ...s, call: { ...s.call, agent_id: e.target.value || null } })}>
                  <option value="">AI agent…</option>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <select className={input} value={s.call.number_id || ''} onChange={(e) => setS({ ...s, call: { ...s.call, number_id: e.target.value || null } })}>
                  <option value="">Calling number…</option>
                  {numbers.map((n) => <option key={n.id} value={n.id}>{n.label || n.phone_e164}</option>)}
                </select>
                <label className="flex items-center gap-2 text-sm dark:text-gray-200">
                  <input type="number" min={1} max={180} className={`${input} w-20`} value={s.call.after_days_overdue}
                    onChange={(e) => setS({ ...s, call: { ...s.call, after_days_overdue: Math.max(1, Number(e.target.value) || 1) } })} /> days late
                </label>
                <p className={`${help} sm:col-span-3`}>One call per bill, 9 am to 8 pm. Give the agent a polite payment-reminder script.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
