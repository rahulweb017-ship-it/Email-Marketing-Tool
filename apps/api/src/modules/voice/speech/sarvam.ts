// Sarvam AI speech: Indic speech-to-text (Saaras) and text-to-speech (Bulbul).
// https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
// https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
import { env } from '../../../config/env.js';
import { pcmToWav, stripWavHeader } from '../runtime/audio.js';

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
      model: env.SARVAM_TTS_MODEL,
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
      model: env.SARVAM_TTS_MODEL, pace: opts.pace ?? 1.0, speech_sample_rate: 22050, output_audio_codec: 'wav',
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SpeechError(`Voice preview failed: ${json.error?.message || `HTTP ${res.status}`}`, res.status);
  return Buffer.from(json.audios?.[0] || '', 'base64');
}

/** Bulbul v3 voices (lowercase, case-sensitive). Any speaker name the account supports can also be typed in. */
export const SUGGESTED_VOICES = [
  { id: 'priya', label: 'Priya (female)' },
  { id: 'ritu', label: 'Ritu (female)' },
  { id: 'neha', label: 'Neha (female)' },
  { id: 'shubh', label: 'Shubh (male)' },
  { id: 'aditya', label: 'Aditya (male)' },
  { id: 'rahul', label: 'Rahul (male)' },
];
