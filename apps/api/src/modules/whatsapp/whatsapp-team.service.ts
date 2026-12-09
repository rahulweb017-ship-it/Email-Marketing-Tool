// Team inbox: who a chat belongs to, private notes in the thread, and saved replies.
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import type { SavedReplyInput } from './whatsapp.schema.js';

/** Everyone in the org who can be given a chat (any role, active accounts only). */
export async function listTeam(orgId: string) {
  return db('users').where({ org_id: orgId, is_active: true })
    .select('id', 'name', 'email', 'role')
    .orderBy('name', 'asc');
}

export function userLabel(u: { name?: string | null; email?: string | null } | null | undefined): string {
  return u?.name?.trim() || u?.email || 'Someone';
}

async function orgUser(orgId: string, userId: string) {
  const user = await db('users').where({ id: userId, org_id: orgId, is_active: true }).first();
  if (!user) throw new AppError(400, 'That teammate was not found in your organization');
  return user;
}

/** A line in the thread that isn't a message: assignments, payments, and so on. */
export async function addEvent(orgId: string, conversationId: string, body: string, userId: string | null = null) {
  await db('whatsapp_conversation_notes').insert({ org_id: orgId, conversation_id: conversationId, user_id: userId, kind: 'event', body });
}

/**
 * Give a chat to a teammate (or nobody). Writes an event line so the team can see who moved it.
 * `actorId` null means the system did it (e.g. first reply).
 */
export async function assignConversation(orgId: string, conversationId: string, assigneeId: string | null, actorId: string | null) {
  const conversation = await db('whatsapp_conversations').where({ id: conversationId, org_id: orgId }).first();
  if (!conversation) throw new AppError(404, 'Conversation not found');
  if ((conversation.assigned_user_id ?? null) === assigneeId) return;

  const assignee = assigneeId ? await orgUser(orgId, assigneeId) : null;
  await db('whatsapp_conversations').where('id', conversationId)
    .update({ assigned_user_id: assigneeId, assigned_at: assigneeId ? new Date() : null, updated_at: new Date() });

  const actor = actorId ? await db('users').where({ id: actorId }).first() : null;
  let text: string;
  if (!assignee) text = `${userLabel(actor)} unassigned this chat`;
  else if (actorId && actorId === assigneeId) text = `${userLabel(actor)} took this chat`;
  else if (actor) text = `${userLabel(actor)} assigned this chat to ${userLabel(assignee)}`;
  else text = `Assigned to ${userLabel(assignee)}`;
  await addEvent(orgId, conversationId, text, actorId);
}

/** First reply by a person claims an unassigned chat, so two teammates don't answer the same customer. */
export async function claimOnReply(orgId: string, conversationId: string, userId: string) {
  const claimed = await db('whatsapp_conversations')
    .where({ id: conversationId, org_id: orgId }).whereNull('assigned_user_id')
    .update({ assigned_user_id: userId, assigned_at: new Date() });
  if (claimed) {
    const user = await db('users').where({ id: userId }).first();
    await addEvent(orgId, conversationId, `${userLabel(user)} replied and now owns this chat`, userId);
  }
}

// ─── Notes ───

export async function listNotes(orgId: string, conversationId: string) {
  return db('whatsapp_conversation_notes as n')
    .leftJoin('users as u', 'u.id', 'n.user_id')
    .where({ 'n.org_id': orgId, 'n.conversation_id': conversationId })
    .select('n.id', 'n.kind', 'n.body', 'n.user_id', 'n.created_at', 'u.name as user_name', 'u.email as user_email')
    .orderBy('n.created_at', 'asc');
}

export async function addNote(orgId: string, conversationId: string, userId: string, body: string) {
  const conversation = await db('whatsapp_conversations').where({ id: conversationId, org_id: orgId }).first();
  if (!conversation) throw new AppError(404, 'Conversation not found');
  const [note] = await db('whatsapp_conversation_notes')
    .insert({ org_id: orgId, conversation_id: conversationId, user_id: userId, kind: 'note', body: body.trim() })
    .returning('*');
  return note;
}

/** Writers can delete their own notes; admins and managers can delete any. Events can't be deleted. */
export async function deleteNote(orgId: string, noteId: string, user: { id: string; role: string }) {
  const note = await db('whatsapp_conversation_notes').where({ id: noteId, org_id: orgId }).first();
  if (!note) throw new AppError(404, 'Note not found');
  if (note.kind !== 'note') throw new AppError(400, 'Only notes can be deleted');
  if (note.user_id !== user.id && !['admin', 'manager'].includes(user.role)) {
    throw new AppError(403, 'You can only delete your own notes');
  }
  await db('whatsapp_conversation_notes').where('id', noteId).delete();
}

// ─── Saved replies ───

export async function listSavedReplies(orgId: string) {
  return db('whatsapp_saved_replies').where({ org_id: orgId })
    .orderBy([{ column: 'use_count', order: 'desc' }, { column: 'shortcut', order: 'asc' }]);
}

function cleanShortcut(value: string) {
  return value.trim().replace(/^\/+/, '').toLowerCase();
}

async function assertShortcutFree(orgId: string, shortcut: string, exceptId?: string) {
  const q = db('whatsapp_saved_replies').where({ org_id: orgId, shortcut });
  if (exceptId) q.whereNot('id', exceptId);
  if (await q.first()) throw new AppError(409, `There is already a saved reply called /${shortcut}`);
}

export async function createSavedReply(orgId: string, userId: string, input: SavedReplyInput) {
  const shortcut = cleanShortcut(input.shortcut);
  await assertShortcutFree(orgId, shortcut);
  const [row] = await db('whatsapp_saved_replies')
    .insert({ org_id: orgId, shortcut, body: input.body, created_by: userId })
    .returning('*');
  return row;
}

export async function updateSavedReply(orgId: string, id: string, input: Partial<SavedReplyInput>) {
  const row = await db('whatsapp_saved_replies').where({ id, org_id: orgId }).first();
  if (!row) throw new AppError(404, 'Saved reply not found');
  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (input.shortcut !== undefined) {
    updates.shortcut = cleanShortcut(input.shortcut);
    await assertShortcutFree(orgId, updates.shortcut as string, id);
  }
  if (input.body !== undefined) updates.body = input.body;
  const [updated] = await db('whatsapp_saved_replies').where('id', id).update(updates).returning('*');
  return updated;
}

export async function deleteSavedReply(orgId: string, id: string) {
  const deleted = await db('whatsapp_saved_replies').where({ id, org_id: orgId }).delete();
  if (!deleted) throw new AppError(404, 'Saved reply not found');
}

export async function countSavedReplyUse(orgId: string, id: string) {
  await db('whatsapp_saved_replies').where({ id, org_id: orgId }).increment('use_count', 1);
}
