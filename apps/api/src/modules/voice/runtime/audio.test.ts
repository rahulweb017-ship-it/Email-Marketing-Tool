import { describe, expect, it } from 'vitest';
import {
  Vad, mulawDecodeSample, mulawEncodeSample, mulawToPcm, pcmToMulaw, pcmToWav, resample, rms, stripWavHeader,
} from './audio.js';

function tone(ms: number, amplitude: number, rate = 8000): Int16Array {
  const n = Math.round(rate * ms / 1000);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(amplitude * Math.sin(2 * Math.PI * 300 * i / rate));
  return out;
}

describe('μ-law', () => {
  it('round-trips within G.711 quantisation error', () => {
    for (const s of [0, 100, -100, 1000, -1000, 8000, -8000, 30000, -30000]) {
      const back = mulawDecodeSample(mulawEncodeSample(s));
      expect(Math.abs(back - s)).toBeLessThanOrEqual(Math.max(8, Math.abs(s) * 0.07));
    }
  });

  it('encodes silence as 0xFF', () => {
    expect(mulawEncodeSample(0)).toBe(0xff);
  });

  it('converts buffers both ways', () => {
    const pcm = tone(20, 6000);
    const back = mulawToPcm(pcmToMulaw(pcm));
    expect(back.length).toBe(pcm.length);
    expect(Math.abs(rms(back) - rms(pcm))).toBeLessThan(rms(pcm) * 0.05);
  });
});

describe('resample and WAV', () => {
  it('doubles the sample count from 8k to 16k', () => {
    expect(resample(tone(100, 1000), 8000, 16000).length).toBe(1600);
    expect(resample(tone(100, 1000, 16000), 16000, 8000).length).toBe(800);
  });

  it('writes a WAV header and strips it again', () => {
    const pcm = tone(10, 1000);
    const wav = pcmToWav(pcm, 8000);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(8000);
    expect(stripWavHeader(wav).length).toBe(pcm.length * 2);
    const raw = Buffer.from([1, 2, 3]);
    expect(stripWavHeader(raw)).toBe(raw);
  });
});

describe('Vad', () => {
  it('detects an utterance after silence and ends it after the hang-over', () => {
    const vad = new Vad({ endMs: 400 });
    const events = [
      ...vad.push(tone(500, 50)),     // quiet line noise
      ...vad.push(tone(600, 8000)),   // speech
      ...vad.push(tone(600, 50)),     // silence
    ];
    expect(events.map((e) => e.type)).toEqual(['speech_start', 'speech_end']);
    const end = events[1];
    if (end.type === 'speech_end') {
      expect(end.durationMs).toBeGreaterThanOrEqual(600);
      expect(end.durationMs).toBeLessThan(1500);
    }
  });

  it('ignores a click shorter than the start time', () => {
    const vad = new Vad({ startMs: 120 });
    const events = [...vad.push(tone(400, 50)), ...vad.push(tone(40, 9000)), ...vad.push(tone(400, 50))];
    expect(events).toEqual([]);
  });

  it('accepts odd chunk sizes', () => {
    const vad = new Vad({ endMs: 200 });
    const speech = tone(400, 8000);
    const events = [];
    for (let i = 0; i < speech.length; i += 37) events.push(...vad.push(speech.slice(i, i + 37)));
    events.push(...vad.push(tone(400, 0)));
    expect(events.map((e) => e.type)).toEqual(['speech_start', 'speech_end']);
  });

  it('caps very long utterances', () => {
    const vad = new Vad({ maxUtteranceMs: 1000 });
    const ends = vad.push(tone(2000, 8000)).filter((e) => e.type === 'speech_end');
    expect(ends.length).toBeGreaterThanOrEqual(1);
    for (const e of ends) if (e.type === 'speech_end') expect(e.durationMs).toBeLessThanOrEqual(1000);
  });
});
