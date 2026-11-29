// Telephony provider abstraction. A provider places/ends calls over REST and carries the call's audio over a
// bidirectional WebSocket (8 kHz μ-law both ways). Each provider frames that WebSocket differently, so the
// framing lives here too and the CallSession never sees provider-specific JSON.

export type VoiceProviderName = 'plivo' | 'twilio';

export interface PlaceCallInput {
  from: string; // E.164
  to: string;   // E.164
  answerUrl: string;
  statusUrl: string;
  /** Hard cap on call length, seconds. */
  timeLimitS: number;
  ringTimeoutS?: number;
}

export interface PlaceCallResult {
  providerCallId: string;
}

/** What the gateway learns from one provider WebSocket message. */
export type StreamInbound =
  | { type: 'start'; streamId: string; providerCallId?: string }
  | { type: 'media'; audio: Buffer }
  | { type: 'mark'; name: string }
  | { type: 'cleared' }
  | { type: 'stop' }
  | { type: 'ignore' };

export interface StreamProtocol {
  parse(raw: string): StreamInbound;
  /** One message that plays μ-law audio. */
  play(streamId: string, mulaw: Buffer): string;
  /** Drop everything queued but not yet played (barge-in). */
  clear(streamId: string): string;
  /** Ask to be told (via a 'mark' message) once everything queued so far has played. */
  mark(streamId: string, name: string): string;
}

export interface StatusUpdate {
  providerCallId?: string;
  rawStatus?: string;
  durationS?: number;
  recordingUrl?: string;
  hangupCause?: string;
}

export interface TelephonyProvider {
  /** 'browser' is the in-app test line, never a tenant account. */
  readonly name: VoiceProviderName | 'browser';
  /** Check the credentials work (used when connecting an account). */
  verify(): Promise<{ ok: true; friendlyName?: string }>;
  placeCall(input: PlaceCallInput): Promise<PlaceCallResult>;
  hangup(providerCallId: string): Promise<void>;
  /** Move the live call to a human: the provider fetches `xmlUrl` and follows it (a <Dial>). */
  transfer(providerCallId: string, xmlUrl: string): Promise<void>;
  /** XML returned from the answer URL: connects the call audio to our WebSocket. */
  streamXml(wsUrl: string, opts: { timeLimitS: number; statusUrl?: string }): string;
  /** XML that dials a human. */
  dialXml(toE164: string, callerId: string): string;
  /** XML that just hangs up (used when we refuse a call). */
  hangupXml(message?: string): string;
  /** Pull the fields we care about from a status webhook body. */
  parseStatus(body: Record<string, unknown>): StatusUpdate;
  readonly stream: StreamProtocol;
}

export interface PlivoCredentials { auth_id: string; auth_token: string }
export interface TwilioCredentials { account_sid: string; auth_token: string }
export type ProviderCredentials = PlivoCredentials | TwilioCredentials;

export class TelephonyError extends Error {
  constructor(message: string, public statusCode: number, public permanent = false) {
    super(message);
    this.name = 'TelephonyError';
  }
}

export function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
