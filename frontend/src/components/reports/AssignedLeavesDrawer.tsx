import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../../services/endpoints';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Modal';
import { toast } from '../ui/Toast';
import type { ReportLeaveBalance } from '../../types';

export const LEAVE_BALANCES_QUERY_KEY = ['reports-leave-balances'] as const;

function errorMessage(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

function parseAssigned(value: string): number | null {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 365) return null;
  return parsed;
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
            <label className="block min-w-0">
              <span className="block text-2xs uppercase tracking-wider text-text-muted mb-1.5">
                Set all to
              </span>
              <input
                type="number"
                min={0}
                max={365}
                inputMode="numeric"
                value={setAllValue}
                onChange={(e) => setSetAllValue(e.target.value)}
                disabled={mutation.isPending}
                className="input py-1.5 text-sm w-24"
                aria-label="Set all assigned leave days"
              />
            </label>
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
                    <label className="shrink-0">
                      <span className="sr-only">Assigned leave for {row.name}</span>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        inputMode="numeric"
                        value={draft}
                        disabled={mutation.isPending}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [row.user_id]: e.target.value }))
                        }
                        className={
                          isInvalid
                            ? 'input py-1.5 text-sm w-16 text-center tabular-nums border-red-500/60'
                            : 'input py-1.5 text-sm w-16 text-center tabular-nums'
                        }
                      />
                    </label>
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
