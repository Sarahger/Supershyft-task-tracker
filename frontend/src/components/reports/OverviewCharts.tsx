import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { format, parseISO } from 'date-fns';
import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { reportsApi } from '../../services/endpoints';
import { useTheme } from '../../contexts/ThemeContext';
import { getChartTheme } from '../../lib/chartTheme';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import {
  AssignedLeavesDrawer,
  LEAVE_BALANCES_QUERY_KEY,
} from './AssignedLeavesDrawer';
import {
  LeaveTakenDrawer,
  type LeaveTakenDrawerTarget,
} from './LeaveTakenDrawer';
import type { ReportAnalytics, ReportLeaveBalance } from '../../types';

function periodLabel(start: string, end?: string) {
  const from = parseISO(start);
  if (!end) return format(from, 'MMM d');
  const to = parseISO(end);
  if (format(from, 'yyyy-MM') === format(to, 'yyyy-MM') && from.getDate() === 1 && to.getDate() >= 28) {
    return format(from, 'MMM yyyy');
  }
  if (format(from, 'MMM yyyy') === format(to, 'MMM yyyy')) {
    return `${format(from, 'MMM d')}–${format(to, 'd')}`;
  }
  return `${format(from, 'MMM d')} – ${format(to, 'MMM d')}`;
}

function ChartCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx('card p-6 min-h-[280px] h-full flex flex-col', className)}>
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-text-primary">{title}</h3>
          {description && (
            <p className="text-xs text-text-muted mt-1">{description}</p>
          )}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className={clsx('flex-1 min-h-0 mt-4', bodyClassName)}>{children}</div>
    </section>
  );
}

function EmptyChart({ text }: { text: string }) {
  return <p className="text-sm text-text-muted py-16 text-center">{text}</p>;
}

function formatLeaveDays(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function OverviewCharts({
  departmentId,
  start,
  end,
  onOpenEvaluation,
}: {
  departmentId?: number;
  start: string;
  end: string;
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
    </div>
  );
}

function AnnualLeavesCard() {
  const [takenTarget, setTakenTarget] = useState<LeaveTakenDrawerTarget | null>(null);
  const [editingAssigned, setEditingAssigned] = useState(false);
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

  return (
    <>
      <ChartCard
        title="Annual leaves"
        description={
          through
            ? `${displayYear} allotment · taken through week ending ${through}`
            : `${displayYear} allotment · taken through the current week`
        }
        action={
          !isLoading && !isError && rows.length > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditingAssigned(true)}
            >
              Edit assigned
            </Button>
          ) : null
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
                  className="rounded-xl border border-dark-border bg-surface-subtle px-3.5 py-3 flex items-center gap-3 min-w-0"
                >
                  <Avatar name={row.name} size="sm" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs font-medium text-text-primary truncate leading-tight" title={row.name}>
                      {row.name}
                    </p>
                    <div className="flex items-center gap-3.5">
                      <span className="tabular-nums text-xs font-medium text-text-muted">
                        {formatLeaveDays(row.assigned)}
                      </span>
                      <button
                        type="button"
                        title={`View leave dates for ${row.name}`}
                        onClick={() => setTakenTarget({ userId: row.user_id, personName: row.name })}
                        className="tabular-nums text-xs font-medium metric-amber-strong underline-offset-2 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/40"
                      >
                        {formatLeaveDays(row.taken)}
                      </button>
                      <span className="tabular-nums text-xs font-medium metric-emerald-strong">
                        {formatLeaveDays(row.pending)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </ChartCard>
      <LeaveTakenDrawer target={takenTarget} onClose={() => setTakenTarget(null)} />
      <AssignedLeavesDrawer
        open={editingAssigned}
        year={displayYear}
        rows={rows}
        onClose={() => setEditingAssigned(false)}
      />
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
    label: `${row.name} · ${periodLabel(row.period_start, row.period_end)}`,
  }));
  return (
    <ChartCard
      title="Top-Performing Employees"
      description="Finalized scores covering this week (week, bi/tri-week, or month)."
    >
      {rows.length === 0 ? <EmptyChart text="No finalized evaluations for this week." /> : (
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
                return [
                  `${value}/100 · ${periodLabel(row.period_start, row.period_end)}`,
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
