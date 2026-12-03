import { useQuery } from '@tanstack/react-query';
import {
  Building2, Handshake, Scale, Mail, Video, Clock3, AlertTriangle,
} from 'lucide-react';
import clsx from 'clsx';
import { bdOpsApi } from '../../services/endpoints';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/Skeleton';
import { displayName } from '../../lib/bdOps';

interface Props {
  onNavigate: (tab: string, extras?: Record<string, string | null>) => void;
}

const KPI = [
  { key: 'active_leads', label: 'Active Leads', icon: Building2, color: 'border-sky-500/20 bg-sky-500/5', iconWrap: 'bg-sky-500/10 text-sky-400', tab: 'leads' },
  { key: 'active_partnerships', label: 'Active Partnerships', icon: Handshake, color: 'border-emerald-500/20 bg-emerald-500/5', iconWrap: 'bg-emerald-500/10 text-emerald-400', tab: 'leads', extras: { view: 'partnerships' } },
  { key: 'leads_in_negotiation', label: 'In Negotiation', icon: Scale, color: 'border-amber-500/20 bg-amber-500/5', iconWrap: 'bg-amber-500/10 text-amber-400', tab: 'leads', extras: { stage: 'negotiation' } },
  { key: 'emails_sent_today', label: 'Emails Sent Today', icon: Mail, color: 'border-violet-500/20 bg-violet-500/5', iconWrap: 'bg-violet-500/10 text-violet-400', tab: 'outreach' },
  { key: 'meetings_today', label: 'Meetings Today', icon: Video, color: 'border-orange-500/20 bg-orange-500/5', iconWrap: 'bg-orange-500/10 text-orange-400', tab: 'outreach' },
  { key: 'followups_due', label: 'Follow-ups Due', icon: Clock3, color: 'border-red-500/20 bg-red-500/5', iconWrap: 'bg-red-500/10 text-red-400', tab: 'outreach' },
] as const;

export function BdOverviewTab({ onNavigate }: Props) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['bd-ops', 'overview'],
    queryFn: async () => (await bdOpsApi.overview()).data.data!,
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl border border-dark-border bg-dark-card animate-pulse" />
        ))}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-xl border border-dark-border bg-dark-card p-6 text-center">
        <p className="text-sm text-text-secondary mb-3">Could not load overview.</p>
        <button type="button" className="btn-secondary text-sm" onClick={() => refetch()}>Retry</button>
      </div>
    );
  }

  const snap = data.snapshot;

  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-sm font-medium text-text-secondary mb-3">Business Snapshot</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {KPI.map((card) => {
            const Icon = card.icon;
            const value = snap[card.key as keyof typeof snap] ?? 0;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onNavigate(card.tab, 'extras' in card ? (card.extras as Record<string, string>) : undefined)}
                className={clsx(
                  'rounded-xl border p-3 text-left transition-colors hover:bg-dark-hover',
                  card.color,
                )}
              >
                <div className={clsx('inline-flex h-7 w-7 items-center justify-center rounded-lg mb-2', card.iconWrap)}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <p className="text-xl font-semibold text-text-primary tabular-nums">{value}</p>
                <p className="text-xs text-text-secondary mt-0.5">{card.label}</p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-xl border border-dark-border bg-dark-card overflow-hidden">
          <div className="px-4 py-3 border-b border-dark-border">
            <h2 className="text-sm font-medium text-text-primary">Today's Team Activity</h2>
          </div>
          {data.team_activity.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No BD or Operations members yet" description="Assign users to the BD or Operations department to see activity here." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="task-table w-full text-sm">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Active Leads</th>
                    <th>Tasks Due Today</th>
                    <th>Meetings Today</th>
                  </tr>
                </thead>
                <tbody>
                  {data.team_activity.map((row) => (
                    <tr key={row.user?.id ?? Math.random()}>
                      <td>
                        <div className="flex items-center gap-2">
                          <Avatar name={displayName(row.user)} src={row.user?.profile_picture} size="sm" />
                          <span className="text-text-primary">{displayName(row.user)}</span>
                        </div>
                      </td>
                      <td className="tabular-nums">{row.active_leads_assigned}</td>
                      <td className="tabular-nums">{row.tasks_due_today}</td>
                      <td className="tabular-nums">{row.meetings_today}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-dark-border bg-dark-card overflow-hidden">
          <div className="px-4 py-3 border-b border-dark-border flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-medium text-text-primary">Needs Attention</h2>
          </div>
          {data.needs_attention.length === 0 ? (
            <div className="p-6">
              <EmptyState title="All clear" description="No overdue follow-ups or delayed items right now." />
            </div>
          ) : (
            <ul className="divide-y divide-dark-border max-h-80 overflow-y-auto">
              {data.needs_attention.map((item, idx) => (
                <li key={`${item.type}-${item.entity_id}-${idx}`}>
                  <button
                    type="button"
                    className="w-full text-left px-4 py-3 text-sm text-text-primary hover:bg-dark-hover transition-colors"
                    onClick={() => {
                      const url = new URL(item.link, window.location.origin);
                      const tab = url.searchParams.get('tab') || 'overview';
                      const extras: Record<string, string | null> = {};
                      url.searchParams.forEach((v, k) => {
                        if (k !== 'tab') extras[k] = v;
                      });
                      onNavigate(tab, extras);
                    }}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
