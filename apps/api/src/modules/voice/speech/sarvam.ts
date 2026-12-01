// Sarvam AI speech: Indic speech-to-text (Saaras) and text-to-speech (Bulbul).
// https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
// https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
import { env } from '../../../config/env.js';
import { pcmToWav, stripWavHeader } from '../runtime/audio.js';
import { ttsModelFor } from '../voice.utils.js';

const BASE = 'https://api.sarvam.ai';

export class SpeechError extends Error {
  constructor(message: string, public statusCode: number) {
    super(message);
    this.name = 'SpeechError';
  }
}

function key(): string {
  if (!env.SARVAM_API_KEY) throw new SpeechError('Speech is not configured on this server (SARVAM_API_KEY is missing)', 503);
  return env.SARVAM_API_KEY;
}

export interface Transcript {
  text: string;
  language: string | null;
  languageProbability: number | null;
}

/**
 * Transcribe one utterance. `language` is a BCP-47 code, or 'unknown' to let Sarvam detect it
 * (used when the agent speaks more than one language).
 */
export async function transcribe(pcm16k: Int16Array, language: string, signal?: AbortSignal): Promise<Transcript> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(pcmToWav(pcm16k, 16000))], { type: 'audio/wav' }), 'utterance.wav');
  form.append('model', env.SARVAM_STT_MODEL);
  form.append('language_code', language);
  const res = await fetch(`${BASE}/speech-to-text`, {
    method: 'POST',
    headers: { 'api-subscription-key': key() },
    body: form,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SpeechError(`Speech-to-text failed: ${json.error?.message || `HTTP ${res.status}`}`, res.status);
  return {
    text: String(json.transcript || '').trim(),
    language: json.language_code || null,
    languageProbability: typeof json.language_probability === 'number' ? json.language_probability : null,
  };
}

export interface SynthesisOptions {
  language: string;
  speaker: string;
  pace?: number;
}

/** Speak `text` as 8 kHz μ-law, ready to stream into a phone call. */
export async function synthesizeMulaw(text: string, opts: SynthesisOptions, signal?: AbortSignal): Promise<Buffer> {
  const res = await fetch(`${BASE}/text-to-speech`, {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      language_code: opts.language,
      speaker: opts.speaker,
      model: ttsModelFor(opts.speaker, env.SARVAM_TTS_MODEL),
      pace: opts.pace ?? 1.0,
      speech_sample_rate: 8000,
      output_audio_codec: 'mulaw',
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SpeechError(`Text-to-speech failed: ${json.error?.message || `HTTP ${res.status}`}`, res.status);
  const chunks = (json.audios || []).map((b64: string) => stripWavHeader(Buffer.from(b64, 'base64')));
  return Buffer.concat(chunks);
}

/** A short sample of a voice, as WAV for the browser (voice picker preview). */
export async function previewVoice(text: string, opts: SynthesisOptions): Promise<Buffer> {
  const res = await fetch(`${BASE}/text-to-speech`, {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 500), language_code: opts.language, speaker: opts.speaker,
      model: ttsModelFor(opts.speaker, env.SARVAM_TTS_MODEL), pace: opts.pace ?? 1.0, speech_sample_rate: 22050, output_audio_codec: 'wav',
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SpeechError(`Voice preview failed: ${json.error?.message || `HTTP ${res.status}`}`, res.status);
  return Buffer.from(json.audios?.[0] || '', 'base64');
}

export interface SuggestedVoice {
  id: string;
  label: string;
  /** Languages the voice is made for. Classic voices speak every language. */
  languages: string[];
  tier: 'flash' | 'classic';
}

const ALL = ['hi-IN', 'en-IN', 'ta-IN', 'te-IN', 'kn-IN'];
const flash = (id: string, label: string, languages: string[]): SuggestedVoice => ({ id, label, languages, tier: 'flash' });
const classic = (id: string, label: string): SuggestedVoice => ({ id, label, languages: ALL, tier: 'classic' });

/**
 * Flash voices (bulbul:v4-flash) cost a third less than classic ones (bulbul:v3); the call styles
 * ("customer", "sales", "conversation") are the ones picked for phone calls. "enhi" voices speak
 * Hinglish, the way most callers mix Hindi and English.
 */
export const SUGGESTED_VOICES: SuggestedVoice[] = [
  flash('simran_enhi_customer', 'Simran, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('ishita_enhi_customer', 'Ishita, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('shalini_enhi_customer', 'Shalini, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('sunny_enhi_customer', 'Sunny, Hinglish customer care (male)', ['hi-IN', 'en-IN']),
  flash('shubh_enhi_banking', 'Shubh, Hinglish banking (male)', ['hi-IN', 'en-IN']),
  flash('ritu_hi_customer', 'Ritu, Hindi customer care (female)', ['hi-IN']),
  flash('simran_hi_sales', 'Simran, Hindi sales (female)', ['hi-IN']),
  flash('aarti_hi_customer', 'Aarti, Hindi customer care (female)', ['hi-IN']),
  flash('shubh_hi_customer', 'Shubh, Hindi customer care (male)', ['hi-IN']),
  flash('aditya_hi_sales', 'Aditya, Hindi sales (male)', ['hi-IN']),
  flash('tarun_hi_sales', 'Tarun, Hindi sales (male)', ['hi-IN']),
  flash('simran_en_customer', 'Simran, English customer care (female)', ['en-IN']),
  flash('neha_en_customer', 'Neha, English customer care (female)', ['en-IN']),
  flash('shalini_en_customer', 'Shalini, English customer care (female)', ['en-IN']),
  flash('dev_en_conversational', 'Dev, English conversational (male)', ['en-IN']),
  flash('gokul_ta_narration', 'Gokul, Tamil (male)', ['ta-IN']),
  flash('vijay_ta_narration', 'Vijay, Tamil (male)', ['ta-IN']),
  flash('aravind_ta_ads', 'Aravind, Tamil (male)', ['ta-IN']),
  flash('kavitha_te_conversation', 'Kavitha, Telugu (female)', ['te-IN']),
  flash('pooja_te_conversation', 'Pooja, Telugu (female)', ['te-IN']),
  flash('tarun_te_narration', 'Tarun, Telugu (male)', ['te-IN']),
  flash('chaitra_kn_conversation', 'Chaitra, Kannada (female)', ['kn-IN']),
  flash('chetan_kn_conversation', 'Chetan, Kannada (male)', ['kn-IN']),
  classic('priya', 'Priya, classic (female)'),
  classic('ritu', 'Ritu, classic (female)'),
  classic('neha', 'Neha, classic (female)'),
  classic('shubh', 'Shubh, classic (male)'),
  classic('aditya', 'Aditya, classic (male)'),
  classic('rahul', 'Rahul, classic (male)'),
];
