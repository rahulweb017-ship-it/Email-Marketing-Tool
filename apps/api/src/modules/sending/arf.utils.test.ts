import { describe, it, expect } from 'vitest';
import { parseArf, looksLikeComplaint, isSpamComplaint } from './arf.utils.js';
import { looksLikeBounce } from './dsn.utils.js';

const TRACE = '3f2b6c1e-8a4d-4e7f-9b1c-2d3e4f5a6b7c';
const CAMPAIGN = '11111111-2222-4333-8444-555555555555';
const CONTACT = '66666666-7777-4888-9999-000000000000';

// Shape of a Yahoo / Microsoft JMRP report (RFC 5965).
const yahoo = [
  'From: Yahoo! Mail AntiSpam Feedback <feedback@arf.mail.yahoo.com>',
  'To: fbl@mail.rabbitgrowth.in',
  'Subject: FW: Diwali sale',
  'MIME-Version: 1.0',
  'Content-Type: multipart/report; report-type=feedback-report;',
  '\tboundary="----=_Part_1"',
  '',
  '------=_Part_1',
  'Content-Type: text/plain; charset=us-ascii',
  '',
  'This is an email abuse report for an email message received from IP 95.111.235.161',
  '',
  '------=_Part_1',
  'Content-Type: message/feedback-report',
  '',
  'Feedback-Type: abuse',
  'User-Agent: Yahoo!-Mail-Feedback/2.0',
  'Version: 0.1',
  'Original-Mail-From: <info@shop.in>',
  'Original-Rcpt-To: <Priya@yahoo.com>',
  'Received-Date: Mon, 14 Dec 2026 10:00:00 +0000',
  'Source-IP: 95.111.235.161',
  '',
  '------=_Part_1',
  'Content-Type: message/rfc822',
  '',
  'From: Shop <info@shop.in>',
  'To: priya@yahoo.com',
  'Subject: Diwali sale',
  'Message-ID: <abc123@shop.in>',
  `X-Trace-Id: ${TRACE}`,
  `List-Unsubscribe: <https://app.rabbitgrowth.in/unsubscribe/${CAMPAIGN}?contact_id=3D${CONTACT}&token=3Dxyz>`,
  '',
  'Big sale!',
  '------=_Part_1--',
].join('\r\n');

describe('parseArf', () => {
  it('reads a Yahoo-style report', () => {
    expect(looksLikeComplaint(yahoo)).toBe(true);
    expect(parseArf(yahoo)).toEqual({
      feedbackType: 'abuse',
      recipient: 'priya@yahoo.com',
      traceId: TRACE,
      messageId: '<abc123@shop.in>',
      campaignId: CAMPAIGN,
      contactId: CONTACT,
      reporter: 'Yahoo!-Mail-Feedback/2.0',
    });
  });

  it('is not mistaken for a bounce', () => {
    expect(looksLikeBounce(yahoo)).toBe(false);
  });

  it('works when the recipient is redacted (Microsoft)', () => {
    const ms = yahoo.replace('Original-Rcpt-To: <Priya@yahoo.com>', 'Original-Rcpt-To: redacted');
    const c = parseArf(ms)!;
    expect(c.recipient).toBeNull();
    expect(c.traceId).toBe(TRACE);
  });

  it('only abuse/fraud count as spam complaints', () => {
    expect(isSpamComplaint(parseArf(yahoo)!)).toBe(true);
    expect(isSpamComplaint(parseArf(yahoo.replace('Feedback-Type: abuse', 'Feedback-Type: not-spam'))!)).toBe(false);
  });

  it('ignores ordinary mail and bounces', () => {
    expect(parseArf('From: a@b.com\r\nSubject: hi\r\n\r\nhello')).toBeNull();
    const dsn = 'From: MAILER-DAEMON@x.com\r\nContent-Type: multipart/report; report-type=delivery-status; boundary=x\r\n\r\n--x\r\n';
    expect(parseArf(dsn)).toBeNull();
  });
});
