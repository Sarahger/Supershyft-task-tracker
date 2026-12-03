import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus, Search } from 'lucide-react';
import { bdOpsApi, usersApi } from '../../services/endpoints';
import type { User } from '../../types';
import { BD_OUTREACH_STATUSES, displayName, labelFor } from '../../lib/bdOps';
import { EmptyState } from '../ui/Skeleton';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

export function BdOutreachTab() {
  const qc = useQueryClient();
  const [senderId, setSenderId] = useState('');
  const [status, setStatus] = useState('');
  const [company, setCompany] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [followOpen, setFollowOpen] = useState(false);

  const { data: users = [] } = useQuery({
    queryKey: ['users', 'bd-ops-picker'],
    queryFn: async () => {
      const res = await usersApi.list({ page_size: 100 });
      return (res.data.data?.items || []) as User[];
    },
  });

  const { data: connection } = useQuery({
    queryKey: ['bd-ops', 'outreach-connection'],
    queryFn: async () => (await bdOpsApi.outreachConnection()).data.data!,
  });

  const { data: snapshot } = useQuery({
    queryKey: ['bd-ops', 'outreach-snapshot'],
    queryFn: async () => (await bdOpsApi.outreachSnapshot()).data.data!,
  });

  const { data: emails = [], isLoading } = useQuery({
    queryKey: ['bd-ops', 'outreach-emails', senderId, status, company],
    queryFn: async () =>
      (
        await bdOpsApi.listOutreachEmails({
          sender_user_id: senderId ? Number(senderId) : undefined,
          status: status || undefined,
          company: company || undefined,
        })
      ).data.data || [],
  });

  const { data: followups = [] } = useQuery({
    queryKey: ['bd-ops', 'followups'],
    queryFn: async () => (await bdOpsApi.listFollowups({ status: 'pending' })).data.data || [],
  });

  const completeFollowup = useMutation({
    mutationFn: (id: number) => bdOpsApi.updateFollowup(id, { status: 'completed' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bd-ops', 'followups'] });
      qc.invalidateQueries({ queryKey: ['bd-ops', 'outreach-snapshot'] });
      toast.success('Follow-up completed');
    },
  });

  const cards = [
    { label: 'Emails Sent Today', value: snapshot?.emails_sent_today ?? 0 },
    { label: 'Emails This Month', value: snapshot?.emails_sent_this_month ?? 0 },
    { label: 'Replies Received', value: snapshot?.replies_received ?? 0 },
    { label: 'Positive Responses', value: snapshot?.positive_responses ?? 0 },
    { label: 'Follow-ups Pending', value: snapshot?.followups_pending ?? 0 },
  ];

  return (
    <div className="w-full space-y-5">
      <div className="w-full rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 flex gap-3 items-start">
        <Mail className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-text-primary">
            {connection?.connected ? 'Email connected' : 'Email account not connected'}
          </p>
          <p className="text-xs text-text-secondary mt-0.5">
            {connection?.message || 'Connect Gmail or Microsoft 365 later. Manual outreach logging is available now.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 w-full">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-dark-border bg-dark-card p-3 min-w-0">
            <p className="text-xl font-semibold tabular-nums text-text-primary">{c.value}</p>
            <p className="text-xs text-text-secondary mt-0.5">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="w-full flex flex-wrap items-center gap-2 justify-between">
        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
          <input
            className="input pl-8 text-sm w-full"
            placeholder="Search company…"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input text-sm w-auto min-w-[8.5rem]" value={senderId} onChange={(e) => setSenderId(e.target.value)}>
            <option value="">All senders</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
          </select>
          <select className="input text-sm w-auto min-w-[8.5rem]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {BD_OUTREACH_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button type="button" className="btn-secondary text-sm" onClick={() => setFollowOpen(true)}>Schedule follow-up</button>
          <button type="button" className="btn-primary text-sm inline-flex items-center gap-1.5" onClick={() => setLogOpen(true)}>
            <Plus className="h-4 w-4" /> Log email
          </button>
        </div>
      </div>

      <div className="w-full rounded-xl border border-dark-border bg-dark-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-dark-border">
          <h2 className="text-sm font-medium text-text-primary">Email Activity</h2>
        </div>
        {isLoading ? (
          <div className="h-32 animate-pulse" />
        ) : emails.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No outreach logged" description="Log sent emails manually until inbox sync is connected." />
          </div>
        ) : (
          <table className="task-table w-full text-sm">
            <thead>
              <tr>
                <th>Company / Contact</th>
                <th>Sender</th>
                <th>Recipient</th>
                <th>Subject</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {emails.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div className="font-medium text-text-primary">{e.company_name || '—'}</div>
                    <div className="text-xs text-text-muted">{e.contact_name || ''}</div>
                  </td>
                  <td>{displayName(e.sender)}</td>
                  <td>{e.recipient}</td>
                  <td>{e.subject}</td>
                  <td>{new Date(e.sent_at).toLocaleString()}</td>
                  <td>{labelFor(BD_OUTREACH_STATUSES, e.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="w-full rounded-xl border border-dark-border bg-dark-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-dark-border">
          <h2 className="text-sm font-medium text-text-primary">Follow-up Queue</h2>
        </div>
        {followups.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No pending follow-ups" />
          </div>
        ) : (
          <table className="task-table w-full text-sm">
            <thead>
              <tr>
                <th>Company / Contact</th>
                <th>Assigned</th>
                <th>Last Contact</th>
                <th>Next Follow-up</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {followups.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div className="font-medium">{f.company_name || '—'}</div>
                    <div className="text-xs text-text-muted">{f.contact_name || ''}</div>
                  </td>
                  <td>{displayName(f.assigned_user)}</td>
                  <td>{f.last_contact_date ? new Date(f.last_contact_date).toLocaleDateString() : '—'}</td>
                  <td>{f.next_follow_up_date ? new Date(f.next_follow_up_date).toLocaleDateString() : '—'}</td>
                  <td className="capitalize">{f.status}</td>
                  <td>
                    <button type="button" className="text-xs text-accent-primary" onClick={() => completeFollowup.mutate(f.id)}>
                      Complete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {logOpen && (
        <LogEmailModal
          users={users}
          onClose={() => setLogOpen(false)}
          onSaved={() => {
            setLogOpen(false);
            qc.invalidateQueries({ queryKey: ['bd-ops'] });
          }}
        />
      )}
      {followOpen && (
        <ScheduleFollowupModal
          users={users}
          onClose={() => setFollowOpen(false)}
          onSaved={() => {
            setFollowOpen(false);
            qc.invalidateQueries({ queryKey: ['bd-ops', 'followups'] });
            qc.invalidateQueries({ queryKey: ['bd-ops', 'outreach-snapshot'] });
          }}
        />
      )}
    </div>
  );
}

function LogEmailModal({ users, onClose, onSaved }: { users: User[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    company_name: '',
    contact_name: '',
    recipient: '',
    subject: '',
    status: 'sent',
    notes: '',
    is_positive_reply: false,
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!form.recipient.trim() || !form.subject.trim()) {
      toast.error('Recipient and subject are required');
      return;
    }
    setSaving(true);
    try {
      await bdOpsApi.createOutreachEmail(form);
      toast.success('Email logged');
      onSaved();
    } catch {
      toast.error('Could not log email');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Log Outreach Email" size="md">
      <div className="space-y-3">
        <label><span className="text-xs text-text-secondary">Company</span><input className="input w-full mt-1" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></label>
        <label><span className="text-xs text-text-secondary">Contact</span><input className="input w-full mt-1" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></label>
        <label><span className="text-xs text-text-secondary">Recipient *</span><input className="input w-full mt-1" value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} /></label>
        <label><span className="text-xs text-text-secondary">Subject *</span><input className="input w-full mt-1" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
        <label>
          <span className="text-xs text-text-secondary">Status</span>
          <select className="input w-full mt-1" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {BD_OUTREACH_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.is_positive_reply} onChange={(e) => setForm({ ...form, is_positive_reply: e.target.checked })} />
          Positive response
        </label>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={submit}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}

function ScheduleFollowupModal({ users, onClose, onSaved }: { users: User[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    company_name: '',
    contact_name: '',
    assigned_user_id: '',
    next_follow_up_date: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await bdOpsApi.createFollowup({
        ...form,
        assigned_user_id: form.assigned_user_id ? Number(form.assigned_user_id) : null,
        next_follow_up_date: form.next_follow_up_date || null,
      });
      toast.success('Follow-up scheduled');
      onSaved();
    } catch {
      toast.error('Could not schedule follow-up');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Schedule Follow-up" size="md">
      <div className="space-y-3">
        <label><span className="text-xs text-text-secondary">Company</span><input className="input w-full mt-1" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></label>
        <label><span className="text-xs text-text-secondary">Contact</span><input className="input w-full mt-1" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></label>
        <label>
          <span className="text-xs text-text-secondary">Assigned to</span>
          <select className="input w-full mt-1" value={form.assigned_user_id} onChange={(e) => setForm({ ...form, assigned_user_id: e.target.value })}>
            <option value="">Me</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}
          </select>
        </label>
        <label><span className="text-xs text-text-secondary">Next follow-up</span><input className="input w-full mt-1" type="datetime-local" value={form.next_follow_up_date} onChange={(e) => setForm({ ...form, next_follow_up_date: e.target.value })} /></label>
        <label><span className="text-xs text-text-secondary">Notes</span><textarea className="input w-full mt-1 min-h-[64px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary text-sm" disabled={saving} onClick={submit}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}
