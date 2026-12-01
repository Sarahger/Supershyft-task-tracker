import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Minus, Plus } from 'lucide-react';
import { usersApi } from '../../services/endpoints';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Modal';
import { toast } from '../ui/Toast';
import type { ReportLeaveBalance } from '../../types';

export const LEAVE_BALANCES_QUERY_KEY = ['reports-leave-balances'] as const;

const ASSIGNED_MIN = 0;
const ASSIGNED_MAX = 365;

function errorMessage(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

function parseAssigned(value: string): number | null {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < ASSIGNED_MIN || parsed > ASSIGNED_MAX) return null;
  return parsed;
}

/** Compact [-] value [+] stepper — red decrement / green increment. */
function LeaveStepper({
  value,
  onChange,
  disabled,
  invalid,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  ariaLabel: string;
}) {
  const parsed = parseAssigned(value);
  const numeric = parsed ?? ASSIGNED_MIN;

  const bump = (delta: number) => {
    const base = parseAssigned(value) ?? 0;
    onChange(String(Math.min(ASSIGNED_MAX, Math.max(ASSIGNED_MIN, base + delta))));
  };

  return (
    <div
      className={clsx(
        'inline-flex items-center gap-1 rounded-lg border bg-dark-card p-0.5',
        invalid ? 'border-red-500/60' : 'border-dark-border',
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${ariaLabel}`}
        disabled={disabled || numeric <= ASSIGNED_MIN}
        onClick={() => bump(-1)}
        className={clsx(
          'flex h-7 w-7 items-center justify-center rounded-md transition-colors',
          'bg-red-500/15 text-red-400 hover:bg-red-500/25',
          'disabled:opacity-40 disabled:hover:bg-red-500/15',
        )}
      >
        <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, '');
          onChange(raw);
        }}
        onBlur={() => {
          if (value.trim() === '') return;
          const next = parseAssigned(value);
          if (next === null) onChange(String(Math.min(ASSIGNED_MAX, Math.max(ASSIGNED_MIN, Number.parseInt(value, 10) || 0))));
        }}
        className="w-10 bg-transparent py-1 text-center text-sm tabular-nums text-text-primary outline-none focus:outline-none"
      />
      <button
        type="button"
        aria-label={`Increase ${ariaLabel}`}
        disabled={disabled || numeric >= ASSIGNED_MAX}
        onClick={() => bump(1)}
        className={clsx(
          'flex h-7 w-7 items-center justify-center rounded-md transition-colors',
          'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25',
          'disabled:opacity-40 disabled:hover:bg-emerald-500/15',
        )}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
    </div>
  );
}

export function AssignedLeavesDrawer({
  open,
  year,
  rows,
  onClose,
}: {
  open: boolean;
  year: number;
  rows: ReportLeaveBalance[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [setAllValue, setSetAllValue] = useState('');

  useEffect(() => {
    if (!open) return;
    const next: Record<number, string> = {};
    rows.forEach((row) => {
      next[row.user_id] = String(row.assigned);
    });
    setDrafts(next);
    setSetAllValue('');
  }, [open, rows]);

  const changed = useMemo(() => {
    const updates: { userId: number; assigned: number }[] = [];
    for (const row of rows) {
      const draft = drafts[row.user_id];
      if (draft === undefined) continue;
      const parsed = parseAssigned(draft);
      if (parsed === null) continue;
      if (parsed !== row.assigned) updates.push({ userId: row.user_id, assigned: parsed });
    }
    return updates;
  }, [drafts, rows]);

  const invalid = useMemo(() => {
    return rows.some((row) => {
      const draft = drafts[row.user_id];
      if (draft === undefined || draft.trim() === '') return true;
      return parseAssigned(draft) === null;
    });
  }, [drafts, rows]);

  const mutation = useMutation({
    mutationFn: async (updates: { userId: number; assigned: number }[]) => {
      const results = await Promise.all(
        updates.map(({ userId, assigned }) =>
          usersApi.update(userId, { annual_leave_days: assigned }).then((r) => ({
            userId,
            assigned: r.data.data.annual_leave_days ?? assigned,
          })),
        ),
      );
      return results;
    },
    onSuccess: (results) => {
      const byId = new Map(results.map((r) => [r.userId, r.assigned]));
      qc.setQueryData(LEAVE_BALANCES_QUERY_KEY, (current: ReportLeaveBalance[] | undefined) => {
        if (!current) return current;
        return current.map((row) => {
          const assigned = byId.get(row.user_id);
          if (assigned === undefined) return row;
          const pending = Math.max(0, Math.round((assigned - row.taken) * 10) / 10);
          return { ...row, assigned, pending };
        });
      });
      const count = results.length;
      toast.success(
        count === 1
          ? 'Updated assigned leave for 1 person'
          : `Updated assigned leave for ${count} people`,
      );
      onClose();
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not update assigned leave'));
    },
  });

  const applySetAll = () => {
    const parsed = parseAssigned(setAllValue);
    if (parsed === null) {
      toast.error('Assigned leave must be between 0 and 365');
      return;
    }
    const next: Record<number, string> = {};
    rows.forEach((row) => {
      next[row.user_id] = String(parsed);
    });
    setDrafts(next);
  };

  const handleSave = () => {
    if (invalid) {
      toast.error('Assigned leave must be between 0 and 365 for every person');
      return;
    }
    if (!changed.length) {
      onClose();
      return;
    }
    mutation.mutate(changed);
  };

  return (
    <Drawer isOpen={open} onClose={mutation.isPending ? () => undefined : onClose}>
      <div className="flex flex-col h-full" data-testid="assigned-leaves-drawer">
        <div className="px-6 pt-14 pb-4 shrink-0 space-y-4">
          <header>
            <h2 className="text-base font-medium text-text-primary">Edit assigned leaves</h2>
            <p className="text-xs text-text-muted mt-1">
              Annual allotment for {year}. Remaining updates from taken.
            </p>
          </header>

          <div className="flex flex-wrap items-end gap-2">
            <div className="block min-w-0">
              <span className="block text-2xs uppercase tracking-wider text-text-muted mb-1.5">
                Set all to
              </span>
              <LeaveStepper
                value={setAllValue}
                onChange={setSetAllValue}
                disabled={mutation.isPending}
                ariaLabel="Set all assigned leave days"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={applySetAll}
              disabled={mutation.isPending || setAllValue.trim() === ''}
            >
              Apply
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4">
          {rows.length === 0 ? (
            <p className="text-sm text-text-muted py-8 text-center">No people to show.</p>
          ) : (
            <ul className="rounded-lg border border-dark-border overflow-hidden divide-y divide-dark-border">
              {rows.map((row) => {
                const draft = drafts[row.user_id] ?? String(row.assigned);
                const parsed = parseAssigned(draft);
                const isInvalid = draft.trim() === '' || parsed === null;
                return (
                  <li
                    key={row.user_id}
                    className="px-4 py-3 flex items-center gap-3"
                  >
                    <Avatar name={row.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-text-primary truncate">{row.name}</p>
                      <p className="text-2xs text-text-muted truncate">
                        {row.departments?.length ? row.departments.join(', ') : 'No department'}
                      </p>
                    </div>
                    <LeaveStepper
                      value={draft}
                      onChange={(next) =>
                        setDrafts((prev) => ({ ...prev, [row.user_id]: next }))
                      }
                      disabled={mutation.isPending}
                      invalid={isInvalid}
                      ariaLabel={`Assigned leave for ${row.name}`}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 border-t border-dark-border shrink-0 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={mutation.isPending}
            onClick={handleSave}
            disabled={mutation.isPending}
          >
            Save changes
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
