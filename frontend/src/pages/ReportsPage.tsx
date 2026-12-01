import { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { addDays, format, parseISO } from 'date-fns';
import clsx from 'clsx';
import { reportsApi, departmentsApi } from '../services/endpoints';
import { PageHeader } from '../components/ui/PageHeader';
import { Avatar } from '../components/ui/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { canAccessManagerFeatures } from '../lib/roles';
import {
  mondayOf,
  monthKeyFromDate,
  monthSelectOptions,
  weeksInMonth,
} from '../lib/weeklyPlanParse';
import { OverviewCharts } from '../components/reports/OverviewCharts';
import { EvaluationsPanel } from '../components/reports/EvaluationsPanel';
import {
  WorkloadTasksDrawer,
  type WorkloadDrawerTarget,
} from '../components/reports/WorkloadTasksDrawer';
import type { ReportAssigneeStats, WorkloadBucket } from '../types';

/** Mini pending-work bar: length vs max pending · blue = pending · red = overdue. */
function WorkloadBar({
  person,
  maxPending,
}: {
  person: ReportAssigneeStats;
  maxPending: number;
}) {
  const pending = Math.max(0, person.pending);
  const overdue = Math.max(0, Math.min(person.overdue, pending));
  const otherPending = Math.max(0, pending - overdue);

  if (pending <= 0 || maxPending <= 0) {
    return (
      <div
        className="h-2.5 rounded-full bg-dark-muted min-w-[96px]"
        title="No pending work"
      />
    );
  }

  const widthPct = Math.max(8, (pending / maxPending) * 100);

  return (
    <div
      className="h-2.5 rounded-full bg-dark-muted min-w-[96px] overflow-hidden"
      title={`${pending} pending · ${overdue} overdue`}
    >
      <div className="flex h-full" style={{ width: `${widthPct}%` }}>
        {otherPending > 0 && (
          <div
            style={{ width: `${(otherPending / pending) * 100}%`, backgroundColor: '#3b82f6' }}
            title="Pending"
          />
        )}
        {overdue > 0 && (
          <div
            style={{ width: `${(overdue / pending) * 100}%`, backgroundColor: '#ef4444' }}
            title="Overdue"
          />
        )}
      </div>
    </div>
  );
}

function CountButton({
  value,
  className,
  onClick,
  label,
}: {
  value: number;
  className?: string;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'tabular-nums font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/40 rounded px-1',
        className,
      )}
      aria-label={`View ${value} ${label}`}
    >
      {value}
    </button>
  );
}

function PersonWorkloadTable({
  people,
  onOpenBucket,
}: {
  people: ReportAssigneeStats[];
  onOpenBucket: (person: ReportAssigneeStats, bucket: WorkloadBucket) => void;
}) {
  if (!people.length) {
    return <p className="text-sm text-text-muted py-8 text-center">No assigned tasks yet.</p>;
  }

  const maxPending = Math.max(0, ...people.map((person) => person.pending));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-dark-border text-left">
            <th className="px-4 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider">Person</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Pending</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">In progress</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Overdue</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Blocked</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">In review</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Due this week</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Done</th>
            <th className="px-3 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider text-center">Cancelled</th>
            <th className="px-4 py-3 text-2xs font-medium text-text-muted uppercase tracking-wider min-w-[140px]">
              Load
              <span className="block normal-case tracking-normal font-normal text-text-muted/80">
                Blue pending · Red overdue
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.user_id} className="border-b border-dark-border hover:bg-dark-hover transition-colors">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3 min-w-[160px]">
                  <Avatar name={person.name} size="sm" />
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary truncate">{person.name}</p>
                    <p className="text-xs text-text-muted truncate">
                      {person.departments?.length ? person.departments.join(', ') : 'No department'}
                    </p>
                  </div>
                </div>
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.pending}
                  className={person.pending > 0 ? 'metric-sky-strong font-semibold' : 'text-text-muted'}
                  onClick={() => onOpenBucket(person, 'pending')}
                  label="pending tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.in_progress}
                  className="metric-amber-strong"
                  onClick={() => onOpenBucket(person, 'in_progress')}
                  label="in progress tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.overdue}
                  className={person.overdue > 0 ? 'metric-red' : 'text-text-muted'}
                  onClick={() => onOpenBucket(person, 'overdue')}
                  label="overdue tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.blocked}
                  className="metric-orange-strong"
                  onClick={() => onOpenBucket(person, 'blocked')}
                  label="blocked tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.in_review ?? 0}
                  className="metric-purple-strong"
                  onClick={() => onOpenBucket(person, 'in_review')}
                  label="in review tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.due_this_week}
                  className="metric-purple-strong"
                  onClick={() => onOpenBucket(person, 'due_this_week')}
                  label="tasks due this week"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.completed}
                  className="metric-emerald-strong"
                  onClick={() => onOpenBucket(person, 'completed')}
                  label="completed tasks"
                />
              </td>
              <td className="px-3 py-3 text-center">
                <CountButton
                  value={person.cancelled ?? 0}
                  className="text-text-muted"
                  onClick={() => onOpenBucket(person, 'cancelled')}
                  label="cancelled tasks"
                />
              </td>
              <td className="px-4 py-3">
                <WorkloadBar person={person} maxPending={maxPending} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type ReportTab = 'overview' | 'evaluations';

function iso(day: Date) {
  return format(day, 'yyyy-MM-dd');
}

function isoMonday(day: Date = new Date()) {
  return format(mondayOf(day), 'yyyy-MM-dd');
}

export default function ReportsPage() {
  const { user } = useAuth();
  const isManager = canAccessManagerFeatures(user);
  const [tab, setTab] = useState<ReportTab>('overview');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(() => monthKeyFromDate());
  const [weekStart, setWeekStart] = useState(isoMonday());
  const [openEvaluationId, setOpenEvaluationId] = useState<number | null>(null);
  const [workloadTarget, setWorkloadTarget] = useState<WorkloadDrawerTarget | null>(null);
  const clearOpenedEvaluation = useCallback(() => setOpenEvaluationId(null), []);

  const departmentId = departmentFilter ? Number(departmentFilter) : undefined;
  const monthOptions = useMemo(() => monthSelectOptions(), []);
  const weekOptions = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    if (!Number.isFinite(year) || !Number.isFinite(monthIndex)) return [];
    return weeksInMonth(year, monthIndex);
  }, [selectedMonth]);

  // Keep the week select valid when the month changes.
  useEffect(() => {
    if (!weekOptions.length) return;
    if (weekOptions.some((w) => w.monday === weekStart)) return;
    const todayMonday = isoMonday();
    const preferred =
      weekOptions.find((w) => w.monday === todayMonday)?.monday
      ?? weekOptions[0]?.monday;
    if (preferred) setWeekStart(preferred);
  }, [weekOptions, weekStart]);

  const onMonthChange = (monthValue: string) => {
    setSelectedMonth(monthValue);
    const [yearStr, monthStr] = monthValue.split('-');
    const weeks = weeksInMonth(Number(yearStr), Number(monthStr) - 1);
    if (!weeks.length) return;
    const todayMonday = isoMonday();
    const todayMonth = monthKeyFromDate();
    const nextWeek =
      monthValue === todayMonth
        ? (weeks.find((w) => w.monday === todayMonday) ?? weeks[weeks.length - 1])
        : weeks[0];
    setWeekStart(nextWeek.monday);
  };

  const range = useMemo(() => {
    const selectedWeek = weekOptions.find((w) => w.monday === weekStart) ?? weekOptions[0];
    if (selectedWeek) {
      return { start: selectedWeek.monday, end: selectedWeek.end };
    }
    const start = mondayOf(parseISO(weekStart));
    return { start: iso(start), end: iso(addDays(start, 6)) };
  }, [weekStart, weekOptions]);

  // Workload / pending-work is a current snapshot — department only.
  // Week range is applied to top performers via OverviewCharts analytics.
  const workloadFilters = useMemo(
    () => ({
      department_id: departmentId,
    }),
    [departmentId],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['reports', workloadFilters],
    queryFn: () => reportsApi.tasks(workloadFilters).then((r) => r.data.data),
    enabled: isManager,
    placeholderData: keepPreviousData,
  });

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list().then((r) => r.data.data),
    enabled: isManager,
  });

  const openWorkloadBucket = useCallback((person: ReportAssigneeStats, bucket: WorkloadBucket) => {
    setWorkloadTarget({
      userId: person.user_id,
      personName: person.name,
      bucket,
    });
  }, []);

  if (!isManager) {
    return (
      <div className="max-w-workspace mx-auto pb-12">
        <PageHeader title="Reports" subtitle="Reports are available to managers and admins." />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-workspace mx-auto pb-12 space-y-4">
        <div className="animate-pulse h-10 w-48 bg-dark-muted rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-72 bg-dark-muted rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-workspace mx-auto pb-12 space-y-8">
      <PageHeader
        title="Reports"
        subtitle="See who has work pending, what needs attention, and how the team is progressing"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {departments && departments.length > 0 && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="input py-1.5 text-sm w-auto"
                aria-label="Filter by department"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
            {tab === 'overview' && (
              <>
                <select
                  value={selectedMonth}
                  onChange={(e) => onMonthChange(e.target.value)}
                  className="input py-1.5 text-sm w-auto"
                  aria-label="Month"
                >
                  {monthOptions.map((month) => (
                    <option key={month.value} value={month.value}>{month.label}</option>
                  ))}
                </select>
                <select
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                  className="input py-1.5 text-sm w-auto"
                  aria-label="Week of month"
                >
                  {weekOptions.map((week) => (
                    <option key={week.monday} value={week.monday}>{week.label}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        }
      />

      <div className="flex gap-2 border-b border-dark-border">
        {([
          ['overview', 'Overview'],
          ['evaluations', 'Evaluations'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={clsx(
              'px-3 py-2 text-sm border-b-2 -mb-px',
              tab === id ? 'border-accent-primary text-text-primary' : 'border-transparent text-text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <>
          <OverviewCharts
            departmentId={departmentId}
            start={range.start}
            end={range.end}
            onOpenEvaluation={(id) => {
              setOpenEvaluationId(id);
              setTab('evaluations');
            }}
          />
          <section className="card overflow-hidden">
            <div className="px-6 py-5 border-b border-dark-border">
              <h2 className="text-sm font-medium text-text-primary">Workload by person</h2>
              <p className="text-xs text-text-muted mt-1">
                Pending tasks per team member — Load bar length shows who has the most pending work (blue pending · red overdue). Click a number to see the tasks.
              </p>
            </div>
            <PersonWorkloadTable
              people={data?.by_assignee ?? []}
              onOpenBucket={openWorkloadBucket}
            />
          </section>
        </>
      ) : (
        <EvaluationsPanel
          departmentId={departmentId}
          initialEvaluationId={openEvaluationId}
          onConsumedInitial={clearOpenedEvaluation}
        />
      )}

      <WorkloadTasksDrawer
        target={workloadTarget}
        departmentId={departmentId}
        onClose={() => setWorkloadTarget(null)}
      />
    </div>
  );
}
