import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bdOpsApi } from '../../services/endpoints';
import type { User } from '../../types';
import { BD_PARTNERSHIP_STATUSES, displayName, labelFor } from '../../lib/bdOps';
import { useTaskDrawer } from '../../contexts/TaskDrawerContext';
import { Drawer, DrawerSection } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { BdLinkedTaskForm } from './BdLinkedTaskForm';

interface Props {
  partnershipId: number;
  users: User[];
  onClose: () => void;
}

export function BdPartnershipDrawer({ partnershipId, users, onClose }: Props) {
  const qc = useQueryClient();
  const { openTask } = useTaskDrawer();
  const [taskOpen, setTaskOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const { data: p, isLoading } = useQuery({
    queryKey: ['bd-ops', 'partnership', partnershipId],
    queryFn: async () => (await bdOpsApi.getPartnership(partnershipId)).data.data!,
  });

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => bdOpsApi.updatePartnership(partnershipId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops', 'partnership', partnershipId] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'partnerships'] });
      toast.success('Partnership updated');
      setStatus(null);
    },
    onError: () => toast.error('Update failed'),
  });

  return (
    <Drawer isOpen onClose={onClose}>
      {isLoading || !p ? (
        <div className="p-6 flex justify-center">
          <div className="animate-spin h-7 w-7 border-2 border-dark-border border-t-text-primary rounded-full" />
        </div>
      ) : (
        <div className="p-5 pr-14 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{p.organisation_name}</h2>
            <p className="text-sm text-text-secondary mt-0.5">
              {labelFor(BD_PARTNERSHIP_STATUSES, p.status)} · Owner: {displayName(p.owner)}
            </p>
          </div>

          <DrawerSection title="Details">
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-text-muted">Contact</dt>
                <dd>{p.contact_person || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Category</dt>
                <dd>{p.category || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-text-muted">Contact details</dt>
                <dd className="whitespace-pre-wrap">{p.contact_details || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Agreement</dt>
                <dd>{p.agreement_status || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Status</dt>
                <dd>
                  <select
                    className="input text-sm mt-1"
                    value={status ?? p.status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      updateMutation.mutate({ status: e.target.value });
                    }}
                  >
                    {BD_PARTNERSHIP_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Start</dt>
                <dd>{p.start_date || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Renewal</dt>
                <dd>{p.renewal_date || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-text-muted">Notes</dt>
                <dd className="whitespace-pre-wrap">{p.notes || '—'}</dd>
              </div>
            </dl>
          </DrawerSection>

          <DrawerSection title="Linked Tasks">
            <button type="button" className="text-xs text-accent-primary mb-2" onClick={() => setTaskOpen(true)}>
              + Add task
            </button>
            {(p.tasks || []).length === 0 ? (
              <p className="text-sm text-text-muted">No linked tasks.</p>
            ) : (
              <ul className="space-y-1">
                {p.tasks!.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="text-sm text-text-primary hover:underline" onClick={() => openTask(t.id)}>
                      {t.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </DrawerSection>

          <DrawerSection title="Documents">
            <label className="btn-secondary text-xs cursor-pointer inline-flex mb-2">
              Upload
              <input
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    await bdOpsApi.uploadDocument('partnership', partnershipId, file);
                    qc.invalidateQueries({ queryKey: ['bd-ops', 'partnership', partnershipId] });
                    toast.success('Document uploaded');
                  } catch {
                    toast.error('Upload failed');
                  }
                }}
              />
            </label>
            {(p.documents || []).length === 0 ? (
              <p className="text-sm text-text-muted">No documents.</p>
            ) : (
              <ul className="text-sm space-y-1">
                {p.documents!.map((d) => (
                  <li key={d.id}>{d.title || d.filename || d.url}</li>
                ))}
              </ul>
            )}
          </DrawerSection>
        </div>
      )}

      {taskOpen && (
        <BdLinkedTaskForm
          users={users}
          onClose={() => setTaskOpen(false)}
          onSubmit={async (payload) => {
            await bdOpsApi.createPartnershipTask(partnershipId, payload);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'partnership', partnershipId] });
            setTaskOpen(false);
            toast.success('Task linked');
          }}
        />
      )}
    </Drawer>
  );
}
