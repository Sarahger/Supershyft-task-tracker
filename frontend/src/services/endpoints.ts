import api from './api';
import type { Announcement, AnnouncementAttachment, AnnouncementWeek, APIResponse, BdEmailConnectionStatus, BdFollowup, BdLead, BdOpsClient, BdOpsSnapshot, BdOutreachEmail, BdOutreachSnapshot, BdOverviewData, BdPartnership, DashboardData, NotificationPreferences, PaginatedResponse, SearchResults, Task, TaskAttachment, TaskDeadlineRevision, TaskReportData, TelegramLinkCode, TelegramStatus, User, UserProfile, WeeklyLeaveContext, WeeklyOverview, WeeklyReport, WeeklySuggestions, WeeklyUserHistory, WorkVaultFacets, WorkVaultPersonFolder, WorkVaultResource, WorkVaultTitleFolder } from '../types';

export const authApi = {
  requestOtp: (email: string) =>
    api.post<APIResponse<unknown>>('/auth/request-otp', { email }),
  verifyOtp: (email: string, code: string) =>
    api.post<APIResponse<{ access_token: string; refresh_token: string; user: User }>>('/auth/verify-otp', { email, code }),
  logout: (refresh_token: string) => api.post('/auth/logout', { refresh_token }),
  me: () => api.get<APIResponse<User>>('/auth/me'),
  uploadProfilePicture: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<APIResponse<User>>('/auth/me/profile-picture', form);
  },
  removeProfilePicture: () => api.delete<APIResponse<User>>('/auth/me/profile-picture'),
};

export const tasksApi = {
  list: (params?: Record<string, unknown>) =>
    api.get<APIResponse<PaginatedResponse<Task>>>('/tasks', { params }),
  my: () => api.get<APIResponse<Task[]>>('/tasks/my'),
  get: (id: number) => api.get<APIResponse<Task>>(`/tasks/${id}`),
  create: (data: Partial<Task> & { assignee_ids?: number[]; department_ids?: number[]; tag_ids?: number[] }) =>
    api.post<APIResponse<Task>>('/tasks', data),
  update: (id: number, data: Record<string, unknown>) => api.put<APIResponse<Task>>(`/tasks/${id}`, data),
  updateStatus: (id: number, status: string, extra?: { block_reason?: string; bug_notes?: string }) =>
    api.patch<APIResponse<Task>>(`/tasks/${id}/status`, { status, ...extra }),
  block: (id: number, block_reason: string) => api.post<APIResponse<Task>>(`/tasks/${id}/block`, { block_reason }),
  unblock: (id: number) => api.post<APIResponse<Task>>(`/tasks/${id}/unblock`),
  markComplete: (id: number, userId: number, is_completed: boolean) =>
    api.patch<APIResponse<Task>>(`/tasks/${id}/assignees/${userId}/complete`, { is_completed }),
  review: (id: number, action: string, review_comments?: string) =>
    api.post<APIResponse<Task>>(`/tasks/${id}/review`, { action, review_comments }),
  reopen: (id: number) => api.post<APIResponse<Task>>(`/tasks/${id}/reopen`),
  delete: (id: number, reason: string) => api.post<APIResponse<null>>(`/tasks/${id}/delete`, { reason }),
  getComments: (id: number) => api.get(`/tasks/${id}/comments`),
  addComment: (id: number, content: string, parent_id?: number, mentioned_user_ids?: number[]) =>
    api.post(`/tasks/${id}/comments`, { content, parent_id, mentioned_user_ids }),
  updateComment: (commentId: number, content: string) =>
    api.put(`/comments/${commentId}`, { content }),
  deleteComment: (commentId: number) => api.delete(`/comments/${commentId}`),
  getActivity: (id: number) => api.get(`/tasks/${id}/activity`),
  reviseDeadline: (id: number, data: { reason: string; new_due_date: string; weekly_report_id?: number }) =>
    api.post<APIResponse<TaskDeadlineRevision>>(`/tasks/${id}/deadline-revision`, data),
  getDeadlineRevisions: (id: number) =>
    api.get<APIResponse<TaskDeadlineRevision[]>>(`/tasks/${id}/deadline-revisions`),
  uploadAttachment: (id: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/tasks/${id}/attachments`, form);
  },
  getAttachments: (taskId: number) =>
    api.get<APIResponse<TaskAttachment[]>>(`/tasks/${taskId}/attachments`),
  downloadAttachment: async (attachmentId: number, filename: string) => {
    const response = await api.get(`/attachments/${attachmentId}/download`, { responseType: 'blob' });
    const mime = response.data?.type || 'application/octet-stream';
    const url = window.URL.createObjectURL(new Blob([response.data], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(url);
  },
  deleteAttachment: (attachmentId: number) => api.delete(`/attachments/${attachmentId}`),
  updateChecklistItem: (itemId: number, data: { is_completed?: boolean; title?: string }) =>
    api.patch(`/checklist-items/${itemId}`, data),
  deleteChecklistItem: (itemId: number) => api.delete(`/checklist-items/${itemId}`),
  addChecklistItem: (taskId: number, title: string) =>
    api.post<APIResponse<{ id: number; title: string; is_completed: boolean; sort_order: number }>>(
      `/tasks/${taskId}/checklist-items`,
      { title },
    ),
  addDependency: (taskId: number, dependsOnId: number, dependsOnUserId?: number) =>
    api.post<APIResponse<{ id: number; depends_on_id: number; depends_on_title?: string; depends_on_user_id?: number }>>(
      `/tasks/${taskId}/dependencies/${dependsOnId}`,
      null,
      { params: dependsOnUserId ? { depends_on_user_id: dependsOnUserId } : undefined },
    ),
  removeDependency: (taskId: number, dependencyId: number) =>
    api.delete(`/tasks/${taskId}/dependencies/${dependencyId}`),
};

export const usersApi = {
  list: (params?: Record<string, unknown>) =>
    api.get<APIResponse<PaginatedResponse<User>>>('/users', { params }),
  get: (id: number) => api.get<APIResponse<UserProfile>>(`/users/${id}`),
  create: (data: {
    first_name: string;
    last_name: string;
    email: string;
    role?: string;
    job_title?: string;
    department_ids?: number[];
  }) => api.post<APIResponse<User>>('/users', data),
  update: (
    id: number,
    data: Partial<Pick<User, 'first_name' | 'last_name' | 'email' | 'role' | 'status' | 'job_title' | 'phone' | 'annual_leave_days'>> & {
      department_ids?: number[];
    },
  ) => api.put<APIResponse<User>>(`/users/${id}`, data),
  remove: (id: number) => api.delete(`/users/${id}`),
};

export const departmentsApi = {
  list: () => api.get<APIResponse<{ id: number; name: string; description?: string }[]>>('/departments'),
  create: (data: { name: string; description?: string }) =>
    api.post<APIResponse<{ id: number; name: string }>>('/departments', data),
};

export const dashboardApi = {
  get: () => api.get<APIResponse<DashboardData>>('/dashboard'),
};

export const searchApi = {
  search: (q: string) => api.get<APIResponse<SearchResults>>('/search', { params: { q } }),
};

export const notificationsApi = {
  list: (unread_only?: boolean) =>
    api.get('/notifications', { params: { unread_only } }),
  markRead: (id: number) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
  getPreferences: () => api.get<APIResponse<NotificationPreferences>>('/notifications/preferences'),
  updatePreferences: (data: Partial<NotificationPreferences>) =>
    api.patch<APIResponse<NotificationPreferences>>('/notifications/preferences', data),
  sendTestEmail: () => api.post<APIResponse<unknown>>('/notifications/test-email'),
};

export const telegramApi = {
  status: () => api.get<APIResponse<TelegramStatus>>('/telegram/status'),
  createLinkCode: () => api.post<APIResponse<TelegramLinkCode>>('/telegram/link-codes'),
  unlink: () => api.delete<APIResponse<{ unlinked: boolean }>>('/telegram/link'),
  updatePreferences: (data: {
    telegram_notifications_enabled?: boolean;
    telegram_daily_digest_enabled?: boolean;
  }) => api.patch<APIResponse<TelegramStatus>>('/telegram/preferences', data),
};

export const miscApi = {
  tags: () => api.get('/tags'),
};

export const meetingsApi = {
  joinMorning: () =>
    api.post<APIResponse<MeetingActionResult>>('/meetings/morning/join'),
  startInstant: (data: { invite_user_ids: number[] }) =>
    api.post<APIResponse<MeetingActionResult>>('/meetings/instant/start', data),
  endInstant: (pool_id: number) =>
    api.post<APIResponse<{ pool: import('../types').MeetPoolLink }>>('/meetings/instant/end', { pool_id }),
  startTaskCall: (taskId: number) =>
    api.post<APIResponse<MeetingActionResult>>(`/meetings/task/${taskId}/start`),
  joinTaskCall: (taskId: number) =>
    api.post<APIResponse<MeetingActionResult>>(`/meetings/task/${taskId}/join`),
  endTaskCall: (taskId: number) =>
    api.post<APIResponse<{ pool: import('../types').MeetPoolLink }>>(`/meetings/task/${taskId}/end`),
  leave: (log_id?: number) =>
    api.post<APIResponse<import('../types').MeetingLog>>('/meetings/leave', { log_id: log_id ?? null }),
  getDay: (date: string) =>
    api.get<APIResponse<import('../types').MeetingDaySummary>>('/meetings/day', { params: { date } }),
  getTaskLogs: (taskId: number) =>
    api.get<APIResponse<import('../types').MeetingLog[]>>(`/meetings/task/${taskId}`),
  getActiveTaskCall: (taskId: number) =>
    api.get<APIResponse<import('../types').MeetPoolLink | null>>(`/meetings/task/${taskId}/active`),
};

type MeetingActionResult = import('../types').MeetingActionResult;

export const weeklyUpdatesApi = {
  overview: (params?: { week_start?: string; department_id?: number }) =>
    api.get<APIResponse<WeeklyOverview>>('/weekly-updates/overview', { params }),
  employees: (params?: { week_start?: string; department_id?: number }) =>
    api.get<APIResponse<{ period_start: string; items: import('../types').WeeklyEmployee[] }>>(
      '/weekly-updates/employees',
      { params },
    ),
  userHistory: (userId: number, week_start?: string) =>
    api.get<APIResponse<WeeklyUserHistory>>(`/weekly-updates/users/${userId}`, {
      params: week_start ? { week_start } : undefined,
    }),
  suggestions: (week_start?: string) =>
    api.get<APIResponse<WeeklySuggestions>>('/weekly-updates/suggestions', {
      params: week_start ? { week_start } : undefined,
    }),
  carryForward: (week_start?: string) =>
    api.get<APIResponse<{
      period_start: string;
      period_end?: string;
      planning_start?: string;
      planning_end?: string;
      working_week_ended?: boolean;
      current_week_tasks?: import('../types').WeeklyCommitment[];
      next_week_tasks?: import('../types').WeeklyCommitment[];
      items: import('../types').WeeklyCommitment[];
      due_this_week?: import('../types').WeeklyCommitment[];
    }>>(
      '/weekly-updates/carry-forward',
      { params: week_start ? { week_start } : undefined },
    ),
  leaveContext: (params?: { week_start?: string; user_id?: number }) =>
    api.get<APIResponse<{ period_start: string; reporting: WeeklyLeaveContext; planning: WeeklyLeaveContext }>>(
      '/weekly-updates/leave-context',
      { params },
    ),
  upsert: (data: {
    period_start: string;
    leave_notes?: string;
    mentioned_user_ids?: number[];
    completions: Array<{
      task_id?: number | null;
      title: string;
      completion_date?: string | null;
      estimated_hours?: number | null;
      source: string;
      included: boolean;
    }>;
    commitments: Array<{
      task_id?: number | null;
      title: string;
      description?: string | null;
      estimated_hours: number;
      due_date: string;
      commitment_type: string;
      revision_reason?: string | null;
    }>;
  }) => api.put<APIResponse<WeeklyReport>>('/weekly-updates', data),
};

export const dailyUpdatesApi = {
  getDay: (date: string, userId?: number) =>
    api.get<APIResponse<import('../types').DailyUpdateDay>>('/daily-updates/day', {
      params: { date, ...(userId != null ? { user_id: userId } : {}) },
    }),
  getCalendar: (year: number, month: number) =>
    api.get<APIResponse<import('../types').DailyUpdateCalendar>>('/daily-updates/calendar', {
      params: { year, month },
    }),
  upsert: (data: {
    update_date: string;
    content: string;
    task_ids?: number[];
    mentioned_user_ids?: number[];
  }) => api.put<APIResponse<import('../types').DailyUpdate>>('/daily-updates', data),
};

export const reportsApi = {
  tasks: (filters: Record<string, unknown>) =>
    api.post<APIResponse<TaskReportData>>('/reports/tasks', filters),
  analytics: (params: { start_date: string; end_date: string; department_id?: number }) =>
    api.get<APIResponse<import('../types').ReportAnalytics>>('/reports/analytics', { params }),
  workloadTasks: (params: {
    user_id: number;
    bucket: import('../types').WorkloadBucket | string;
    department_id?: number;
  }) =>
    api.get<APIResponse<import('../types').ReportWorkloadTasks>>('/reports/workload-tasks', { params }),
  leaveTaken: (params: { user_id: number }) =>
    api.get<APIResponse<import('../types').ReportLeaveTaken>>('/reports/leave-taken', { params }),
  evaluations: (params: { period_start: string; department_id?: number; user_id?: number }) =>
    api.get<APIResponse<import('../types').EvaluationList>>('/reports/evaluations', { params }),
  evaluation: (id: number) =>
    api.get<APIResponse<import('../types').EvaluationRecord>>(`/reports/evaluations/${id}`),
  evaluationHistory: (userId: number) =>
    api.get<APIResponse<{ user: { id: number; name: string; departments: string[] }; evaluations: import('../types').EvaluationRecord[] }>>(
      '/reports/evaluations/history',
      { params: { user_id: userId } },
    ),
  evaluationLeaveContext: (params: { user_id: number; period_start: string; period_end?: string }) =>
    api.get<APIResponse<import('../types').EvaluationLeaveContext>>('/reports/evaluations/leave-context', { params }),
  createEvaluation: (data: Record<string, unknown>) =>
    api.post<APIResponse<import('../types').EvaluationRecord>>('/reports/evaluations', data),
  saveEvaluation: (id: number, data: Record<string, unknown>) =>
    api.put<APIResponse<import('../types').EvaluationRecord>>(`/reports/evaluations/${id}`, data),
  submitEvaluation: (id: number, data: Record<string, unknown>) =>
    api.post<APIResponse<import('../types').EvaluationRecord>>(`/reports/evaluations/${id}/submit`, data),
};

export const attendanceApi = {
  mark: (
    status: import('../types').AttendanceStatus,
    attendance_date?: string,
    user_id?: number,
  ) =>
    api.post<APIResponse<import('../types').AttendanceRecord>>('/attendance', {
      status,
      ...(attendance_date ? { attendance_date } : {}),
      ...(user_id != null ? { user_id } : {}),
    }),
  me: (params?: { month?: number; year?: number }) =>
    api.get<APIResponse<import('../types').AttendanceMe>>('/attendance/me', { params }),
  today: () =>
    api.get<APIResponse<import('../types').AttendanceRecord | null>>('/attendance/me/today'),
  list: (params?: Record<string, unknown>) =>
    api.get<APIResponse<import('../types').AttendanceList>>('/attendance', { params }),
  day: (params?: { day?: string; department_id?: number }) =>
    api.get<APIResponse<import('../types').AttendanceDay>>('/attendance/day', { params }),
  week: (params?: { week_start?: string; department_id?: number }) =>
    api.get<APIResponse<import('../types').AttendanceWeek>>('/attendance/week', { params }),
  userDetail: (userId: number, params?: { month?: number; year?: number }) =>
    api.get<APIResponse<import('../types').AttendanceUserDetail>>(`/attendance/users/${userId}`, {
      params,
    }),
  exportCsv: (filters: Record<string, unknown>) =>
    api.post('/attendance/export/csv', filters, { responseType: 'blob' }),
};

export const announcementsApi = {
  list: (params?: { week_start?: string; author_id?: number; on_date?: string }) =>
    api.get<APIResponse<AnnouncementWeek>>('/announcements', { params }),
  unreadCount: () =>
    api.get<APIResponse<{ count: number; week_start: string }>>('/announcements/unread-count'),
  markSeen: () => api.post<APIResponse<{ count: number; week_start: string }>>('/announcements/seen'),
  create: (data: { body: string; mentioned_user_ids?: number[]; links?: { url: string; title?: string }[] }) =>
    api.post<APIResponse<Announcement>>('/announcements', data),
  addLink: (id: number, data: { url: string; title?: string }) =>
    api.post<APIResponse<Announcement>>(`/announcements/${id}/links`, data),
  uploadAttachment: (id: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<APIResponse<AnnouncementAttachment>>(`/announcements/${id}/attachments`, form);
  },
  toggleReaction: (id: number) =>
    api.post<APIResponse<Announcement>>(`/announcements/${id}/reactions`),
  remove: (id: number) => api.delete<APIResponse<null>>(`/announcements/${id}`),
  downloadAttachment: async (attachmentId: number, filename: string) => {
    const response = await api.get(`/announcements/attachments/${attachmentId}/download`, { responseType: 'blob' });
    const mime = response.data?.type || 'application/octet-stream';
    const url = window.URL.createObjectURL(new Blob([response.data], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(url);
  },
  attachmentBlob: (attachmentId: number) =>
    api.get(`/announcements/attachments/${attachmentId}/download`, { responseType: 'blob' }),
};

export const workVaultApi = {
  list: (params?: Record<string, unknown>) =>
    api.get<APIResponse<PaginatedResponse<WorkVaultResource>>>('/work-vault/resources', { params }),
  people: (params?: Record<string, unknown>) =>
    api.get<APIResponse<{ items: WorkVaultPersonFolder[] }>>('/work-vault/people', { params }),
  folders: (params?: Record<string, unknown>) =>
    api.get<APIResponse<{ items: WorkVaultTitleFolder[] }>>('/work-vault/folders', { params }),
  getFolder: (id: number) =>
    api.get<APIResponse<WorkVaultTitleFolder>>(`/work-vault/folders/${id}`),
  createFolder: (name?: string, description?: string, unique = false) =>
    api.post<APIResponse<WorkVaultTitleFolder>>('/work-vault/folders', {
      ...(name != null && name !== '' ? { name } : {}),
      ...(description != null ? { description } : {}),
      ...(unique ? { unique: true } : {}),
    }),
  updateFolder: (id: number, data: { name?: string; description?: string }) =>
    api.patch<APIResponse<WorkVaultTitleFolder>>(`/work-vault/folders/${id}`, data),
  removeFolder: (id: number) =>
    api.delete<APIResponse<null>>(`/work-vault/folders/${id}`),
  unreadCount: () =>
    api.get<APIResponse<{ count: number }>>('/work-vault/unread-count'),
  markSeen: () => api.post<APIResponse<{ count: number }>>('/work-vault/seen'),
  facets: (params?: Record<string, unknown>) =>
    api.get<APIResponse<WorkVaultFacets>>('/work-vault/facets', { params }),
  categories: () =>
    api.get<APIResponse<{ value: string; label: string }[]>>('/work-vault/categories'),
  get: (id: number) =>
    api.get<APIResponse<WorkVaultResource>>(`/work-vault/resources/${id}`),
  create: (form: FormData) =>
    api.post<APIResponse<WorkVaultResource>>('/work-vault/resources', form),
  update: (id: number, data: Record<string, unknown>) =>
    api.patch<APIResponse<WorkVaultResource>>(`/work-vault/resources/${id}`, data),
  replaceFile: (id: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<APIResponse<WorkVaultResource>>(`/work-vault/resources/${id}/file`, form);
  },
  remove: (id: number) => api.delete<APIResponse<null>>(`/work-vault/resources/${id}`),
  download: async (id: number, filename: string) => {
    const response = await api.get(`/work-vault/resources/${id}/download`, { responseType: 'blob' });
    const mime = response.data?.type || 'application/octet-stream';
    const url = window.URL.createObjectURL(new Blob([response.data], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(url);
  },
  fileBlob: (id: number) =>
    api.get(`/work-vault/resources/${id}/download`, { responseType: 'blob' }),
};

export const bdOpsApi = {
  access: () => api.get<APIResponse<{ allowed: boolean }>>('/bd-ops/access'),
  overview: () => api.get<APIResponse<BdOverviewData>>('/bd-ops/overview'),

  listLeads: (params?: Record<string, unknown>) =>
    api.get<APIResponse<BdLead[]>>('/bd-ops/leads', { params }),
  checkDuplicates: (params: { company_name: string; email?: string; contact_person?: string }) =>
    api.get<APIResponse<BdLead[]>>('/bd-ops/leads/check-duplicates', { params }),
  getLead: (id: number) => api.get<APIResponse<BdLead>>(`/bd-ops/leads/${id}`),
  createLead: (data: Record<string, unknown>) =>
    api.post<APIResponse<BdLead | { duplicates: BdLead[] }>>('/bd-ops/leads', data),
  updateLead: (id: number, data: Record<string, unknown>) =>
    api.put<APIResponse<BdLead>>(`/bd-ops/leads/${id}`, data),
  updateLeadStage: (id: number, stage: string) =>
    api.patch<APIResponse<BdLead>>(`/bd-ops/leads/${id}/stage`, { stage }),
  deleteLead: (id: number) => api.delete<APIResponse<null>>(`/bd-ops/leads/${id}`),
  createLeadTask: (id: number, data: Record<string, unknown>) =>
    api.post<APIResponse<Task>>(`/bd-ops/leads/${id}/tasks`, data),

  listPartnerships: (params?: Record<string, unknown>) =>
    api.get<APIResponse<BdPartnership[]>>('/bd-ops/partnerships', { params }),
  getPartnership: (id: number) =>
    api.get<APIResponse<BdPartnership>>(`/bd-ops/partnerships/${id}`),
  createPartnership: (data: Record<string, unknown>) =>
    api.post<APIResponse<BdPartnership>>('/bd-ops/partnerships', data),
  updatePartnership: (id: number, data: Record<string, unknown>) =>
    api.put<APIResponse<BdPartnership>>(`/bd-ops/partnerships/${id}`, data),
  deletePartnership: (id: number) =>
    api.delete<APIResponse<null>>(`/bd-ops/partnerships/${id}`),
  createPartnershipTask: (id: number, data: Record<string, unknown>) =>
    api.post<APIResponse<Task>>(`/bd-ops/partnerships/${id}/tasks`, data),

  uploadDocument: (entityType: string, entityId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/bd-ops/documents/${entityType}/${entityId}`, form);
  },
  linkDocument: (entityType: string, entityId: number, data: Record<string, unknown>) =>
    api.post(`/bd-ops/documents/${entityType}/${entityId}/link`, data),
  deleteDocument: (id: number) => api.delete(`/bd-ops/documents/${id}`),

  outreachSnapshot: () =>
    api.get<APIResponse<BdOutreachSnapshot>>('/bd-ops/outreach/snapshot'),
  outreachConnection: () =>
    api.get<APIResponse<BdEmailConnectionStatus>>('/bd-ops/outreach/connection'),
  listOutreachEmails: (params?: Record<string, unknown>) =>
    api.get<APIResponse<BdOutreachEmail[]>>('/bd-ops/outreach/emails', { params }),
  createOutreachEmail: (data: Record<string, unknown>) =>
    api.post<APIResponse<BdOutreachEmail>>('/bd-ops/outreach/emails', data),
  updateOutreachEmail: (id: number, data: Record<string, unknown>) =>
    api.patch<APIResponse<BdOutreachEmail>>(`/bd-ops/outreach/emails/${id}`, data),
  listFollowups: (params?: Record<string, unknown>) =>
    api.get<APIResponse<BdFollowup[]>>('/bd-ops/outreach/followups', { params }),
  createFollowup: (data: Record<string, unknown>) =>
    api.post<APIResponse<BdFollowup>>('/bd-ops/outreach/followups', data),
  updateFollowup: (id: number, data: Record<string, unknown>) =>
    api.patch<APIResponse<BdFollowup>>(`/bd-ops/outreach/followups/${id}`, data),

  opsSnapshot: () => api.get<APIResponse<BdOpsSnapshot>>('/bd-ops/operations/snapshot'),
  listOpsClients: (params?: Record<string, unknown>) =>
    api.get<APIResponse<BdOpsClient[]>>('/bd-ops/operations/clients', { params }),
  getOpsClient: (id: number) =>
    api.get<APIResponse<BdOpsClient>>(`/bd-ops/operations/clients/${id}`),
  initiateHandoff: (data: Record<string, unknown>) =>
    api.post<APIResponse<BdOpsClient>>('/bd-ops/operations/handoff', data),
  updateOpsClient: (id: number, data: Record<string, unknown>) =>
    api.put<APIResponse<BdOpsClient>>(`/bd-ops/operations/clients/${id}`, data),
  acknowledgeHandoff: (id: number) =>
    api.post<APIResponse<BdOpsClient>>(`/bd-ops/operations/clients/${id}/acknowledge`),
  createOpsTask: (id: number, data: Record<string, unknown>) =>
    api.post<APIResponse<Task>>(`/bd-ops/operations/clients/${id}/tasks`, data),
};
