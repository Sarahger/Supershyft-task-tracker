import { useState } from 'react';
import { bdOpsApi } from '../../services/endpoints';
import type { BdLead, User } from '../../types';
import { BD_LEAD_SOURCES, BD_LEAD_STAGES, BD_PRIORITIES } from '../../lib/bdOps';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

interface Props {
  users: User[];
  onClose: () => void;
  onCreated: (lead: BdLead) => void;
}

export function BdLeadFormModal({ users, onClose, onCreated }: Props) {
  const [form, setForm] = useState({
    company_name: '',
    contact_person: '',
    designation: '',
    email: '',
    phone: '',
    industry: '',
    lead_source: 'other',
    owner_id: '',
    priority: 'medium',
    stage: 'new',
    next_follow_up_date: '',
    notes: '',
  });
  const [duplicates, setDuplicates] = useState<BdLead[]>([]);
  const [saving, setSaving] = useState(false);

  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (force = false) => {
    if (!form.company_name.trim()) {
      toast.error('Company name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        owner_id: form.owner_id ? Number(form.owner_id) : null,
        next_follow_up_date: form.next_follow_up_date || null,
        force_create: force,
      };
      const res = await bdOpsApi.createLead(payload);
      if (res.data.success === false && res.data.data && 'duplicates' in (res.data.data as object)) {
        setDuplicates((res.data.data as { duplicates: BdLead[] }).duplicates);
        toast.error('Possible duplicates found');
        return;
      }
      onCreated(res.data.data as BdLead);
      toast.success('Lead created');
    } catch {
      toast.error('Could not create lead');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New Lead" size="lg">
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Company / Organisation *" className="sm:col-span-2">
          <input className="input w-full" value={form.company_name} onChange={(e) => set('company_name', e.target.value)} />
        </Field>
        <Field label="Contact Person">
          <input className="input w-full" value={form.contact_person} onChange={(e) => set('contact_person', e.target.value)} />
        </Field>
        <Field label="Designation">
          <input className="input w-full" value={form.designation} onChange={(e) => set('designation', e.target.value)} />
        </Field>
        <Field label="Email">
          <input className="input w-full" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Phone">
          <input className="input w-full" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Industry">
          <input className="input w-full" value={form.industry} onChange={(e) => set('industry', e.target.value)} />
        </Field>
        <Field label="Lead Source">
          <select className="input w-full" value={form.lead_source} onChange={(e) => set('lead_source', e.target.value)}>
            {BD_LEAD_SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Owner">
          <select className="input w-full" value={form.owner_id} onChange={(e) => set('owner_id', e.target.value)}>
            <option value="">Assign to me</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
          </select>
        </Field>
        <Field label="Priority">
          <select className="input w-full" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
            {BD_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Stage">
          <select className="input w-full" value={form.stage} onChange={(e) => set('stage', e.target.value)}>
            {BD_LEAD_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Next Follow-up">
          <input className="input w-full" type="datetime-local" value={form.next_follow_up_date} onChange={(e) => set('next_follow_up_date', e.target.value)} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea className="input w-full min-h-[80px]" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>

      {duplicates.length > 0 && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="text-sm font-medium text-amber-300 mb-2">Possible duplicates</p>
          <ul className="space-y-1 mb-3">
            {duplicates.map((d) => (
              <li key={d.id} className="text-sm text-text-secondary">
                {d.company_name}{d.contact_person ? ` · ${d.contact_person}` : ''}{d.email ? ` · ${d.email}` : ''}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary text-sm" onClick={() => onCreated(duplicates[0])}>
              Open existing
            </button>
            <button type="button" className="btn-primary text-sm" disabled={saving} onClick={() => submit(true)}>
              Create anyway
            </button>
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={() => submit(false)}>
          {saving ? 'Saving…' : 'Create Lead'}
        </button>
      </div>
    </Modal>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={className}>
      <span className="block text-xs text-text-secondary mb-1">{label}</span>
      {children}
    </label>
  );
}
