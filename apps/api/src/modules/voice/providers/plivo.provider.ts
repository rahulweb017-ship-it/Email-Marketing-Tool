// Plivo Voice: REST for placing/ending calls, <Stream bidirectional> for the audio.
// https://www.plivo.com/docs/voice/api/call  ·  https://www.plivo.com/docs/voice/xml/audiostream
import {
  TelephonyError, xmlEscape,
  type PlaceCallInput, type PlaceCallResult, type PlivoCredentials, type StatusUpdate, type StreamInbound,
  type StreamProtocol, type TelephonyProvider,
} from './types.js';

const API = 'https://api.plivo.com/v1/Account';

const plivoStream: StreamProtocol = {
  parse(raw) {
    let msg: any;
    try { msg = JSON.parse(raw); } catch { return { type: 'ignore' }; }
    switch (msg.event) {
      case 'start':
        return { type: 'start', streamId: msg.start?.streamId || msg.streamId, providerCallId: msg.start?.callId };
      case 'media':
        if (msg.media?.track && msg.media.track !== 'inbound') return { type: 'ignore' };
        return { type: 'media', audio: Buffer.from(msg.media?.payload || '', 'base64') };
      case 'playedStream':
        return { type: 'mark', name: String(msg.name || '') };
      case 'clearedAudio':
        return { type: 'cleared' };
      case 'stop':
        return { type: 'stop' };
      default:
        return { type: 'ignore' };
    }
  },
  play(_streamId, mulaw) {
    return JSON.stringify({
      event: 'playAudio',
      media: { contentType: 'audio/x-mulaw', sampleRate: 8000, payload: mulaw.toString('base64') },
    });
  },
  clear(streamId) {
    return JSON.stringify({ event: 'clearAudio', streamId });
  },
  mark(streamId, name) {
    return JSON.stringify({ event: 'checkpoint', streamId, name });
  },
};

export class PlivoProvider implements TelephonyProvider {
  readonly name = 'plivo' as const;
  readonly stream = plivoStream;

  constructor(private creds: PlivoCredentials) {}

  private async request(method: string, path: string, body?: unknown): Promise<any> {
    const res = await fetch(`${API}/${encodeURIComponent(this.creds.auth_id)}${path}`, {
      method,
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${this.creds.auth_id}:${this.creds.auth_token}`).toString('base64'),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let json: any = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { error: text }; }
    if (!res.ok) {
      const message = json.error || json.message || `Plivo returned HTTP ${res.status}`;
      // 4xx other than rate limiting won't succeed on retry (bad number, no balance, bad credentials)
      throw new TelephonyError(`Plivo: ${typeof message === 'string' ? message : JSON.stringify(message)}`, res.status,
        res.status >= 400 && res.status < 500 && res.status !== 429);
    }
    return json;
  }

  async verify() {
    const account = await this.request('GET', '/');
    return { ok: true as const, friendlyName: account.name || account.account_type };
  }

  async placeCall(input: PlaceCallInput): Promise<PlaceCallResult> {
    const result = await this.request('POST', '/Call/', {
      from: input.from.replace(/^\+/, ''),
      to: input.to.replace(/^\+/, ''),
      answer_url: input.answerUrl,
      answer_method: 'POST',
      hangup_url: input.statusUrl,
      hangup_method: 'POST',
      ring_url: input.statusUrl,
      ring_method: 'POST',
      time_limit: input.timeLimitS,
      ring_timeout: input.ringTimeoutS ?? 30,
    });
    // Plivo answers with a request_uuid; the CallUUID arrives in the first callback.
    const id = Array.isArray(result.request_uuid) ? result.request_uuid[0] : result.request_uuid;
    if (!id) throw new TelephonyError('Plivo did not return a call id', 502);
    return { providerCallId: String(id) };
  }

  async hangup(providerCallId: string) {
    try {
      await this.request('DELETE', `/Call/${encodeURIComponent(providerCallId)}/`);
    } catch (err) {
      // Before answer the call is addressed by its request id
      if (err instanceof TelephonyError && err.statusCode === 404) {
        await this.request('DELETE', `/Request/${encodeURIComponent(providerCallId)}/`).catch(() => undefined);
        return;
      }
      throw err;
    }
  }

  async transfer(providerCallId: string, xmlUrl: string) {
    await this.request('POST', `/Call/${encodeURIComponent(providerCallId)}/`, {
      legs: 'aleg', aleg_url: xmlUrl, aleg_method: 'POST',
    });
  }

  streamXml(wsUrl: string, opts: { timeLimitS: number; statusUrl?: string }) {
    const status = opts.statusUrl ? ` statusCallbackUrl="${xmlEscape(opts.statusUrl)}" statusCallbackMethod="POST"` : '';
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-mulaw;rate=8000" streamTimeout="${opts.timeLimitS}"${status}>${xmlEscape(wsUrl)}</Stream></Response>`;
  }

  dialXml(toE164: string, callerId: string) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xmlEscape(callerId.replace(/^\+/, ''))}"><Number>${xmlEscape(toE164.replace(/^\+/, ''))}</Number></Dial></Response>`;
  }

  hangupXml(message?: string) {
    const speak = message ? `<Speak>${xmlEscape(message)}</Speak>` : '';
    return `<?xml version="1.0" encoding="UTF-8"?><Response>${speak}<Hangup/></Response>`;
  }

  parseStatus(body: Record<string, unknown>): StatusUpdate {
    const s = (k: string) => (body[k] == null ? undefined : String(body[k]));
    const duration = s('Duration') ?? s('BillDuration');
    return {
      providerCallId: s('CallUUID') || s('RequestUUID'),
      rawStatus: s('CallStatus') || (s('Event') === 'Hangup' ? 'completed' : undefined),
      durationS: duration ? parseInt(duration, 10) : undefined,
      recordingUrl: s('RecordUrl'),
      hangupCause: s('HangupCauseName') || s('HangupCause'),
    };
  }
}
