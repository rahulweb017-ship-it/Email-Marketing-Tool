import { describe, it, expect } from 'vitest';
import { parseDsn, classifyBounce, looksLikeBounce } from './dsn.utils.js';

const TRACE = '3f2b1c4d-5e6f-4a1b-8c9d-0e1f2a3b4c5d';
const CAMPAIGN = '59df76e4-aecb-4159-b054-7bc2c93fabed';
const CONTACT = '32e9f499-f2c6-45ec-83db-fd208d85ce15';

// Shortened from a real IronPort bounce in a customer's mailbox: status says only 5.0.0,
// the readable part says "User unknown".
const IRONPORT = `Delivered-To: info@sender-shop.example
Return-Path: <>
Message-Id: <b2bfb7$1rj3at@mx.gateway.example>
To: info@sender-shop.example
From: "Mail Delivery System" <IronPort@mx.gateway.example>
Subject: Delivery Status Notification (Failure)
MIME-Version: 1.0
Content-Type: multipart/report; report-type=delivery-status; boundary="B1"

--B1
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

The following message to <old.buyer@acme-pharma.example> was undeliverable.
The reason for the problem:
5.1.0 - Unknown address error 550-'5.1.1 <old.buyer@acme-pharma.example> User unkno=
wn; rejecting'

--B1
Content-Type: message/delivery-status

Reporting-MTA: dns; mx.gateway.example
Arrival-Date: 11 Dec 2026 19:05:02 +0530

Final-Recipient: rfc822; old.buyer@acme-pharma.example
Action: failed
Status: 5.0.0 (permanent failure)
Remote-MTA: dns; [192.0.2.10]

--B1
Content-Type: message/rfc822

Received-SPF: Pass (mx.gateway.example: domain of info@sender-shop.example designates 203.0.113.5)
Authentication-Results: mx.gateway.example; spf=Pass smtp.mailfrom=info@sender-shop.example;
Message-ID: <abc-123@sender-shop.example>
List-Unsubscribe: <https://app.example.com/unsubscribe/${CAMPAIGN}?contact_id=${CONTACT}&token=3f>
Subject: Offer

--B1--
`;

// Shortened from a real Outlook.com bounce: mailbox full, quoted-printable throughout.
const OUTLOOK_FULL = `Return-Path: <>
MIME-Version: 1.0
From: <postmaster@outlook.com>
To: <info@sender-group.example>
Content-Type: multipart/report; report-type=delivery-status;
\tboundary="B2"
Message-ID:
 <2e5c42b0-758c-4903-b9b0-fa1d2bf31ade@server.prod.outlook.example>
In-Reply-To: <fb36e5d2-5a77-10d9-b4e0-7cba4b1dab59@sender-group.example>
Subject: Undeliverable: !! Big sale

--B2
Content-Type: text/plain; charset="us-ascii"
Content-Transfer-Encoding: quoted-printable

Delivery has failed to these recipients or groups:

full.box@hotmail.com<mailto:full.box@hotmail.com>
The recipient's mailbox is full and can't accept messages now. Please try r=
esending your message later.

--B2
Content-Type: message/delivery-status

Reporting-MTA: dns;server.prod.outlook.example

Final-recipient: RFC822; full.box@hotmail.com
Action: failed
Status: 5.2.2
Diagnostic-code: smtp;554 5.2.2 mailbox full; STOREDRV.Deliver.Exception:QuotaExceededException

--B2
Content-Type: text/rfc822-headers

Authentication-Results: mx.microsoft.com 1; spf=pass dkim=pass dmarc=pass
List-Unsubscribe: <https://app.example.com/unsubscribe/${CAMPAIGN}?contact_id=${CONTACT}&token=3f>

--B2--
`;

// What Maddy itself writes when Gmail refuses the email at the door.
const MADDY_GMAIL_BLOCK = `Return-Path: <>
From: Mail Delivery Subsystem <MAILER-DAEMON@mail.example.com>
To: info@sender-shop.example
Subject: Undelivered Mail Returned to Sender
Content-Type: multipart/report; report-type=delivery-status; boundary="B3"

--B3
Content-Type: text/plain

This is the mail delivery system at mail.example.com.
Unfortunately, your message could not be delivered to one or more recipients.

--B3
Content-Type: message/delivery-status

Reporting-MTA: dns; mail.example.com

Final-Recipient: rfc822; some.clinic@gmail.com
Action: failed
Status: 5.7.1
Diagnostic-Code: smtp; 550 Gmail has detected that this message is likely suspicious due to the very low reputation of the sending domain.

Final-Recipient: rfc822; nobody.here@gmail.com
Action: failed
Status: 5.1.1
Diagnostic-Code: smtp; 550 The email account that you tried to reach does not exist.

--B3
Content-Type: text/rfc822-headers

Message-ID: <deadbeef@sender-shop.example>
X-Trace-Id: ${TRACE}
Subject: Offer

--B3--
`;

const PLAIN_REPLY = `From: Ravi <ravi@shop.in>
To: info@sender-shop.example
Subject: Re: Offer
Content-Type: text/plain

Please send the price list to ravi.sales@shop.in
`;

describe('looksLikeBounce', () => {
  it('spots bounce notices and leaves real replies alone', () => {
    expect(looksLikeBounce(IRONPORT)).toBe(true);
    expect(looksLikeBounce(OUTLOOK_FULL)).toBe(true);
    expect(looksLikeBounce(MADDY_GMAIL_BLOCK)).toBe(true);
    expect(looksLikeBounce(PLAIN_REPLY)).toBe(false);
    expect(parseDsn(PLAIN_REPLY)).toEqual([]);
  });
});

describe('parseDsn', () => {
  it('reads a gateway bounce whose real reason is only in the readable part', () => {
    const [b] = parseDsn(IRONPORT);
    expect(b.recipient).toBe('old.buyer@acme-pharma.example');
    expect(b.kind).toBe('hard');
    expect(b.messageId).toBe('<abc-123@sender-shop.example>');
    expect(b.campaignId).toBe(CAMPAIGN);
    expect(b.contactId).toBe(CONTACT);
  });

  it('treats a full mailbox as temporary, and uses In-Reply-To as the message id', () => {
    const [b] = parseDsn(OUTLOOK_FULL);
    expect(b.recipient).toBe('full.box@hotmail.com');
    expect(b.status).toBe('5.2.2');
    expect(b.kind).toBe('soft');
    expect(b.messageId).toBe('<fb36e5d2-5a77-10d9-b4e0-7cba4b1dab59@sender-group.example>');
    expect(b.contactId).toBe(CONTACT);
  });

  it('reads the unsubscribe link even when it is quoted-printable encoded', () => {
    const qp = OUTLOOK_FULL.replace(`contact_id=${CONTACT}`, `contact_id=3D${CONTACT.slice(0, 10)}=\n${CONTACT.slice(10)}`);
    expect(parseDsn(qp)[0]).toMatchObject({ campaignId: CAMPAIGN, contactId: CONTACT });
  });

  it('splits a report with several recipients and tells a reputation block from a dead address', () => {
    const list = parseDsn(MADDY_GMAIL_BLOCK);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ recipient: 'some.clinic@gmail.com', kind: 'block', traceId: TRACE });
    expect(list[0].diagnostic).toMatch(/low reputation/);
    expect(list[1]).toMatchObject({ recipient: 'nobody.here@gmail.com', kind: 'hard', status: '5.1.1' });
  });

  it('falls back to the readable text when there is no status report', () => {
    const raw = `From: MAILER-DAEMON@mx.shop.in
Subject: Undeliverable: Offer
Content-Type: text/plain

Your message to <old.buyer@shop.in> could not be delivered: 550 5.1.1 mailbox not found
`;
    expect(parseDsn(raw)).toEqual([expect.objectContaining({ recipient: 'old.buyer@shop.in', kind: 'hard', status: '5.1.1' })]);
  });

  it('ignores delivered/relayed entries', () => {
    const raw = MADDY_GMAIL_BLOCK.replace('Action: failed\nStatus: 5.7.1', 'Action: delivered\nStatus: 2.0.0');
    expect(parseDsn(raw).map((b) => b.recipient)).toEqual(['nobody.here@gmail.com']);
  });
});

describe('classifyBounce', () => {
  it('sorts reasons into hard / block / soft / other', () => {
    expect(classifyBounce('5.1.1', 'User unknown')).toBe('hard');
    expect(classifyBounce(null, '550 Recipient address rejected: Access denied')).toBe('hard');
    expect(classifyBounce('5.7.1', 'Message rejected as spam')).toBe('block');
    expect(classifyBounce('5.7.26', 'Unauthenticated email from shop.in is not accepted due to DMARC')).toBe('block');
    expect(classifyBounce('4.7.0', 'TSS04 Messages temporarily deferred')).toBe('soft');
    expect(classifyBounce('5.2.2', 'Mailbox full')).toBe('soft');
    expect(classifyBounce('5.0.0', 'Something went wrong')).toBe('other');
  });
});
