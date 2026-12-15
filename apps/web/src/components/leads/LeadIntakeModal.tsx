// Lead sources and instant reply: connect IndiaMART, and decide what happens the moment a new lead
// arrives (share it out, first WhatsApp reply with the brochure, an AI call, the questions the AI answers).
import { useEffect, useMemo, useState } from 'react';
import { Copy, Loader2, Pause, Play, Trash2, Store, AlertTriangle, CheckCircle2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { useAuthStore } from '../../stores/auth.store';
import { useToastStore } from '../../stores/toast.store';
import { useModules } from '../../config/modules';
import { aiErrorMessage } from '../../api/ai';
import {
  connectIndiamart, deleteLeadSource, getIntakeReport, getLeadIntake, pauseLeadSource, saveLeadIntake,
  type IntakeReportRow, type LeadIntake, type LeadSourceRow, type TeamMember,
} from '../../api/leads';
import { listWaAccounts, listWaTemplates, type WaAccount, type WaTemplate } from '../../api/whatsapp';
import { listVoiceAgents, listVoiceNumbers, type VoiceNumber } from '../../api/voice';
import { SOURCES, when } from './leadUi';

const input = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 dark:text-gray-200';
const card = 'rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3';
const h = 'text-sm font-semibold text-gray-900 dark:text-white';
const help = 'text-xs text-gray-500 dark:text-gray-400';

function fmtSeconds(s: number | null) {
  if (s == null) return '—';
  if (s < 90) return `${s} sec`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  return `${Math.round(s / 3600)} h`;
}

export default function LeadIntakeModal({ isOpen, onClose, team }: { isOpen: boolean; onClose: () => void; team: TeamMember[] }) {
  const addToast = useToastStore((s) => s.addToast);
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const { isOn } = useModules();
  const [settings, setSettings] = useState<LeadIntake | null>(null);
  const [sources, setSources] = useState<LeadSourceRow[]>([]);
  const [pharma, setPharma] = useState<string[]>([]);
  const [pharmaSeq, setPharmaSeq] = useState<{ day: number; message: string }[]>([]);
  const [report, setReport] = useState<IntakeReportRow[]>([]);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [numbers, setNumbers] = useState<VoiceNumber[]>([]);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSettings(null);
    getLeadIntake().then((r) => { setSettings(r.settings); setSources(r.sources); setPharma(r.presets.pharma); setPharmaSeq(r.presets.pharma_sequence || []); })
      .catch((err) => addToast(aiErrorMessage(err, 'Could not load lead sources'), 'error'));
    getIntakeReport().then(setReport).catch(() => setReport([]));
    if (isOn('whatsapp')) listWaAccounts().then(setAccounts).catch(() => undefined);
    if (isOn('voice')) {
      listVoiceAgents().then((a) => setAgents(a.map((x: any) => ({ id: x.id, name: x.name })))).catch(() => undefined);
      listVoiceNumbers().then(setNumbers).catch(() => undefined);
    }
  }, [isOpen, addToast, isOn]);

  const accountId = settings?.whatsapp.account_id;
  useEffect(() => {
    if (!accountId) { setTemplates([]); return; }
    listWaTemplates(accountId).then(setTemplates).catch(() => setTemplates([]));
  }, [accountId]);

  const account = accounts.find((a) => a.id === accountId);
  const usable = useMemo(() => templates.filter((t) => account?.provider !== 'meta_cloud' || (t.source === 'meta' && t.status === 'APPROVED')), [templates, account]);
  const template = templates.find((t) => t.id === settings?.whatsapp.template_id);

  if (!isOpen) return null;
  const set = (patch: Partial<LeadIntake>) => settings && setSettings({ ...settings, ...patch });
  const setWa = (patch: Partial<LeadIntake['whatsapp']>) => settings && setSettings({ ...settings, whatsapp: { ...settings.whatsapp, ...patch } });
  const setSteps = (steps: LeadIntake['sequence']['steps']) => settings && setSettings({ ...settings, sequence: { ...settings.sequence, steps } });
  const meta = account?.provider === 'meta_cloud';
  const setCall = (patch: Partial<LeadIntake['call']>) => settings && setSettings({ ...settings, call: { ...settings.call, ...patch } });

  const run = async (name: string, fn: () => Promise<void>, ok?: string) => {
    setBusy(name);
    try { await fn(); if (ok) addToast(ok, 'success'); } catch (err) { addToast(aiErrorMessage(err, 'Something went wrong'), 'error'); } finally { setBusy(''); }
  };
  const reloadSources = async () => setSources((await getLeadIntake()).sources);

  const indiamart = sources.find((s) => s.kind === 'indiamart');

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" title="Lead sources and instant reply" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border dark:border-gray-600 rounded-lg text-sm dark:text-gray-300">{isAdmin ? 'Cancel' : 'Close'}</button>
        {isAdmin && (
          <button disabled={!settings || !!busy} onClick={() => run('save', async () => { setSettings(await saveLeadIntake(settings!)); onClose(); }, 'Saved')}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm disabled:opacity-50">
            {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}Save
          </button>
        )}
      </div>
    }>
      {!settings ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Bring in enquiries from IndiaMART and reply to every one within a minute. The buyer who hears from you first usually buys from you.
            {!isAdmin && ' Only admins can change these settings.'}
          </p>

          {/* IndiaMART */}
          <div className={card}>
            <p className={`${h} flex items-center gap-2`}><Store className="h-4 w-4 text-red-700" /> IndiaMART</p>
            {indiamart ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {indiamart.status === 'active' && <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 className="h-4 w-4" /> Connected</span>}
                  {indiamart.status === 'paused' && <span className="text-gray-500">Paused</span>}
                  {indiamart.status === 'error' && <span className="inline-flex items-center gap-1 text-red-600"><AlertTriangle className="h-4 w-4" /> Not working</span>}
                  <span className={help}>
                    {indiamart.leads_imported} leads imported{indiamart.last_synced_at ? ` · checked ${when(indiamart.last_synced_at)}` : ''}
                  </span>
                </div>
                {indiamart.last_error && <p className="text-xs text-red-600">IndiaMART said: {indiamart.last_error}</p>}
                <p className={help}>We check IndiaMART for new enquiries every 5 minutes. For leads within seconds, also paste this link in IndiaMART's Lead Manager under "Push API":</p>
                <div className="flex gap-2">
                  <input readOnly value={indiamart.push_url} className={`${input} font-mono text-xs`} />
                  <button onClick={() => { navigator.clipboard.writeText(indiamart.push_url); addToast('Link copied', 'success'); }} className="rounded-lg border px-3 dark:border-gray-600"><Copy className="h-4 w-4" /></button>
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <button disabled={!!busy} onClick={() => run('pause', async () => { await pauseLeadSource(indiamart.id, indiamart.status !== 'paused'); await reloadSources(); })}
                      className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs dark:border-gray-600 dark:text-gray-200">
                      {indiamart.status === 'paused' ? <><Play className="h-3.5 w-3.5" /> Resume</> : <><Pause className="h-3.5 w-3.5" /> Pause</>}
                    </button>
                    <button disabled={!!busy} onClick={() => { if (confirm('Disconnect IndiaMART? Leads already imported stay.')) run('del', async () => { await deleteLeadSource(indiamart.id); await reloadSources(); }); }}
                      className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs text-red-600 dark:border-gray-600">
                      <Trash2 className="h-3.5 w-3.5" /> Disconnect
                    </button>
                  </div>
                )}
              </>
            ) : null}
            {isAdmin && (
              <div>
                <p className={help}>
                  {indiamart ? 'Replace the CRM key:' : 'Paste your IndiaMART CRM key.'} Find it in the IndiaMART seller panel: Lead Manager → Settings (three dots) → Import/Export Leads → CRM Integration → Generate key.
                </p>
                <div className="mt-2 flex gap-2">
                  <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="IndiaMART CRM key" className={input} />
                  <button disabled={!key.trim() || !!busy} onClick={() => run('connect', async () => { await connectIndiamart(key); setKey(''); await reloadSources(); }, 'IndiaMART connected')}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm text-white disabled:opacity-50">
                    {busy === 'connect' && <Loader2 className="h-4 w-4 animate-spin" />}Connect
                  </button>
                </div>
              </div>
            )}
            <p className={help}>TradeIndia, JustDial and website forms can send leads to the webhook link under "Connect sources".</p>
          </div>

          {/* What happens next */}
          <div className={card}>
            <p className={h}>When a new lead comes in</p>
            <p className={help}>For leads from IndiaMART and the lead webhook.</p>
            <label className="flex items-center gap-2 text-sm dark:text-gray-200">
              <input type="checkbox" checked={settings.notify} disabled={!isAdmin} onChange={(e) => set({ notify: e.target.checked })} /> Notify the team straight away
            </label>
            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Share leads in turn between</p>
              <div className="flex flex-wrap gap-1.5">
                {team.map((m) => {
                  const on = settings.assign_user_ids.includes(m.id);
                  return (
                    <button key={m.id} type="button" disabled={!isAdmin}
                      onClick={() => set({ assign_user_ids: on ? settings.assign_user_ids.filter((x) => x !== m.id) : [...settings.assign_user_ids, m.id] })}
                      className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300'}`}>
                      {m.name || m.email}
                    </button>
                  );
                })}
              </div>
              <p className={`${help} mt-1`}>Nobody chosen = leads stay unassigned.</p>
            </div>

            {isOn('whatsapp') && (
              <div className="space-y-2 border-t pt-3 dark:border-gray-700">
                <label className="flex items-center gap-2 text-sm font-medium dark:text-gray-200">
                  <input type="checkbox" checked={settings.whatsapp.enabled} disabled={!isAdmin} onChange={(e) => setWa({ enabled: e.target.checked })} /> Send a WhatsApp reply within a minute
                </label>
                {settings.whatsapp.enabled && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select value={settings.whatsapp.account_id || ''} disabled={!isAdmin} onChange={(e) => setWa({ account_id: e.target.value || null, template_id: null, variable_mapping: {} })} className={input}>
                      <option value="">WhatsApp number…</option>
                      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.phone_e164})</option>)}
                    </select>
                    <select value={settings.whatsapp.template_id || ''} disabled={!isAdmin || !accountId}
                      onChange={(e) => {
                        const t = templates.find((x) => x.id === e.target.value);
                        setWa({ template_id: e.target.value || null, variable_mapping: Object.fromEntries((t?.variables || []).map((v, i) => [v, i === 0 ? 'first_name' : ''])) });
                      }} className={input}>
                      <option value="">Approved template…</option>
                      {usable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    {template && template.variables.length > 0 && (
                      <div className="sm:col-span-2 space-y-1.5">
                        {template.variables.map((v) => (
                          <div key={v} className="flex items-center gap-2">
                            <span className="w-14 text-xs text-gray-500">{`{{${v}}}`}</span>
                            <input value={settings.whatsapp.variable_mapping[v] || ''} disabled={!isAdmin} placeholder="first_name, or =fixed text"
                              onChange={(e) => setWa({ variable_mapping: { ...settings.whatsapp.variable_mapping, [v]: e.target.value } })} className={input} />
                          </div>
                        ))}
                      </div>
                    )}
                    <input value={settings.whatsapp.media_url || ''} disabled={!isAdmin} placeholder="Brochure or product list link (PDF), optional"
                      onChange={(e) => setWa({ media_url: e.target.value.trim() || null })} className={`${input} sm:col-span-2`} />
                    <p className={`${help} sm:col-span-2`}>
                      The buyer hasn't messaged you yet, so WhatsApp only allows an approved template. For a brochure, the template needs a document header. Meta charges its usual fee per message.
                    </p>
                  </div>
                )}
              </div>
            )}

            {isOn('voice') && (
              <div className="space-y-2 border-t pt-3 dark:border-gray-700">
                <label className="flex items-center gap-2 text-sm font-medium dark:text-gray-200">
                  <input type="checkbox" checked={settings.call.enabled} disabled={!isAdmin} onChange={(e) => setCall({ enabled: e.target.checked })} /> Have the AI call them
                </label>
                {settings.call.enabled && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <select value={settings.call.agent_id || ''} disabled={!isAdmin} onChange={(e) => setCall({ agent_id: e.target.value || null })} className={input}>
                      <option value="">AI agent…</option>
                      {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    <select value={settings.call.number_id || ''} disabled={!isAdmin} onChange={(e) => setCall({ number_id: e.target.value || null })} className={input}>
                      <option value="">Calling number…</option>
                      {numbers.map((n) => <option key={n.id} value={n.id}>{n.label || n.phone_e164}</option>)}
                    </select>
                    <label className="flex items-center gap-2 text-sm dark:text-gray-200">
                      after <input type="number" min={0} max={1440} value={settings.call.delay_minutes} disabled={!isAdmin}
                        onChange={(e) => setCall({ delay_minutes: Math.max(0, Math.min(1440, Number(e.target.value) || 0)) })} className={`${input} w-20`} /> min
                    </label>
                    <p className={`${help} sm:col-span-3`}>
                      Calls go out only 9 am to 8 pm; leads that arrive at night are called at 9 the next morning. Each call uses calling minutes.
                      Set the agent to ask your questions, and its "fields to collect" are saved on the lead.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Follow-ups */}
          {isOn('whatsapp') && (
            <div className={card}>
              <div className="flex items-center justify-between gap-2">
                <label className={`${h} flex items-center gap-2`}>
                  <input type="checkbox" checked={settings.sequence.enabled} disabled={!isAdmin}
                    onChange={(e) => setSettings({ ...settings, sequence: { ...settings.sequence, enabled: e.target.checked } })} /> Follow-up messages
                </label>
                {isAdmin && pharmaSeq.length > 0 && (
                  <button type="button" className="text-xs font-medium text-primary-600 hover:underline"
                    onClick={() => setSettings({ ...settings, sequence: { enabled: true, steps: pharmaSeq.map((p) => ({ ...p, template_id: null, variable_mapping: {} })) } })}>
                    Use pharma follow-ups
                  </button>
                )}
              </div>
              <p className={help}>
                Sent from the WhatsApp number above on the chosen days after the lead arrives (9 am – 8 pm). They stop as soon as the lead replies, or when someone moves the lead to Interested, Won or Lost.
                {meta ? ' This is a Meta number, so each message needs an approved template.' : ' You can use {{first_name}} and {{lead_product}}.'}
              </p>
              {settings.sequence.steps.map((step, i) => (
                <div key={i} className="space-y-2 rounded-lg bg-gray-50 p-3 dark:bg-gray-900">
                  <div className="flex items-center gap-2 text-sm dark:text-gray-200">
                    Day <input type="number" min={1} max={90} value={step.day} disabled={!isAdmin}
                      onChange={(e) => setSteps(settings.sequence.steps.map((s, j) => j === i ? { ...s, day: Math.max(1, Math.min(90, Number(e.target.value) || 1)) } : s))}
                      className={`${input} w-20`} />
                    {isAdmin && (
                      <button type="button" className="ml-auto text-gray-400 hover:text-red-600" onClick={() => setSteps(settings.sequence.steps.filter((_, j) => j !== i))}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {meta ? (
                    <select value={step.template_id || ''} disabled={!isAdmin}
                      onChange={(e) => {
                        const t = templates.find((x) => x.id === e.target.value);
                        setSteps(settings.sequence.steps.map((s, j) => j === i ? { ...s, template_id: e.target.value || null, variable_mapping: Object.fromEntries((t?.variables || []).map((v, k) => [v, k === 0 ? 'first_name' : 'lead_product'])) } : s));
                      }} className={input}>
                      <option value="">Approved template…</option>
                      {usable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  ) : (
                    <textarea rows={3} value={step.message} disabled={!isAdmin}
                      onChange={(e) => setSteps(settings.sequence.steps.map((s, j) => j === i ? { ...s, message: e.target.value } : s))} className={input} />
                  )}
                </div>
              ))}
              {isAdmin && settings.sequence.steps.length < 8 && (
                <button type="button" className="text-sm font-medium text-primary-600 hover:underline"
                  onClick={() => setSteps([...settings.sequence.steps, { day: (settings.sequence.steps[settings.sequence.steps.length - 1]?.day ?? 0) + 2, message: '', template_id: null, variable_mapping: {} }])}>
                  + Add a message
                </button>
              )}
            </div>
          )}

          {/* Questions */}
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <p className={h}>What Rabbit AI should find out</p>
              {isAdmin && pharma.length > 0 && (
                <button type="button" onClick={() => set({ questions: pharma })} className="text-xs font-medium text-primary-600 hover:underline">Use pharma questions</button>
              )}
            </div>
            <p className={help}>One question per line (up to 8). The AI answers them from the enquiry, chats and calls, shows the answers on the lead, and asks the missing ones in its suggested reply.</p>
            <textarea rows={4} disabled={!isAdmin} value={settings.questions.join('\n')}
              onChange={(e) => set({ questions: e.target.value.split('\n').map((x) => x.replace(/^\s+/, '')).slice(0, 8) })}
              onBlur={() => set({ questions: settings.questions.map((x) => x.trim()).filter((x) => x.length >= 2) })}
              placeholder={'e.g. Which district and state?\nHow much do they plan to invest?'} className={input} />
            <label className="flex items-start gap-2 text-sm dark:text-gray-200">
              <input type="checkbox" className="mt-0.5" checked={settings.auto_junk} disabled={!isAdmin} onChange={(e) => set({ auto_junk: e.target.checked })} />
              <span>Move obvious junk to Lost<span className={`block ${help}`}>Job seekers, students, spam and wrong products. Only new, untouched leads; you can move them back.</span></span>
            </label>
          </div>

          {/* Report */}
          {report.length > 0 && (
            <div className={card}>
              <p className={h}>Last 30 days</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead><tr className="text-left text-gray-500"><th className="py-1 pr-3">Source</th><th className="pr-3">Leads</th><th className="pr-3">Hot</th><th className="pr-3">Won</th><th className="pr-3">Junk</th><th>First reply (typical)</th></tr></thead>
                  <tbody className="dark:text-gray-200">
                    {report.map((r) => (
                      <tr key={r.source} className="border-t dark:border-gray-700">
                        <td className="py-1 pr-3">{SOURCES[r.source]?.label || r.source}</td>
                        <td className="pr-3">{r.leads}</td><td className="pr-3">{r.hot}</td><td className="pr-3">{r.won}</td><td className="pr-3">{r.junk}</td>
                        <td>{r.replied ? fmtSeconds(r.median_reply_seconds) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
