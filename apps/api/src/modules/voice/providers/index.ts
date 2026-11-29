import { PlivoProvider } from './plivo.provider.js';
import { TwilioProvider } from './twilio.provider.js';
import type { PlivoCredentials, ProviderCredentials, TelephonyProvider, TwilioCredentials, VoiceProviderName } from './types.js';

export const VOICE_PROVIDERS: VoiceProviderName[] = ['plivo', 'twilio'];

export function createProvider(name: string, creds: ProviderCredentials): TelephonyProvider {
  if (name === 'plivo') return new PlivoProvider(creds as PlivoCredentials);
  if (name === 'twilio') return new TwilioProvider(creds as TwilioCredentials);
  throw new Error(`Unknown voice provider: ${name}`);
}
