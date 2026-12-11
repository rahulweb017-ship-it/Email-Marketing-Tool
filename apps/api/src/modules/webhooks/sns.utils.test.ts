import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { isAmazonSnsUrl, snsStringToSign, verifySnsMessage, type SnsMessage } from './sns.utils.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const CERT_URL = 'https://sns.ap-south-1.amazonaws.com/SimpleNotificationService-abc.pem';

function signed(m: Omit<SnsMessage, 'Signature' | 'SignatureVersion' | 'SigningCertURL'>, version = '2'): SnsMessage {
  const base = { ...m, SignatureVersion: version, SigningCertURL: CERT_URL, Signature: '' } as SnsMessage;
  base.Signature = crypto.createSign(version === '2' ? 'RSA-SHA256' : 'RSA-SHA1').update(snsStringToSign(base)).sign(privateKey, 'base64');
  return base;
}

const notification = {
  Type: 'Notification', MessageId: 'm-1', TopicArn: 'arn:aws:sns:ap-south-1:1:ses', Timestamp: '2026-12-10T10:00:00.000Z',
  Message: JSON.stringify({ notificationType: 'Bounce', mail: { messageId: 'abc' } }),
};

describe('isAmazonSnsUrl', () => {
  it('accepts only https links on Amazon SNS', () => {
    expect(isAmazonSnsUrl(CERT_URL, { pem: true })).toBe(true);
    expect(isAmazonSnsUrl('https://sns.cn-north-1.amazonaws.com.cn/Sub?Action=ConfirmSubscription')).toBe(true);
    expect(isAmazonSnsUrl('http://sns.us-east-1.amazonaws.com/x.pem', { pem: true })).toBe(false);
    expect(isAmazonSnsUrl('https://evil.com/sns.us-east-1.amazonaws.com/x.pem', { pem: true })).toBe(false);
    expect(isAmazonSnsUrl('https://sns.us-east-1.amazonaws.com.evil.com/x.pem', { pem: true })).toBe(false);
    expect(isAmazonSnsUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAmazonSnsUrl('https://sns.us-east-1.amazonaws.com/cert.txt', { pem: true })).toBe(false);
    expect(isAmazonSnsUrl(undefined)).toBe(false);
  });
});

describe('snsStringToSign', () => {
  it('includes Subject only when present', () => {
    expect(snsStringToSign(signed(notification))).not.toContain('Subject');
    expect(snsStringToSign(signed({ ...notification, Subject: 'Hi' }))).toContain('Subject\nHi\n');
  });

  it('uses the subscription fields for confirmations', () => {
    const s = snsStringToSign(signed({ ...notification, Type: 'SubscriptionConfirmation', Token: 't', SubscribeURL: 'https://sns.x.amazonaws.com/?a=1' }));
    expect(s).toContain('SubscribeURL\nhttps://sns.x.amazonaws.com/?a=1\n');
    expect(s).toContain('Token\nt\n');
  });
});

describe('verifySnsMessage', () => {
  const fetchCert = async () => publicPem;

  it('accepts a correctly signed message (signature versions 1 and 2)', async () => {
    expect(await verifySnsMessage(signed(notification, '2'), fetchCert)).toBe(true);
    expect(await verifySnsMessage(signed({ ...notification, MessageId: 'm-2' }, '1'), fetchCert)).toBe(true);
  });

  it('rejects a tampered message', async () => {
    const m = signed(notification);
    expect(await verifySnsMessage({ ...m, Message: m.Message.replace('Bounce', 'Complaint') }, fetchCert)).toBe(false);
  });

  it('rejects a certificate that is not on Amazon', async () => {
    const m = signed(notification);
    expect(await verifySnsMessage({ ...m, SigningCertURL: 'https://attacker.example/cert.pem' }, fetchCert)).toBe(false);
  });

  it('rejects an unknown signature version', async () => {
    expect(await verifySnsMessage({ ...signed(notification), SignatureVersion: '3' }, fetchCert)).toBe(false);
  });
});
