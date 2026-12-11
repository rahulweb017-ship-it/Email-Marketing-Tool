import nodemailer from 'nodemailer';
import { db } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { decrypt } from '../secret.js';
import { fromDomain } from '../../sending-domains/sending-domains.utils.js';
import type { EmailMessage, SendResult, EmailProvider } from './types.js';

/**
 * "Rabbit Growth Mail": sends through our own mail server. Mail goes to a relay that listens on
 * localhost only (Maddy, MAIL_RELAY_HOST:MAIL_RELAY_PORT), so this provider is what decides who
 * may send as which domain: only domains the org has verified, each signed with its own DKIM key.
 */

let relay: nodemailer.Transporter | null = null;
function getRelay() {
  relay ??= nodemailer.createTransport({
    host: env.MAIL_RELAY_HOST,
    port: env.MAIL_RELAY_PORT,
    secure: false,
    ignoreTLS: true, // localhost hop
    pool: true,
    maxConnections: 5,
    maxMessages: 500,
  });
  return relay;
}

interface SigningKey { domain: string; selector: string; privateKey: string }
const keyCache = new Map<string, { key: SigningKey | null; at: number }>();
const KEY_TTL_MS = 5 * 60_000;

async function signingKey(orgId: string, domain: string): Promise<SigningKey | null> {
  const cacheKey = `${orgId}:${domain}`;
  const hit = keyCache.get(cacheKey);
  if (hit && Date.now() - hit.at < KEY_TTL_MS) return hit.key;
  const row = await db('sending_domains').where({ org_id: orgId, domain, status: 'verified' }).first();
  const key = row ? { domain, selector: row.dkim_selector as string, privateKey: decrypt(row.dkim_private_key_encrypted as string) } : null;
  keyCache.set(cacheKey, { key, at: Date.now() });
  return key;
}

export function notVerifiedMessage(domain: string) {
  return `@${domain} is not a verified sending domain. Verify it in Settings → Email setup, or send from a domain that is verified.`;
}

export class RabbitProvider implements EmailProvider {
  name = 'rabbit';

  constructor(private orgId: string) {}

  async send(message: EmailMessage): Promise<SendResult> {
    const domain = fromDomain(message.from);
    try {
      const key = await signingKey(this.orgId, domain);
      if (!key) return { success: false, error: notVerifiedMessage(domain) };
      const info = await getRelay().sendMail({
        from: message.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        replyTo: message.reply_to,
        messageId: message.message_id,
        headers: message.headers,
        dkim: { domainName: key.domain, keySelector: key.selector, privateKey: key.privateKey },
      });
      return { success: true, message_id: info.messageId };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  async sendBatch(messages: EmailMessage[]): Promise<SendResult[]> {
    return Promise.all(messages.map((m) => this.send(m)));
  }

  async testConnection(): Promise<boolean> {
    const [{ count }] = await db('sending_domains').where({ org_id: this.orgId, status: 'verified' }).count('* as count');
    if (Number(count) === 0) throw new Error('No verified domain yet. Add and verify your domain in Settings → Email setup.');
    try {
      await getRelay().verify();
      return true;
    } catch {
      throw new Error('Our mail server is not answering right now. Please try again shortly or contact support.');
    }
  }
}
