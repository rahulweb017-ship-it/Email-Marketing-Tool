// Browser "phone line" for testing an AI calling agent. Speaks the same audio format a telephony provider
// does (8 kHz μ-law over a WebSocket to the voice gateway), so the test runs the real call pipeline:
// speech recognition, the agent, its tools, text-to-speech, barge-in and hang-up.

const LINE_RATE = 8000;
const FRAME_BYTES = 160; // 20 ms of 8 kHz μ-law

// ─── G.711 μ-law ───

export function linearToMulaw(sample: number): number {
  const BIAS = 0x84;
  const CLIP = 32635;
  const sign = sample < 0 ? 0x80 : 0;
  let s = Math.min(Math.abs(sample), CLIP) + BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; exponent--, mask >>= 1) { /* find segment */ }
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  s = ~(sign | (exponent << 4) | mantissa) & 0xff;
  return s;
}

export const MULAW_DECODE = (() => {
  const table = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const u = ~i & 0xff;
    const exponent = (u >> 4) & 0x07;
    const magnitude = ((((u & 0x0f) << 3) + 0x84) << exponent) - 0x84;
    table[i] = ((u & 0x80) ? -magnitude : magnitude) / 32768;
  }
  return table;
})();

const toBase64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
};
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Collects ~20 ms of mic audio per message so the main thread isn't woken every 128 samples.
const CAPTURE_WORKLET = `
class MicCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(Math.round(sampleRate / 50)); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('mic-capture', MicCapture);`;

export type BrowserCallState = 'connecting' | 'live' | 'ended';

export interface BrowserCallHandlers {
  onState?: (state: BrowserCallState) => void;
  onAgentSpeaking?: (speaking: boolean) => void;
  /** Mic loudness 0..1, about 50 times a second. */
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

export class BrowserCall {
  private ctx: AudioContext | null = null;
  private mic: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private ws: WebSocket | null = null;
  private carry = new Float32Array(0);
  private outgoing: number[] = [];
  private playing = new Set<AudioBufferSourceNode>();
  private nextPlayAt = 0;
  private markTimers = new Set<number>();
  private ended = false;

  constructor(private readonly handlers: BrowserCallHandlers = {}) {}

  /**
   * Step 1, from a click handler (browsers only allow audio after a user gesture): get the mic and audio
   * ready. Returns false if the mic was refused, so no call is created for a test that can't happen.
   */
  async prepare(): Promise<boolean> {
    this.handlers.onState?.('connecting');
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch {
      this.fail('Microphone access was blocked. Allow the microphone for this site and try again.');
      return false;
    }
    try {
      this.ctx = new AudioContext();
      await this.ctx.resume();
      const workletUrl = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'application/javascript' }));
      try {
        await this.ctx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
    } catch {
      this.fail('This browser cannot run the audio test. Try a recent Chrome, Edge or Firefox.');
      return false;
    }
    return !this.ended; // false if closed while asking for the mic
  }

  /** Step 2: connect the mic and speaker to the call on the voice gateway. */
  connect(streamPath: string) {
    if (this.ended || !this.ctx || !this.mic) return;
    const source = this.ctx.createMediaStreamSource(this.mic);
    this.node = new AudioWorkletNode(this.ctx, 'mic-capture');
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onMic(e.data);
    source.connect(this.node);
    // The worklet must be pulled by the graph to run; route it to a muted gain so nothing is heard.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}${streamPath}`);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ event: 'start' }));
      this.handlers.onState?.('live');
    };
    ws.onmessage = (e) => this.onServer(String(e.data));
    ws.onerror = () => { if (!this.ended) this.handlers.onError?.('Lost the connection to the call server.'); };
    ws.onclose = () => this.cleanup();
  }

  /** Hang up from the page. */
  stop() {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: 'stop' }));
    this.cleanup();
  }

  private fail(message: string) {
    this.handlers.onError?.(message);
    this.cleanup();
  }

  private cleanup() {
    if (this.ended) return;
    this.ended = true;
    this.clearPlayback();
    this.node?.disconnect();
    this.mic?.getTracks().forEach((t) => t.stop());
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) this.ws.close();
    void this.ctx?.close().catch(() => undefined);
    this.handlers.onAgentSpeaking?.(false);
    this.handlers.onState?.('ended');
  }

  // ─── Mic → line ───

  private onMic(chunk: Float32Array) {
    if (this.ended || !this.ctx) return;
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
    this.handlers.onLevel?.(Math.min(1, Math.sqrt(sum / chunk.length) * 4));
    if (this.ws?.readyState !== WebSocket.OPEN) return; // don't send a burst of old audio once connected

    // Downsample to 8 kHz by averaging each window (a crude low-pass, fine for speech recognition).
    const input = new Float32Array(this.carry.length + chunk.length);
    input.set(this.carry);
    input.set(chunk, this.carry.length);
    const ratio = this.ctx.sampleRate / LINE_RATE;
    const count = Math.floor(input.length / ratio);
    for (let i = 0; i < count; i++) {
      const from = Math.floor(i * ratio);
      const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
      let acc = 0;
      for (let j = from; j < to; j++) acc += input[j];
      const sample = Math.max(-1, Math.min(1, acc / (to - from)));
      this.outgoing.push(linearToMulaw(Math.round(sample * 32767)));
    }
    this.carry = input.slice(Math.floor(count * ratio));

    while (this.outgoing.length >= FRAME_BYTES) {
      const frame = Uint8Array.from(this.outgoing.splice(0, FRAME_BYTES));
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: 'media', payload: toBase64(frame) }));
    }
  }

  // ─── Line → speaker ───

  private onServer(raw: string) {
    let msg: any;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.event === 'media' && typeof msg.payload === 'string') this.play(fromBase64(msg.payload));
    else if (msg.event === 'clear') this.clearPlayback();
    else if (msg.event === 'mark') this.confirmWhenPlayed(String(msg.name || ''));
  }

  private play(mulaw: Uint8Array) {
    if (!this.ctx || !mulaw.length) return;
    const buffer = this.ctx.createBuffer(1, mulaw.length, LINE_RATE);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < mulaw.length; i++) data[i] = MULAW_DECODE[mulaw[i]];
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.ctx.destination);
    const at = Math.max(this.ctx.currentTime + 0.03, this.nextPlayAt);
    src.start(at);
    this.nextPlayAt = at + buffer.duration;
    this.playing.add(src);
    this.handlers.onAgentSpeaking?.(true);
    src.onended = () => {
      this.playing.delete(src);
      if (!this.playing.size) this.handlers.onAgentSpeaking?.(false);
    };
  }

  /** The caller talked over the agent: drop everything not yet heard. */
  private clearPlayback() {
    for (const src of this.playing) { try { src.stop(); } catch { /* already stopped */ } }
    this.playing.clear();
    this.nextPlayAt = 0;
    for (const t of this.markTimers) window.clearTimeout(t);
    this.markTimers.clear();
    this.handlers.onAgentSpeaking?.(false);
  }

  /** Like a phone provider: tell the gateway once the audio queued before this mark has played. */
  private confirmWhenPlayed(name: string) {
    if (!this.ctx) return;
    const waitMs = Math.max(0, (this.nextPlayAt - this.ctx.currentTime) * 1000);
    const timer = window.setTimeout(() => {
      this.markTimers.delete(timer);
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: 'mark', name }));
    }, waitMs);
    this.markTimers.add(timer);
  }
}
