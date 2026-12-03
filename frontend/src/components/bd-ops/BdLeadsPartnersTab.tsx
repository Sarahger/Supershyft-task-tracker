import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { bdOpsApi, usersApi } from '../../services/endpoints';
import type { BdLead, BdPartnership, User } from '../../types';
import { BD_LEAD_STAGES, BD_PIPELINE_STAGES, BD_PRIORITIES, displayName, labelFor } from '../../lib/bdOps';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/Skeleton';
import { toast } from '../ui/Toast';
import { BdLeadDrawer } from './BdLeadDrawer';
import { BdLeadFormModal } from './BdLeadFormModal';
import { BdPartnershipDrawer } from './BdPartnershipDrawer';
import { BdPartnershipFormModal } from './BdPartnershipFormModal';

interface Props {
  initialLeadId?: number | null;
  initialView?: 'leads' | 'partnerships';
  initialStage?: string | null;
  onLeadOpen?: (id: number | null) => void;
}

export function BdLeadsPartnersTab({
  initialLeadId,
  initialView = 'leads',
  initialStage,
  onLeadOpen,
}: Props) {
  const qc = useQueryClient();
  const [segment, setSegment] = useState<'leads' | 'partnerships'>(initialView);
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState(initialStage || '');
  const [priority, setPriority] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(initialLeadId ?? null);
  const [selectedPartnershipId, setSelectedPartnershipId] = useState<number | null>(null);
  const [createLeadOpen, setCreateLeadOpen] = useState(false);
  const [createPartnershipOpen, setCreatePartnershipOpen] = useState(false);

  useEffect(() => {
    if (initialLeadId) setSelectedLeadId(initialLeadId);
  }, [initialLeadId]);

  useEffect(() => {
    if (initialView) setSegment(initialView);
  }, [initialView]);

  useEffect(() => {
    if (initialStage) {
      setStage(initialStage);
      setViewMode('table');
    }
  }, [initialStage]);

  const { data: users = [] } = useQuery({
    queryKey: ['users', 'bd-ops-picker'],
    queryFn: async () => {
      const res = await usersApi.list({ page_size: 100 });
      return (res.data.data?.items || []) as User[];
    },
  });

  const leadsQuery = useQuery({
    queryKey: ['bd-ops', 'leads', search, stage, priority, ownerId],
    queryFn: async () =>
      (
        await bdOpsApi.listLeads({
          search: search || undefined,
          stage: stage || undefined,
          priority: priority || undefined,
          owner_id: ownerId ? Number(ownerId) : undefined,
        })
      ).data.data || [],
    enabled: segment === 'leads',
  });

  const partnershipsQuery = useQuery({
    queryKey: ['bd-ops', 'partnerships', search, ownerId],
    queryFn: async () =>
      (
        await bdOpsApi.listPartnerships({
          search: search || undefined,
          owner_id: ownerId ? Number(ownerId) : undefined,
        })
      ).data.data || [],
    enabled: segment === 'partnerships',
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, nextStage }: { id: number; nextStage: string }) =>
      bdOpsApi.updateLeadStage(id, nextStage),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops', 'leads'] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'overview'] });
    },
    onError: () => toast.error('Could not update stage'),
  });

  const leadsByStage = useMemo(() => {
    const map: Record<string, BdLead[]> = {};
    BD_LEAD_STAGES.forEach((s) => {
      map[s.value] = [];
    });
    (leadsQuery.data || []).forEach((lead) => {
      const key = lead.stage in map ? lead.stage : 'new';
      map[key].push(lead);
    });
    return map;
  }, [leadsQuery.data]);

  const openLead = (id: number) => {
    setSelectedLeadId(id);
    onLeadOpen?.(id);
  };

  return (
    <div className="w-full space-y-4">
      <div className="w-full flex flex-wrap items-center gap-2 justify-between">
        <div className="inline-flex rounded-lg border border-dark-border p-0.5 bg-dark-card">
          {(['leads', 'partnerships'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSegment(s)}
              className={clsx(
                'px-3 py-1.5 text-sm rounded-md transition-colors',
                segment === s ? 'bg-accent-primary/15 text-accent-primary font-medium' : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {s === 'leads' ? 'Leads' : 'Partnerships'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {segment === 'leads' && (
            <div className="inline-flex rounded-lg border border-dark-border p-0.5">
              <button
                type="button"
                className={clsx('p-1.5 rounded-md', viewMode === 'board' ? 'bg-dark-hover text-text-primary' : 'text-text-muted')}
                onClick={() => setViewMode('board')}
                aria-label="Board view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={clsx('p-1.5 rounded-md', viewMode === 'table' ? 'bg-dark-hover text-text-primary' : 'text-text-muted')}
                onClick={() => setViewMode('table')}
                aria-label="Table view"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn-primary text-sm inline-flex items-center gap-1.5"
            onClick={() => (segment === 'leads' ? setCreateLeadOpen(true) : setCreatePartnershipOpen(true))}
          >
            <Plus className="h-4 w-4" />
            {segment === 'leads' ? 'New Lead' : 'New Partnership'}
          </button>
        </div>
      </div>

      <div className="w-full flex flex-wrap items-center gap-2 justify-between">
        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
          <input
            className="input pl-8 text-sm w-full"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {segment === 'leads' && (
            <>
              <select className="input text-sm w-auto min-w-[8.5rem]" value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">All stages</option>
                {BD_LEAD_STAGES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
              <select className="input text-sm w-auto min-w-[8.5rem]" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="">All priorities</option>
                {BD_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </>
          )}
          <select className="input text-sm w-auto min-w-[8.5rem]" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">All owners</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>
            ))}
          </select>
        </div>
      </div>

      {segment === 'leads' && viewMode === 'board' && (
        <div className="w-full flex gap-3 overflow-x-auto pb-2">
          {[...BD_PIPELINE_STAGES, ...BD_LEAD_STAGES.filter((s) => ['won', 'lost', 'on_hold'].includes(s.value))].map((col) => (
            <div
              key={col.value}
              className="w-64 min-w-[16rem] shrink-0 rounded-xl border border-dark-border bg-dark-card flex flex-col max-h-[62vh]"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = Number(e.dataTransfer.getData('leadId'));
                if (id) stageMutation.mutate({ id, nextStage: col.value });
              }}
            >
              <div className="px-3 py-2 border-b border-dark-border flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">{col.label}</span>
                <span className="text-2xs text-text-muted tabular-nums">{leadsByStage[col.value]?.length || 0}</span>
              </div>
              <div className="p-2 space-y-2 overflow-y-auto">
                {(leadsByStage[col.value] || []).map((lead) => (
                  <button
                    key={lead.id}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('leadId', String(lead.id))}
                    onClick={() => openLead(lead.id)}
                    className="w-full text-left rounded-lg border border-dark-border bg-dark-bg p-2.5 hover:border-accent-primary/40 transition-colors"
                  >
                    <p className="text-sm font-medium text-text-primary truncate">{lead.company_name}</p>
                    <p className="text-xs text-text-muted truncate mt-0.5">{lead.contact_person || 'No contact'}</p>
                    <div className="flex items-center justify-between mt-2">
                      <span className={clsx(
                        'text-2xs px-1.5 py-0.5 rounded capitalize',
                        lead.priority === 'high' && 'bg-red-500/15 text-red-400',
                        lead.priority === 'medium' && 'bg-amber-500/15 text-amber-400',
                        lead.priority === 'low' && 'bg-sky-500/15 text-sky-400',
                      )}>
                        {lead.priority}
                      </span>
                      {lead.owner && (
                        <Avatar name={displayName(lead.owner)} src={lead.owner.profile_picture} size="sm" />
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {segment === 'leads' && viewMode === 'table' && (
        <LeadsTable
          leads={leadsQuery.data || []}
          loading={leadsQuery.isLoading}
          onOpen={openLead}
          onStageChange={(id, next) => stageMutation.mutate({ id, nextStage: next })}
        />
      )}

      {segment === 'partnerships' && (
        <PartnershipsTable
          rows={partnershipsQuery.data || []}
          loading={partnershipsQuery.isLoading}
          onOpen={setSelectedPartnershipId}
        />
      )}

      {selectedLeadId != null && (
        <BdLeadDrawer
          leadId={selectedLeadId}
          users={users}
          onClose={() => {
            setSelectedLeadId(null);
            onLeadOpen?.(null);
          }}
        />
      )}
      {selectedPartnershipId != null && (
        <BdPartnershipDrawer
          partnershipId={selectedPartnershipId}
          users={users}
          onClose={() => setSelectedPartnershipId(null)}
        />
      )}
      {createLeadOpen && (
        <BdLeadFormModal
          users={users}
          onClose={() => setCreateLeadOpen(false)}
          onCreated={(lead) => {
            setCreateLeadOpen(false);
            openLead(lead.id);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'leads'] });
          }}
        />
      )}
      {createPartnershipOpen && (
        <BdPartnershipFormModal
          users={users}
          onClose={() => setCreatePartnershipOpen(false)}
          onCreated={(p) => {
            setCreatePartnershipOpen(false);
            setSelectedPartnershipId(p.id);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'partnerships'] });
          }}
        />
      )}
    </div>
  );
}

function LeadsTable({
  leads,
  loading,
  onOpen,
  onStageChange,
}: {
  leads: BdLead[];
  loading: boolean;
  onOpen: (id: number) => void;
  onStageChange: (id: number, stage: string) => void;
}) {
  if (loading) {
    return <div className="w-full h-40 rounded-xl border border-dark-border animate-pulse" />;
  }
  if (!leads.length) {
    return (
      <div className="w-full rounded-xl border border-dark-border bg-dark-card">
        <EmptyState title="No leads yet" description="Create a lead to start tracking opportunities." />
      </div>
    );
  }
  return (
    <div className="w-full rounded-xl border border-dark-border bg-dark-card overflow-x-auto">
      <table className="task-table w-full text-sm">
        <thead>
          <tr>
            <th>Company</th>
            <th>Contact</th>
            <th>Owner</th>
            <th>Priority</th>
            <th>Stage</th>
            <th>Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id} className="cursor-pointer" onClick={() => onOpen(lead.id)}>
              <td className="font-medium text-text-primary">{lead.company_name}</td>
              <td>{lead.contact_person || '—'}</td>
              <td>{displayName(lead.owner)}</td>
              <td className="capitalize">{lead.priority}</td>
              <td onClick={(e) => e.stopPropagation()}>
                <select
                  className="input text-xs py-1"
                  value={lead.stage}
                  onChange={(e) => onStageChange(lead.id, e.target.value)}
                >
                  {BD_LEAD_STAGES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </td>
              <td>{lead.next_follow_up_date ? new Date(lead.next_follow_up_date).toLocaleDateString() : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PartnershipsTable({
  rows,
  loading,
  onOpen,
}: {
  rows: BdPartnership[];
  loading: boolean;
  onOpen: (id: number) => void;
}) {
  if (loading) return <div className="w-full h-40 rounded-xl border border-dark-border animate-pulse" />;
  if (!rows.length) {
    return (
      <div className="w-full rounded-xl border border-dark-border bg-dark-card">
        <EmptyState title="No partnerships yet" description="Add partners and track agreement status here." />
      </div>
    );
  }
  return (
    <div className="w-full rounded-xl border border-dark-border bg-dark-card overflow-x-auto">
      <table className="task-table w-full text-sm">
        <thead>
          <tr>
            <th>Organisation</th>
            <th>Contact</th>
            <th>Owner</th>
            <th>Status</th>
            <th>Agreement</th>
            <th>Renewal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="cursor-pointer" onClick={() => onOpen(p.id)}>
              <td className="font-medium text-text-primary">{p.organisation_name}</td>
              <td>{p.contact_person || '—'}</td>
              <td>{displayName(p.owner)}</td>
              <td>{labelFor([{ value: p.status, label: p.status.replace(/_/g, ' ') }], p.status)}</td>
              <td>{p.agreement_status || '—'}</td>
              <td>{p.renewal_date ? new Date(p.renewal_date).toLocaleDateString() : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
