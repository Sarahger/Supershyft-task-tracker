import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bdOpsApi } from '../../services/endpoints';
import type { User } from '../../types';
import { BD_LEAD_SOURCES, BD_LEAD_STAGES, BD_PRIORITIES, displayName, labelFor } from '../../lib/bdOps';
import { useTaskDrawer } from '../../contexts/TaskDrawerContext';
import { Drawer, DrawerSection } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { BdLinkedTaskForm } from './BdLinkedTaskForm';
import { BdHandoffModal } from './BdHandoffModal';

interface Props {
  leadId: number;
  users: User[];
  onClose: () => void;
}

export function BdLeadDrawer({ leadId, users, onClose }: Props) {
  const qc = useQueryClient();
  const { openTask } = useTaskDrawer();
  const [editing, setEditing] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const { data: lead, isLoading } = useQuery({
    queryKey: ['bd-ops', 'lead', leadId],
    queryFn: async () => (await bdOpsApi.getLead(leadId)).data.data!,
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => bdOpsApi.updateLead(leadId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops', 'lead', leadId] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'leads'] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'overview'] });
      setEditing(false);
      toast.success('Lead updated');
    },
    onError: () => toast.error('Update failed'),
  });

  const stageMutation = useMutation({
    mutationFn: (stage: string) => bdOpsApi.updateLeadStage(leadId, stage),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops', 'lead', leadId] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'leads'] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'overview'] });
      toast.success('Stage updated');
    },
    onError: () => toast.error('Could not update stage'),
  });

  const startEdit = () => {
    if (!lead) return;
    setForm({
      company_name: lead.company_name || '',
      contact_person: lead.contact_person || '',
      designation: lead.designation || '',
      email: lead.email || '',
      phone: lead.phone || '',
      industry: lead.industry || '',
      lead_source: lead.lead_source || 'other',
      owner_id: lead.owner_id ? String(lead.owner_id) : '',
      priority: lead.priority || 'medium',
      stage: lead.stage || 'new',
      next_follow_up_date: lead.next_follow_up_date
        ? lead.next_follow_up_date.slice(0, 16)
        : '',
      notes: lead.notes || '',
    });
    setEditing(true);
  };

  return (
    <Drawer isOpen onClose={onClose}>
      {isLoading || !lead ? (
        <div className="p-6 flex justify-center">
          <div className="animate-spin h-7 w-7 border-2 border-dark-border border-t-text-primary rounded-full" />
        </div>
      ) : (
        <div className="flex flex-col h-full">
          <div className="px-5 py-4 pr-14 border-b border-dark-border">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-text-primary truncate">{lead.company_name}</h2>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <select
                    className="input text-xs py-1 w-auto min-w-[9.5rem] max-w-[14rem]"
                    value={lead.stage}
                    disabled={stageMutation.isPending}
                    onChange={(e) => stageMutation.mutate(e.target.value)}
                    aria-label="Lead stage"
                  >
                    {BD_LEAD_STAGES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <span className="text-sm text-text-muted">·</span>
                  <span className="text-sm text-text-secondary">{labelFor(BD_PRIORITIES, lead.priority)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lead.stage === 'won' && (
                  <button type="button" className="btn-secondary text-xs whitespace-nowrap" onClick={() => setHandoffOpen(true)}>
                    Ops Handoff
                  </button>
                )}
                {!editing ? (
                  <button type="button" className="btn-secondary text-xs" onClick={startEdit}>Edit</button>
                ) : (
                  <>
                    <button type="button" className="btn-secondary text-xs" onClick={() => setEditing(false)}>Cancel</button>
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      onClick={() =>
                        saveMutation.mutate({
                          ...form,
                          owner_id: form.owner_id ? Number(form.owner_id) : null,
                          next_follow_up_date: form.next_follow_up_date || null,
                        })
                      }
                    >
                      Save
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <DrawerSection title="Details">
              {editing ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['company_name', 'Company'],
                      ['contact_person', 'Contact'],
                      ['designation', 'Designation'],
                      ['email', 'Email'],
                      ['phone', 'Phone'],
                      ['industry', 'Industry'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <span className="text-xs text-text-muted">{label}</span>
                      <input className="input w-full mt-1" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                    </label>
                  ))}
                  <label>
                    <span className="text-xs text-text-muted">Source</span>
                    <select className="input w-full mt-1" value={form.lead_source} onChange={(e) => setForm({ ...form, lead_source: e.target.value })}>
                      {BD_LEAD_SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="text-xs text-text-muted">Owner</span>
                    <select className="input w-full mt-1" value={form.owner_id} onChange={(e) => setForm({ ...form, owner_id: e.target.value })}>
                      <option value="">Unassigned</option>
                      {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="text-xs text-text-muted">Priority</span>
                    <select className="input w-full mt-1" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                      {BD_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="text-xs text-text-muted">Stage</span>
                    <select className="input w-full mt-1" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
                      {BD_LEAD_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="text-xs text-text-muted">Next Follow-up</span>
                    <input className="input w-full mt-1" type="datetime-local" value={form.next_follow_up_date} onChange={(e) => setForm({ ...form, next_follow_up_date: e.target.value })} />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="text-xs text-text-muted">Notes</span>
                    <textarea className="input w-full mt-1 min-h-[72px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                  </label>
                </div>
              ) : (
                <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <Item label="Contact" value={lead.contact_person} />
                  <Item label="Designation" value={lead.designation} />
                  <Item label="Email" value={lead.email} />
                  <Item label="Phone" value={lead.phone} />
                  <Item label="Industry" value={lead.industry} />
                  <Item label="Source" value={labelFor(BD_LEAD_SOURCES, lead.lead_source)} />
                  <Item label="Owner" value={displayName(lead.owner)} />
                  <Item label="Follow-up" value={lead.next_follow_up_date ? new Date(lead.next_follow_up_date).toLocaleString() : null} />
                  <Item label="Notes" value={lead.notes} className="sm:col-span-2" />
                </dl>
              )}
            </DrawerSection>

            <DrawerSection title="Linked Tasks">
              <button type="button" className="text-xs text-accent-primary mb-2" onClick={() => setTaskOpen(true)}>
                + Add task
              </button>
              {(lead.tasks || []).length === 0 ? (
                <p className="text-sm text-text-muted">No linked tasks.</p>
              ) : (
                <ul className="space-y-1.5">
                  {lead.tasks!.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        className="w-full text-left text-sm px-2 py-1.5 rounded-md hover:bg-dark-hover flex justify-between gap-2"
                        onClick={() => openTask(t.id)}
                      >
                        <span className="text-text-primary truncate">{t.title}</span>
                        <span className="text-text-muted capitalize shrink-0">{t.status.replace(/_/g, ' ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>

            <DrawerSection title="Documents">
              <div className="flex flex-wrap gap-2 mb-2">
                <label className="btn-secondary text-xs cursor-pointer">
                  Upload
                  <input
                    type="file"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        await bdOpsApi.uploadDocument('lead', leadId, file);
                        qc.invalidateQueries({ queryKey: ['bd-ops', 'lead', leadId] });
                        toast.success('Document uploaded');
                      } catch {
                        toast.error('Upload failed');
                      }
                    }}
                  />
                </label>
              </div>
              {(lead.documents || []).length === 0 ? (
                <p className="text-sm text-text-muted">No documents.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {lead.documents!.map((d) => (
                    <li key={d.id} className="flex justify-between gap-2">
                      <span className="truncate">{d.title || d.filename || d.url}</span>
                      {d.url && (
                        <a href={d.url} target="_blank" rel="noreferrer" className="text-accent-primary shrink-0">Open</a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>

            <DrawerSection title="Activity">
              {(lead.activities || []).length === 0 ? (
                <p className="text-sm text-text-muted">No activity yet.</p>
              ) : (
                <ul className="space-y-2">
                  {lead.activities!.map((a) => (
                    <li key={a.id} className="text-sm">
                      <p className="text-text-primary">{a.description}</p>
                      <p className="text-xs text-text-muted">
                        {displayName(a.user)} · {new Date(a.created_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>

            {(lead.outreach || []).length > 0 && (
              <DrawerSection title="Communication">
                <ul className="space-y-2 text-sm">
                  {lead.outreach!.map((e) => (
                    <li key={e.id}>
                      <p className="text-text-primary">{e.subject}</p>
                      <p className="text-xs text-text-muted">
                        {e.recipient} · {labelFor([{ value: e.status, label: e.status }], e.status)} · {new Date(e.sent_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              </DrawerSection>
            )}
          </div>
        </div>
      )}

      {taskOpen && lead && (
        <BdLinkedTaskForm
          users={users}
          onClose={() => setTaskOpen(false)}
          onSubmit={async (payload) => {
            await bdOpsApi.createLeadTask(leadId, payload);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'lead', leadId] });
            setTaskOpen(false);
            toast.success('Task linked');
          }}
        />
      )}
      {handoffOpen && lead && (
        <BdHandoffModal
          lead={lead}
          users={users}
          onClose={() => setHandoffOpen(false)}
          onDone={() => {
            setHandoffOpen(false);
            qc.invalidateQueries({ queryKey: ['bd-ops'] });
            toast.success('Handoff initiated');
          }}
        />
      )}
    </Drawer>
  );
}

function Item({ label, value, className }: { label: string; value?: string | null; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="text-text-primary mt-0.5 whitespace-pre-wrap">{value || '—'}</dd>
    </div>
  );
}
