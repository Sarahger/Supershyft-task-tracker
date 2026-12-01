import { useState, useRef, useEffect } from 'react';
import {
  Search, ArrowUpDown, LayoutList, Plus, Columns3,
  X, Bookmark, CalendarDays, CalendarRange,
} from 'lucide-react';
import clsx from 'clsx';
import { SELECTABLE_STATUS_OPTIONS } from '../../types';
import { useTaskViewPreferences } from '../../contexts/TaskViewPreferencesContext';
import { Button } from '../ui/Button';

export type ViewMode = 'table' | 'kanban' | 'calendar' | 'weekly';
export type GroupBy = 'none' | 'status' | 'priority';

const VIEW_BUTTONS: { mode: ViewMode; icon: typeof LayoutList; title: string }[] = [
  { mode: 'table', icon: LayoutList, title: 'List' },
  { mode: 'kanban', icon: Columns3, title: 'Board' },
  { mode: 'calendar', icon: CalendarDays, title: 'Calendar' },
  { mode: 'weekly', icon: CalendarRange, title: 'Week' },
];

interface AssigneeOption {
  id: number;
  first_name: string;
  last_name: string;
}

interface TaskToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  statusFilter: string;
  onStatusFilterChange: (v: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (v: string) => void;
  assigneeFilter?: string;
  onAssigneeFilterChange?: (v: string) => void;
  assigneeOptions?: AssigneeOption[];
  sortField: string;
  sortDir: 'asc' | 'desc';
  onSortFieldChange: (v: string) => void;
  onSortDirToggle: () => void;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  onNewTask?: () => void;
  totalCount?: number;
  selectedCount?: number;
  onBulkStatusChange?: (status: string) => void;
  onClearSelection?: () => void;
  showViewSelector?: boolean;
}

export function TaskToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  assigneeFilter = '',
  onAssigneeFilterChange,
  assigneeOptions = [],
  sortField,
  sortDir,
  onSortFieldChange,
  onSortDirToggle,
  viewMode,
  onViewModeChange,
  onNewTask,
  totalCount,
  selectedCount = 0,
  onBulkStatusChange,
  onClearSelection,
  showViewSelector = true,
}: TaskToolbarProps) {
  const { enabledViewModes } = useTaskViewPreferences();
  const [showSort, setShowSort] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const closeMenus = () => {
    setShowSort(false);
  };

  useEffect(() => {
    if (!showSort) return;

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (filterRef.current && target && !filterRef.current.contains(target)) {
        closeMenus();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenus();
    };

    // Capture phase so menus still close even if a child stops bubbling
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showSort]);

  return (
    <div className="space-y-3 mb-4">
      {/* Bulk action bar */}
      {selectedCount > 0 && (
        <div className="flex items-center gap-3 px-3 py-2 rounded-md bg-surface-subtle border border-dark-border animate-in fade-in duration-status">
          <span className="text-sm text-text-secondary">{selectedCount} selected</span>
          <select
            className="input py-1 text-xs w-auto"
            onChange={(e) => { if (e.target.value && onBulkStatusChange) { onBulkStatusChange(e.target.value); e.target.value = ''; } }}
            defaultValue=""
          >
            <option value="" disabled>Change status</option>
            {SELECTABLE_STATUS_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button onClick={onClearSelection} className="toolbar-btn ml-auto text-text-muted">
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:gap-3">
        {/* Search + new task */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
            <input
              className="input pl-8 py-1.5 text-sm w-full h-9"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          {totalCount !== undefined && (
            <span className="text-2xs text-text-muted hidden md:inline shrink-0">{totalCount} tasks</span>
          )}

          {onNewTask && (
          <Button
            onClick={onNewTask}
            size="sm"
            className="h-9 px-2.5 py-0 shrink-0 sm:ml-auto"
            aria-label="New task"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New task</span>
          </Button>
          )}
        </div>

        {/* Filters, sort + view switcher */}
        {showSort && (
          <div
            className="fixed inset-0 z-20"
            aria-hidden
            onMouseDown={closeMenus}
          />
        )}
        <div
          ref={filterRef}
          className={clsx('flex items-center gap-2 min-w-0 w-full flex-wrap', showSort && 'relative z-30')}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
            <label className="sr-only" htmlFor="task-filter-status">Status</label>
            <select
              id="task-filter-status"
              className="input py-1.5 text-sm h-9 w-auto min-w-[8.5rem]"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
            >
              <option value="">All statuses</option>
              {SELECTABLE_STATUS_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            <label className="sr-only" htmlFor="task-filter-priority">Priority</label>
            <select
              id="task-filter-priority"
              className="input py-1.5 text-sm h-9 w-auto min-w-[8rem]"
              value={priorityFilter}
              onChange={(e) => onPriorityFilterChange(e.target.value)}
            >
              <option value="">All priorities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>

            {onAssigneeFilterChange && assigneeOptions.length > 0 && (
              <>
                <label className="sr-only" htmlFor="task-filter-employee">Employee</label>
                <select
                  id="task-filter-employee"
                  className="input py-1.5 text-sm h-9 w-auto min-w-[9rem] max-w-[14rem]"
                  value={assigneeFilter}
                  onChange={(e) => onAssigneeFilterChange(e.target.value)}
                >
                  <option value="">All employees</option>
                  {assigneeOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.first_name} {u.last_name}
                    </option>
                  ))}
                </select>
              </>
            )}

            {/* Sort */}
            <div className="relative shrink-0">
              <button
                onClick={() => setShowSort(!showSort)}
                className="toolbar-btn"
                title="Sort"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sort</span>
              </button>
              {showSort && (
                <div className="absolute top-full left-0 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-xl dropdown-panel border border-dark-border p-2 z-30">
                  {[
                    { v: 'updated_at', l: 'Last updated' },
                    { v: 'title', l: 'Name' },
                    { v: 'due_date', l: 'Due date' },
                    { v: 'priority', l: 'Priority' },
                    { v: 'status', l: 'Status' },
                  ].map((o) => (
                    <button
                      key={o.v}
                      onClick={() => onSortFieldChange(o.v)}
                      className={clsx('w-full text-left px-2 py-1.5 text-sm rounded hover:bg-dark-hover', sortField === o.v && 'text-text-primary bg-dark-hover')}
                    >
                      {o.l}
                    </button>
                  ))}
                  <div className="border-t border-dark-border mt-1 pt-1">
                    <button onClick={onSortDirToggle} className="w-full text-left px-2 py-1.5 text-sm text-text-secondary hover:bg-dark-hover rounded">
                      {sortDir === 'asc' ? '↑ Ascending' : '↓ Descending'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* View selector — always visible on the right */}
          {showViewSelector && (
            <div className="flex items-center rounded-lg border border-dark-border bg-dark-card p-0.5 shrink-0 ml-auto">
              {VIEW_BUTTONS.filter((btn) => enabledViewModes.includes(btn.mode)).map((btn) => (
                <button
                  key={btn.mode}
                  onClick={() => { onViewModeChange(btn.mode); closeMenus(); }}
                  className={clsx('px-2 py-1 rounded text-2xs transition-all duration-hover', viewMode === btn.mode ? 'bg-dark-hover text-text-primary' : 'text-text-muted hover:text-text-secondary')}
                  title={btn.title}
                >
                  <btn.icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SavedFiltersBar({ filters, onApply }: { filters: { id: number; name: string; filter_json: string }[]; onApply: (json: string) => void }) {
  if (!filters.length) return null;
  return (
    <div className="flex items-center gap-2 mb-3 flex-wrap">
      <Bookmark className="h-3.5 w-3.5 text-text-muted" />
      {filters.map((f) => (
        <button
          key={f.id}
          onClick={() => onApply(f.filter_json)}
          className="chip bg-surface-muted text-text-secondary hover:bg-dark-hover hover:text-text-primary transition-colors duration-hover"
        >
          {f.name}
        </button>
      ))}
    </div>
  );
}
