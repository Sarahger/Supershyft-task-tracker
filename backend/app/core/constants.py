from enum import Enum


class UserRole(str, Enum):
    ADMIN = "administrator"
    MANAGER = "manager"
    EMPLOYEE = "employee"


class UserStatus(str, Enum):
    ACTIVE = "active"
    ON_LEAVE = "on_leave"
    INACTIVE = "inactive"


class ProjectStatus(str, Enum):
    PLANNING = "planning"
    ACTIVE = "active"
    ON_HOLD = "on_hold"
    COMPLETED = "completed"
    ARCHIVED = "archived"


class ProjectHealth(str, Enum):
    HEALTHY = "healthy"
    AT_RISK = "at_risk"
    DELAYED = "delayed"
    COMPLETED = "completed"


class TaskStatus(str, Enum):
    TODO = "to_do"
    IN_PROGRESS = "in_progress"
    BLOCKED = "blocked"
    READY_FOR_REVIEW = "ready_for_review"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    TESTING = "testing"
    BUGS_FOUND = "bugs_found"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class TaskPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class TaskSeverity(str, Enum):
    MINOR = "minor"
    MAJOR = "major"
    CRITICAL = "critical"
    BLOCKER = "blocker"


class ReviewResult(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    CHANGES_REQUESTED = "changes_requested"


class AttachmentType(str, Enum):
    FILE = "file"
    LINK = "link"


class NotificationType(str, Enum):
    TASK_ASSIGNED = "task_assigned"
    TASK_REASSIGNED = "task_reassigned"
    REVIEWER_ASSIGNED = "reviewer_assigned"
    REVIEW_REQUESTED = "review_requested"
    REVIEW_APPROVED = "review_approved"
    CHANGES_REQUESTED = "changes_requested"
    TASK_BLOCKED = "task_blocked"
    TASK_UNBLOCKED = "task_unblocked"
    TASK_COMPLETED = "task_completed"
    TASK_REOPENED = "task_reopened"
    MENTION = "mention"
    COMMENT_REPLY = "comment_reply"
    TASK_COMMENT = "task_comment"
    PROJECT_UPDATE = "project_update"
    OVERDUE_TASK = "overdue_task"
    DEPENDENCY_UPDATED = "dependency_updated"
    TASK_CALL = "task_call"
    ANNOUNCEMENT_MENTION = "announcement_mention"
    WORK_VAULT_MENTION = "work_vault_mention"
    BD_HANDOFF = "bd_handoff"
    BD_FOLLOWUP = "bd_followup"


class MeetingLogType(str, Enum):
    MORNING_ATTENDANCE = "Morning Attendance"
    GENERAL = "General"
    TASK_DISCUSSION = "Task Discussion"


class MeetingAttendanceStatus(str, Enum):
    ON_TIME = "On-Time"
    LATE = "Late"
    DELAYED_RESPONSE = "Delayed Response"


class MeetingPoolType(str, Enum):
    TASK = "Task"
    INSTANT = "Instant"


class AttendanceStatus(str, Enum):
    WFO = "WFO"
    WFH = "WFH"
    LEAVE = "LEAVE"
    HALF_DAY = "HALF_DAY"
    CAMP = "CAMP"


class AttendanceFilterStatus(str, Enum):
    WFO = "WFO"
    WFH = "WFH"
    LEAVE = "LEAVE"
    HALF_DAY = "HALF_DAY"
    CAMP = "CAMP"
    NOT_MARKED = "NOT_MARKED"
    ALL = "ALL"


class ActivityType(str, Enum):
    TASK_CREATED = "task_created"
    TASK_UPDATED = "task_updated"
    TASK_DELETED = "task_deleted"
    STATUS_CHANGED = "status_changed"
    PRIORITY_CHANGED = "priority_changed"
    ASSIGNEE_ADDED = "assignee_added"
    ASSIGNEE_REMOVED = "assignee_removed"
    REVIEWER_ASSIGNED = "reviewer_assigned"
    REVIEW_REQUESTED = "review_requested"
    REVIEW_APPROVED = "review_approved"
    CHANGES_REQUESTED = "changes_requested"
    TESTING_STARTED = "testing_started"
    BUG_REPORTED = "bug_reported"
    TASK_REOPENED = "task_reopened"
    ATTACHMENT_UPLOADED = "attachment_uploaded"
    COMMENT_ADDED = "comment_added"
    CHECKLIST_UPDATED = "checklist_updated"
    DEPENDENCY_ADDED = "dependency_added"
    PROJECT_CHANGED = "project_changed"
    CLIENT_CHANGED = "client_changed"
    TASK_BLOCKED = "task_blocked"
    TASK_UNBLOCKED = "task_unblocked"
    TASK_COMPLETED = "task_completed"
    DUE_DATE_CHANGED = "due_date_changed"


class WeeklyReportStatus(str, Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"


class WeeklyCompletionSource(str, Enum):
    SUGGESTED = "suggested"
    MANUAL = "manual"


class WeeklyCommitmentType(str, Enum):
    EXISTING = "existing"
    NEW = "new"
    CARRIED_FORWARD = "carried_forward"


WORK_VAULT_CATEGORIES = (
    "API Integration",
    "Technical Documentation",
    "Designs & Creative Assets",
    "Marketing Materials",
    "Reports & Analytics",
    "Business Documents",
    "Templates & SOPs",
    "Images & Media",
    "Other",
)

WORK_VAULT_API_CATEGORY = "API Integration"
WORK_VAULT_HTTP_METHODS = ("GET", "PUT", "POST", "PATCH", "DELETE")

WORK_VAULT_FILE_KINDS = (
    "image",
    "pdf",
    "document",
    "spreadsheet",
    "presentation",
    "code",
    "video",
    "link",
    "api",
    "other",
)

WORK_VAULT_ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp",
    ".mp4", ".webm", ".mov", ".m4v", ".ogv", ".avi", ".mkv",
    ".txt", ".md", ".csv", ".json", ".xml", ".yml", ".yaml",
    ".html", ".css", ".js", ".ts", ".tsx", ".jsx", ".py", ".sql",
}

# BD & Ops
BD_DEPARTMENT_NAME = "BD"
OPERATIONS_DEPARTMENT_NAME = "Operations"

BD_LEAD_STAGES = (
    "new",
    "contacted",
    "interested",
    "qualified",
    "meeting",
    "proposal_sent",
    "negotiation",
    "won",
    "lost",
    "on_hold",
)

BD_ACTIVE_LEAD_STAGES = (
    "new",
    "contacted",
    "interested",
    "qualified",
    "meeting",
    "proposal_sent",
    "negotiation",
)

BD_LEAD_SOURCES = (
    "cold_email",
    "referral",
    "linkedin",
    "website",
    "event",
    "other",
)

BD_PRIORITIES = ("high", "medium", "low")

BD_PARTNERSHIP_STATUSES = (
    "potential",
    "discussion",
    "agreement_in_progress",
    "active",
    "inactive",
)

BD_OPS_STAGES = (
    "handoff_pending",
    "onboarding",
    "planning",
    "execution",
    "completed",
)

BD_HANDOFF_STATUSES = ("pending_ack", "acknowledged")

BD_OUTREACH_STATUSES = (
    "sent",
    "delivered",
    "replied",
    "bounced",
    "no_response",
    "follow_up_required",
)

BD_FOLLOWUP_STATUSES = ("pending", "completed", "rescheduled")

BD_ISSUE_STATUSES = ("open", "in_progress", "resolved")

BD_DOCUMENT_ENTITY_TYPES = ("lead", "partnership", "ops_client")
