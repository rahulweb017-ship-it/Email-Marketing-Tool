import { useState, useEffect } from 'react';
import Modal from '../ui/Modal';
import { TextInput, TextArea, CheckboxInput } from '../ui/FormField';
import { ButtonSpinner } from '../ui/Spinner';
import { useToastStore } from '../../stores/toast.store';
import api from '../../api/client';
import { LIST_CHANNELS, listChannels, type ListChannel } from './channels';

interface ListFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  list?: { id: string; name: string; description: string | null; is_public: boolean; is_double_optin: boolean; channels?: unknown } | null;
  /** Channels ticked for a new list (e.g. ['whatsapp'] when created from the WhatsApp campaign wizard). */
  defaultChannels?: ListChannel[];
}

export default function ListFormModal({ isOpen, onClose, onSaved, list, defaultChannels }: ListFormModalProps) {
  const addToast = useToastStore((s) => s.addToast);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', is_public: false, is_double_optin: false, channels: ['email'] as ListChannel[] });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      if (list) {
        setForm({ name: list.name, description: list.description || '', is_public: list.is_public, is_double_optin: list.is_double_optin, channels: listChannels(list) });
      } else {
        setForm({ name: '', description: '', is_public: false, is_double_optin: false, channels: defaultChannels?.length ? defaultChannels : ['email'] });
      }
      setErrors({});
    }
  }, [isOpen, list]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleChannel = (c: ListChannel, on: boolean) => {
    const next = on ? [...new Set([...form.channels, c])] : form.channels.filter((x) => x !== c);
    setForm({ ...form, channels: next, is_double_optin: next.includes('email') ? form.is_double_optin : false });
    setErrors({});
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) { setErrors({ name: 'Name is required' }); return; }
    if (!form.channels.length) { setErrors({ channels: 'Pick at least one channel' }); return; }
    setLoading(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (!payload.description) delete payload.description;
      if (list) {
        await api.patch(`/lists/${list.id}`, payload);
        addToast('List updated', 'success');
      } else {
        await api.post('/lists', payload);
        addToast('List created', 'success');
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save list';
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={list ? 'Edit List' : 'New Contact List'} size="md" footer={
      <div className="flex justify-end gap-3">
        <button onClick={onClose} className="px-4 py-2 border rounded-lg text-sm hover:bg-gray-50">Cancel</button>
        <button onClick={handleSubmit} disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm disabled:opacity-50">
          {loading && <ButtonSpinner />}
          {list ? 'Save Changes' : 'Create List'}
        </button>
      </div>
    }>
      <div className="space-y-4">
        <TextInput label="Name" name="name" value={form.name} onChange={(v) => { setForm({ ...form, name: v }); setErrors({}); }} required error={errors.name} placeholder="e.g. Newsletter Subscribers" />
        <TextArea label="Description" name="description" value={form.description} onChange={(v) => setForm({ ...form, description: v })} placeholder="Optional description" />
        <div>
          <p className="block text-sm font-medium text-gray-700 mb-1">Use this list for</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {LIST_CHANNELS.map((c) => {
              const on = form.channels.includes(c.value);
              return (
                <label key={c.value}
                  className={`flex items-start gap-2 p-3 border rounded-lg cursor-pointer text-sm ${on ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="checkbox" className="mt-0.5" checked={on} onChange={(e) => toggleChannel(c.value, e.target.checked)} />
                  <span>
                    <span className="flex items-center gap-1 font-medium text-gray-900"><c.icon className="w-4 h-4" />{c.short}</span>
                    <span className="block text-xs text-gray-500">{c.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {errors.channels && <p className="mt-1 text-xs text-red-600">{errors.channels}</p>}
          {(form.channels.includes('whatsapp') || form.channels.includes('voice')) && (
            <p className="mt-2 text-xs text-gray-500">
              WhatsApp messages and AI calls only reach members with a valid mobile number and recorded consent. You can record consent when importing contacts or from the list's menu.
            </p>
          )}
        </div>
        <CheckboxInput label="Public List" checked={form.is_public} onChange={(v) => setForm({ ...form, is_public: v })} description="Allow contacts to subscribe via public forms" />
        {form.channels.includes('email') && (
          <CheckboxInput label="Double Opt-in" checked={form.is_double_optin} onChange={(v) => setForm({ ...form, is_double_optin: v })} description="New subscribers will receive a confirmation email before being added to this list." />
        )}
      </div>
    </Modal>
  );
}
