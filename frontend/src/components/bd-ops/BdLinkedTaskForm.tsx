import { useState } from 'react';
import type { User } from '../../types';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

interface Props {
  users: User[];
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}

export function BdLinkedTaskForm({ users, onClose, onSubmit }: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [hours, setHours] = useState('1');
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!title.trim()) {
      toast.error('Title is required');
      return;
    }
    const estimated = Number(hours);
    if (!estimated || estimated <= 0) {
      toast.error('Estimated hours must be greater than 0');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description || null,
        priority,
        due_date: dueDate || null,
        estimated_hours: estimated,
        assignee_ids: assigneeIds,
      });
    } catch {
      toast.error('Could not create task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Create Linked Task" size="md">
      <p className="text-xs text-text-muted mb-3">
        Creates a real Task Tracker task and links it to this record.
      </p>
      <div className="space-y-3">
        <label>
          <span className="text-xs text-text-secondary">Title *</span>
          <input className="input w-full mt-1" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          <span className="text-xs text-text-secondary">Description</span>
          <textarea className="input w-full mt-1 min-h-[64px]" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="text-xs text-text-secondary">Priority</span>
            <select className="input w-full mt-1" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </label>
          <label>
            <span className="text-xs text-text-secondary">Estimated hours *</span>
            <input className="input w-full mt-1" type="number" min="0.25" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} />
          </label>
          <label>
            <span className="text-xs text-text-secondary">Due date</span>
            <input className="input w-full mt-1" type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label>
            <span className="text-xs text-text-secondary">Assignees</span>
            <select
              className="input w-full mt-1"
              multiple
              value={assigneeIds.map(String)}
              onChange={(e) =>
                setAssigneeIds(Array.from(e.target.selectedOptions).map((o) => Number(o.value)))
              }
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={submit}>
          {saving ? 'Creating…' : 'Create Task'}
        </button>
      </div>
    </Modal>
  );
}
