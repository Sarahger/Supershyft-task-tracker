import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { reportsApi } from '../../services/endpoints';
import { Drawer } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';

export interface LeaveTakenDrawerTarget {
  userId: number;
  personName: string;
}

function formatLeaveDate(value: string) {
  try {
    return format(parseISO(value.slice(0, 10)), 'EEE, MMM d, yyyy');
  } catch {
    return value;
  }
}

function formatTaken(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function LeaveTakenDrawer({
  target,
  onClose,
}: {
  target: LeaveTakenDrawerTarget | null;
  onClose: () => void;
}) {
  const open = target != null;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['reports-leave-taken', target?.userId],
    queryFn: () =>
      reportsApi.leaveTaken({ user_id: target!.userId }).then((r) => r.data.data),
    enabled: open,
  });

  return (
    <Drawer isOpen={open} onClose={onClose}>
      <div className="px-6 pt-14 pb-8 space-y-5" data-testid="leave-taken-drawer">
        <header>
          <h2 className="text-base font-medium text-text-primary">
            Leave taken · {target?.personName}
          </h2>
          <p className="text-xs text-text-muted mt-1">
            {data
              ? `${formatTaken(data.taken)} day${data.taken === 1 ? '' : 's'} through week ending ${format(parseISO(data.through), 'MMM d')} · working days only`
              : 'Loading leave dates…'}
          </p>
        </header>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-text-muted py-8 text-center">Could not load leave dates.</p>
        ) : !data?.days.length ? (
          <p className="text-sm text-text-muted py-8 text-center">No leave taken on working days yet.</p>
        ) : (
          <ul className="rounded-lg border border-dark-border overflow-hidden divide-y divide-dark-border">
            {data.days.map((day) => (
              <li
                key={`${day.date}-${day.status}`}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <p className="text-sm text-text-primary">{formatLeaveDate(day.date)}</p>
                <span className="chip bg-surface-muted metric-amber-strong text-2xs">
                  {day.label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Drawer>
  );
}
