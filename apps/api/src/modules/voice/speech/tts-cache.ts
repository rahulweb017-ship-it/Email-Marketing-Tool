// Saves the audio of lines that every call repeats (greeting sentences, "sorry, could you repeat that?")
// in Redis, so each is paid for once instead of on every call. Only used for fixed lines: the AI's own
// replies differ call to call and would just fill Redis.
import { createHash } from 'node:crypto';
import { env } from '../../../config/env.js';
import { redis } from '../../../config/redis.js';
import { ttsModelFor } from '../voice.utils.js';
import { synthesizeMulaw, type SynthesisOptions } from './sarvam.js';

const TTL_S = 30 * 24 * 3600;
/** Longer lines are almost never repeated word for word; don't spend Redis memory on them. */
const MAX_CHARS = 300;

export function ttsCacheKey(text: string, opts: SynthesisOptions): string {
  const parts = [ttsModelFor(opts.speaker, env.SARVAM_TTS_MODEL), opts.language, opts.speaker, String(opts.pace ?? 1), text];
  return `voice:tts:${createHash('sha256').update(parts.join('\u0000')).digest('hex').slice(0, 40)}`;
}

/** Like synthesizeMulaw, but served from Redis when this exact line was spoken before. Redis trouble never blocks speech. */
export async function synthesizeMulawCached(text: string, opts: SynthesisOptions, signal?: AbortSignal): Promise<Buffer> {
  if (text.length > MAX_CHARS) return synthesizeMulaw(text, opts, signal);
  const key = ttsCacheKey(text, opts);
  const hit = await redis.getBuffer(key).catch(() => null);
  if (hit?.length) return hit;
  const audio = await synthesizeMulaw(text, opts, signal);
  if (audio.length) void redis.set(key, audio, 'EX', TTL_S).catch(() => undefined);
  return audio;
}
