import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { bdOpsApi, usersApi } from '../../services/endpoints';
import type { User } from '../../types';
import { BD_OPS_STAGES, displayName, labelFor } from '../../lib/bdOps';
import { useTaskDrawer } from '../../contexts/TaskDrawerContext';
import { Drawer, DrawerSection } from '../ui/Modal';
import { EmptyState } from '../ui/Skeleton';
import { toast } from '../ui/Toast';
import { BdLinkedTaskForm } from './BdLinkedTaskForm';

interface Props {
  initialOpsId?: number | null;
  onOpsOpen?: (id: number | null) => void;
}

export function BdOperationsTab({ initialOpsId, onOpsOpen }: Props) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(initialOpsId ?? null);

  useEffect(() => {
    if (initialOpsId) setSelectedId(initialOpsId);
  }, [initialOpsId]);

  const { data: users = [] } = useQuery({
    queryKey: ['users', 'bd-ops-picker'],
    queryFn: async () => {
      const res = await usersApi.list({ page_size: 100 });
      return (res.data.data?.items || []) as User[];
    },
  });

  const { data: snapshot } = useQuery({
    queryKey: ['bd-ops', 'ops-snapshot'],
    queryFn: async () => (await bdOpsApi.opsSnapshot()).data.data!,
  });

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ['bd-ops', 'ops-clients', search, stage],
    queryFn: async () =>
      (
        await bdOpsApi.listOpsClients({
          search: search || undefined,
          stage: stage || undefined,
        })
      ).data.data || [],
  });

  const openOps = (id: number) => {
    setSelectedId(id);
    onOpsOpen?.(id);
  };

  const cards = [
    { label: 'Active Clients', value: snapshot?.active_clients ?? 0 },
    { label: 'Onboarding', value: snapshot?.onboarding ?? 0 },
    { label: 'In Execution', value: snapshot?.in_execution ?? 0 },
    { label: 'Delayed / Pending', value: snapshot?.delayed_pending ?? 0 },
  ];

  return (
    <div className="w-full space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-dark-border bg-dark-card p-3 min-w-0">
            <p className="text-xl font-semibold tabular-nums text-text-primary">{c.value}</p>
            <p className="text-xs text-text-secondary mt-0.5">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="w-full flex flex-wrap items-center gap-2 justify-between">
        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
          <input
            className="input pl-8 text-sm w-full"
            placeholder="Search clients…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input text-sm w-auto min-w-[8.5rem]" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">All stages</option>
            {BD_OPS_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div className="w-full rounded-xl border border-dark-border bg-dark-card overflow-x-auto">
        {isLoading ? (
          <div className="h-32 animate-pulse" />
        ) : clients.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No operations clients yet"
              description="When a lead is marked Won, initiate an Operations handoff from the lead profile."
            />
          </div>
        ) : (
          <table className="task-table w-full text-sm">
            <thead>
              <tr>
                <th>Client</th>
                <th>Stage</th>
                <th>Ops Owner</th>
                <th>Start</th>
                <th>Pending Tasks</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => openOps(c.id)}>
                  <td className="font-medium text-text-primary">{c.company_name}</td>
                  <td>{labelFor(BD_OPS_STAGES, c.stage)}</td>
                  <td>{displayName(c.ops_owner)}</td>
                  <td>{c.start_date || c.expected_start_date || '—'}</td>
                  <td className="tabular-nums">{c.pending_tasks}</td>
                  <td>
                    {c.is_delayed ? (
                      <span className="text-amber-400">Delayed</span>
                    ) : c.handoff_status === 'pending_ack' ? (
                      <span className="text-sky-400">Awaiting ack</span>
                    ) : (
                      <span className="text-text-secondary">On track</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedId != null && (
        <OpsClientDrawer
          opsClientId={selectedId}
          users={users}
          onClose={() => {
            setSelectedId(null);
            onOpsOpen?.(null);
          }}
        />
      )}
    </div>
  );
}

function OpsClientDrawer({
  opsClientId,
  users,
  onClose,
}: {
  opsClientId: number;
  users: User[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { openTask } = useTaskDrawer();
  const [taskOpen, setTaskOpen] = useState(false);

  const { data: oc, isLoading } = useQuery({
    queryKey: ['bd-ops', 'ops-client', opsClientId],
    queryFn: async () => (await bdOpsApi.getOpsClient(opsClientId)).data.data!,
  });

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => bdOpsApi.updateOpsClient(opsClientId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops'] });
      toast.success('Updated');
    },
    onError: () => toast.error('Update failed'),
  });

  const ackMutation = useMutation({
    mutationFn: () => bdOpsApi.acknowledgeHandoff(opsClientId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops'] });
      toast.success('Handoff acknowledged');
    },
    onError: () => toast.error('Could not acknowledge'),
  });

  return (
    <Drawer isOpen onClose={onClose}>
      {isLoading || !oc ? (
        <div className="p-6 flex justify-center">
          <div className="animate-spin h-7 w-7 border-2 border-dark-border border-t-text-primary rounded-full" />
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">{oc.company_name}</h2>
              <p className="text-sm text-text-secondary mt-0.5">
                {labelFor(BD_OPS_STAGES, oc.stage)}
                {oc.is_delayed ? ' · Delayed' : ''}
              </p>
            </div>
            {oc.handoff_status === 'pending_ack' && (
              <button type="button" className="btn-primary text-xs" onClick={() => ackMutation.mutate()}>
                Acknowledge
              </button>
            )}
          </div>

          <DrawerSection title="Client Details">
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-text-muted">Primary contact</dt><dd>{oc.primary_contact || '—'}</dd></div>
              <div><dt className="text-xs text-text-muted">Ops owner</dt><dd>{displayName(oc.ops_owner)}</dd></div>
              <div><dt className="text-xs text-text-muted">BD owner</dt><dd>{displayName(oc.bd_owner)}</dd></div>
              <div><dt className="text-xs text-text-muted">Expected start</dt><dd>{oc.expected_start_date || '—'}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-text-muted">Agreed service</dt><dd className="whitespace-pre-wrap">{oc.agreed_service || '—'}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-text-muted">Commercial notes</dt><dd className="whitespace-pre-wrap">{oc.commercial_notes || '—'}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-text-muted">Special requirements</dt><dd className="whitespace-pre-wrap">{oc.special_requirements || '—'}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2 mt-3">
              <select
                className="input text-sm"
                value={oc.stage}
                onChange={(e) => updateMutation.mutate({ stage: e.target.value })}
              >
                {BD_OPS_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => updateMutation.mutate({ is_delayed: !oc.is_delayed })}
              >
                {oc.is_delayed ? 'Clear delayed' : 'Mark delayed'}
              </button>
              <select
                className="input text-sm"
                value={oc.issue_status || ''}
                onChange={(e) => updateMutation.mutate({ issue_status: e.target.value || null })}
              >
                <option value="">Issue status</option>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </DrawerSection>

          <DrawerSection title="Linked Tasks">
            <button type="button" className="text-xs text-accent-primary mb-2" onClick={() => setTaskOpen(true)}>
              + Add task
            </button>
            {(oc.tasks || []).length === 0 ? (
              <p className="text-sm text-text-muted">No linked tasks.</p>
            ) : (
              <ul className="space-y-1">
                {oc.tasks!.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="text-sm hover:underline" onClick={() => openTask(t.id)}>
                      {t.title} · {t.status.replace(/_/g, ' ')}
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
                    await bdOpsApi.uploadDocument('ops_client', opsClientId, file);
                    qc.invalidateQueries({ queryKey: ['bd-ops', 'ops-client', opsClientId] });
                    toast.success('Document uploaded');
                  } catch {
                    toast.error('Upload failed');
                  }
                }}
              />
            </label>
            {(oc.documents || []).length === 0 ? (
              <p className="text-sm text-text-muted">No documents.</p>
            ) : (
              <ul className="text-sm space-y-1">
                {oc.documents!.map((d) => (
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
            await bdOpsApi.createOpsTask(opsClientId, payload);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'ops-client', opsClientId] });
            setTaskOpen(false);
            toast.success('Task linked');
          }}
        />
      )}
    </Drawer>
  );
}
