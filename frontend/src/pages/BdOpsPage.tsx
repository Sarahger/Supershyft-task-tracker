import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { PageHeader } from '../components/ui/PageHeader';
import { BdOverviewTab } from '../components/bd-ops/BdOverviewTab';
import { BdLeadsPartnersTab } from '../components/bd-ops/BdLeadsPartnersTab';
import { BdOutreachTab } from '../components/bd-ops/BdOutreachTab';
import { BdOperationsTab } from '../components/bd-ops/BdOperationsTab';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'leads', label: 'Leads & Partners' },
  { id: 'outreach', label: 'Outreach' },
  { id: 'operations', label: 'Operations' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function BdOpsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabId) || 'overview';
  const activeTab = TABS.some((t) => t.id === tab) ? tab : 'overview';

  const leadId = useMemo(() => {
    const raw = params.get('lead');
    return raw ? Number(raw) : null;
  }, [params]);
  const opsId = useMemo(() => {
    const raw = params.get('ops');
    return raw ? Number(raw) : null;
  }, [params]);
  const view = params.get('view');
  const stageFilter = params.get('stage');

  const setTab = (next: TabId, extras?: Record<string, string | null>) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', next);
    if (extras) {
      Object.entries(extras).forEach(([k, v]) => {
        if (v == null || v === '') nextParams.delete(k);
        else nextParams.set(k, v);
      });
    }
    setParams(nextParams, { replace: true });
  };

  return (
    <div className="w-full max-w-none pb-12">
      <PageHeader
        title="BD & Ops"
        subtitle="Leads, partnerships, outreach, and client operations"
      />

      <div className="mb-5 flex w-full gap-1 overflow-x-auto overflow-y-hidden border-b border-dark-border scrollbar-none">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={clsx(
              'px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors',
              activeTab === t.id
                ? 'border-accent-primary text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <BdOverviewTab
          onNavigate={(nextTab, extras) => setTab(nextTab as TabId, extras)}
        />
      )}
      {activeTab === 'leads' && (
        <BdLeadsPartnersTab
          initialLeadId={leadId}
          initialView={view === 'partnerships' ? 'partnerships' : 'leads'}
          initialStage={stageFilter}
          onLeadOpen={(id) => setTab('leads', { lead: id != null ? String(id) : null })}
        />
      )}
      {activeTab === 'outreach' && <BdOutreachTab />}
      {activeTab === 'operations' && (
        <BdOperationsTab
          initialOpsId={opsId}
          onOpsOpen={(id) => setTab('operations', { ops: id != null ? String(id) : null })}
        />
      )}
    </div>
  );
}
