import { useState } from 'react';
import { bdOpsApi } from '../../services/endpoints';
import type { BdLead, User } from '../../types';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

interface Props {
  lead: BdLead;
  users: User[];
  onClose: () => void;
  onDone: () => void;
}

export function BdHandoffModal({ lead, users, onClose, onDone }: Props) {
  const [form, setForm] = useState({
    ops_owner_id: '',
    agreed_service: '',
    commercial_notes: '',
    expected_start_date: '',
    special_requirements: '',
    primary_contact: lead.contact_person || '',
    contact_email: lead.email || '',
    contact_phone: lead.phone || '',
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await bdOpsApi.initiateHandoff({
        lead_id: lead.id,
        ops_owner_id: form.ops_owner_id ? Number(form.ops_owner_id) : null,
        agreed_service: form.agreed_service || null,
        commercial_notes: form.commercial_notes || null,
        expected_start_date: form.expected_start_date || null,
        special_requirements: form.special_requirements || null,
        primary_contact: form.primary_contact || null,
        contact_email: form.contact_email || null,
        contact_phone: form.contact_phone || null,
      });
      onDone();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      toast.error(detail || 'Handoff failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Operations Handoff · ${lead.company_name}`} size="lg">
      <p className="text-sm text-text-secondary mb-4">
        Creates or reuses the existing client record and notifies Operations.
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <label>
          <span className="text-xs text-text-secondary">Primary contact</span>
          <input className="input w-full mt-1" value={form.primary_contact} onChange={(e) => setForm({ ...form, primary_contact: e.target.value })} />
        </label>
        <label>
          <span className="text-xs text-text-secondary">Ops owner</span>
          <select className="input w-full mt-1" value={form.ops_owner_id} onChange={(e) => setForm({ ...form, ops_owner_id: e.target.value })}>
            <option value="">Unassigned</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
          </select>
        </label>
        <label>
          <span className="text-xs text-text-secondary">Email</span>
          <input className="input w-full mt-1" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
        </label>
        <label>
          <span className="text-xs text-text-secondary">Phone</span>
          <input className="input w-full mt-1" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-xs text-text-secondary">Agreed service / package</span>
          <textarea className="input w-full mt-1 min-h-[64px]" value={form.agreed_service} onChange={(e) => setForm({ ...form, agreed_service: e.target.value })} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-xs text-text-secondary">Commercial notes</span>
          <textarea className="input w-full mt-1 min-h-[64px]" value={form.commercial_notes} onChange={(e) => setForm({ ...form, commercial_notes: e.target.value })} />
        </label>
        <label>
          <span className="text-xs text-text-secondary">Expected start</span>
          <input className="input w-full mt-1" type="date" value={form.expected_start_date} onChange={(e) => setForm({ ...form, expected_start_date: e.target.value })} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-xs text-text-secondary">Special requirements</span>
          <textarea className="input w-full mt-1 min-h-[64px]" value={form.special_requirements} onChange={(e) => setForm({ ...form, special_requirements: e.target.value })} />
        </label>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={submit}>
          {saving ? 'Sending…' : 'Initiate Handoff'}
        </button>
      </div>
    </Modal>
  );
}
