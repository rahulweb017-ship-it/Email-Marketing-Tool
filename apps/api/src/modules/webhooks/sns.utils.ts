import crypto from 'crypto';

/** Fields Amazon SNS sends with every HTTP(S) delivery. */
export interface SnsMessage {
  Type: string;
  MessageId: string;
  TopicArn: string;
  Message: string;
  Timestamp: string;
  Subject?: string;
  Token?: string;
  SubscribeURL?: string;
  SignatureVersion: string;
  Signature: string;
  SigningCertURL: string;
}

const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;

/** True only for an https address on Amazon SNS's own domain, e.g. the cert or subscribe link. */
export function isAmazonSnsUrl(raw: unknown, opts: { pem?: boolean } = {}): boolean {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !SNS_HOST.test(u.hostname) || u.port) return false;
    return opts.pem ? u.pathname.endsWith('.pem') : true;
  } catch {
    return false;
  }
}

/** The exact text Amazon signed, built as described in the SNS "verify message signatures" docs. */
export function snsStringToSign(m: SnsMessage): string {
  const keys = m.Type === 'Notification'
    ? ['Message', 'MessageId', ...(m.Subject !== undefined ? ['Subject'] : []), 'Timestamp', 'TopicArn', 'Type']
    : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
  return keys.map((k) => `${k}\n${(m as unknown as Record<string, string>)[k] ?? ''}\n`).join('');
}

const certCache = new Map<string, string>();

/**
 * Checks that a message really comes from Amazon SNS: the signing certificate must be on Amazon's
 * domain and the signature must match. `fetchCert` is injectable for tests.
 */
export async function verifySnsMessage(
  m: SnsMessage,
  fetchCert: (url: string) => Promise<string> = async (url) => (await fetch(url)).text(),
): Promise<boolean> {
  if (!m || typeof m.Signature !== 'string' || !isAmazonSnsUrl(m.SigningCertURL, { pem: true })) return false;
  const algorithm = m.SignatureVersion === '2' ? 'RSA-SHA256' : m.SignatureVersion === '1' ? 'RSA-SHA1' : null;
  if (!algorithm) return false;
  try {
    let cert = certCache.get(m.SigningCertURL);
    if (!cert) {
      cert = await fetchCert(m.SigningCertURL);
      if (!/-----BEGIN (CERTIFICATE|PUBLIC KEY)-----/.test(cert)) return false;
      if (certCache.size > 50) certCache.clear();
      certCache.set(m.SigningCertURL, cert);
    }
    return crypto.createVerify(algorithm).update(snsStringToSign(m), 'utf8').verify(cert, m.Signature, 'base64');
  } catch {
    return false;
  }
}
