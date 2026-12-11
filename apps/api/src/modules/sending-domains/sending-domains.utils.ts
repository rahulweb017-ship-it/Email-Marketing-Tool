/**
 * Pure helpers for "Rabbit Growth Mail" sending domains: which DNS records a
 * customer must add, and whether what is in their DNS is right.
 * No I/O here; the service does the DNS lookups. Unit tested.
 */

/** Domains people use for personal mail. Nobody can verify these, so refuse them up front. */
const PUBLIC_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'ymail.com', 'rocketmail.com',
  'hotmail.com', 'hotmail.co.in', 'outlook.com', 'outlook.in', 'live.com', 'live.in', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'rediffmail.com', 'rediff.com', 'protonmail.com',
  'proton.me', 'zoho.com', 'zohomail.com', 'zohomail.in', 'gmx.com', 'mail.com', 'yandex.com',
]);

export type DomainCheck = { ok: true; domain: string } | { ok: false; error: string };

/** "https://www.Shop.in/about" → "shop.in". Also accepts "offers@shop.in". */
export function normalizeDomain(input: string): DomainCheck {
  let d = String(input || '').trim().toLowerCase();
  if (d.includes('@')) d = d.slice(d.lastIndexOf('@') + 1);
  d = d.replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0].replace(/^www\./, '').replace(/\.$/, '');
  if (!d) return { ok: false, error: 'Enter your domain, for example yourshop.in' };
  if (d.length > 253 || !/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/.test(d) || !/\.[a-z]{2,}$/.test(d)) {
    return { ok: false, error: `"${input}" doesn't look like a domain. Enter it like yourshop.in` };
  }
  if (PUBLIC_MAIL_DOMAINS.has(d)) {
    return { ok: false, error: `You can't send bulk email as @${d}. Use your own business domain (for example yourshop.in). If you don't have one, you can buy one for a few hundred rupees from GoDaddy, Hostinger or BigRock.` };
  }
  return { ok: true, domain: d };
}

/** The SPF mechanism that authorises our mail server. */
export function ourSpfMechanism(opts: { ip?: string; include?: string }): string {
  if (opts.include) return `include:${opts.include}`;
  if (opts.ip) return opts.ip.includes(':') ? `ip6:${opts.ip}` : `ip4:${opts.ip}`;
  throw new Error('MAIL_SERVER_IP or MAIL_SPF_INCLUDE must be set');
}

/** TXT answers come back as arrays of strings (long records are split): join each one. */
export function joinTxt(records: string[][]): string[] {
  return records.map((parts) => parts.join(''));
}

const isSpf = (r: string) => /^\s*"?v=spf1(\s|$)/i.test(r);
const spfTerms = (r: string) => r.trim().replace(/^"|"$/g, '').split(/\s+/).filter(Boolean);

/**
 * The SPF record the customer should have: their current one with our server added
 * just before the "all" at the end, or a new one if they have none.
 * Several SPF records (invalid) are merged into one.
 */
export function buildSpfValue(existingTxt: string[], mechanism: string): string {
  const spfs = existingTxt.filter(isSpf);
  if (spfs.length === 0) return `v=spf1 ${mechanism} ~all`;
  const terms: string[] = [];
  let all = '';
  for (const rec of spfs) {
    for (const t of spfTerms(rec).slice(1)) {
      if (/^[-~?+]?all$/i.test(t)) { if (!all) all = t; continue; } // keep their own ending (~all or -all)
      if (/^redirect=/i.test(t)) continue; // a redirect stops the rest from being read; it can't stay in a merged record
      if (!terms.some((x) => x.toLowerCase() === t.toLowerCase())) terms.push(t);
    }
  }
  if (!terms.some((t) => t.toLowerCase() === mechanism.toLowerCase())) terms.push(mechanism);
  return ['v=spf1', ...terms, all || '~all'].join(' ');
}

export type RecordStatus = 'ok' | 'missing' | 'wrong' | 'warning';
export interface RecordCheck { status: RecordStatus; message: string; found: string[] }

/** SPF must be exactly one record and must include our server. */
export function checkSpf(existingTxt: string[], mechanism: string): RecordCheck {
  const spfs = existingTxt.filter(isSpf);
  if (spfs.length === 0) {
    return { status: 'missing', message: 'No SPF record found. Add the SPF record below.', found: [] };
  }
  if (spfs.length > 1) {
    return { status: 'wrong', message: `You have ${spfs.length} SPF records. A domain may only have one, so mail servers ignore all of them. Delete them and add the single combined record below.`, found: spfs };
  }
  const terms = spfTerms(spfs[0]).map((t) => t.toLowerCase());
  if (!terms.includes(mechanism.toLowerCase()) && !terms.includes(`+${mechanism.toLowerCase()}`)) {
    return { status: 'wrong', message: 'Your SPF record does not include our mail server yet. Replace it with the record below (it keeps everything you already have).', found: spfs };
  }
  return { status: 'ok', message: 'SPF is set up correctly.', found: spfs };
}

/** Public key without PEM armour or whitespace, as it goes in the p= tag. */
export function pemToDkimKey(pem: string): string {
  return pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, '').replace(/\s+/g, '');
}

export function dkimRecordValue(publicKeyBase64: string): string {
  return `v=DKIM1; k=rsa; p=${publicKeyBase64}`;
}

function dkimTag(record: string, tag: string): string | undefined {
  for (const part of record.replace(/"/g, '').split(';')) {
    const [k, ...v] = part.split('=');
    if (k?.trim().toLowerCase() === tag) return v.join('=').replace(/\s+/g, '');
  }
  return undefined;
}

/** The DKIM TXT at our selector must carry exactly our public key. */
export function checkDkim(selectorTxt: string[], publicKeyBase64: string): RecordCheck {
  const keys = selectorTxt.filter((r) => dkimTag(r, 'p') !== undefined);
  if (keys.length === 0) {
    return { status: 'missing', message: 'No DKIM record found yet. Add the DKIM record below. Check the Host carefully.', found: [] };
  }
  if (keys.some((r) => dkimTag(r, 'p') === publicKeyBase64)) {
    return { status: 'ok', message: 'DKIM is set up correctly.', found: keys };
  }
  return { status: 'wrong', message: 'A DKIM record is there, but the key does not match. Copy the whole Value again with the copy button. Some DNS panels cut long values short.', found: keys };
}

/** DMARC is recommended (Gmail and Yahoo expect it for bulk senders) but not required to send. */
export function checkDmarc(dmarcTxt: string[]): RecordCheck {
  const recs = dmarcTxt.filter((r) => /^\s*"?v=dmarc1/i.test(r));
  if (recs.length === 0) {
    return { status: 'warning', message: 'No DMARC record. Gmail and Yahoo expect one from bulk senders. Add the DMARC record below.', found: [] };
  }
  if (recs.length > 1) {
    return { status: 'warning', message: 'More than one DMARC record. Keep only one.', found: recs };
  }
  return { status: 'ok', message: 'DMARC is set up.', found: recs };
}

export interface DnsRecord {
  key: 'spf' | 'dkim' | 'dmarc';
  type: 'TXT';
  /** What to type in the Host / Name box ("@" = the domain itself). */
  host: string;
  /** The full name, for panels that want it. */
  fqdn: string;
  value: string;
  required: boolean;
  purpose: string;
}

export function recordsFor(input: {
  domain: string;
  selector: string;
  publicKeyBase64: string;
  existingRootTxt: string[];
  existingDmarcTxt: string[];
  mechanism: string;
}): DnsRecord[] {
  const { domain, selector } = input;
  const dmarcPresent = input.existingDmarcTxt.some((r) => /^\s*"?v=dmarc1/i.test(r));
  return [
    {
      key: 'spf', type: 'TXT', host: '@', fqdn: domain, required: true,
      value: buildSpfValue(input.existingRootTxt, input.mechanism),
      purpose: 'Tells inboxes that our server is allowed to send email for your domain.',
    },
    {
      key: 'dkim', type: 'TXT', host: `${selector}._domainkey`, fqdn: `${selector}._domainkey.${domain}`, required: true,
      value: dkimRecordValue(input.publicKeyBase64),
      purpose: 'A digital signature that proves the email really came from you and was not changed.',
    },
    {
      key: 'dmarc', type: 'TXT', host: '_dmarc', fqdn: `_dmarc.${domain}`, required: false,
      value: dmarcPresent ? input.existingDmarcTxt.find((r) => /^\s*"?v=dmarc1/i.test(r))! : `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
      purpose: dmarcPresent ? 'You already have DMARC. Nothing to change.' : 'Tells inboxes what to do with mail that fails the checks. Gmail and Yahoo expect it.',
    },
  ];
}

/** Verified = SPF and DKIM both pass. DMARC only warns. */
export function isVerified(checks: { spf: RecordCheck; dkim: RecordCheck }): boolean {
  return checks.spf.status === 'ok' && checks.dkim.status === 'ok';
}

/** The domain part of "Name <offers@shop.in>" or "offers@shop.in". */
export function fromDomain(from: string): string {
  const m = String(from || '').match(/<([^>]+)>/);
  const addr = (m ? m[1] : from).trim().toLowerCase();
  return addr.slice(addr.lastIndexOf('@') + 1);
}
