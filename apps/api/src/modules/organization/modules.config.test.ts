import { describe, expect, it } from 'vitest';
import { allowedWhenOff, effectiveModules, moduleSwitches, modulesForGoals } from './modules.config.js';

describe('effectiveModules', () => {
  it('treats untouched modules as on, so existing orgs see no change', () => {
    const m = effectiveModules({ whatsapp: true, voice: true }, {});
    expect(Object.values(m).every((s) => s.enabled)).toBe(true);
  });

  it('keeps plan-locked modules off even when the org switched them on', () => {
    const m = effectiveModules({ whatsapp: false }, { modules: { whatsapp: true } });
    expect(m.whatsapp).toEqual({ enabled: false, in_plan: false, switched_on: true });
    expect(m.voice.in_plan).toBe(false);
    expect(m.email.in_plan).toBe(true);
  });

  it('lets the org switch a module off', () => {
    const m = effectiveModules({ whatsapp: true }, { modules: { whatsapp: false, social: false } });
    expect(m.whatsapp.enabled).toBe(false);
    expect(m.whatsapp.in_plan).toBe(true);
    expect(m.social.enabled).toBe(false);
    expect(m.email.enabled).toBe(true);
  });

  it('copes with missing settings', () => {
    expect(effectiveModules(null, null).email.enabled).toBe(true);
  });
});

describe('modulesForGoals', () => {
  it('maps goals to modules without duplicates, in a fixed order', () => {
    expect(modulesForGoals(['leads', 'email'])).toEqual(['email', 'automations', 'leads']);
    expect(modulesForGoals(['store', 'whatsapp_chat'])).toEqual(['whatsapp']);
    expect(modulesForGoals(['nonsense'])).toEqual([]);
  });
});

describe('moduleSwitches', () => {
  it('stores only the switched-off modules', () => {
    expect(moduleSwitches({ email: true, whatsapp: false, junk: false } as any)).toEqual({ whatsapp: false });
  });
});

describe('allowedWhenOff', () => {
  it('allows reads and stopping things, blocks creating and editing', () => {
    expect(allowedWhenOff('GET', '/')).toBe(true);
    expect(allowedWhenOff('POST', '/abc/pause')).toBe(true);
    expect(allowedWhenOff('POST', '/abc/cancel?x=1')).toBe(true);
    expect(allowedWhenOff('POST', '/')).toBe(false);
    expect(allowedWhenOff('PATCH', '/abc')).toBe(false);
    expect(allowedWhenOff('DELETE', '/abc')).toBe(false);
    expect(allowedWhenOff('POST', '/abc/resume')).toBe(false);
  });
});
