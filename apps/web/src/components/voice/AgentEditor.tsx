import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Play, Plus, Square, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { useToastStore } from '../../stores/toast.store';
import {
  DEFAULT_VOICES, LANGUAGES, VOICES, apiError, createVoiceAgent, previewVoice, updateVoiceAgent, voiceFor,
  type AgentInput, type AgentWhatsAppMessage, type ExtractionField, type VoiceAgent,
} from '../../api/voice';
import { listWaAccounts, listWaTemplates, type WaAccount, type WaTemplate } from '../../api/whatsapp';
import { inputCls, labelCls, primaryBtn, secondaryBtn } from './VoiceTabs';
import MediaUrlInput from '../media/MediaUrlInput';

const BLANK: AgentInput = {
  name: '',
  agent_name: 'Simran',
  goal: '',
  greeting: 'Namaste {{first_name|ji}}, main {{agent_name}} bol rahi hoon {{business_name}} se. Kya aapke paas do minute hain?',
  instructions: '',
  knowledge: '',
  default_language: 'hi-IN',
  languages: ['hi-IN', 'en-IN'],
  voices: { 'hi-IN': DEFAULT_VOICES['hi-IN'], 'en-IN': DEFAULT_VOICES['en-IN'] },
  pace: 1,
  max_duration_s: 300,
  transfer_number: null,
  extraction_fields: [],
  whatsapp_account_id: null,
  whatsapp_messages: [],
  is_active: true,
};

const BLANK_WA: AgentWhatsAppMessage = { key: '', label: '', when: '', body: '', template_id: null, media_url: null };

/** Short machine name from a label, unique within the list (the agent picks messages by this name). */
function keyFor(label: string, taken: Set<string>): string {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'm_$1').slice(0, 36) || 'message';
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  taken.add(key);
  return key;
}

const TEMPLATES: Array<{ label: string; values: Partial<AgentInput> }> = [
  {
    label: 'Lead qualification',
    values: {
      goal: 'Call people who enquired, understand what they need, and book a visit or demo with interested ones.',
      instructions: 'Ask what they are looking for, their budget and timeline. If interested, offer a visit or demo and agree on a day and time. If not interested, thank them politely.',
      extraction_fields: [
        { key: 'requirement', label: 'What they need' },
        { key: 'budget', label: 'Budget' },
        { key: 'timeline', label: 'When they want to buy' },
        { key: 'appointment', label: 'Agreed visit or demo time' },
      ],
    },
  },
  {
    label: 'Payment / appointment reminder',
    values: {
      goal: 'Remind the customer about their upcoming appointment or due payment and confirm they will make it.',
      instructions: 'Mention the appointment or payment details from the caller details. Confirm whether they will attend or pay on time. If they want to reschedule, ask for a convenient time and record a callback.',
      extraction_fields: [{ key: 'confirmed', label: 'Confirmed (yes/no)' }, { key: 'new_time', label: 'New preferred time' }],
    },
  },
  {
    label: 'Feedback survey',
    values: {
      goal: 'Ask the customer how their recent experience was and collect a rating from 1 to 5.',
      instructions: 'Keep it short: one rating question and one open question about what to improve. Thank them warmly.',
      extraction_fields: [{ key: 'rating', label: 'Rating 1-5' }, { key: 'feedback', label: 'What to improve' }],
    },
  },
];

export default function AgentEditor({ open, agent, onClose, onSaved }: {
  open: boolean; agent: VoiceAgent | null; onClose: () => void; onSaved: (a: VoiceAgent) => void;
}) {
  const addToast = useToastStore((s) => s.addToast);
  const [form, setForm] = useState<AgentInput>(BLANK);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** null = WhatsApp isn't available (plan or error) */
  const [waAccounts, setWaAccounts] = useState<WaAccount[] | null>([]);
  const [waTemplates, setWaTemplates] = useState<WaTemplate[]>([]);

  useEffect(() => {
    if (!open) return;
    listWaAccounts().then(setWaAccounts).catch(() => setWaAccounts(null));
  }, [open]);

  const waAccount = waAccounts?.find((a) => a.id === form.whatsapp_account_id) || null;
  const isMeta = waAccount?.provider === 'meta_cloud';
  const waAccountId = waAccount?.id;

  useEffect(() => {
    if (!open || !isMeta || !waAccountId) { setWaTemplates([]); return; }
    listWaTemplates(waAccountId).then(setWaTemplates).catch(() => setWaTemplates([]));
  }, [open, isMeta, waAccountId]);

  // Meta templates the agent can send as-is: approved, and nothing to fill in
  const usableTemplates = waTemplates.filter((t) => t.source === 'meta' && t.status === 'APPROVED' && !t.variables?.length);

  useEffect(() => {
    if (!open) return;
    if (agent) {
      const { id: _id, calls: _calls, created_at: _c, ...rest } = agent;
      setForm({ ...BLANK, ...rest });
    } else {
      setForm(BLANK);
    }
  }, [open, agent]);

  useEffect(() => () => { audioRef.current?.pause(); }, []);

  const set = <K extends keyof AgentInput>(key: K, value: AgentInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const toggleLanguage = (code: string) => {
    setForm((f) => {
      const languages = f.languages.includes(code) ? f.languages.filter((l) => l !== code) : [...f.languages, code];
      if (!languages.length) return f;
      const voices = { ...f.voices };
      if (!voices[code]) voices[code] = DEFAULT_VOICES[code] || voiceFor(f.voices, f.default_language);
      return { ...f, languages, voices, default_language: languages.includes(f.default_language) ? f.default_language : languages[0] };
    });
  };

  const play = async (lang: string) => {
    if (playing === lang) { audioRef.current?.pause(); setPlaying(null); return; }
    setPlaying(lang);
    try {
      const blob = await previewVoice({ language: lang, speaker: voiceFor(form.voices, lang), pace: form.pace });
      audioRef.current?.pause();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      audio.onended = () => setPlaying(null);
      await audio.play();
    } catch (err) {
      setPlaying(null);
      addToast(apiError(err, 'Could not play the voice sample'), 'error');
    }
  };

  const setWa = (i: number, patch: Partial<AgentWhatsAppMessage>) =>
    set('whatsapp_messages', form.whatsapp_messages.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));

  const whatsappBody = (): Pick<AgentInput, 'whatsapp_account_id' | 'whatsapp_messages'> => {
    if (!form.whatsapp_account_id) return { whatsapp_account_id: null, whatsapp_messages: [] };
    const taken = new Set<string>();
    const messages = form.whatsapp_messages
      .filter((m) => m.label.trim())
      .map((m) => ({
        ...m,
        key: keyFor(m.label, taken),
        // Meta numbers send the chosen template; QR numbers send text and/or a file link
        body: isMeta ? null : m.body?.trim() || null,
        template_id: isMeta ? m.template_id : null,
        media_url: isMeta ? null : m.media_url?.trim() || null,
      }));
    return { whatsapp_account_id: form.whatsapp_account_id, whatsapp_messages: messages };
  };

  const setField = (i: number, patch: Partial<ExtractionField>) =>
    set('extraction_fields', form.extraction_fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        ...form,
        transfer_number: form.transfer_number?.trim() || null,
        extraction_fields: form.extraction_fields
          .filter((f) => f.label.trim())
          .map((f) => ({ ...f, key: f.key || f.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'field' })),
        ...whatsappBody(),
      };
      const saved = agent ? await updateVoiceAgent(agent.id, body) : await createVoiceAgent(body);
      addToast(agent ? 'Agent saved' : 'Agent created', 'success');
      onSaved(saved);
    } catch (err) {
      addToast(apiError(err, 'Could not save the agent'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={open} onClose={onClose} title={agent ? `Edit ${agent.name}` : 'New AI calling agent'} size="xl"
      footer={<div className="flex justify-end gap-2">
        <button onClick={onClose} className={secondaryBtn}>Cancel</button>
        <button onClick={save} disabled={saving || !form.name.trim()} className={primaryBtn}>{saving ? 'Saving…' : 'Save agent'}</button>
      </div>}>
      <div className="space-y-6">
        {!agent && (
          <div className="flex flex-wrap gap-2">
            <span className="text-xs text-gray-500 self-center">Start from:</span>
            {TEMPLATES.map((t) => (
              <button key={t.label} onClick={() => setForm((f) => ({ ...f, ...t.values }))}
                className="px-3 py-1 text-xs rounded-full border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-900/30">
                {t.label}
              </button>
            ))}
          </div>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Agent name (internal)</label>
            <input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Diwali offer caller" />
          </div>
          <div>
            <label className={labelCls}>Name the agent introduces itself with</label>
            <input className={inputCls} value={form.agent_name} onChange={(e) => set('agent_name', e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Goal of the call</label>
            <textarea className={inputCls} rows={2} value={form.goal} onChange={(e) => set('goal', e.target.value)}
              placeholder="e.g. Tell customers about the Diwali offer and book a store visit for interested ones." />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Opening line</label>
            <textarea className={inputCls} rows={2} value={form.greeting} onChange={(e) => set('greeting', e.target.value)} />
            <p className="text-xs text-gray-500 mt-1">
              Spoken as soon as the call is answered. Placeholders: {'{{first_name|fallback}}'}, {'{{company_name}}'}, {'{{agent_name}}'}, {'{{business_name}}'}. Leave empty to let the AI open the call.
            </p>
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">Languages and voice</h3>
          <div className="flex flex-wrap gap-2 mb-3">
            {Object.entries(LANGUAGES).map(([code, name]) => (
              <label key={code} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${form.languages.includes(code) ? 'border-violet-500 bg-violet-50 dark:bg-violet-900/30 text-violet-800 dark:text-violet-200' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
                <input type="checkbox" className="accent-violet-600" checked={form.languages.includes(code)} onChange={() => toggleLanguage(code)} />
                {name}
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-500 mb-3">The agent detects the caller's language and switches between the ones you tick. Hinglish works with Hindi on.</p>
          <div className="space-y-2">
            {form.languages.map((code) => (
              <div key={code} className="flex flex-wrap items-center gap-3">
                <span className="w-36 text-sm text-gray-700 dark:text-gray-300">{LANGUAGES[code]}</span>
                <select className={`${inputCls} max-w-[320px]`} value={voiceFor(form.voices, code)}
                  onChange={(e) => set('voices', { ...form.voices, [code]: e.target.value })}>
                  <optgroup label="Flash voices (₹2 per 1,000 characters)">
                    {VOICES.filter((v) => v.tier === 'flash' && v.languages.includes(code)).map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </optgroup>
                  <optgroup label="Classic voices (₹3 per 1,000 characters)">
                    {VOICES.filter((v) => v.tier === 'classic').map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </optgroup>
                </select>
                <button onClick={() => play(code)} className={secondaryBtn} title="Hear a sample">
                  {playing === code ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />} Sample
                </button>
                <label className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                  <input type="radio" name="default_language" className="accent-violet-600" checked={form.default_language === code} onChange={() => set('default_language', code)} />
                  Start in this language
                </label>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <label className="text-sm text-gray-700 dark:text-gray-300">Speaking speed</label>
            <input type="range" min={0.7} max={1.4} step={0.05} value={form.pace} onChange={(e) => set('pace', Number(e.target.value))} className="accent-violet-600" />
            <span className="text-sm text-gray-500">{form.pace.toFixed(2)}×</span>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <label className={labelCls}>Script and rules</label>
            <textarea className={inputCls} rows={5} value={form.instructions} onChange={(e) => set('instructions', e.target.value)}
              placeholder="How the conversation should go, what to ask, how to handle common objections, what never to say." />
          </div>
          <div>
            <label className={labelCls}>Knowledge the agent can use</label>
            <textarea className={inputCls} rows={6} value={form.knowledge} onChange={(e) => set('knowledge', e.target.value)}
              placeholder="Prices, offers, timings, addresses, FAQs. The agent only states facts from here or your brand profile." />
            <p className="text-xs text-gray-500 mt-1">{form.knowledge.length.toLocaleString()} / 30,000 characters</p>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Information to collect</h3>
            <button onClick={() => set('extraction_fields', [...form.extraction_fields, { key: '', label: '' }])} className="text-sm text-violet-600 hover:underline flex items-center gap-1">
              <Plus className="h-4 w-4" /> Add field
            </button>
          </div>
          <p className="text-xs text-gray-500 mb-2">After each call these are filled in from the conversation and shown on the call and the lead.</p>
          <div className="space-y-2">
            {form.extraction_fields.map((f, i) => (
              <div key={i} className="flex gap-2">
                <input className={inputCls} value={f.label} placeholder="e.g. Budget" onChange={(e) => setField(i, { label: e.target.value })} />
                <input className={inputCls} value={f.description || ''} placeholder="Hint (optional)" onChange={(e) => setField(i, { description: e.target.value })} />
                <button onClick={() => set('extraction_fields', form.extraction_fields.filter((_, idx) => idx !== i))} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-1 flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp during the call
          </h3>
          <p className="text-xs text-gray-500 mb-3">
            Prepare messages like a brochure, price list, location or payment link. The agent offers them when they help and sends one only after the caller agrees.
          </p>
          {waAccounts === null ? (
            <p className="text-sm text-gray-500">WhatsApp is not available on your plan.</p>
          ) : waAccounts.length === 0 ? (
            <p className="text-sm text-gray-500">
              Connect a WhatsApp number first. <Link to="/whatsapp/accounts" className="text-violet-600 hover:underline">Go to WhatsApp numbers</Link>
            </p>
          ) : (
            <div className="space-y-3">
              <div className="max-w-sm">
                <label className={labelCls}>Send from</label>
                <select className={inputCls} value={form.whatsapp_account_id || ''}
                  onChange={(e) => set('whatsapp_account_id', e.target.value || null)}>
                  <option value="">Don't send WhatsApp messages</option>
                  {waAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}{a.phone_e164 ? ` · ${a.phone_e164}` : ''}{a.status !== 'connected' ? ` (${a.status.replace('_', ' ')})` : ''}</option>
                  ))}
                </select>
                {waAccount && waAccount.status !== 'connected' && (
                  <p className="text-xs text-amber-600 mt-1">This number is not connected, so messages will fail until it is.</p>
                )}
              </div>
              {waAccount && <>
                {isMeta && (
                  <p className="text-xs text-gray-500">
                    Meta numbers can only send approved templates here, because the caller hasn't messaged you in the last 24 hours. Templates with {'{{1}}'} placeholders can't be used.
                    {usableTemplates.length === 0 && <> You have none yet. <Link to="/whatsapp/templates" className="text-violet-600 hover:underline">Create a template</Link></>}
                  </p>
                )}
                {form.whatsapp_messages.map((m, i) => (
                  <div key={i} className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 space-y-2">
                    <div className="flex gap-2">
                      <input className={inputCls} value={m.label} placeholder="Name, e.g. Brochure" onChange={(e) => setWa(i, { label: e.target.value })} />
                      <input className={inputCls} value={m.when} placeholder="When to offer, e.g. caller asks for prices" onChange={(e) => setWa(i, { when: e.target.value })} />
                      <button onClick={() => set('whatsapp_messages', form.whatsapp_messages.filter((_, idx) => idx !== i))} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg" title="Remove">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {isMeta ? (
                      <select className={inputCls} value={m.template_id || ''} onChange={(e) => setWa(i, { template_id: e.target.value || null })}>
                        <option value="">Pick an approved template…</option>
                        {usableTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
                      </select>
                    ) : <>
                      <textarea className={inputCls} rows={2} value={m.body || ''} onChange={(e) => setWa(i, { body: e.target.value })}
                        placeholder="Hi {{first_name|there}}, here is our brochure as promised on the call." />
                      <MediaUrlInput value={m.media_url || ''} onChange={(url) => setWa(i, { media_url: url })}
                        kinds={['image', 'document']} placeholder="Attachment (optional): PDF or image" compact />
                    </>}
                  </div>
                ))}
                {form.whatsapp_messages.length < 10 && (
                  <button onClick={() => set('whatsapp_messages', [...form.whatsapp_messages, { ...BLANK_WA }])} className="text-sm text-violet-600 hover:underline flex items-center gap-1">
                    <Plus className="h-4 w-4" /> Add WhatsApp message
                  </button>
                )}
              </>}
            </div>
          )}
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>Transfer to a person (optional)</label>
            <input className={inputCls} value={form.transfer_number || ''} onChange={(e) => set('transfer_number', e.target.value)} placeholder="Team mobile number" inputMode="tel" />
          </div>
          <div>
            <label className={labelCls}>Longest call</label>
            <select className={inputCls} value={form.max_duration_s} onChange={(e) => set('max_duration_s', Number(e.target.value))}>
              {[120, 180, 300, 600, 900].map((s) => <option key={s} value={s}>{s / 60} minutes</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 mt-2">
              <input type="checkbox" className="accent-violet-600" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} />
              Agent is on
            </label>
          </div>
        </section>
      </div>
    </Modal>
  );
}
