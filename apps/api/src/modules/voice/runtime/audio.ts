// Audio helpers for the live call pipeline: G.711 μ-law <-> PCM16, resampling, WAV wrapping and a small
// energy-based voice activity detector. Pure and synchronous so they can be unit tested.

const BIAS = 0x84;
const CLIP = 32635;

const DECODE_TABLE = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + BIAS) << exponent;
  sample -= BIAS;
  DECODE_TABLE[i] = sign ? -sample : sample;
}

export function mulawDecodeSample(byte: number): number {
  return DECODE_TABLE[byte & 0xff];
}

export function mulawEncodeSample(sample: number): number {
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; mask >>= 1) exponent--;
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** μ-law bytes -> PCM16 samples. */
export function mulawToPcm(buf: Uint8Array): Int16Array {
  const out = new Int16Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = DECODE_TABLE[buf[i]];
  return out;
}

/** PCM16 samples -> μ-law bytes. */
export function pcmToMulaw(pcm: Int16Array): Buffer {
  const out = Buffer.alloc(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = mulawEncodeSample(pcm[i]);
  return out;
}

/** Linear-interpolation resampler. Good enough for speech going to STT. */
export function resample(pcm: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || pcm.length === 0) return pcm;
  const outLen = Math.max(1, Math.round(pcm.length * toRate / fromRate));
  const out = new Int16Array(outLen);
  const step = fromRate / toRate;
  for (let i = 0; i < outLen; i++) {
    const pos = i * step;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, pcm.length - 1);
    const frac = pos - i0;
    out[i] = Math.round(pcm[Math.min(i0, pcm.length - 1)] * (1 - frac) + pcm[i1] * frac);
  }
  return out;
}

/** Wrap mono PCM16 in a WAV container. */
export function pcmToWav(pcm: Int16Array, sampleRate: number): Buffer {
  const dataLen = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);
  return buf;
}

/**
 * If the buffer is a WAV file, return just its "data" chunk; otherwise return it unchanged.
 * TTS providers sometimes wrap raw μ-law in a WAV header even when asked for raw output.
 */
export function stripWavHeader(buf: Buffer): Buffer {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return buf;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') return buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + size));
    offset += 8 + size + (size % 2);
  }
  return buf;
}

/** Root-mean-square level of a frame, 0..32768. */
export function rms(pcm: Int16Array): number {
  if (!pcm.length) return 0;
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  return Math.sqrt(sum / pcm.length);
}

export function concatPcm(chunks: Int16Array[]): Int16Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Int16Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export interface VadOptions {
  sampleRate: number;
  /** Speech must last this long before we call it speech (filters clicks and line noise). */
  startMs: number;
  /** Silence this long ends the utterance (endpointing). */
  endMs: number;
  /** Audio kept from before speech started, so the first syllable isn't clipped. */
  preRollMs: number;
  /** Hard cap on one utterance. */
  maxUtteranceMs: number;
  /** Absolute floor for the speech threshold (RMS). */
  minThreshold: number;
  /** Speech threshold = noise floor × this. */
  noiseMultiplier: number;
}

export const DEFAULT_VAD: VadOptions = {
  sampleRate: 8000,
  startMs: 120,
  endMs: 700,
  preRollMs: 300,
  maxUtteranceMs: 15_000,
  minThreshold: 500,
  noiseMultiplier: 3,
};

export type VadEvent =
  | { type: 'speech_start' }
  | { type: 'speech_end'; audio: Int16Array; durationMs: number };

/**
 * Energy VAD with an adaptive noise floor. Feed it PCM of any chunk size; it works in 20 ms frames.
 * Emits speech_start once speech is confirmed and speech_end with the whole utterance (including pre-roll).
 */
export class Vad {
  private opts: VadOptions;
  private frameLen: number;
  private carry = new Int16Array(0);
  private noiseFloor = 200;
  private speaking = false;
  private speechFrames = 0;
  private silenceFrames = 0;
  private preRoll: Int16Array[] = [];
  private utterance: Int16Array[] = [];

  constructor(opts: Partial<VadOptions> = {}) {
    this.opts = { ...DEFAULT_VAD, ...opts };
    this.frameLen = Math.round(this.opts.sampleRate * 0.02);
  }

  /**
   * Raises the speech threshold, e.g. ×2 while the agent is talking so line echo of its own
   * voice doesn't count as the caller interrupting. 1 = normal.
   */
  boost = 1;

  get isSpeaking(): boolean { return this.speaking; }

  /** Current speech threshold. */
  get threshold(): number {
    return Math.max(this.opts.minThreshold, this.noiseFloor * this.opts.noiseMultiplier) * this.boost;
  }

  reset(): void {
    this.speaking = false;
    this.speechFrames = 0;
    this.silenceFrames = 0;
    this.preRoll = [];
    this.utterance = [];
  }

  push(pcm: Int16Array): VadEvent[] {
    const events: VadEvent[] = [];
    let data = this.carry.length ? concatPcm([this.carry, pcm]) : pcm;
    let offset = 0;
    while (offset + this.frameLen <= data.length) {
      const frame = data.slice(offset, offset + this.frameLen);
      offset += this.frameLen;
      const ev = this.frame(frame);
      if (ev) events.push(ev);
    }
    this.carry = data.slice(offset);
    data = new Int16Array(0);
    return events;
  }

  private frame(frame: Int16Array): VadEvent | null {
    const level = rms(frame);
    const isSpeech = level > this.threshold;
    const frameMs = 20;
    const preRollFrames = Math.ceil(this.opts.preRollMs / frameMs);

    if (!this.speaking) {
      // Track the noise floor only while nobody is talking (slow rise, fast fall).
      if (!isSpeech) this.noiseFloor = level < this.noiseFloor ? level * 0.5 + this.noiseFloor * 0.5 : this.noiseFloor * 0.98 + level * 0.02;
      this.preRoll.push(frame);
      if (this.preRoll.length > preRollFrames) this.preRoll.shift();
      this.speechFrames = isSpeech ? this.speechFrames + 1 : 0;
      if (this.speechFrames * frameMs >= this.opts.startMs) {
        this.speaking = true;
        this.silenceFrames = 0;
        this.utterance = [...this.preRoll];
        this.preRoll = [];
        return { type: 'speech_start' };
      }
      return null;
    }

    this.utterance.push(frame);
    this.silenceFrames = isSpeech ? 0 : this.silenceFrames + 1;
    const durationMs = this.utterance.length * frameMs;
    if (this.silenceFrames * frameMs >= this.opts.endMs || durationMs >= this.opts.maxUtteranceMs) {
      const audio = concatPcm(this.utterance);
      this.reset();
      return { type: 'speech_end', audio, durationMs };
    }
    return null;
  }
}
