import nodemailer from 'nodemailer';
import type { EmailMessage, SendResult, EmailProvider } from './types.js';
import { signV4 } from './aws-sigv4.js';

interface SesConfig {
  access_key_id: string;
  secret_access_key: string;
  region: string;
}

/**
 * Amazon SES through its v2 HTTP API, signed with AWS Signature V4 (no SDK dependency).
 * The full email (headers such as List-Unsubscribe included) is built by nodemailer and sent raw,
 * so it looks exactly like an SMTP send. SES's MessageId is stored, which is what its bounce and
 * complaint notifications refer to.
 */
export class SesProvider implements EmailProvider {
  name = 'ses';
  private config: SesConfig;
  private composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });

  constructor(config: SesConfig) {
    if (!config.access_key_id || !config.secret_access_key || !config.region) {
      throw new Error('Amazon SES needs an access key ID, a secret access key and a region');
    }
    this.config = config;
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown) {
    const url = `https://email.${this.config.region}.amazonaws.com${path}`;
    const payload = body === undefined ? '' : JSON.stringify(body);
    const headers = signV4({
      method, url, region: this.config.region, service: 'ses',
      accessKeyId: this.config.access_key_id, secretAccessKey: this.config.secret_access_key,
      body: payload,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
    });
    const res = await fetch(url, { method, headers, body: body === undefined ? undefined : payload, signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { message: text.slice(0, 300) }; }
    if (!res.ok) {
      throw new Error(`Amazon SES ${res.status}: ${data?.message || data?.Message || res.statusText}`);
    }
    return data;
  }

  async send(message: EmailMessage): Promise<SendResult> {
    try {
      const built = await this.composer.sendMail({
        from: message.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        replyTo: message.reply_to,
        messageId: message.message_id,
        headers: message.headers,
      });
      const raw = (built.message as Buffer).toString('base64');
      const data = await this.call('POST', '/v2/email/outbound-emails', {
        Content: { Raw: { Data: raw } },
        Destination: { ToAddresses: [message.to] },
      });
      return { success: true, message_id: data?.MessageId, provider_response: data };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  async sendBatch(messages: EmailMessage[]): Promise<SendResult[]> {
    return Promise.all(messages.map((m) => this.send(m)));
  }

  /** Checks the keys and region by reading the account's sending quota. */
  async testConnection(): Promise<boolean> {
    try {
      await this.call('GET', '/v2/email/account');
      return true;
    } catch {
      return false;
    }
  }
}
