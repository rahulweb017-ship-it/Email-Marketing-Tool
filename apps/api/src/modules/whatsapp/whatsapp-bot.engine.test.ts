import { describe, expect, it } from 'vitest';
import { continueBot, flowError, matchesKeyword, simpleReplyFlow, startBot, type BotFlow } from './whatsapp-bot.engine.js';

// Start → Menu (Price / Timings / Talk to us)
//   Price   → price message → tag → end
//   Timings → timings message (no options, flow ends)
//   Talk    → handoff
const flow: BotFlow = {
  nodes: [
    { id: 's', type: 'start', data: {} },
    { id: 'menu', type: 'message', data: { text: 'Hi! What do you need?', options: ['Price', 'Timings', 'Talk to us'] } },
    { id: 'price', type: 'message', data: { text: 'Plans start at ₹999.' } },
    { id: 'tag', type: 'action', data: { action: 'add_tag', tag_id: 't1' } },
    { id: 'end', type: 'action', data: { action: 'end' } },
    { id: 'hours', type: 'message', data: { text: 'Open 10am–7pm.' } },
    { id: 'human', type: 'action', data: { action: 'handoff' } },
  ],
  edges: [
    { id: '1', source: 's', target: 'menu', sourceHandle: 'next' },
    { id: '2', source: 'menu', target: 'price', sourceHandle: 'opt-0' },
    { id: '3', source: 'price', target: 'tag', sourceHandle: 'next' },
    { id: '4', source: 'tag', target: 'end', sourceHandle: 'next' },
    { id: '5', source: 'menu', target: 'hours', sourceHandle: 'opt-1' },
    { id: '6', source: 'menu', target: 'human', sourceHandle: 'opt-2' },
  ],
};

describe('chatbot engine', () => {
  it('starts with the first message and waits at its options', () => {
    const turn = startBot(flow);
    expect(turn.handled).toBe(true);
    expect(turn.outputs).toEqual([{ kind: 'message', text: 'Hi! What do you need?', media: null, options: ['Price', 'Timings', 'Talk to us'] }]);
    expect(turn.state).toEqual({ nodeId: 'menu', misses: 0 });
  });

  it('follows the picked option through messages and actions', () => {
    const turn = continueBot(flow, { nodeId: 'menu', misses: 0 }, '1');
    expect(turn.outputs).toEqual([
      { kind: 'message', text: 'Plans start at ₹999.', media: null, options: [] },
      { kind: 'add_tag', tag_id: 't1' },
    ]);
    expect(turn.state).toBeNull();
  });

  it('matches options by text and hands off to a person', () => {
    expect(continueBot(flow, { nodeId: 'menu', misses: 0 }, 'timings').outputs[0]).toMatchObject({ text: 'Open 10am–7pm.' });
    const turn = continueBot(flow, { nodeId: 'menu', misses: 0 }, 'Talk to us');
    expect(turn.outputs).toEqual([{ kind: 'handoff' }]);
    expect(turn.state).toBeNull();
  });

  it('asks again once, then gives up so the AI or a person can answer', () => {
    const first = continueBot(flow, { nodeId: 'menu', misses: 0 }, 'what about delivery?');
    expect(first.handled).toBe(true);
    expect(first.outputs[0]).toMatchObject({ kind: 'message', options: ['Price', 'Timings', 'Talk to us'] });
    expect(first.state).toEqual({ nodeId: 'menu', misses: 1 });
    const second = continueBot(flow, first.state!, 'delivery??');
    expect(second).toEqual({ handled: false, outputs: [], state: null });
  });

  it('ends quietly when an option leads nowhere, and survives loops', () => {
    const open: BotFlow = { ...flow, edges: flow.edges.filter((e) => e.id !== '5') };
    expect(continueBot(open, { nodeId: 'menu', misses: 0 }, '2')).toEqual({ handled: true, outputs: [], state: null });
    const loop: BotFlow = {
      nodes: [{ id: 's', type: 'start', data: {} }, { id: 'a', type: 'message', data: { text: 'again' } }],
      edges: [{ id: '1', source: 's', target: 'a', sourceHandle: 'next' }, { id: '2', source: 'a', target: 'a', sourceHandle: 'next' }],
    };
    expect(startBot(loop).outputs.length).toBe(1);
  });

  it('handles a menu of ten by number', () => {
    const opts = Array.from({ length: 10 }, (_, i) => `Item ${i + 1}`);
    const big: BotFlow = {
      nodes: [{ id: 's', type: 'start', data: {} }, { id: 'm', type: 'message', data: { text: 'Pick', options: opts } }, { id: 'x', type: 'message', data: { text: 'Ten!' } }],
      edges: [{ id: '1', source: 's', target: 'm', sourceHandle: 'next' }, { id: '2', source: 'm', target: 'x', sourceHandle: 'opt-9' }],
    };
    expect(continueBot(big, { nodeId: 'm', misses: 0 }, '10').outputs[0]).toMatchObject({ text: 'Ten!' });
  });
});

describe('keyword triggers', () => {
  it('matches whole messages or whole words', () => {
    expect(matchesKeyword('Hi!', ['hi', 'hello'], 'exact')).toBe(true);
    expect(matchesKeyword('hi there', ['hi'], 'exact')).toBe(false);
    expect(matchesKeyword('What is the price?', ['price'], 'contains')).toBe(true);
    expect(matchesKeyword('priceless', ['price'], 'contains')).toBe(false);
    expect(matchesKeyword('price list please', ['price list'], 'contains')).toBe(true);
    expect(matchesKeyword('नमस्ते', ['नमस्ते'], 'exact')).toBe(true);
    expect(matchesKeyword('', ['hi'], 'exact')).toBe(false);
  });
});

describe('flow validation', () => {
  it('accepts a good flow and a keyword reply', () => {
    expect(flowError(flow)).toBeNull();
    expect(flowError(simpleReplyFlow('Thanks!'))).toBeNull();
  });
  it('rejects broken flows', () => {
    expect(flowError({ nodes: [], edges: [] })).toMatch(/one Start/);
    expect(flowError({ ...flow, edges: flow.edges.filter((e) => e.id !== '1') })).toMatch(/Connect the Start/);
    const longOpt: BotFlow = { ...flow, nodes: flow.nodes.map((n) => (n.id === 'menu' ? { ...n, data: { ...n.data, options: ['This option is far too long'] } } : n)) };
    expect(flowError(longOpt)).toMatch(/too long/);
    const noTag: BotFlow = { ...flow, nodes: flow.nodes.map((n) => (n.id === 'tag' ? { ...n, data: { action: 'add_tag' as const } } : n)) };
    expect(flowError(noTag)).toMatch(/tag/);
  });
});
