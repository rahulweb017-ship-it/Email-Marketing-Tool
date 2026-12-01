// Pure helpers for AI voice calling: calling windows, retries, billing, status mapping and text chunking.
// No I/O, so everything here is unit tested.

export const VOICE_LANGUAGES = {
  'hi-IN': 'Hindi',
  'en-IN': 'English (India)',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
  'kn-IN': 'Kannada',
} as const;
export type VoiceLanguage = keyof typeof VOICE_LANGUAGES;
export const VOICE_LANGUAGE_CODES = Object.keys(VOICE_LANGUAGES) as VoiceLanguage[];

export function isVoiceLanguage(code: unknown): code is VoiceLanguage {
  return typeof code === 'string' && code in VOICE_LANGUAGES;
}

export const CALL_STATUSES = ['queued', 'dialing', 'ringing', 'in_progress', 'completed', 'no_answer', 'busy', 'failed', 'canceled'] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];
export const LIVE_STATUSES: CallStatus[] = ['dialing', 'ringing', 'in_progress'];
export const TERMINAL_STATUSES: CallStatus[] = ['completed', 'no_answer', 'busy', 'failed', 'canceled'];
/** Outcomes worth another attempt later. */
const RETRYABLE: CallStatus[] = ['no_answer', 'busy'];

export const CALL_OUTCOMES = [
  'interested', 'not_interested', 'callback_requested', 'do_not_call', 'wrong_number',
  'voicemail', 'transferred', 'completed', 'no_conversation',
] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export function isTerminal(status: string): boolean {
  return (TERMINAL_STATUSES as string[]).includes(status);
}

/** Status order, so a late "ringing" webhook never overwrites "in_progress" or a final state. */
const RANK: Record<CallStatus, number> = {
  queued: 0, dialing: 1, ringing: 2, in_progress: 3,
  completed: 4, no_answer: 4, busy: 4, failed: 4, canceled: 4,
};
export function canTransition(from: string, to: CallStatus): boolean {
  if (!(from in RANK)) return true;
  if (isTerminal(from)) return false;
  return RANK[to] > RANK[from as CallStatus];
}

/** Map a provider's call status string onto ours. Returns null for statuses we don't track. */
export function mapProviderStatus(provider: string, raw: string | undefined | null): CallStatus | null {
  const s = String(raw || '').toLowerCase().replace(/_/g, '-');
  const common: Record<string, CallStatus> = {
    queued: 'dialing', initiated: 'dialing', ringing: 'ringing', 'in-progress': 'in_progress', answered: 'in_progress',
    completed: 'completed', busy: 'busy', failed: 'failed', 'no-answer': 'no_answer',
    canceled: 'canceled', cancelled: 'canceled', cancel: 'canceled', timeout: 'no_answer',
  };
  if (provider === 'plivo' && s === 'hangup') return 'completed';
  return common[s] ?? null;
}

/**
 * Sarvam voices come in two families with different names and prices. Flash voices
 * (bulbul:v4-flash, ₹2 per 1,000 characters) are named name_language_style, e.g. "ritu_hi_customer".
 * Classic voices (bulbul:v3, ₹3) are plain names like "priya". The voice decides the model, so agents
 * saved with a classic voice keep working.
 */
export const TTS_FLASH_MODEL = 'bulbul:v4-flash';
export function ttsModelFor(speaker: string, classicModel: string): string {
  return speaker.includes('_') ? TTS_FLASH_MODEL : classicModel;
}

/** Default Flash voice per language: conversational / customer-care styles suit phone calls. */
export const DEFAULT_VOICES: Record<VoiceLanguage, string> = {
  'hi-IN': 'simran_enhi_customer',
  'en-IN': 'simran_en_customer',
  'ta-IN': 'gokul_ta_narration',
  'te-IN': 'kavitha_te_conversation',
  'kn-IN': 'chaitra_kn_conversation',
};

export function voiceFor(voices: Record<string, string>, language: string, defaultLanguage: string): string {
  return voices[language] || (isVoiceLanguage(language) ? DEFAULT_VOICES[language] : '') || voices[defaultLanguage] || DEFAULT_VOICES['hi-IN'];
}

/** "HH:MM" -> minutes after midnight. */
function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

/** Minutes after midnight in India. */
export function istMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now);
  const h = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
  const m = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
  return h * 60 + m;
}

/** TRAI guidance: commercial calls only between 09:00 and 21:00. Campaign windows are clamped to that. */
export const LEGAL_WINDOW = { start: '09:00', end: '21:00' };

export function clampWindow(start: string, end: string): { start: string; end: string } {
  const s = Math.max(minutesOf(start), minutesOf(LEGAL_WINDOW.start));
  const e = Math.min(minutesOf(end), minutesOf(LEGAL_WINDOW.end));
  const fmt = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  return s < e ? { start: fmt(s), end: fmt(e) } : { ...LEGAL_WINDOW };
}

export function withinWindow(now: Date, start: string, end: string): boolean {
  const w = clampWindow(start, end);
  const m = istMinutes(now);
  return m >= minutesOf(w.start) && m < minutesOf(w.end);
}

/** Whether to try again after this attempt, and when. */
export function retryDecision(status: CallStatus, attempt: number, maxAttempts: number, retryDelayMin: number, now: Date):
  { retry: false } | { retry: true; at: Date } {
  if (!RETRYABLE.includes(status) || attempt >= maxAttempts) return { retry: false };
  return { retry: true, at: new Date(now.getTime() + Math.max(1, retryDelayMin) * 60_000) };
}

/** Per started minute, like the carriers bill. Unanswered calls cost nothing. */
export function billedMinutes(durationS: number | null | undefined): number {
  if (!durationS || durationS <= 0) return 0;
  return Math.ceil(durationS / 60);
}

/** How many more calls may start now, given org and campaign caps and what is already live. */
export function dialSlots(orgLimit: number, orgLive: number, campaignLimit: number | null, campaignLive: number): number {
  const org = Math.max(0, orgLimit - orgLive);
  if (campaignLimit == null) return org;
  return Math.min(org, Math.max(0, campaignLimit - campaignLive));
}

/**
 * Split streamed LLM text into speakable chunks. Returns complete sentences and the leftover tail.
 * Handles the Devanagari danda (।) as well as . ! ? and newlines. Very short fragments are held back
 * so the TTS doesn't get "Ok." on its own unless the text has ended.
 */
export function takeSentences(buffer: string, minChars = 12): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let rest = buffer;
  const re = /[.!?।]+["')\]]?(\s+|$)|\n+/g;
  let start = 0;
  let pending = '';
  let match: RegExpExecArray | null;
  while ((match = re.exec(buffer))) {
    if (match.index + match[0].length >= buffer.length && !/\s$/.test(match[0]) && match[0] !== '\n') {
      // Punctuation at the very end might be a decimal point ("Rs 4.") — wait for what follows.
      break;
    }
    const end = match.index + match[0].length;
    const piece = buffer.slice(start, end);
    start = end;
    pending += piece;
    if (pending.trim().length >= minChars) {
      sentences.push(pending.trim());
      pending = '';
    }
  }
  rest = pending + buffer.slice(start);
  return { sentences, rest };
}

/** Split finished text (not a stream) into speakable sentences, keeping the last one. */
export function splitSentences(text: string, minChars = 12): string[] {
  const { sentences, rest } = takeSentences(`${text.trim()} `, minChars);
  return rest.trim() ? [...sentences, rest.trim()] : sentences;
}

/** Fill {{first_name}}-style placeholders for the greeting. Unknown values fall back to the pipe default or nothing. */
export function fillTemplate(text: string, vars: Record<string, string | null | undefined>): string {
  return text.replace(/\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}/g, (_m, key: string, fallback?: string) => {
    const v = vars[key];
    return v ? String(v) : (fallback ?? '').trim();
  }).replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/** WhatsApp attachment from a link: images by extension, everything else (PDF brochure, price list) as a document. */
export function whatsappMediaFromUrl(url: string | null | undefined): { type: 'image' | 'document' | 'video'; url: string; filename?: string } | null {
  if (!url) return null;
  let path = '';
  try { path = new URL(url).pathname; } catch { return null; }
  const file = decodeURIComponent(path.split('/').pop() || '');
  const ext = (/\.([a-z0-9]+)$/i.exec(file)?.[1] || '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return { type: 'image', url };
  if (['mp4', '3gp'].includes(ext)) return { type: 'video', url };
  return { type: 'document', url, filename: file || 'document' };
}

/** Remove markdown and symbols that TTS would read out literally. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/\*\*|__|`|#+\s/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
