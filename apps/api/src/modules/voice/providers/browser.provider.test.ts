import { describe, expect, it } from 'vitest';
import { BrowserProvider } from './browser.provider.js';

const { stream } = new BrowserProvider();

describe('browser test line', () => {
  it('reads what the agent page sends', () => {
    expect(stream.parse('{"event":"start"}')).toEqual({ type: 'start', streamId: 'browser' });
    expect(stream.parse(JSON.stringify({ event: 'media', payload: Buffer.from([1, 2, 255]).toString('base64') })))
      .toEqual({ type: 'media', audio: Buffer.from([1, 2, 255]) });
    expect(stream.parse('{"event":"mark","name":"turn-3"}')).toEqual({ type: 'mark', name: 'turn-3' });
    expect(stream.parse('{"event":"stop"}')).toEqual({ type: 'stop' });
  });

  it('ignores junk', () => {
    expect(stream.parse('not json')).toEqual({ type: 'ignore' });
    expect(stream.parse('{"event":"media"}')).toEqual({ type: 'ignore' });
    expect(stream.parse('{"event":"other"}')).toEqual({ type: 'ignore' });
  });

  it('writes audio, clear and marks the page understands', () => {
    expect(JSON.parse(stream.play('browser', Buffer.from([9, 8])))).toEqual({ event: 'media', payload: Buffer.from([9, 8]).toString('base64') });
    expect(JSON.parse(stream.clear('browser'))).toEqual({ event: 'clear' });
    expect(JSON.parse(stream.mark('browser', 'end'))).toEqual({ event: 'mark', name: 'end' });
  });

  it('cannot transfer to a person', async () => {
    await expect(new BrowserProvider().transfer()).rejects.toThrow(/real phone call/);
  });
});
