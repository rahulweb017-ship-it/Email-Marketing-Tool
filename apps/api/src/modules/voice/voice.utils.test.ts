import { describe, expect, it } from 'vitest';
import {
  billedMinutes, canTransition, clampWindow, cleanForSpeech, dialSlots, fillTemplate, istMinutes,
  mapProviderStatus, retryDecision, splitSentences, takeSentences, ttsModelFor, voiceFor, whatsappMediaFromUrl, withinWindow,
} from './voice.utils.js';

describe('voices', () => {
  it('picks the model from the voice name', () => {
    expect(ttsModelFor('simran_enhi_customer', 'bulbul:v3')).toBe('bulbul:v4-flash');
    expect(ttsModelFor('priya', 'bulbul:v3')).toBe('bulbul:v3');
  });
  it('uses the chosen voice, then a Flash default for the language', () => {
    expect(voiceFor({ 'hi-IN': 'priya' }, 'hi-IN', 'hi-IN')).toBe('priya');
    expect(voiceFor({ 'hi-IN': 'priya' }, 'te-IN', 'hi-IN')).toBe('kavitha_te_conversation');
    expect(voiceFor({}, 'xx-XX', 'en-IN')).toBe('simran_enhi_customer');
    expect(voiceFor({ 'en-IN': 'neha' }, 'xx-XX', 'en-IN')).toBe('neha');
  });
});

describe('splitSentences', () => {
  it('splits a finished greeting and keeps the last sentence', () => {
    expect(splitSentences('नमस्ते राहुल जी, मैं सिमरन बोल रही हूँ। क्या आपके पास दो मिनट हैं?'))
      .toEqual(['नमस्ते राहुल जी, मैं सिमरन बोल रही हूँ।', 'क्या आपके पास दो मिनट हैं?']);
    expect(splitSentences('Hi there, this is Simran')).toEqual(['Hi there, this is Simran']);
    expect(splitSentences('  ')).toEqual([]);
  });
});

// 2026-11-27 10:30 IST = 05:00 UTC
const IST_1030 = new Date('2026-11-27T05:00:00Z');
const IST_2130 = new Date('2026-11-27T16:00:00Z');
const IST_0830 = new Date('2026-11-27T03:00:00Z');

describe('calling window', () => {
  it('reads India time', () => {
    expect(istMinutes(IST_1030)).toBe(10 * 60 + 30);
  });

  it('allows calls inside the window only', () => {
    expect(withinWindow(IST_1030, '09:00', '21:00')).toBe(true);
    expect(withinWindow(IST_2130, '09:00', '21:00')).toBe(false);
    expect(withinWindow(IST_0830, '09:00', '21:00')).toBe(false);
  });

  it('clamps campaign windows to 09:00-21:00', () => {
    expect(clampWindow('07:00', '23:00')).toEqual({ start: '09:00', end: '21:00' });
    expect(clampWindow('10:00', '18:30')).toEqual({ start: '10:00', end: '18:30' });
    expect(clampWindow('22:00', '23:00')).toEqual({ start: '09:00', end: '21:00' });
  });
});

describe('status handling', () => {
  it('maps Plivo and Twilio statuses', () => {
    expect(mapProviderStatus('plivo', 'in-progress')).toBe('in_progress');
    expect(mapProviderStatus('plivo', 'timeout')).toBe('no_answer');
    expect(mapProviderStatus('plivo', 'cancel')).toBe('canceled');
    expect(mapProviderStatus('twilio', 'no-answer')).toBe('no_answer');
    expect(mapProviderStatus('twilio', 'initiated')).toBe('dialing');
    expect(mapProviderStatus('twilio', 'weird')).toBeNull();
  });

  it('never moves backwards or out of a final state', () => {
    expect(canTransition('ringing', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'ringing')).toBe(false);
    expect(canTransition('completed', 'failed')).toBe(false);
    expect(canTransition('dialing', 'busy')).toBe(true);
  });
});

describe('retries and billing', () => {
  it('retries no-answer and busy until attempts run out', () => {
    const r = retryDecision('no_answer', 1, 3, 30, IST_1030);
    expect(r.retry).toBe(true);
    if (r.retry) expect(r.at.getTime() - IST_1030.getTime()).toBe(30 * 60_000);
    expect(retryDecision('no_answer', 3, 3, 30, IST_1030).retry).toBe(false);
    expect(retryDecision('completed', 1, 3, 30, IST_1030).retry).toBe(false);
    expect(retryDecision('failed', 1, 3, 30, IST_1030).retry).toBe(false);
  });

  it('bills per started minute', () => {
    expect(billedMinutes(0)).toBe(0);
    expect(billedMinutes(null)).toBe(0);
    expect(billedMinutes(1)).toBe(1);
    expect(billedMinutes(60)).toBe(1);
    expect(billedMinutes(61)).toBe(2);
  });

  it('respects org and campaign concurrency', () => {
    expect(dialSlots(5, 2, null, 0)).toBe(3);
    expect(dialSlots(5, 2, 2, 1)).toBe(1);
    expect(dialSlots(2, 3, 5, 0)).toBe(0);
  });
});

describe('takeSentences', () => {
  it('splits finished sentences and keeps the tail', () => {
    const r = takeSentences('Namaste Rahul ji, kaise hain aap? Main Priya bol rahi');
    expect(r.sentences).toEqual(['Namaste Rahul ji, kaise hain aap?']);
    expect(r.rest).toBe('Main Priya bol rahi');
  });

  it('handles the Devanagari danda', () => {
    const r = takeSentences('मैं प्रिया बोल रही हूँ। आपका दिन कैसा है? ');
    expect(r.sentences).toEqual(['मैं प्रिया बोल रही हूँ।', 'आपका दिन कैसा है?']);
  });

  it('waits when punctuation is the last character (could be a decimal)', () => {
    const r = takeSentences('The price is Rs 4.');
    expect(r.sentences).toEqual([]);
    expect(r.rest).toBe('The price is Rs 4.');
  });

  it('joins very short sentences with the next one', () => {
    const r = takeSentences('Ok. That works for me, thank you! ');
    expect(r.sentences).toEqual(['Ok. That works for me, thank you!']);
  });
});

describe('text helpers', () => {
  it('fills greeting placeholders with fallbacks', () => {
    expect(fillTemplate('Hello {{first_name|there}}, this is Priya.', { first_name: 'Asha' })).toBe('Hello Asha, this is Priya.');
    expect(fillTemplate('Hello {{first_name|there}}, this is Priya.', {})).toBe('Hello there, this is Priya.');
    expect(fillTemplate('Hi {{first_name}}, Priya here.', {})).toBe('Hi, Priya here.');
  });

  it('strips markdown before speech', () => {
    expect(cleanForSpeech('**Yes!** see [our site](https://x.y)')).toBe('Yes! see our site');
  });
});

describe('whatsappMediaFromUrl', () => {
  it('sends pictures as images', () => {
    expect(whatsappMediaFromUrl('https://cdn.example.com/offer.JPG')).toEqual({ type: 'image', url: 'https://cdn.example.com/offer.JPG' });
  });
  it('sends PDFs and unknown files as named documents', () => {
    expect(whatsappMediaFromUrl('https://x.in/files/Price%20List.pdf?v=2')).toEqual({ type: 'document', url: 'https://x.in/files/Price%20List.pdf?v=2', filename: 'Price List.pdf' });
    expect(whatsappMediaFromUrl('https://x.in/')?.filename).toBe('document');
  });
  it('ignores missing or broken links', () => {
    expect(whatsappMediaFromUrl(null)).toBeNull();
    expect(whatsappMediaFromUrl('not a url')).toBeNull();
  });
});
