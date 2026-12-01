import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { format, parseISO } from 'date-fns';
import {
  Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { reportsApi, usersApi } from '../../services/endpoints';
import { useTheme } from '../../contexts/ThemeContext';
import { getChartTheme } from '../../lib/chartTheme';
import { Avatar } from '../ui/Avatar';
import { toast } from '../ui/Toast';
import {
  LeaveTakenDrawer,
  type LeaveTakenDrawerTarget,
} from './LeaveTakenDrawer';
import type { ReportAnalytics, ReportAssigneeStats, ReportLeaveBalance } from '../../types';

function periodLabel(start: string) {
  return format(parseISO(start), 'MMM yyyy');
}

function ChartCard({
  title,
  description,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx('card p-6 min-h-[280px] h-full flex flex-col', className)}>
      <h3 className="text-sm font-medium text-text-primary shrink-0">{title}</h3>
      {description && (
        <p className="text-xs text-text-muted mt-1 mb-4 shrink-0">{description}</p>
      )}
      <div className={clsx('flex-1 min-h-0', bodyClassName)}>{children}</div>
    </section>
  );
}

function EmptyChart({ text }: { text: string }) {
  return <p className="text-sm text-text-muted py-16 text-center">{text}</p>;
}

function formatLeaveDays(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function errorMessage(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

export function OverviewCharts({
  departmentId,
  start,
  end,
  people,
  onOpenEvaluation,
}: {
  departmentId?: number;
  start: string;
  end: string;
  people: ReportAssigneeStats[];
  onOpenEvaluation: (evaluationId: number) => void;
}) {
  const { theme } = useTheme();
  const chartTheme = getChartTheme(theme);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['reports-analytics', start, end, departmentId ?? null],
    queryFn: () => reportsApi.analytics({
      start_date: start,
      end_date: end,
      ...(departmentId ? { department_id: departmentId } : {}),
    }).then((r) => r.data.data),
    enabled: Boolean(start && end),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-3 lg:min-h-[360px]">
        {isLoading ? (
          <div className="h-full min-h-[280px] bg-dark-muted rounded-lg animate-pulse" />
        ) : isError || !data ? (
          <p className="text-sm text-text-muted py-8">Could not load top performers.</p>
        ) : (
          <PerformersChart data={data} chartTheme={chartTheme} onOpen={onOpenEvaluation} />
        )}
      </div>
      <div className="lg:col-span-9 lg:min-h-[360px]">
        <AnnualLeavesCard />
      </div>
      <div className="lg:col-span-12">
        <PendingWorkChart people={people} chartTheme={chartTheme} />
      </div>
    </div>
  );
}

function AssignedLeaveEditor({
  userId,
  name,
  value,
  onSaved,
}: {
  userId: number;
  name: string;
  value: number;
  onSaved: (next: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const mutation = useMutation({
    mutationFn: (annual_leave_days: number) =>
      usersApi.update(userId, { annual_leave_days }).then((r) => r.data.data),
    onSuccess: (user) => {
      const next = user.annual_leave_days ?? value;
      onSaved(next);
      setEditing(false);
      toast.success(`Updated assigned leave for ${name}`);
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not update assigned leave'));
      setDraft(String(value));
      setEditing(false);
    },
  });

  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 365) {
      toast.error('Assigned leave must be between 0 and 365');
      setDraft(String(value));
      setEditing(false);
      return;
    }
    if (parsed === value) {
      setEditing(false);
      return;
    }
    mutation.mutate(parsed);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="number"
        min={0}
        max={365}
        inputMode="numeric"
        aria-label={`Assigned leave for ${name}`}
        value={draft}
        disabled={mutation.isPending}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(String(value));
            setEditing(false);
          }
        }}
        className="w-10 rounded border border-dark-border bg-dark-card px-1 py-0.5 text-center text-2xs tabular-nums text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
      />
    );
  }

  return (
    <button
      type="button"
      title={`Edit assigned leave for ${name}`}
      onClick={() => setEditing(true)}
      className="tabular-nums text-2xs text-text-muted underline-offset-2 hover:underline hover:text-text-secondary rounded px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/40"
    >
      {formatLeaveDays(value)}
    </button>
  );
}

const LEAVE_BALANCES_QUERY_KEY = ['reports-leave-balances'] as const;

function AnnualLeavesCard() {
  const qc = useQueryClient();
  const [takenTarget, setTakenTarget] = useState<LeaveTakenDrawerTarget | null>(null);
  const year = new Date().getFullYear();

  // Stable, unfiltered fetch — annual leaves ignore duration and department filters.
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: LEAVE_BALANCES_QUERY_KEY,
    queryFn: () =>
      reportsApi
        .analytics({
          start_date: `${year}-01-01`,
          end_date: `${year}-12-31`,
        })
        .then((r) => (r.data.data.leave_balances ?? []) as ReportLeaveBalance[]),
    staleTime: 60_000,
  });

  const through = rows[0]?.through
    ? format(parseISO(rows[0].through), 'MMM d')
    : null;
  const displayYear = rows[0]?.year ?? year;

  const patchAssigned = (userId: number, assigned: number) => {
    qc.setQueryData(LEAVE_BALANCES_QUERY_KEY, (current: ReportLeaveBalance[] | undefined) => {
      if (!current) return current;
      return current.map((row) => {
        if (row.user_id !== userId) return row;
        const pending = Math.max(0, Math.round((assigned - row.taken) * 10) / 10);
        return { ...row, assigned, pending };
      });
    });
  };

  return (
    <>
      <ChartCard
        title="Annual leaves"
        description={
          through
            ? `${displayYear} allotment · taken through week ending ${through}`
            : `${displayYear} allotment · taken through the current week`
        }
        bodyClassName="overflow-y-auto"
      >
        {isLoading ? (
          <div className="h-full min-h-[200px] bg-dark-muted rounded-lg animate-pulse" />
        ) : isError ? (
          <EmptyChart text="Could not load annual leaves." />
        ) : rows.length === 0 ? (
          <EmptyChart text="No people to show." />
        ) : (
          <div className="space-y-3 h-full">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs shrink-0">
              <span className="text-text-muted font-medium">Assigned</span>
              <span className="metric-amber-strong font-medium">Taken</span>
              <span className="metric-emerald-strong font-medium">Remaining</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 content-start">
              {rows.map((row) => (
                <div
                  key={row.user_id}
                  className="rounded-lg border border-dark-border bg-surface-subtle px-3 py-2.5 flex items-center gap-2.5"
                  title={row.name}
                >
                  <Avatar name={row.name} size="md" />
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <AssignedLeaveEditor
                      userId={row.user_id}
                      name={row.name}
                      value={row.assigned}
                      onSaved={(next) => patchAssigned(row.user_id, next)}
                    />
                    <button
                      type="button"
                      title={`View leave dates for ${row.name}`}
                      onClick={() => setTakenTarget({ userId: row.user_id, personName: row.name })}
                      className="tabular-nums text-base font-semibold metric-amber-strong underline-offset-2 hover:underline rounded px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/40"
                    >
                      {formatLeaveDays(row.taken)}
                    </button>
                    <span className="tabular-nums text-base font-semibold metric-emerald-strong">
                      {formatLeaveDays(row.pending)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </ChartCard>
      <LeaveTakenDrawer target={takenTarget} onClose={() => setTakenTarget(null)} />
    </>
  );
}

function chartFirstName(name: string, taken: Map<string, number>) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] || name;
  if ((taken.get(first) ?? 0) < 2) return first;
  const last = parts[1];
  return last ? `${first} ${last[0]}` : first;
}

function PendingWorkChart({
  people,
  chartTheme,
}: {
  people: ReportAssigneeStats[];
  chartTheme: ReturnType<typeof getChartTheme>;
}) {
  const ranked = people
    .filter((person) => person.pending > 0)
    .slice()
    .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name));
  const firstCounts = new Map<string, number>();
  ranked.forEach((person) => {
    const first = person.name.trim().split(/\s+/)[0] || person.name;
    firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
  });
  const rows = ranked.map((person) => ({
    name: chartFirstName(person.name, firstCounts),
    fullName: person.name,
    pending: Math.max(0, person.pending - person.overdue),
    overdue: person.overdue,
  }));
  return (
    <ChartCard title="Who has the most pending work?" description="Blue = pending · Red segment = overdue within pending">
      {rows.length === 0 ? <EmptyChart text="Nobody has pending work." /> : (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
            <XAxis dataKey="name" tick={{ fill: chartTheme.axisTick, fontSize: 12 }} axisLine={{ stroke: chartTheme.axisLine }} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: chartTheme.axisTick, fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
            <Tooltip
              contentStyle={chartTheme.tooltip}
              cursor={{ fill: chartTheme.cursor }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as { fullName: string; pending: number; overdue: number };
                return (
                  <div style={chartTheme.tooltip} className="px-3 py-2">
                    <p>{row.fullName}</p>
                    <p>Pending {row.pending + row.overdue}</p>
                    <p>Overdue {row.overdue}</p>
                  </div>
                );
              }}
            />
            <Legend
              iconType="square"
              formatter={(value) => <span style={{ color: chartTheme.axisTick }}>{value}</span>}
            />
            <Bar dataKey="pending" name="Pending" stackId="work" fill="#3b82f6" maxBarSize={56} />
            <Bar dataKey="overdue" name="Overdue" stackId="work" fill="#ef4444" maxBarSize={56} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

function PerformersChart({
  data,
  chartTheme,
  onOpen,
}: {
  data: ReportAnalytics;
  chartTheme: ReturnType<typeof getChartTheme>;
  onOpen: (evaluationId: number) => void;
}) {
  const firstCounts = new Map<string, number>();
  data.top_performers.forEach((row) => {
    const first = row.name.trim().split(/\s+/)[0] || row.name;
    firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
  });
  const rows = data.top_performers.map((row) => ({
    ...row,
    shortName: chartFirstName(row.name, firstCounts),
    label: `${row.name} · ${periodLabel(row.period_start)} avg`,
  }));
  return (
    <ChartCard
      title="Top-Performing Employees"
      description="Monthly avg of finalized scores."
    >
      {rows.length === 0 ? <EmptyChart text="No finalized evaluations for this period." /> : (
        <ResponsiveContainer width="100%" height="100%" minHeight={240}>
          <BarChart data={rows} margin={{ left: 0, right: 8, top: 8, bottom: 4 }}>
            <XAxis
              dataKey="shortName"
              tick={{ fill: chartTheme.axisTick, fontSize: 11 }}
              axisLine={{ stroke: chartTheme.axisLine }}
              tickLine={false}
              interval={0}
            />
            <YAxis
              type="number"
              domain={[0, 100]}
              tick={{ fill: chartTheme.axisTick, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={28}
            />
            <Tooltip
              contentStyle={chartTheme.tooltip}
              cursor={{ fill: chartTheme.cursor }}
              formatter={(value, _name, item) => {
                const row = item.payload as typeof rows[number];
                const count = row.evaluation_count ?? 1;
                return [
                  `${value}/100 · ${periodLabel(row.period_start)} avg (${count} period${count === 1 ? '' : 's'})`,
                  row.name,
                ];
              }}
            />
            <Bar
              dataKey="score"
              fill="#a78bfa"
              radius={[4, 4, 0, 0]}
              maxBarSize={40}
              cursor="pointer"
              onClick={(bar) => {
                const row = (bar as { payload?: typeof rows[number] }).payload;
                if (row?.evaluation_id) onOpen(row.evaluation_id);
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
