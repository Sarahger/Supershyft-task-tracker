import { useState } from 'react';
import { bdOpsApi } from '../../services/endpoints';
import type { BdPartnership, User } from '../../types';
import { BD_PARTNERSHIP_STATUSES } from '../../lib/bdOps';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

interface Props {
  users: User[];
  onClose: () => void;
  onCreated: (p: BdPartnership) => void;
}

export function BdPartnershipFormModal({ users, onClose, onCreated }: Props) {
  const [form, setForm] = useState({
    organisation_name: '',
    contact_person: '',
    contact_details: '',
    category: '',
    owner_id: '',
    status: 'potential',
    agreement_status: '',
    start_date: '',
    renewal_date: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    if (!form.organisation_name.trim()) {
      toast.error('Organisation name is required');
      return;
    }
    setSaving(true);
    try {
      const res = await bdOpsApi.createPartnership({
        ...form,
        owner_id: form.owner_id ? Number(form.owner_id) : null,
        start_date: form.start_date || null,
        renewal_date: form.renewal_date || null,
      });
      onCreated(res.data.data!);
      toast.success('Partnership created');
    } catch {
      toast.error('Could not create partnership');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New Partnership" size="lg">
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="sm:col-span-2">
          <span className="block text-xs text-text-secondary mb-1">Partner / Organisation *</span>
          <input className="input w-full" value={form.organisation_name} onChange={(e) => set('organisation_name', e.target.value)} />
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Contact Person</span>
          <input className="input w-full" value={form.contact_person} onChange={(e) => set('contact_person', e.target.value)} />
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Category</span>
          <input className="input w-full" value={form.category} onChange={(e) => set('category', e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="block text-xs text-text-secondary mb-1">Contact Details</span>
          <textarea className="input w-full min-h-[64px]" value={form.contact_details} onChange={(e) => set('contact_details', e.target.value)} />
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Owner</span>
          <select className="input w-full" value={form.owner_id} onChange={(e) => set('owner_id', e.target.value)}>
            <option value="">Assign to me</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
          </select>
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Status</span>
          <select className="input w-full" value={form.status} onChange={(e) => set('status', e.target.value)}>
            {BD_PARTNERSHIP_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Agreement Status</span>
          <input className="input w-full" value={form.agreement_status} onChange={(e) => set('agreement_status', e.target.value)} />
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Start Date</span>
          <input className="input w-full" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
        </label>
        <label>
          <span className="block text-xs text-text-secondary mb-1">Renewal Date</span>
          <input className="input w-full" type="date" value={form.renewal_date} onChange={(e) => set('renewal_date', e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="block text-xs text-text-secondary mb-1">Notes</span>
          <textarea className="input w-full min-h-[72px]" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </label>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={submit}>
          {saving ? 'Saving…' : 'Create Partnership'}
        </button>
      </div>
    </Modal>
  );
}
