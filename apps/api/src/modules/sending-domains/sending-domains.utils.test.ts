import { describe, it, expect } from 'vitest';
import {
  normalizeDomain, ourSpfMechanism, buildSpfValue, checkSpf, checkDkim, checkDmarc,
  pemToDkimKey, joinTxt, recordsFor, isVerified, fromDomain,
} from './sending-domains.utils.js';

const MECH = 'ip4:95.111.235.161';
const KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAabc123';

describe('normalizeDomain', () => {
  it('cleans up what people type', () => {
    expect(normalizeDomain('https://www.Shop.in/about')).toEqual({ ok: true, domain: 'shop.in' });
    expect(normalizeDomain('offers@Shop.co.in')).toEqual({ ok: true, domain: 'shop.co.in' });
    expect(normalizeDomain(' mail.shop.in. ')).toEqual({ ok: true, domain: 'mail.shop.in' });
  });
  it('refuses junk and personal mail domains', () => {
    expect(normalizeDomain('').ok).toBe(false);
    expect(normalizeDomain('shop').ok).toBe(false);
    expect(normalizeDomain('-bad-.in').ok).toBe(false);
    expect(normalizeDomain('me@gmail.com').ok).toBe(false);
    expect(normalizeDomain('yahoo.co.in').ok).toBe(false);
  });
});

describe('ourSpfMechanism', () => {
  it('uses include when set, else the IP', () => {
    expect(ourSpfMechanism({ ip: '95.111.235.161' })).toBe(MECH);
    expect(ourSpfMechanism({ ip: '95.111.235.161', include: '_spf.rabbitgrowth.si' })).toBe('include:_spf.rabbitgrowth.si');
    expect(ourSpfMechanism({ ip: '2001:db8::1' })).toBe('ip6:2001:db8::1');
    expect(() => ourSpfMechanism({})).toThrow();
  });
});

describe('buildSpfValue', () => {
  it('creates a record when there is none', () => {
    expect(buildSpfValue(['google-site-verification=x'], MECH)).toBe(`v=spf1 ${MECH} ~all`);
  });
  it('adds our server before the existing all and keeps -all', () => {
    expect(buildSpfValue(['v=spf1 include:spf.protection.outlook.com -all'], MECH))
      .toBe(`v=spf1 include:spf.protection.outlook.com ${MECH} -all`);
  });
  it('does not add us twice', () => {
    expect(buildSpfValue([`v=spf1 mx ${MECH} ~all`], MECH)).toBe(`v=spf1 mx ${MECH} ~all`);
  });
  it('merges two SPF records into one', () => {
    expect(buildSpfValue(['v=spf1 mx ~all', 'v=spf1 mx ip4:1.2.3.4'], MECH)).toBe(`v=spf1 mx ip4:1.2.3.4 ${MECH} ~all`);
  });
  it('drops a redirect, which cannot sit in a merged record', () => {
    expect(buildSpfValue(['v=spf1 redirect=_spf.host.com'], MECH)).toBe(`v=spf1 ${MECH} ~all`);
  });
});

describe('checkSpf', () => {
  it('missing / two records / not included / ok', () => {
    expect(checkSpf([], MECH).status).toBe('missing');
    expect(checkSpf(['v=spf1 mx ~all', `v=spf1 ${MECH}`], MECH).status).toBe('wrong');
    expect(checkSpf(['v=spf1 include:spf.protection.outlook.com -all'], MECH).status).toBe('wrong');
    expect(checkSpf([`v=spf1 mx ${MECH} -all`], MECH).status).toBe('ok');
    expect(checkSpf([`v=spf1 +${MECH} ~all`], MECH).status).toBe('ok');
  });
});

describe('checkDkim', () => {
  it('matches the key even when split or spaced', () => {
    const split = joinTxt([['v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOC', 'AQ8AMIIBCgKCAQEAabc123']]);
    expect(checkDkim(split, KEY).status).toBe('ok');
    expect(checkDkim([`v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0B AQEFAAOCAQ8AMIIBCgKCAQEAabc123`], KEY).status).toBe('ok');
  });
  it('missing / wrong key', () => {
    expect(checkDkim([], KEY).status).toBe('missing');
    expect(checkDkim(['v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAab'], KEY).status).toBe('wrong');
  });
  it('strips PEM armour', () => {
    expect(pemToDkimKey('-----BEGIN PUBLIC KEY-----\nAAA\nBBB\n-----END PUBLIC KEY-----\n')).toBe('AAABBB');
  });
});

describe('checkDmarc', () => {
  it('only warns', () => {
    expect(checkDmarc([]).status).toBe('warning');
    expect(checkDmarc(['v=DMARC1; p=none']).status).toBe('ok');
  });
});

describe('recordsFor', () => {
  it('builds the three records, keeping an existing DMARC', () => {
    const recs = recordsFor({ domain: 'shop.in', selector: 'rgabc123', publicKeyBase64: KEY, existingRootTxt: [], existingDmarcTxt: ['v=DMARC1; p=reject'], mechanism: MECH });
    expect(recs.map((r) => r.host)).toEqual(['@', 'rgabc123._domainkey', '_dmarc']);
    expect(recs[1].fqdn).toBe('rgabc123._domainkey.shop.in');
    expect(recs[1].value).toBe(`v=DKIM1; k=rsa; p=${KEY}`);
    expect(recs[2].value).toBe('v=DMARC1; p=reject');
  });
});

describe('isVerified / fromDomain', () => {
  it('needs SPF and DKIM', () => {
    const ok = { status: 'ok' as const, message: '', found: [] };
    const bad = { status: 'missing' as const, message: '', found: [] };
    expect(isVerified({ spf: ok, dkim: ok })).toBe(true);
    expect(isVerified({ spf: ok, dkim: bad })).toBe(false);
  });
  it('reads the domain from a From header', () => {
    expect(fromDomain('Shop <Offers@Shop.in>')).toBe('shop.in');
    expect(fromDomain('info@shop.in')).toBe('shop.in');
  });
});
