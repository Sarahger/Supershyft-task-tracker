export const BD_LEAD_STAGES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'interested', label: 'Interested / Responded' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'meeting', label: 'Meeting / Discussion' },
  { value: 'proposal_sent', label: 'Proposal Sent' },
  { value: 'negotiation', label: 'Negotiation' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
  { value: 'on_hold', label: 'On Hold' },
] as const;

export const BD_PIPELINE_STAGES = BD_LEAD_STAGES.filter(
  (s) => !['won', 'lost', 'on_hold'].includes(s.value),
);

export const BD_LEAD_SOURCES = [
  { value: 'cold_email', label: 'Cold Email' },
  { value: 'referral', label: 'Referral' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'website', label: 'Website' },
  { value: 'event', label: 'Event' },
  { value: 'other', label: 'Other' },
] as const;

export const BD_PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
] as const;

export const BD_PARTNERSHIP_STATUSES = [
  { value: 'potential', label: 'Potential' },
  { value: 'discussion', label: 'Discussion' },
  { value: 'agreement_in_progress', label: 'Agreement in Progress' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
] as const;

export const BD_OPS_STAGES = [
  { value: 'handoff_pending', label: 'Handoff Pending' },
  { value: 'onboarding', label: 'Onboarding' },
  { value: 'planning', label: 'Planning' },
  { value: 'execution', label: 'Execution' },
  { value: 'completed', label: 'Completed' },
] as const;

export const BD_OUTREACH_STATUSES = [
  { value: 'sent', label: 'Sent' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'replied', label: 'Replied' },
  { value: 'bounced', label: 'Bounced' },
  { value: 'no_response', label: 'No Response' },
  { value: 'follow_up_required', label: 'Follow-up Required' },
] as const;

export function labelFor(options: readonly { value: string; label: string }[], value?: string | null) {
  return options.find((o) => o.value === value)?.label || value || '—';
}

export function displayName(user?: { first_name?: string; last_name?: string } | null) {
  if (!user) return 'Unassigned';
  return `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unassigned';
}
