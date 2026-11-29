// "Phone line" for testing an agent from the browser: the agent page streams the mic as 8 kHz μ-law over the
// same gateway WebSocket a telephony provider would use, so the test runs the real CallSession end to end.
// There is no carrier behind it: placing, transferring and hanging up are handled by the page itself.
import type { StatusUpdate, StreamProtocol, TelephonyProvider } from './types.js';

const browserStream: StreamProtocol = {
  parse(raw) {
    let msg: any;
    try { msg = JSON.parse(raw); } catch { return { type: 'ignore' }; }
    switch (msg.event) {
      case 'start':
        return { type: 'start', streamId: 'browser' };
      case 'media':
        return typeof msg.payload === 'string' ? { type: 'media', audio: Buffer.from(msg.payload, 'base64') } : { type: 'ignore' };
      case 'mark':
        return { type: 'mark', name: String(msg.name || '') };
      case 'stop':
        return { type: 'stop' };
      default:
        return { type: 'ignore' };
    }
  },
  play(_streamId, mulaw) {
    return JSON.stringify({ event: 'media', payload: mulaw.toString('base64') });
  },
  clear() {
    return JSON.stringify({ event: 'clear' });
  },
  mark(_streamId, name) {
    return JSON.stringify({ event: 'mark', name });
  },
};

export class BrowserProvider implements TelephonyProvider {
  readonly name = 'browser' as const;
  readonly stream = browserStream;

  async verify(): Promise<{ ok: true }> { return { ok: true }; }

  async placeCall(): Promise<never> {
    throw new Error('Browser tests are started from the agent page, not dialled');
  }

  /** The session closes the WebSocket when it finishes; the page treats that as the hang-up. */
  async hangup(): Promise<void> {}

  async transfer(): Promise<void> {
    throw new Error('Transfer to a person only works on a real phone call. In a live call the caller would be connected now.');
  }

  streamXml(): string { return ''; }
  dialXml(): string { return ''; }
  hangupXml(): string { return ''; }
  parseStatus(): StatusUpdate { return {}; }
}
