import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { TextInput, TextArea } from '../ui/FormField';
import { useToastStore } from '../../stores/toast.store';
import { apiError, createSavedReply, deleteSavedReply, updateSavedReply, type WaSavedReply } from '../../api/whatsapp';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  replies: WaSavedReply[];
  onChanged: () => void;
  /** Put a reply into the message box */
  onUse?: (reply: WaSavedReply) => void;
}

/** List, add, edit and delete the team's saved replies. */
export default function SavedRepliesModal({ isOpen, onClose, replies, onChanged, onUse }: Props) {
  const addToast = useToastStore((s) => s.addToast);
  const [editing, setEditing] = useState<WaSavedReply | 'new' | null>(null);
  const [form, setForm] = useState({ shortcut: '', body: '' });
  const [saving, setSaving] = useState(false);

  const startEdit = (r: WaSavedReply | 'new') => {
    setEditing(r);
    setForm(r === 'new' ? { shortcut: '', body: '' } : { shortcut: r.shortcut, body: r.body });
  };

  const save = async () => {
    setSaving(true);
    try {
      if (editing === 'new') await createSavedReply(form);
      else if (editing) await updateSavedReply(editing.id, form);
      setEditing(null);
      onChanged();
    } catch (err) {
      addToast(apiError(err, 'Could not save'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r: WaSavedReply) => {
    if (!confirm(`Delete the saved reply /${r.shortcut}?`)) return;
    try { await deleteSavedReply(r.id); onChanged(); } catch (err) { addToast(apiError(err, 'Could not delete'), 'error'); }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => { setEditing(null); onClose(); }} title="Saved replies" size="lg">
      {editing ? (
        <div className="space-y-4">
          <TextInput label="Shortcut" name="shortcut" value={form.shortcut} placeholder="price-list"
            onChange={(v) => setForm({ ...form, shortcut: v.replace(/\s+/g, '-').toLowerCase() })} />
          <TextArea label="Reply" name="body" rows={6} value={form.body} onChange={(v) => setForm({ ...form, body: v })}
            placeholder="Hi {{first_name|there}}, our prices are…" />
          <p className="text-xs text-gray-500">
            Type <code>/{form.shortcut || 'shortcut'}</code> in the message box to use it. <code>{'{{first_name}}'}</code> and other contact fields are filled in when the message is sent.
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Back</button>
            <button onClick={save} disabled={saving || !form.shortcut.trim() || !form.body.trim()}
              className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg disabled:opacity-50">Save</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-gray-500">Answers your team sends often. Everyone in your organization can use and edit them.</p>
          <div className="max-h-96 overflow-y-auto space-y-2">
            {replies.length === 0 && <p className="text-sm text-gray-500 py-4 text-center">No saved replies yet.</p>}
            {replies.map((r) => (
              <div key={r.id} className="p-3 rounded-lg border border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-mono text-green-700 dark:text-green-400">/{r.shortcut}</span>
                  <span className="flex items-center gap-1">
                    {onUse && <button onClick={() => { onUse(r); onClose(); }} className="px-2 py-1 text-xs rounded bg-green-600 text-white">Use</button>}
                    <button onClick={() => startEdit(r)} title="Edit" className="p-1.5 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => remove(r)} title="Delete" className="p-1.5 text-gray-500 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 whitespace-pre-wrap line-clamp-3">{r.body}</p>
              </div>
            ))}
          </div>
          <button onClick={() => startEdit('new')} className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg border border-dashed border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 w-full justify-center">
            <Plus className="h-4 w-4" /> New saved reply
          </button>
        </div>
      )}
    </Modal>
  );
}
