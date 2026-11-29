// Twilio Programmable Voice: REST for calls, <Connect><Stream> (bidirectional Media Streams) for audio.
import {
  TelephonyError, xmlEscape,
  type PlaceCallInput, type PlaceCallResult, type StatusUpdate, type StreamProtocol, type TelephonyProvider,
  type TwilioCredentials,
} from './types.js';

const API = 'https://api.twilio.com/2010-04-01/Accounts';

const twilioStream: StreamProtocol = {
  parse(raw) {
    let msg: any;
    try { msg = JSON.parse(raw); } catch { return { type: 'ignore' }; }
    switch (msg.event) {
      case 'start':
        return { type: 'start', streamId: msg.start?.streamSid || msg.streamSid, providerCallId: msg.start?.callSid };
      case 'media':
        if (msg.media?.track && msg.media.track !== 'inbound') return { type: 'ignore' };
        return { type: 'media', audio: Buffer.from(msg.media?.payload || '', 'base64') };
      case 'mark':
        return { type: 'mark', name: String(msg.mark?.name || '') };
      case 'stop':
        return { type: 'stop' };
      default:
        return { type: 'ignore' };
    }
  },
  play(streamId, mulaw) {
    return JSON.stringify({ event: 'media', streamSid: streamId, media: { payload: mulaw.toString('base64') } });
  },
  clear(streamId) {
    return JSON.stringify({ event: 'clear', streamSid: streamId });
  },
  mark(streamId, name) {
    return JSON.stringify({ event: 'mark', streamSid: streamId, mark: { name } });
  },
};

export class TwilioProvider implements TelephonyProvider {
  readonly name = 'twilio' as const;
  readonly stream = twilioStream;

  constructor(private creds: TwilioCredentials) {}

  private async request(method: string, path: string, form?: Record<string, string | string[]>): Promise<any> {
    let body: URLSearchParams | undefined;
    if (form) {
      body = new URLSearchParams();
      for (const [k, v] of Object.entries(form)) for (const item of Array.isArray(v) ? v : [v]) body.append(k, item);
    }
    const res = await fetch(`${API}/${encodeURIComponent(this.creds.account_sid)}${path}`, {
      method,
      headers: { Authorization: 'Basic ' + Buffer.from(`${this.creds.account_sid}:${this.creds.auth_token}`).toString('base64') },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new TelephonyError(`Twilio: ${json.message || `HTTP ${res.status}`}`, res.status,
        res.status >= 400 && res.status < 500 && res.status !== 429);
    }
    return json;
  }

  async verify() {
    const account = await this.request('GET', '.json');
    return { ok: true as const, friendlyName: account.friendly_name };
  }

  async placeCall(input: PlaceCallInput): Promise<PlaceCallResult> {
    const result = await this.request('POST', '/Calls.json', {
      From: input.from,
      To: input.to,
      Url: input.answerUrl,
      Method: 'POST',
      StatusCallback: input.statusUrl,
      StatusCallbackMethod: 'POST',
      StatusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      TimeLimit: String(input.timeLimitS),
      Timeout: String(input.ringTimeoutS ?? 30),
    });
    return { providerCallId: result.sid };
  }

  async hangup(providerCallId: string) {
    await this.request('POST', `/Calls/${encodeURIComponent(providerCallId)}.json`, { Status: 'completed' });
  }

  async transfer(providerCallId: string, xmlUrl: string) {
    await this.request('POST', `/Calls/${encodeURIComponent(providerCallId)}.json`, { Url: xmlUrl, Method: 'POST' });
  }

  streamXml(wsUrl: string) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${xmlEscape(wsUrl)}"/></Connect></Response>`;
  }

  dialXml(toE164: string, callerId: string) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xmlEscape(callerId)}">${xmlEscape(toE164)}</Dial></Response>`;
  }

  hangupXml(message?: string) {
    const say = message ? `<Say>${xmlEscape(message)}</Say>` : '';
    return `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Hangup/></Response>`;
  }

  parseStatus(body: Record<string, unknown>): StatusUpdate {
    const s = (k: string) => (body[k] == null ? undefined : String(body[k]));
    const duration = s('CallDuration');
    return {
      providerCallId: s('CallSid'),
      rawStatus: s('CallStatus'),
      durationS: duration ? parseInt(duration, 10) : undefined,
      recordingUrl: s('RecordingUrl'),
    };
  }
}
