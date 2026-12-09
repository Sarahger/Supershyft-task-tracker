export interface NotificationPreferences {
  email_notifications_enabled: boolean;
  notify_task_assigned: boolean;
  notify_task_updates: boolean;
  notify_reviews: boolean;
  notify_comments: boolean;
  notify_meetings: boolean;
}

export interface TelegramStatus {
  linked: boolean;
  telegram_username?: string | null;
  linked_at?: string | null;
  bot_username: string;
  telegram_notifications_enabled: boolean;
  telegram_daily_digest_enabled: boolean;
}

export interface TelegramLinkCode {
  code: string;
  expires_at: string;
  bot_username: string;
  instructions: string;
}

export interface UserTaskStats {
  assigned_count: number;
  pending_count: number;
  completed_count: number;
  cancelled_count: number;
  total_estimated_hours: number;
  total_actual_hours: number;
  time_utilization_percent: number | null;
  on_track_count: number;
  over_budget_count: number;
  tasks_with_time_data: number;
}

export interface UserAssignedTask {
  id: number;
  title: string;
  status: string;
  priority: string;
  due_date?: string;
  estimated_hours?: number | null;
  actual_hours?: number | null;
  updated_at: string;
}

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  role: 'administrator' | 'manager' | 'employee';
  status: string;
  job_title?: string;
  phone?: string;
  profile_picture?: string;
  annual_leave_days?: number;
  manager_id?: number;
  departments: { id: number; name: string }[];
  last_login?: string;
  created_at: string;
  email_notifications_enabled?: boolean;
  notify_task_assigned?: boolean;
  notify_task_updates?: boolean;
  notify_reviews?: boolean;
  notify_comments?: boolean;
  notify_meetings?: boolean;
}

export interface UserProfile extends User {
  open_tasks_count: number;
  completed_tasks_count: number;
  pending_reviews_count: number;
  task_stats: UserTaskStats;
  assigned_tasks: UserAssignedTask[];
}

export interface Task {
  id: number;
  title: string;
  description?: string;
  status: string;
  priority: string;
  severity?: string;
  due_date?: string;
  start_date?: string;
  end_date?: string;
  client_id?: number;
  review_required: boolean;
  testing_required: boolean;
  estimated_hours?: number;
  actual_hours?: number;
  assignees: TaskAssignee[];
  tags: { id: number; name: string; color?: string }[];
  departments?: { id: number; name: string }[];
  comment_count?: number;
  attachment_count?: number;
  checklist_progress?: string;
  is_blocked?: boolean;
  block_reason?: string;
  bug_notes?: string;
  reviewer_id?: number;
  reviewer?: UserBrief;
  creator?: UserBrief;
  task_type?: { id: number; name: string };
  task_type_id?: number;
  checklists?: Checklist[];
  dependencies?: {
    id: number;
    depends_on_id: number;
    depends_on_title?: string;
    depends_on_user_id?: number;
    depends_on_user?: UserBrief;
  }[];
  custom_field_values?: Record<string, string | null>;
  attachments?: TaskAttachment[];
  current_version?: number;
  is_archived?: boolean;
  deletion_reason?: string;
  deleted_at?: string;
  deleted_by?: UserBrief;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  original_due_date?: string | null;
  due_date_locked?: boolean;
  due_date_locks_at?: string | null;
  deadline_revisions?: TaskDeadlineRevision[];
}

export interface TaskDeadlineRevision {
  id: number;
  previous_due_date?: string | null;
  new_due_date: string;
  reason: string;
  changed_by?: UserBrief | null;
  created_at: string;
}

export interface TaskAssignee {
  id: number;
  user_id: number;
  is_completed: boolean;
  completed_at?: string;
  user?: UserBrief;
}

export interface UserBrief {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  role?: string;
  profile_picture?: string;
  job_title?: string;
}

export interface Department {
  id: number;
  name: string;
  description?: string;
  manager_id?: number;
  member_count: number;
  open_tasks_count: number;
}

export interface Comment {
  id: number;
  task_id: number;
  author_id: number;
  content: string;
  is_edited: boolean;
  created_at: string;
  author?: UserBrief;
  replies?: Comment[];
}

export interface Notification {
  id: number;
  notification_type: string;
  title: string;
  message?: string;
  link?: string;
  is_read: boolean;
  email_sent?: boolean;
  created_at: string;
}

export interface Checklist {
  id: number;
  title: string;
  items: ChecklistItem[];
}

export interface ChecklistItem {
  id: number;
  title: string;
  is_completed: boolean;
  sort_order: number;
}

export interface TaskAttachment {
  id: number;
  filename: string;
  file_size?: number;
  mime_type?: string;
  attachment_type: string;
  created_at: string;
  uploaded_by?: UserBrief;
}

export type WorkloadBucket =
  | 'pending'
  | 'in_progress'
  | 'overdue'
  | 'blocked'
  | 'due_this_week'
  | 'completed'
  | 'in_review'
  | 'cancelled';

export interface ReportAssigneeStats {
  user_id: number;
  name: string;
  departments: string[];
  pending: number;
  in_progress: number;
  overdue: number;
  blocked: number;
  in_review: number;
  completed: number;
  cancelled: number;
  due_this_week: number;
  total_assigned: number;
}

export interface ReportLeaveBalance {
  user_id: number;
  name: string;
  departments: string[];
  assigned: number;
  taken: number;
  pending: number;
  year: number;
  through: string;
}

export interface ReportLeaveTakenDay {
  date: string;
  status: 'LEAVE' | 'HALF_DAY' | string;
  label: string;
}

export interface ReportLeaveTaken {
  user_id: number;
  name: string;
  year: number;
  through: string;
  taken: number;
  days: ReportLeaveTakenDay[];
}

export interface ReportWorkloadTask {
  id: number;
  title: string;
  status: string;
  due_date?: string | null;
}

export interface ReportWorkloadTasks {
  user_id: number;
  name: string;
  bucket: WorkloadBucket | string;
  tasks: ReportWorkloadTask[];
}

export interface ReportAnalytics {
  start_date: string;
  end_date: string;
  completion_trend: Array<{ start: string; end: string; due: number; completed: number; rate: number | null }>;
  by_status: Array<{ status: string; count: number }>;
  leave_balances: ReportLeaveBalance[];
  top_performers: Array<{
    user_id: number;
    evaluation_id: number;
    name: string;
    score: number | null;
    period_start: string;
    period_end?: string;
    evaluation_count?: number;
  }>;
}

export interface KraParameter {
  key: string;
  name: string;
  weight: number;
}

export interface KraRatingMeaning {
  rating: number;
  meaning: string;
  interpretation: string;
}

export interface EvaluationScore {
  parameter_key: string;
  name: string;
  weight: number;
  rating: number | null;
  weighted_score: number | null;
  remarks?: string | null;
}

export interface EvaluationRecord {
  id: number;
  user_id: number;
  employee?: { id: number; name: string; first_name: string; last_name: string } | null;
  departments: string[];
  department_snapshot?: string | null;
  period_start: string;
  period_end: string;
  status: 'draft' | 'submitted';
  overall_comment?: string | null;
  overall_score: number | null;
  evaluator?: { id: number; name: string } | null;
  submitted_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  scores: EvaluationScore[];
  revisions?: Array<{
    id: number;
    editor?: { id: number; name: string } | null;
    created_at?: string | null;
    snapshot: {
      status: string;
      overall_comment?: string | null;
      overall_score?: number | null;
      department_snapshot?: string | null;
      submitted_at?: string | null;
      scores: EvaluationScore[];
    };
  }>;
}

export interface EvaluationPeriodSummary {
  evaluation_id: number;
  period_start: string;
  period_end: string;
  overall_score: number | null;
  status: 'draft' | 'submitted';
  evaluator?: { id: number; name: string } | null;
  submitted_at?: string | null;
}

export interface EvaluationLeaveDay {
  date: string;
  status: 'LEAVE' | 'HALF_DAY' | string;
  label: string;
}

export interface EvaluationLeaveContext {
  user_id?: number;
  start: string;
  end: string;
  leave_days: EvaluationLeaveDay[];
  /** Pre-formatted leave ranges (continuous spans collapsed). */
  leave_line?: string | null;
  /** Working-day leave consumed in period (LEAVE=1, HALF_DAY=0.5). */
  taken_days?: number;
  working_day_count: number;
  fully_on_leave: boolean;
  suggested_comment?: string | null;
}

export interface EvaluationListItem {
  user_id: number;
  name: string;
  departments: string[];
  evaluation_id: number | null;
  period_start: string;
  period_end?: string;
  monthly_average?: number | null;
  evaluation_count?: number;
  submitted_count?: number;
  overall_score: number | null;
  status: 'not_started' | 'draft' | 'submitted' | 'partial';
  last_evaluated_at?: string | null;
  evaluator?: { id: number; name: string } | null;
  evaluations?: EvaluationPeriodSummary[];
  leave_days?: EvaluationLeaveDay[];
  leave_summary?: EvaluationLeaveContext;
}

export interface EvaluationList {
  period_start: string;
  period_end?: string;
  parameters: KraParameter[];
  rating_scale: KraRatingMeaning[];
  items: EvaluationListItem[];
}

export interface TaskReportData {
  total: number;
  pending: number;
  completed: number;
  overdue: number;
  blocked: number;
  in_progress: number;
  unassigned_pending: number;
  people_with_overdue: number;
  by_status: Record<string, number>;
  by_priority: Record<string, number>;
  by_assignee: ReportAssigneeStats[];
}

export interface DashboardData {
  stats: {
    open_tasks: number;
    completed_tasks: number;
    blocked_tasks: number;
    overdue_tasks: number;
    pending_reviews: number;
    my_tasks_today: number;
    my_tasks_week: number;
  };
  recent_tasks: Task[];
  pending_reviews: Task[];
  recent_activity: ActivityItem[];
  status_distribution: Record<string, number>;
  priority_distribution: Record<string, number>;
  role: string;
}

export interface ActivityItem {
  id: number;
  activity_type: string;
  description: string;
  created_at: string;
  user: { id: number; name: string };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface APIResponse<T> {
  success: boolean;
  data: T;
  message: string;
}

export interface MeetingLogUserBrief {
  id: number;
  first_name: string;
  last_name: string;
}

export interface MeetingLog {
  id: number;
  user_id: number;
  task_id: number | null;
  task_title?: string | null;
  click_time: string;
  left_at: string | null;
  log_type: string;
  status: string | null;
  meet_url?: string | null;
  pool_id?: number | null;
  user?: MeetingLogUserBrief | null;
}

export interface MeetPoolLink {
  id: number;
  meet_url: string;
  is_occupied: boolean;
  current_context_id: string | null;
  meeting_type: string | null;
  last_occupied_at: string | null;
}

export interface InstantCallInvite {
  id: number;
  pool_id: number;
  meet_url: string;
  created_at: string;
  starter: {
    id: number;
    first_name: string;
    last_name: string;
    profile_picture?: string | null;
  } | null;
}

export interface MeetingDaySummary {
  date: string;
  morning_call_join_available: boolean;
  morning_meet_url: string;
  my_logs: MeetingLog[];
  morning_attendance: MeetingLog[];
  task_calls: MeetingLog[];
  general_calls: MeetingLog[];
  active_instant_call: MeetPoolLink | null;
  invited_active_instant_calls: InstantCallInvite[];
  pool_available_count: number;
}

export interface MeetingActionResult {
  redirect_url?: string | null;
  log?: MeetingLog | null;
  pool?: MeetPoolLink | null;
}

export interface SearchResults {
  tasks: SearchResult[];
  users: SearchResult[];
  clients: SearchResult[];
  tags: SearchResult[];
  comments: SearchResult[];
}

export interface SearchResult {
  id: number;
  type: string;
  title: string;
  subtitle?: string;
  link?: string;
}

export const TASK_STATUSES = [
  'to_do',
  'in_progress',
  'blocked',
  'in_review',
  'approved',
  'testing',
  'bugs_found',
  'completed',
  'cancelled',
] as const;

/** Display labels — includes legacy statuses so old records still render cleanly. */
export const STATUS_LABELS: Record<string, string> = {
  unassigned: 'Unassigned',
  backlog: 'Backlog',
  to_do: 'To Do',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  ready_for_review: 'Review', // legacy → same as in_review
  in_review: 'Review',
  changes_requested: 'Changes Requested',
  approved: 'Approved',
  testing: 'Testing',
  bugs_found: 'Bugs Found',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** Compact labels for dense task list / table chips. */
export const STATUS_SHORT_LABELS: Record<string, string> = {
  unassigned: 'UA',
  backlog: 'Backlog',
  to_do: 'To Do',
  in_progress: 'WIP',
  blocked: 'Blocked',
  ready_for_review: 'Review', // legacy
  in_review: 'Review',
  changes_requested: 'Changes',
  approved: 'Approved',
  testing: 'Testing',
  bugs_found: 'Bugs',
  completed: 'Done',
  cancelled: 'Cancel',
};

export const SELECTABLE_STATUS_OPTIONS = TASK_STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));

/** Include the current status if it is a legacy value so selects don't blank out.
 *  Legacy ready_for_review is shown as Review and maps to in_review as the selectable value. */
export function statusSelectOptions(currentStatus?: string) {
  const options = [...SELECTABLE_STATUS_OPTIONS];
  if (
    currentStatus
    && !(TASK_STATUSES as readonly string[]).includes(currentStatus)
    && currentStatus !== 'ready_for_review'
  ) {
    return [
      { value: currentStatus, label: STATUS_LABELS[currentStatus] || currentStatus },
      ...options,
    ];
  }
  return options;
}

export const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const HEALTH_LABELS: Record<string, string> = {
  healthy: 'Healthy',
  at_risk: 'At Risk',
  delayed: 'Delayed',
  completed: 'Completed',
};

export const USER_STATUSES = ['active', 'on_leave', 'inactive'] as const;

export const USER_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  on_leave: 'On Leave',
  inactive: 'Inactive',
};

export interface DailyUpdateAuthor {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
}

export interface DailyUpdateTaskBrief {
  id: number;
  title: string;
}

export interface DailyUpdate {
  id: number;
  user_id: number;
  update_date: string;
  content: string;
  editable: boolean;
  editable_until: string;
  author: DailyUpdateAuthor;
  tasks: DailyUpdateTaskBrief[];
  created_at: string;
  updated_at: string;
}

export interface DailyUpdateMentionedLine {
  id: number;
  line_text: string;
  update_date: string;
  author: DailyUpdateAuthor;
  tasks: DailyUpdateTaskBrief[];
  read_only: boolean;
}

export interface DailyUpdateDay {
  date: string;
  editable: boolean;
  editable_until?: string | null;
  own_update: DailyUpdate | null;
  mentioned_lines: DailyUpdateMentionedLine[];
  team_updates: DailyUpdate[];
  filtered_user?: DailyUpdateAuthor | null;
}

export interface DailyUpdateCalendarDay {
  date: string;
  has_own: boolean;
  mention_count: number;
  team_count: number;
}

export interface DailyUpdateCalendar {
  year: number;
  month: number;
  days: DailyUpdateCalendarDay[];
}

export type AttendanceStatus = 'WFO' | 'WFH' | 'LEAVE' | 'HALF_DAY' | 'CAMP';

export type AttendanceFilterStatus = AttendanceStatus | 'NOT_MARKED' | 'ALL';

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  WFO: 'Work From Office',
  WFH: 'Work From Home',
  LEAVE: 'On Leave',
  HALF_DAY: 'Half Day',
  CAMP: 'Camp/Meeting',
};

export const ATTENDANCE_STATUS_SHORT: Record<AttendanceStatus, string> = {
  WFO: 'WFO',
  WFH: 'WFH',
  LEAVE: 'Leave',
  HALF_DAY: 'Half Day',
  CAMP: 'Camp',
};

export interface AttendanceUserBrief {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
  job_title?: string | null;
  role?: string | null;
  departments?: string[];
}

export interface AttendanceRecord {
  id: number;
  user_id: number;
  attendance_date: string;
  status: AttendanceStatus;
  recorded_at: string;
  created_at: string;
  editable: boolean;
  user?: AttendanceUserBrief | null;
}

export interface AttendanceSummary {
  wfo_count: number;
  wfh_count: number;
  leave_count: number;
  half_day_count: number;
  camp_count: number;
  present_count: number;
  total_marked: number;
  working_days: number;
  attendance_percent: number;
  late_count: number;
}

export interface AttendanceMe {
  year: number;
  month: number;
  today: string;
  today_record: AttendanceRecord | null;
  records: AttendanceRecord[];
  summary: AttendanceSummary;
  week: (AttendanceRecord | null)[];
}

export type AttendanceTodayStatKey =
  | 'present_wfo'
  | 'wfh'
  | 'on_leave'
  | 'half_day'
  | 'camp'
  | 'not_marked';

export interface AttendanceTodayPeople {
  present_wfo: AttendanceUserBrief[];
  wfh: AttendanceUserBrief[];
  on_leave: AttendanceUserBrief[];
  half_day: AttendanceUserBrief[];
  camp: AttendanceUserBrief[];
  not_marked: AttendanceUserBrief[];
}

export interface AttendanceTodayStats {
  present_wfo: number;
  wfh: number;
  on_leave: number;
  half_day: number;
  camp: number;
  not_marked: number;
  total_active: number;
  people?: AttendanceTodayPeople;
}

export interface AttendanceList {
  records: AttendanceRecord[];
  today_stats: AttendanceTodayStats;
  year: number;
  month: number;
}

export interface AttendanceDayRow {
  user: AttendanceUserBrief;
  status: AttendanceStatus | null;
  recorded_at: string | null;
  attendance_date: string;
}

export interface AttendanceDay {
  date: string;
  rows: AttendanceDayRow[];
  stats: AttendanceTodayStats;
}

export interface AttendanceWeekDayCell {
  date: string;
  status: AttendanceStatus | null;
  recorded_at: string | null;
}

export interface AttendanceWeekRow {
  user: AttendanceUserBrief;
  days: AttendanceWeekDayCell[];
}

export interface AttendanceWeek {
  week_start: string;
  week_end: string;
  rows: AttendanceWeekRow[];
}

export interface AttendanceUserDetail {
  user: AttendanceUserBrief;
  year: number;
  month: number;
  records: AttendanceRecord[];
  summary: AttendanceSummary;
}

export type WeeklyCommitmentType = 'existing' | 'new' | 'carried_forward';
export type WeeklyCompletionSource = 'suggested' | 'manual';

export interface WeeklyAuthor {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
  job_title?: string | null;
}

export interface WeeklyLeaveDay {
  date: string;
  kind?: string;
  status?: string;
  label: string;
}

export interface WeeklyLeaveContext {
  start: string;
  end: string;
  working_days: number;
  holidays: WeeklyLeaveDay[];
  leave_days: WeeklyLeaveDay[];
}

export interface WeeklyCompletion {
  id?: number;
  task_id?: number | null;
  title: string;
  completion_date?: string | null;
  source: WeeklyCompletionSource;
  included: boolean;
  task_status?: string | null;
  completed_at?: string | null;
  estimated_hours?: number | null;
  due_date?: string | null;
  original_due_date?: string | null;
  is_carried_forward?: boolean;
  is_delayed?: boolean;
}

export interface WeeklyCommitment {
  id?: number;
  task_id?: number | null;
  title: string;
  description?: string | null;
  estimated_hours?: number | null;
  due_date: string;
  original_due_date?: string | null;
  commitment_type: WeeklyCommitmentType;
  create_error?: string | null;
  task_status?: string | null;
  is_overdue?: boolean;
  is_carried_forward?: boolean;
  is_resolved?: boolean;
  period_start?: string | null;
  deadline_revisions?: TaskDeadlineRevision[];
  due_date_locked?: boolean;
  due_date_locks_at?: string | null;
  created_at?: string | null;
}

export interface WeeklyReport {
  id: number;
  user_id: number;
  period_start: string;
  period_end: string;
  planning_start: string;
  planning_end: string;
  status: 'draft' | 'submitted';
  submitted_at?: string | null;
  leave_notes?: string | null;
  editable: boolean;
  editable_until: string;
  is_locked?: boolean;
  is_current: boolean;
  working_week_ended?: boolean;
  author?: WeeklyAuthor | null;
  completions: WeeklyCompletion[];
  current_week_tasks?: WeeklyCommitment[];
  next_week_tasks?: WeeklyCommitment[];
  commitments: WeeklyCommitment[];
  leave: WeeklyLeaveContext;
  planning_leave: WeeklyLeaveContext;
  created_at: string;
  updated_at: string;
  create_errors?: { title: string; task_id?: number | null; error: string }[];
}

export interface WeeklyOverview {
  period_start: string;
  period_end: string;
  planning_start: string;
  planning_end: string;
  department_id?: number | null;
  submitted: number;
  pending: number;
  completed: number;
  upcoming: number;
  overdue: number;
  carried_forward: number;
  employee_count: number;
}

export interface WeeklyEmployee {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
  job_title?: string | null;
  departments: { id: number; name: string }[];
  has_submitted: boolean;
  has_overdue: boolean;
}

export interface WeeklyUserHistory {
  user: WeeklyAuthor & {
    departments?: { id: number; name: string }[];
    weekly_updates_adopted_at?: string | null;
  };
  current_period_start: string;
  current_period_end?: string;
  planning_start?: string;
  planning_end?: string;
  writable_period_start: string;
  writable_period_end?: string;
  working_week_ended?: boolean;
  focus_week?: string | null;
  reports: WeeklyReport[];
  outstanding: WeeklyCommitment[];
  due_this_week?: WeeklyCommitment[];
  current_week_tasks?: WeeklyCommitment[];
  next_week_tasks?: WeeklyCommitment[];
  legacy_daily_notes: {
    id: number;
    update_date: string;
    content: string;
    tasks: { id: number; title: string }[];
  }[];
}

export interface WeeklyCarryForward {
  period_start: string;
  period_end?: string;
  planning_start: string;
  planning_end: string;
  working_week_ended?: boolean;
  current_week_tasks?: WeeklyCommitment[];
  next_week_tasks?: WeeklyCommitment[];
  items: WeeklyCommitment[];
  due_this_week?: WeeklyCommitment[];
}

export interface WeeklySuggestions {
  period_start: string;
  period_end: string;
  adopted_at?: string | null;
  items: WeeklyCompletion[];
}

export interface AnnouncementAuthor {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
}

export interface AnnouncementAttachment {
  id: number;
  attachment_type: 'file' | 'link';
  filename?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  url?: string | null;
  created_at: string;
}

export interface Announcement {
  id: number;
  body: string;
  week_start: string;
  created_at: string;
  author: AnnouncementAuthor;
  mentions: AnnouncementAuthor[];
  reaction_count: number;
  reacted: boolean;
  attachments: AnnouncementAttachment[];
  can_delete: boolean;
}

export interface AnnouncementWeek {
  week_start: string;
  week_end: string;
  current_week_start: string;
  items: Announcement[];
  authors: AnnouncementAuthor[];
}

export type WorkVaultFileKind =
  | 'image'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'code'
  | 'video'
  | 'link'
  | 'api'
  | 'other';

export interface WorkVaultUploader {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
}

export interface WorkVaultResource {
  id: number;
  title: string;
  description: string;
  category: string;
  tags: string[];
  resource_type: 'file' | 'link';
  file_kind: WorkVaultFileKind;
  filename?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  url?: string | null;
  http_method?: string | null;
  folder_id?: number | null;
  folder_name?: string | null;
  uploaded_by: WorkVaultUploader;
  created_at: string;
  updated_at: string;
  can_edit: boolean;
  can_delete: boolean;
}

export interface WorkVaultFacet {
  value: string;
  label: string;
  count: number;
}

export interface WorkVaultUploaderFacet extends WorkVaultUploader {
  count: number;
}

export interface WorkVaultFacets {
  categories: WorkVaultFacet[];
  file_kinds: WorkVaultFacet[];
  uploaders: WorkVaultUploaderFacet[];
}

export interface WorkVaultTitleFolder {
  id: number;
  name: string;
  description?: string;
  owner_id: number;
  count: number;
  created_at: string;
  updated_at?: string | null;
  can_edit?: boolean;
  can_delete: boolean;
  owner?: {
    id: number;
    first_name: string;
    last_name: string;
    profile_picture?: string | null;
    job_title?: string | null;
  } | null;
}

export interface WorkVaultPersonFolder {
  id: number;
  first_name: string;
  last_name: string;
  profile_picture?: string | null;
  job_title?: string | null;
  count: number;
  has_new: boolean;
}

/* ── BD & Ops ───────────────────────────────────────────────── */

export type BdLeadStage =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'qualified'
  | 'meeting'
  | 'proposal_sent'
  | 'negotiation'
  | 'won'
  | 'lost'
  | 'on_hold';

export type BdLeadSource =
  | 'cold_email'
  | 'referral'
  | 'linkedin'
  | 'website'
  | 'event'
  | 'other';

export type BdPriority = 'high' | 'medium' | 'low';

export type BdPartnershipStatus =
  | 'potential'
  | 'discussion'
  | 'agreement_in_progress'
  | 'active'
  | 'inactive';

export type BdOpsStage =
  | 'handoff_pending'
  | 'onboarding'
  | 'planning'
  | 'execution'
  | 'completed';

export type BdOutreachStatus =
  | 'sent'
  | 'delivered'
  | 'replied'
  | 'bounced'
  | 'no_response'
  | 'follow_up_required';

export interface BdDocument {
  id: number;
  entity_type: string;
  entity_id: number;
  title?: string | null;
  filename?: string | null;
  file_path?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  url?: string | null;
  attachment_type: string;
  work_vault_resource_id?: number | null;
  uploaded_by?: UserBrief | null;
  created_at: string;
}

export interface BdActivityItem {
  id: number;
  activity_type: string;
  description: string;
  user?: UserBrief | null;
  created_at: string;
}

export interface BdLinkedTaskBrief {
  id: number;
  title: string;
  status: string;
  priority: string;
  due_date?: string | null;
  assignees?: {
    user_id: number;
    is_completed: boolean;
    user?: UserBrief | null;
  }[];
}

export interface BdLead {
  id: number;
  company_name: string;
  contact_person?: string | null;
  designation?: string | null;
  email?: string | null;
  phone?: string | null;
  industry?: string | null;
  lead_source: BdLeadSource | string;
  owner_id?: number | null;
  owner?: UserBrief | null;
  collaborators: UserBrief[];
  priority: BdPriority | string;
  stage: BdLeadStage | string;
  next_follow_up_date?: string | null;
  notes?: string | null;
  last_activity_at?: string | null;
  client_id?: number | null;
  created_by?: UserBrief | null;
  created_at: string;
  updated_at: string;
  tasks?: BdLinkedTaskBrief[];
  documents?: BdDocument[];
  activities?: BdActivityItem[];
  outreach?: BdOutreachEmail[];
}

export interface BdPartnership {
  id: number;
  organisation_name: string;
  contact_person?: string | null;
  contact_details?: string | null;
  category?: string | null;
  owner_id?: number | null;
  owner?: UserBrief | null;
  collaborators: UserBrief[];
  status: BdPartnershipStatus | string;
  agreement_status?: string | null;
  start_date?: string | null;
  renewal_date?: string | null;
  notes?: string | null;
  created_by?: UserBrief | null;
  created_at: string;
  updated_at: string;
  tasks?: BdLinkedTaskBrief[];
  documents?: BdDocument[];
}

export interface BdOpsClient {
  id: number;
  client_id: number;
  lead_id?: number | null;
  company_name: string;
  primary_contact?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  stage: BdOpsStage | string;
  is_delayed: boolean;
  ops_owner_id?: number | null;
  ops_owner?: UserBrief | null;
  bd_owner_id?: number | null;
  bd_owner?: UserBrief | null;
  agreed_service?: string | null;
  commercial_notes?: string | null;
  expected_start_date?: string | null;
  start_date?: string | null;
  special_requirements?: string | null;
  handoff_status: string;
  issue_status?: string | null;
  notes?: string | null;
  pending_tasks: number;
  created_at: string;
  updated_at: string;
  tasks?: BdLinkedTaskBrief[];
  documents?: BdDocument[];
}

export interface BdOutreachEmail {
  id: number;
  lead_id?: number | null;
  company_name?: string | null;
  contact_name?: string | null;
  sender_user_id?: number | null;
  sender?: UserBrief | null;
  recipient: string;
  subject: string;
  sent_at: string;
  status: BdOutreachStatus | string;
  direction: string;
  is_positive_reply: boolean;
  provider?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface BdFollowup {
  id: number;
  lead_id?: number | null;
  outreach_email_id?: number | null;
  company_name?: string | null;
  contact_name?: string | null;
  assigned_user_id?: number | null;
  assigned_user?: UserBrief | null;
  last_contact_date?: string | null;
  next_follow_up_date?: string | null;
  status: string;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BdOverviewSnapshot {
  active_leads: number;
  active_partnerships: number;
  leads_in_negotiation: number;
  emails_sent_today: number;
  meetings_today: number;
  followups_due: number;
}

export interface BdOverviewTeamRow {
  user: UserBrief | null;
  active_leads_assigned: number;
  tasks_due_today: number;
  meetings_today: number;
}

export interface BdNeedsAttentionItem {
  type: string;
  label: string;
  entity_type: string;
  entity_id: number;
  link: string;
}

export interface BdOverviewData {
  snapshot: BdOverviewSnapshot;
  team_activity: BdOverviewTeamRow[];
  needs_attention: BdNeedsAttentionItem[];
}

export interface BdOutreachSnapshot {
  emails_sent_today: number;
  emails_sent_this_month: number;
  replies_received: number;
  positive_responses: number;
  followups_pending: number;
}

export interface BdOpsSnapshot {
  active_clients: number;
  onboarding: number;
  in_execution: number;
  delayed_pending: number;
}

export interface BdEmailConnectionStatus {
  connected: boolean;
  connections: {
    id: number;
    provider: string;
    account_email: string;
    connection_status: string;
    is_shared_inbox: boolean;
  }[];
  message: string;
}
