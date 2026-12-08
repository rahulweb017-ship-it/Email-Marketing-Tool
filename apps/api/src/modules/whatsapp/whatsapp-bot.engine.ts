// The chatbot engine: pure functions from (flow, state, customer text) to what the bot should do next.
// The inbound handler applies the outputs (queue messages, tag, hand off...); the builder's Test panel
// shows them without sending anything. Keep this file free of DB and network access.
import { matchButtonReply } from './whatsapp.utils.js';

export const MAX_BOT_OPTIONS = 10;
/** Unanswerable replies in a row before the bot gives up and lets the AI / a person take over. */
export const MAX_BOT_MISSES = 2;
/** A bot conversation left this long is over; the next message starts fresh. */
export const BOT_SESSION_MS = 60 * 60 * 1000;
const MAX_STEPS_PER_TURN = 20;

export type BotAction = 'add_tag' | 'add_to_list' | 'handoff' | 'ai' | 'end';

export interface BotNode {
  id: string;
  type: 'start' | 'message' | 'action';
  position?: { x: number; y: number };
  data: {
    text?: string;
    media?: { type: 'image' | 'document' | 'video'; url: string; filename?: string } | null;
    /** Options the customer picks from; each has its own outgoing edge (sourceHandle "opt-<index>") */
    options?: string[];
    action?: BotAction;
    tag_id?: string | null;
    list_id?: string | null;
  };
}

export interface BotEdge {
  id: string;
  source: string;
  target: string;
  /** "next" for start/action/option-less messages, "opt-<index>" for a message option */
  sourceHandle?: string | null;
}

export interface BotFlow { nodes: BotNode[]; edges: BotEdge[] }

export interface BotState { nodeId: string; misses: number }

export type BotOutput =
  | { kind: 'message'; text: string; media?: BotNode['data']['media']; options: string[] }
  | { kind: 'add_tag'; tag_id: string }
  | { kind: 'add_to_list'; list_id: string }
  | { kind: 'handoff' }
  | { kind: 'ai' };

export interface BotTurn {
  /** false = the bot had nothing to say; let the AI / inbox handle the message as usual */
  handled: boolean;
  outputs: BotOutput[];
  /** Where the bot waits for the customer's next reply; null = the bot conversation is over */
  state: BotState | null;
}

const options = (node: BotNode) => (node.data.options || []).map((o) => String(o).trim()).filter(Boolean);

function next(flow: BotFlow, from: string, handle: string): BotNode | null {
  const edge = flow.edges.find((e) => e.source === from && (e.sourceHandle || 'next') === handle);
  return edge ? flow.nodes.find((n) => n.id === edge.target) || null : null;
}

/** Walk from a node, collecting outputs, until the bot needs an answer or the flow ends. */
function run(flow: BotFlow, start: BotNode | null): Omit<BotTurn, 'handled'> {
  const outputs: BotOutput[] = [];
  // A step reached twice in one turn means the flow loops without asking anything: stop
  const visited = new Set<string>();
  let node = start;
  for (let steps = 0; node && steps < MAX_STEPS_PER_TURN && !visited.has(node.id); steps++) {
    visited.add(node.id);
    if (node.type === 'message') {
      const opts = options(node);
      if (node.data.text?.trim() || node.data.media?.url) {
        outputs.push({ kind: 'message', text: node.data.text?.trim() || '', media: node.data.media?.url ? node.data.media : null, options: opts });
      }
      if (opts.length) return { outputs, state: { nodeId: node.id, misses: 0 } };
      node = next(flow, node.id, 'next');
    } else if (node.type === 'action') {
      const a = node.data.action;
      if (a === 'add_tag' && node.data.tag_id) outputs.push({ kind: 'add_tag', tag_id: node.data.tag_id });
      if (a === 'add_to_list' && node.data.list_id) outputs.push({ kind: 'add_to_list', list_id: node.data.list_id });
      if (a === 'handoff') { outputs.push({ kind: 'handoff' }); return { outputs, state: null }; }
      if (a === 'ai') { outputs.push({ kind: 'ai' }); return { outputs, state: null }; }
      if (a === 'end') return { outputs, state: null };
      node = next(flow, node.id, 'next');
    } else {
      node = next(flow, node.id, 'next');
    }
  }
  return { outputs, state: null };
}

/** The customer sent a trigger keyword: begin at the Start step. */
export function startBot(flow: BotFlow): BotTurn {
  const start = flow.nodes.find((n) => n.type === 'start');
  if (!start) return { handled: false, outputs: [], state: null };
  const turn = run(flow, start);
  return { handled: turn.outputs.length > 0 || !!turn.state, ...turn };
}

/** The customer answered while the bot was waiting at a question. */
export function continueBot(flow: BotFlow, state: BotState, text: string | null): BotTurn {
  const node = flow.nodes.find((n) => n.id === state.nodeId);
  if (!node || node.type !== 'message') return { handled: false, outputs: [], state: null };
  const opts = options(node);
  const choice = matchButtonReply(text, opts);
  if (choice) {
    const target = next(flow, node.id, `opt-${opts.indexOf(choice)}`);
    return { handled: true, ...run(flow, target) };
  }
  if (state.misses + 1 >= MAX_BOT_MISSES) return { handled: false, outputs: [], state: null };
  return {
    handled: true,
    outputs: [{ kind: 'message', text: "Sorry, I didn't catch that. Please pick one of these:", options: opts }],
    state: { nodeId: node.id, misses: state.misses + 1 },
  };
}

// ── Triggers ──

function words(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/** Does the message trigger this bot? "exact": the whole message is a keyword. "contains": a keyword appears as whole words. */
export function matchesKeyword(text: string | null | undefined, keywords: string[], mode: 'exact' | 'contains'): boolean {
  if (!text) return false;
  const msg = words(text);
  if (!msg) return false;
  return keywords.map(words).filter(Boolean).some((k) => (mode === 'exact' ? msg === k : ` ${msg} `.includes(` ${k} `)));
}

// ── Validation (editor save) ──

/** Problems that would make the flow misbehave, or null. */
export function flowError(flow: BotFlow): string | null {
  const starts = flow.nodes.filter((n) => n.type === 'start');
  if (starts.length !== 1) return 'A chatbot needs exactly one Start step';
  const ids = new Set(flow.nodes.map((n) => n.id));
  if (ids.size !== flow.nodes.length) return 'Two steps share the same id';
  for (const e of flow.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) return 'A connection points at a step that no longer exists';
  }
  if (!next(flow, starts[0].id, 'next')) return 'Connect the Start step to the first message';
  for (const n of flow.nodes) {
    if (n.type === 'message') {
      const opts = options(n);
      if (!n.data.text?.trim() && !n.data.media?.url) return 'Every message step needs some text or a file';
      if (opts.length > MAX_BOT_OPTIONS) return `A message can have at most ${MAX_BOT_OPTIONS} options`;
      const limit = opts.length > 3 ? 24 : 20;
      const long = opts.find((o) => o.length > limit);
      if (long) return `Option "${long}" is too long (max ${limit} characters${opts.length > 3 ? ' in a list of more than 3' : ''})`;
      if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return 'Options in one message must be different';
    }
    if (n.type === 'action') {
      if (!n.data.action) return 'Choose what each Action step does';
      if (n.data.action === 'add_tag' && !n.data.tag_id) return 'Pick the tag to add';
      if (n.data.action === 'add_to_list' && !n.data.list_id) return 'Pick the list to add to';
    }
  }
  return null;
}

/** A keyword reply: Start → one message. */
export function simpleReplyFlow(text: string, media?: BotNode['data']['media']): BotFlow {
  return {
    nodes: [
      { id: 'start', type: 'start', position: { x: 250, y: 0 }, data: {} },
      { id: 'reply', type: 'message', position: { x: 250, y: 150 }, data: { text, media: media || null, options: [] } },
    ],
    edges: [{ id: 'e-start-reply', source: 'start', target: 'reply', sourceHandle: 'next' }],
  };
}
