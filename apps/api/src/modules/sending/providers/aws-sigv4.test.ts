import { describe, expect, it } from 'vitest';
import { signV4 } from './aws-sigv4.js';

// From the AWS Signature Version 4 test suite ("get-vanilla")
const creds = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' };
const date = new Date('2015-08-30T12:36:00Z');

describe('signV4', () => {
  it('matches the AWS get-vanilla example', () => {
    const headers = signV4({ ...creds, method: 'GET', url: 'https://example.amazonaws.com/', region: 'us-east-1', service: 'service', date });
    expect(headers['x-amz-date']).toBe('20150830T123600Z');
    expect(headers.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, '
      + 'Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    );
  });

  it('signs extra headers and the body', () => {
    const a = signV4({ ...creds, method: 'POST', url: 'https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails', region: 'ap-south-1', service: 'ses', date, body: '{"a":1}', headers: { 'content-type': 'application/json' } });
    const b = signV4({ ...creds, method: 'POST', url: 'https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails', region: 'ap-south-1', service: 'ses', date, body: '{"a":2}', headers: { 'content-type': 'application/json' } });
    expect(a.Authorization).toContain('SignedHeaders=content-type;host;x-amz-date');
    expect(a.Authorization).not.toBe(b.Authorization);
    expect(a['content-type']).toBe('application/json');
  });
});
