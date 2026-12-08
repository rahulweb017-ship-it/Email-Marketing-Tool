// Keyword replies and chatbots: CRUD for the builder, and the runtime the inbound handler calls.
// The decisions live in whatsapp-bot.engine.ts (pure); this file loads bots, applies the engine's
// outputs (queue replies, tag, add to list, hand off) and remembers where each conversation is.
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { getAccountRow } from './whatsapp.shared.js';
import { queueOutbound } from './whatsapp-messages.service.js';
import {
  BOT_SESSION_MS, MAX_BOT_OPTIONS, continueBot, flowError, matchesKeyword, startBot,
  type BotFlow, type BotOutput, type BotState, type BotTurn,
} from './whatsapp-bot.engine.js';
import type { BotInput } from './whatsapp.schema.js';

/** Don't let a keyword start a bot in a chat a person on the team has answered recently. */
const HUMAN_QUIET_MS = 30 * 60 * 1000;

const parse = <T>(v: unknown, fallback: T): T => (typeof v === 'string' ? JSON.parse(v) : (v ?? fallback)) as T;

function present(row: any) {
  return { ...row, keywords: parse<string[]>(row.keywords, []), flow: parse<BotFlow>(row.flow, { nodes: [], edges: [] }) };
}

export async function listBots(orgId: string) {
  const rows = await db('whatsapp_bots as b').leftJoin('whatsapp_accounts as a', 'a.id', 'b.account_id')
    .where('b.org_id', orgId).select('b.*', 'a.name as account_name').orderBy('b.created_at', 'desc');
  return rows.map(present);
}

export async function getBot(orgId: string, id: string) {
  const row = await db('whatsapp_bots as b').leftJoin('whatsapp_accounts as a', 'a.id', 'b.account_id')
    .where({ 'b.id': id, 'b.org_id': orgId }).select('b.*', 'a.name as account_name').first();
  if (!row) throw new AppError(404, 'Chatbot not found');
  return present(row);
}

async function validate(orgId: string, input: Partial<BotInput>) {
  if (input.account_id) await getAccountRow(orgId, input.account_id);
  if (input.flow) {
    const error = flowError(input.flow as BotFlow);
    if (error) throw new AppError(400, error);
    const tagIds = input.flow.nodes.map((n) => n.data.tag_id).filter(Boolean) as string[];
    const listIds = input.flow.nodes.map((n) => n.data.list_id).filter(Boolean) as string[];
    if (tagIds.length && Number((await db('tags').where('org_id', orgId).whereIn('id', tagIds).count('id as n'))[0].n) !== new Set(tagIds).size) {
      throw new AppError(404, 'A tag used in this chatbot was not found');
    }
    if (listIds.length && Number((await db('mailing_lists').where('org_id', orgId).whereIn('id', listIds).count('id as n'))[0].n) !== new Set(listIds).size) {
      throw new AppError(404, 'A list used in this chatbot was not found');
    }
  }
}

export async function createBot(orgId: string, input: BotInput) {
  await validate(orgId, input);
  const [row] = await db('whatsapp_bots').insert({
    org_id: orgId,
    account_id: input.account_id || null,
    name: input.name,
    kind: input.kind,
    keywords: JSON.stringify(input.keywords),
    match_type: input.match_type,
    flow: JSON.stringify(input.flow),
    is_active: input.is_active,
  }).returning('id');
  return getBot(orgId, row.id);
}

export async function updateBot(orgId: string, id: string, input: Partial<BotInput>) {
  await getBot(orgId, id);
  await validate(orgId, input);
  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (input.name !== undefined) updates.name = input.name;
  if (input.account_id !== undefined) updates.account_id = input.account_id || null;
  if (input.kind !== undefined) updates.kind = input.kind;
  if (input.keywords !== undefined) updates.keywords = JSON.stringify(input.keywords);
  if (input.match_type !== undefined) updates.match_type = input.match_type;
  if (input.flow !== undefined) updates.flow = JSON.stringify(input.flow);
  if (input.is_active !== undefined) updates.is_active = input.is_active;
  await db('whatsapp_bots').where('id', id).update(updates);
  // Conversations waiting at a step that was edited away start over on their next message
  if (input.flow) {
    const ids = new Set(input.flow.nodes.map((n) => n.id));
    const waiting = await db('whatsapp_conversations').where('bot_id', id).whereNotNull('bot_node_id').select('id', 'bot_node_id');
    const stale = waiting.filter((c) => !ids.has(c.bot_node_id)).map((c) => c.id);
    if (stale.length) await db('whatsapp_conversations').whereIn('id', stale).update({ bot_id: null, bot_node_id: null, bot_misses: 0 });
  }
  return getBot(orgId, id);
}

export async function deleteBot(orgId: string, id: string) {
  await getBot(orgId, id);
  await db('whatsapp_bots').where('id', id).delete();
}

/** The builder's Test panel: what the bot would do, without sending anything. */
export function simulate(flow: BotFlow, state: BotState | null, text: string | null): BotTurn {
  return state ? continueBot(flow, state, text) : startBot(flow);
}

// ─── Runtime ───

async function findTrigger(orgId: string, accountId: string, text: string | null) {
  if (!text) return null;
  const bots = await db('whatsapp_bots').where({ org_id: orgId, is_active: true })
    .where((q) => q.whereNull('account_id').orWhere('account_id', accountId))
    // A bot for this specific number wins over one for all numbers
    .orderByRaw('account_id IS NULL ASC, created_at ASC');
  return bots.map(present).find((b) => matchesKeyword(text, b.keywords, b.match_type)) || null;
}

async function saveState(conversationId: string, botId: string | null, state: BotState | null) {
  await db('whatsapp_conversations').where('id', conversationId).update({
    bot_id: state ? botId : null,
    bot_node_id: state?.nodeId ?? null,
    bot_misses: state?.misses ?? 0,
    bot_updated_at: new Date(),
  });
}

async function apply(account: any, conversation: any, outputs: BotOutput[], onHandoff: () => Promise<void>) {
  const contactId = conversation.contact_id;
  const contact = contactId ? await db('contacts').where({ id: contactId, org_id: account.org_id }).first() : null;
  for (const out of outputs) {
    try {
      if (out.kind === 'message') {
        const send = (body: string | null, media: any, buttons: string[]) => queueOutbound({
          orgId: account.org_id, account, phoneE164: conversation.phone_e164, contact,
          body, media: media?.url ? media : null, buttons, maxButtons: MAX_BOT_OPTIONS, sentBy: 'bot',
        });
        // Meta list menus (more than 3 options) can't carry a file, so the file goes first on its own
        if (out.media?.url && out.options.length > 3) {
          await send(null, out.media, []);
          await send(out.text, null, out.options);
        } else {
          await send(out.text || null, out.media, out.options);
        }
      } else if (out.kind === 'add_tag' && contact) {
        const tag = await db('tags').where({ id: out.tag_id, org_id: account.org_id }).first();
        if (tag) await db('contact_tags').insert({ contact_id: contact.id, tag_id: tag.id }).onConflict(['contact_id', 'tag_id']).ignore();
      } else if (out.kind === 'add_to_list' && contact) {
        const list = await db('mailing_lists').where({ id: out.list_id, org_id: account.org_id }).first();
        if (list) await db('subscriptions').insert({ contact_id: contact.id, list_id: list.id }).onConflict(['contact_id', 'list_id']).ignore();
      } else if (out.kind === 'handoff') {
        await onHandoff();
      } else if (out.kind === 'ai') {
        await db('whatsapp_conversations').where('id', conversation.id).update({ ai_paused: false, updated_at: new Date() });
      }
    } catch (err: any) {
      // One failed step (e.g. contact opted out) shouldn't stop the rest
      console.warn(`[wa-bot] conversation ${conversation.id}: ${out.kind} skipped: ${err.message}`);
    }
  }
}

/** True while the conversation's bot is waiting for an answer. */
export function inBotSession(conversation: any): boolean {
  return !!(conversation.bot_id && conversation.bot_node_id && conversation.bot_updated_at
    && Date.now() - new Date(conversation.bot_updated_at).getTime() < BOT_SESSION_MS);
}

export async function endBotSession(conversationId: string) {
  await saveState(conversationId, null, null);
}

/**
 * Let a chatbot answer an incoming message: continue the bot the conversation is in, or start one whose
 * keyword matches. Returns true when the bot replied (the AI then stays quiet for this message).
 */
export async function handleBotMessage(account: any, current: any, text: string | null, hooks: {
  onHandoff: () => Promise<void>;
  /** The customer is asking for a person (the account's handoff keywords) */
  asksForHuman: (text: string | null) => boolean;
}): Promise<boolean> {
  const { onHandoff } = hooks;
  // Re-read: a chat link may have just attached a contact to this conversation
  const conversation = await db('whatsapp_conversations').where('id', current.id).first() || current;
  if (inBotSession(conversation)) {
    const bot = await db('whatsapp_bots').where({ id: conversation.bot_id, is_active: true }).first();
    if (bot) {
      const flow = parse<BotFlow>(bot.flow, { nodes: [], edges: [] });
      const state: BotState = { nodeId: conversation.bot_node_id, misses: conversation.bot_misses || 0 };
      const turn = continueBot(flow, state, text);
      const isRetry = !!turn.state && turn.state.nodeId === state.nodeId && turn.state.misses > state.misses;
      // Not one of the options, but they want a person: hand over instead of repeating the menu
      if ((isRetry || !turn.handled) && hooks.asksForHuman(text)) {
        await saveState(conversation.id, null, null);
        await onHandoff();
        return true;
      }
      // A keyword (e.g. "menu") while the bot waits restarts instead of "please pick one"
      const restart = isRetry ? await findTrigger(account.org_id, account.id, text) : null;
      if (!restart) {
        await apply(account, conversation, turn.outputs, onHandoff);
        await saveState(conversation.id, bot.id, turn.state);
        return turn.handled;
      }
    }
  }

  if (conversation.status === 'needs_human') return false;
  const humanRecently = await db('whatsapp_messages')
    .where({ conversation_id: conversation.id, direction: 'out', sent_by: 'user' })
    .where('created_at', '>', new Date(Date.now() - HUMAN_QUIET_MS)).first();
  if (humanRecently) return false;

  const bot = await findTrigger(account.org_id, account.id, text);
  if (!bot) {
    if (conversation.bot_id) await saveState(conversation.id, null, null);
    return false;
  }
  const turn = startBot(bot.flow);
  await db('whatsapp_bots').where('id', bot.id).increment('stat_triggered', 1);
  await apply(account, conversation, turn.outputs, onHandoff);
  await saveState(conversation.id, bot.id, turn.state);
  return turn.handled;
}
