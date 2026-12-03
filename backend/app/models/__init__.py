from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.db.base import Base

user_departments = Table(
    "user_departments",
    Base.metadata,
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("department_id", Integer, ForeignKey("departments.id", ondelete="CASCADE"), primary_key=True),
)

task_departments = Table(
    "task_departments",
    Base.metadata,
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
    Column("department_id", Integer, ForeignKey("departments.id", ondelete="CASCADE"), primary_key=True),
)

task_tags = Table(
    "task_tags",
    Base.metadata,
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default="employee")
    status = Column(String(50), nullable=False, default="active")
    job_title = Column(String(150), nullable=True)
    phone = Column(String(50), nullable=True)
    profile_picture = Column(String(500), nullable=True)
    annual_leave_days = Column(Integer, nullable=False, default=12)
    manager_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    email_notifications_enabled = Column(Boolean, default=True, nullable=False)
    notify_task_assigned = Column(Boolean, default=True, nullable=False)
    notify_task_updates = Column(Boolean, default=True, nullable=False)
    notify_reviews = Column(Boolean, default=True, nullable=False)
    notify_comments = Column(Boolean, default=True, nullable=False)
    notify_meetings = Column(Boolean, default=True, nullable=False)
    telegram_notifications_enabled = Column(Boolean, default=True, nullable=False)
    telegram_daily_digest_enabled = Column(Boolean, default=False, nullable=False)
    weekly_updates_adopted_at = Column(DateTime(timezone=True), nullable=True)
    last_seen_announcements_at = Column(DateTime(timezone=True), nullable=True)
    last_seen_work_vault_at = Column(DateTime(timezone=True), nullable=True)
    last_login = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    manager = relationship("User", remote_side=[id], backref="direct_reports")
    departments = relationship("Department", secondary=user_departments, back_populates="members")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    assigned_tasks = relationship("TaskAssignee", back_populates="user", cascade="all, delete-orphan")
    created_tasks = relationship("Task", back_populates="creator", foreign_keys="Task.created_by_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    saved_filters = relationship("SavedFilter", back_populates="user", cascade="all, delete-orphan")
    telegram_account = relationship(
        "TelegramAccount",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}"


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(500), unique=True, nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="refresh_tokens")


class LoginOtp(Base):
    __tablename__ = "login_otps"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False, index=True)
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    manager_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    manager = relationship("User", foreign_keys=[manager_id])
    members = relationship("User", secondary=user_departments, back_populates="departments")


class Client(Base):
    __tablename__ = "clients"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    notes = Column(Text, nullable=True)
    is_archived = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    tasks = relationship("Task", back_populates="client")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(50), nullable=False, default="active")
    health = Column(String(50), nullable=False, default="healthy")
    start_date = Column(DateTime(timezone=True), nullable=True)
    end_date = Column(DateTime(timezone=True), nullable=True)
    is_archived = Column(Boolean, default=False)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    creator = relationship("User")
    tasks = relationship("Task", back_populates="project")


class TaskType(Base):
    __tablename__ = "task_types"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    color = Column(String(20), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Tag(Base):
    __tablename__ = "tags"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    color = Column(String(20), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Sprint(Base):
    __tablename__ = "sprints"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    start_date = Column(DateTime(timezone=True), nullable=True)
    end_date = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Milestone(Base):
    __tablename__ = "milestones"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    project = relationship("Project")


class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    task_type_id = Column(Integer, ForeignKey("task_types.id"), nullable=True)
    priority = Column(String(50), nullable=False, default="medium")
    status = Column(String(50), nullable=False, default="to_do")
    severity = Column(String(50), nullable=True)
    estimated_hours = Column(Float, nullable=True)
    actual_hours = Column(Float, nullable=True)
    start_date = Column(DateTime(timezone=True), nullable=True)
    end_date = Column(DateTime(timezone=True), nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)
    original_due_date = Column(DateTime(timezone=True), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    client_id = Column(Integer, ForeignKey("clients.id"), nullable=True)
    sprint_id = Column(Integer, ForeignKey("sprints.id"), nullable=True)
    milestone_id = Column(Integer, ForeignKey("milestones.id"), nullable=True)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    review_required = Column(Boolean, default=False)
    testing_required = Column(Boolean, default=False)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    updated_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    is_archived = Column(Boolean, default=False)
    deletion_reason = Column(Text, nullable=True)
    deleted_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    # Blocked state overlay
    previous_status = Column(String(50), nullable=True)
    block_reason = Column(Text, nullable=True)
    blocked_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    blocked_at = Column(DateTime(timezone=True), nullable=True)

    # Bug found state overlay
    bug_notes = Column(Text, nullable=True)
    bug_reported_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    bug_reported_at = Column(DateTime(timezone=True), nullable=True)

    current_version = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    task_type = relationship("TaskType")
    project = relationship("Project", back_populates="tasks")
    client = relationship("Client", back_populates="tasks")
    sprint = relationship("Sprint")
    milestone = relationship("Milestone")
    reviewer = relationship("User", foreign_keys=[reviewer_id])
    creator = relationship("User", back_populates="created_tasks", foreign_keys=[created_by_id])
    updater = relationship("User", foreign_keys=[updated_by_id])
    deleted_by = relationship("User", foreign_keys=[deleted_by_id])
    blocked_by = relationship("User", foreign_keys=[blocked_by_id])
    bug_reporter = relationship("User", foreign_keys=[bug_reported_by_id])
    departments = relationship("Department", secondary=task_departments)
    tags = relationship("Tag", secondary=task_tags)
    assignees = relationship("TaskAssignee", back_populates="task", cascade="all, delete-orphan")
    comments = relationship("Comment", back_populates="task", cascade="all, delete-orphan")
    versions = relationship("TaskVersion", back_populates="task", cascade="all, delete-orphan")
    attachments = relationship("Attachment", back_populates="task", cascade="all, delete-orphan")
    checklists = relationship("Checklist", back_populates="task", cascade="all, delete-orphan")
    dependencies = relationship(
        "TaskDependency",
        foreign_keys="TaskDependency.task_id",
        back_populates="task",
        cascade="all, delete-orphan",
    )
    activities = relationship("ActivityLog", back_populates="task", cascade="all, delete-orphan")
    custom_field_values = relationship("TaskCustomFieldValue", back_populates="task", cascade="all, delete-orphan")
    deadline_revisions = relationship(
        "TaskDeadlineRevision",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="TaskDeadlineRevision.created_at",
    )


class TaskAssignee(Base):
    __tablename__ = "task_assignees"
    __table_args__ = (UniqueConstraint("task_id", "user_id", name="uq_task_user"),)

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    is_completed = Column(Boolean, default=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    assigned_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="assignees")
    user = relationship("User", back_populates="assigned_tasks")


class TaskDependency(Base):
    __tablename__ = "task_dependencies"
    __table_args__ = (UniqueConstraint("task_id", "depends_on_id", name="uq_task_dependency"),)

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    depends_on_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    depends_on_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", foreign_keys=[task_id], back_populates="dependencies")
    depends_on = relationship("Task", foreign_keys=[depends_on_id])
    depends_on_user = relationship("User", foreign_keys=[depends_on_user_id])


class TaskVersion(Base):
    __tablename__ = "task_versions"
    __table_args__ = (UniqueConstraint("task_id", "version_number", name="uq_task_version"),)

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    version_number = Column(Integer, nullable=False)
    submission_notes = Column(Text, nullable=True)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    review_result = Column(String(50), default="pending")
    review_comments = Column(Text, nullable=True)
    is_locked = Column(Boolean, default=False)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="versions")
    reviewer = relationship("User", foreign_keys=[reviewer_id])
    creator = relationship("User", foreign_keys=[created_by_id])
    attachments = relationship("Attachment", back_populates="version", cascade="all, delete-orphan")
    version_comments = relationship("VersionComment", back_populates="version", cascade="all, delete-orphan")


class VersionComment(Base):
    __tablename__ = "version_comments"

    id = Column(Integer, primary_key=True, index=True)
    version_id = Column(Integer, ForeignKey("task_versions.id", ondelete="CASCADE"), nullable=False)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    version = relationship("TaskVersion", back_populates="version_comments")
    author = relationship("User")


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    parent_id = Column(Integer, ForeignKey("comments.id"), nullable=True)
    content = Column(Text, nullable=False)
    is_edited = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    task = relationship("Task", back_populates="comments")
    author = relationship("User")
    parent = relationship("Comment", remote_side=[id], backref="replies")


class Attachment(Base):
    __tablename__ = "attachments"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=True)
    version_id = Column(Integer, ForeignKey("task_versions.id", ondelete="CASCADE"), nullable=True)
    uploaded_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    attachment_type = Column(String(20), nullable=False, default="file")
    filename = Column(String(500), nullable=True)
    file_path = Column(String(1000), nullable=True)
    file_size = Column(Integer, nullable=True)
    mime_type = Column(String(200), nullable=True)
    url = Column(String(2000), nullable=True)
    link_type = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="attachments")
    version = relationship("TaskVersion", back_populates="attachments")
    uploader = relationship("User")


class Checklist(Base):
    __tablename__ = "checklists"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(300), nullable=False, default="Checklist")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="checklists")
    items = relationship("ChecklistItem", back_populates="checklist", cascade="all, delete-orphan")


class ChecklistItem(Base):
    __tablename__ = "checklist_items"

    id = Column(Integer, primary_key=True, index=True)
    checklist_id = Column(Integer, ForeignKey("checklists.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(500), nullable=False)
    is_completed = Column(Boolean, default=False)
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    checklist = relationship("Checklist", back_populates="items")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    notification_type = Column(String(50), nullable=False)
    title = Column(String(300), nullable=False)
    message = Column(Text, nullable=True)
    link = Column(String(500), nullable=True)
    is_read = Column(Boolean, default=False)
    email_sent = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="notifications")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    activity_type = Column(String(50), nullable=False)
    description = Column(Text, nullable=False)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="activities")
    user = relationship("User")


class SavedFilter(Base):
    __tablename__ = "saved_filters"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(200), nullable=False)
    filter_json = Column(Text, nullable=False)
    is_default = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="saved_filters")


class CustomFieldDefinition(Base):
    __tablename__ = "custom_field_definitions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    field_key = Column(String(100), unique=True, nullable=False, index=True)
    field_type = Column(String(50), nullable=False, default="text")
    applies_to = Column(String(50), nullable=False, default="task")
    options = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    values = relationship("TaskCustomFieldValue", back_populates="field_definition", cascade="all, delete-orphan")


class TaskCustomFieldValue(Base):
    __tablename__ = "task_custom_field_values"
    __table_args__ = (UniqueConstraint("task_id", "field_id", name="uq_task_custom_field"),)

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    field_id = Column(Integer, ForeignKey("custom_field_definitions.id", ondelete="CASCADE"), nullable=False)
    value = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    task = relationship("Task", back_populates="custom_field_values")
    field_definition = relationship("CustomFieldDefinition", back_populates="values")


class MeetingLog(Base):
    __tablename__ = "meeting_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)
    pool_id = Column(Integer, ForeignKey("google_meet_pool.id", ondelete="SET NULL"), nullable=True)
    click_time = Column(DateTime(timezone=True), nullable=False)
    left_at = Column(DateTime(timezone=True), nullable=True)
    log_type = Column(String(50), nullable=False)
    status = Column(String(20), nullable=True)
    meet_url = Column(String(500), nullable=True)

    user = relationship("User", foreign_keys=[user_id])
    task = relationship("Task", foreign_keys=[task_id])
    pool = relationship("GoogleMeetPool", back_populates="logs")


class GoogleMeetPool(Base):
    __tablename__ = "google_meet_pool"

    id = Column(Integer, primary_key=True, index=True)
    meet_url = Column(String(500), unique=True, nullable=False)
    is_occupied = Column(Boolean, default=False, nullable=False)
    current_context_id = Column(String(64), nullable=True)
    meeting_type = Column(String(20), nullable=True)
    last_occupied_at = Column(DateTime(timezone=True), nullable=True)

    logs = relationship("MeetingLog", back_populates="pool")
    instant_invites = relationship(
        "InstantCallInvite",
        back_populates="pool",
        cascade="all, delete-orphan",
    )


class InstantCallInvite(Base):
    """Invitee rows for an active instant general call (cleared when the pool is released)."""

    __tablename__ = "instant_call_invites"
    __table_args__ = (
        UniqueConstraint("pool_id", "invitee_user_id", name="uq_instant_invite_pool_invitee"),
    )

    id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("google_meet_pool.id", ondelete="CASCADE"), nullable=False, index=True)
    starter_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    invitee_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    meet_url = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    pool = relationship("GoogleMeetPool", back_populates="instant_invites")
    starter = relationship("User", foreign_keys=[starter_user_id])
    invitee = relationship("User", foreign_keys=[invitee_user_id])


class MeetingDaySetting(Base):
    __tablename__ = "meeting_day_settings"

    id = Column(Integer, primary_key=True, index=True)
    meeting_date = Column(Date, unique=True, nullable=False, index=True)
    morning_call_enabled = Column(Boolean, default=False, nullable=False)
    updated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    updated_by = relationship("User", foreign_keys=[updated_by_id])


daily_update_tasks = Table(
    "daily_update_tasks",
    Base.metadata,
    Column("daily_update_id", Integer, ForeignKey("daily_updates.id", ondelete="CASCADE"), primary_key=True),
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
)


class DailyUpdate(Base):
    __tablename__ = "daily_updates"
    __table_args__ = (UniqueConstraint("user_id", "update_date", name="uq_daily_update_user_date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    update_date = Column(Date, nullable=False, index=True)
    content = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", foreign_keys=[user_id])
    tasks = relationship("Task", secondary=daily_update_tasks)
    mentions = relationship(
        "DailyUpdateMention",
        back_populates="daily_update",
        cascade="all, delete-orphan",
    )


class DailyUpdateMention(Base):
    __tablename__ = "daily_update_mentions"

    id = Column(Integer, primary_key=True, index=True)
    daily_update_id = Column(
        Integer, ForeignKey("daily_updates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mentioned_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    line_text = Column(Text, nullable=False)

    daily_update = relationship("DailyUpdate", back_populates="mentions")
    mentioned_user = relationship("User", foreign_keys=[mentioned_user_id])


class Attendance(Base):
    __tablename__ = "attendances"
    __table_args__ = (UniqueConstraint("user_id", "attendance_date", name="uq_attendance_user_date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance_date = Column(Date, nullable=False, index=True)
    status = Column(String(50), nullable=False)
    recorded_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", foreign_keys=[user_id])


class TelegramAccount(Base):
    __tablename__ = "telegram_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    telegram_user_id = Column(String(64), nullable=False, unique=True, index=True)
    chat_id = Column(String(64), nullable=False, index=True)
    telegram_username = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    linked_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="telegram_account")


class TelegramLinkCode(Base):
    __tablename__ = "telegram_link_codes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code_hash = Column(String(255), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User")


class WeeklyReport(Base):
    __tablename__ = "weekly_reports"
    __table_args__ = (UniqueConstraint("user_id", "period_start", name="uq_weekly_report_user_period"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period_start = Column(Date, nullable=False, index=True)
    period_end = Column(Date, nullable=False)
    planning_start = Column(Date, nullable=False)
    planning_end = Column(Date, nullable=False)
    status = Column(String(20), nullable=False, default="draft")
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    leave_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", foreign_keys=[user_id])
    completions = relationship(
        "WeeklyReportCompletion",
        back_populates="report",
        cascade="all, delete-orphan",
    )
    commitments = relationship(
        "WeeklyReportCommitment",
        back_populates="report",
        cascade="all, delete-orphan",
    )


class WeeklyReportCompletion(Base):
    __tablename__ = "weekly_report_completions"

    id = Column(Integer, primary_key=True, index=True)
    weekly_report_id = Column(
        Integer, ForeignKey("weekly_reports.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(500), nullable=False)
    completion_date = Column(Date, nullable=True)
    source = Column(String(20), nullable=False, default="manual")
    included = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    report = relationship("WeeklyReport", back_populates="completions")
    task = relationship("Task", foreign_keys=[task_id])


class WeeklyReportCommitment(Base):
    __tablename__ = "weekly_report_commitments"

    id = Column(Integer, primary_key=True, index=True)
    weekly_report_id = Column(
        Integer, ForeignKey("weekly_reports.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    estimated_hours = Column(Float, nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=False)
    commitment_type = Column(String(20), nullable=False, default="new")
    original_due_date = Column(DateTime(timezone=True), nullable=True)
    create_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    report = relationship("WeeklyReport", back_populates="commitments")
    task = relationship("Task", foreign_keys=[task_id])


class TaskDeadlineRevision(Base):
    __tablename__ = "task_deadline_revisions"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    previous_due_date = Column(DateTime(timezone=True), nullable=True)
    new_due_date = Column(DateTime(timezone=True), nullable=False)
    reason = Column(Text, nullable=False)
    changed_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    weekly_report_id = Column(Integer, ForeignKey("weekly_reports.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="deadline_revisions")
    changed_by = relationship("User", foreign_keys=[changed_by_id])
    weekly_report = relationship("WeeklyReport", foreign_keys=[weekly_report_id])


class Announcement(Base):
    __tablename__ = "announcements"

    id = Column(Integer, primary_key=True, index=True)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    body = Column(Text, nullable=False)
    week_start = Column(Date, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    author = relationship("User", foreign_keys=[author_id])
    mentions = relationship(
        "AnnouncementMention",
        back_populates="announcement",
        cascade="all, delete-orphan",
    )
    reactions = relationship(
        "AnnouncementReaction",
        back_populates="announcement",
        cascade="all, delete-orphan",
    )
    attachments = relationship(
        "AnnouncementAttachment",
        back_populates="announcement",
        cascade="all, delete-orphan",
    )


class AnnouncementMention(Base):
    __tablename__ = "announcement_mentions"

    id = Column(Integer, primary_key=True, index=True)
    announcement_id = Column(
        Integer, ForeignKey("announcements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mentioned_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    announcement = relationship("Announcement", back_populates="mentions")
    mentioned_user = relationship("User", foreign_keys=[mentioned_user_id])


class AnnouncementReaction(Base):
    __tablename__ = "announcement_reactions"
    __table_args__ = (UniqueConstraint("announcement_id", "user_id", name="uq_announcement_reaction_user"),)

    id = Column(Integer, primary_key=True, index=True)
    announcement_id = Column(
        Integer, ForeignKey("announcements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    announcement = relationship("Announcement", back_populates="reactions")
    user = relationship("User", foreign_keys=[user_id])


class WorkVaultFolder(Base):
    __tablename__ = "work_vault_folders"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_work_vault_folder_owner_name"),
        Index("ix_work_vault_folder_owner", "owner_id", "name"),
    )

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(300), nullable=False)
    description = Column(Text, nullable=False, default="")
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    owner = relationship("User", foreign_keys=[owner_id])
    creator = relationship("User", foreign_keys=[created_by_id])
    resources = relationship("WorkVaultResource", back_populates="folder")


class WorkVaultResource(Base):
    __tablename__ = "work_vault_resources"
    __table_args__ = (
        Index("ix_work_vault_category_created", "category", "created_at"),
        Index("ix_work_vault_uploader_created", "uploaded_by_id", "created_at"),
        Index("ix_work_vault_kind_created", "file_kind", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(300), nullable=False, index=True)
    description = Column(Text, nullable=False)
    category = Column(String(100), nullable=False, index=True)
    tags = Column(String(1000), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True)
    folder_id = Column(Integer, ForeignKey("work_vault_folders.id", ondelete="SET NULL"), nullable=True, index=True)
    resource_type = Column(String(20), nullable=False, default="file")
    file_kind = Column(String(40), nullable=False, default="other", index=True)
    filename = Column(String(500), nullable=True)
    file_path = Column(String(1000), nullable=True)
    file_size = Column(Integer, nullable=True)
    mime_type = Column(String(200), nullable=True)
    url = Column(String(2000), nullable=True)
    http_method = Column(String(10), nullable=True)
    uploaded_by_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    uploader = relationship("User", foreign_keys=[uploaded_by_id])
    project = relationship("Project")
    folder = relationship("WorkVaultFolder", back_populates="resources")


class AnnouncementAttachment(Base):
    __tablename__ = "announcement_attachments"

    id = Column(Integer, primary_key=True, index=True)
    announcement_id = Column(
        Integer, ForeignKey("announcements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    uploaded_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    attachment_type = Column(String(20), nullable=False, default="file")
    filename = Column(String(500), nullable=True)
    file_path = Column(String(1000), nullable=True)
    file_size = Column(Integer, nullable=True)
    mime_type = Column(String(200), nullable=True)
    url = Column(String(2000), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    announcement = relationship("Announcement", back_populates="attachments")
    uploader = relationship("User", foreign_keys=[uploaded_by_id])


class EmployeeEvaluation(Base):
    __tablename__ = "employee_evaluations"
    __table_args__ = (
        UniqueConstraint("user_id", "period_start", "period_end", name="uq_employee_evaluation_period_range"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period_start = Column(Date, nullable=False, index=True)
    period_end = Column(Date, nullable=False, index=True)
    evaluator_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, default="draft")
    overall_comment = Column(Text, nullable=True)
    overall_score = Column(Float, nullable=True)
    department_snapshot = Column(String(500), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    employee = relationship("User", foreign_keys=[user_id])
    evaluator = relationship("User", foreign_keys=[evaluator_id])
    scores = relationship(
        "EmployeeEvaluationScore",
        back_populates="evaluation",
        cascade="all, delete-orphan",
        order_by="EmployeeEvaluationScore.id",
    )
    revisions = relationship(
        "EmployeeEvaluationRevision",
        back_populates="evaluation",
        cascade="all, delete-orphan",
        order_by="EmployeeEvaluationRevision.created_at",
    )


class EmployeeEvaluationScore(Base):
    __tablename__ = "employee_evaluation_scores"
    __table_args__ = (UniqueConstraint("evaluation_id", "parameter_key", name="uq_evaluation_parameter"),)

    id = Column(Integer, primary_key=True, index=True)
    evaluation_id = Column(
        Integer, ForeignKey("employee_evaluations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    parameter_key = Column(String(64), nullable=False)
    weight = Column(Float, nullable=False)
    rating = Column(Integer, nullable=True)
    weighted_score = Column(Float, nullable=True)
    remarks = Column(Text, nullable=True)

    evaluation = relationship("EmployeeEvaluation", back_populates="scores")


class EmployeeEvaluationRevision(Base):
    __tablename__ = "employee_evaluation_revisions"

    id = Column(Integer, primary_key=True, index=True)
    evaluation_id = Column(
        Integer, ForeignKey("employee_evaluations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    editor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    snapshot_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    evaluation = relationship("EmployeeEvaluation", back_populates="revisions")
    editor = relationship("User", foreign_keys=[editor_id])


# BD & Ops models (imported so metadata.create_all registers tables)
from app.models.bd_ops import (  # noqa: E402
    BdActivity,
    BdDocument,
    BdEmailConnection,
    BdLead,
    BdOpsClient,
    BdOutreachEmail,
    BdOutreachFollowup,
    BdPartnership,
    bd_lead_collaborators,
    bd_lead_tasks,
    bd_ops_client_tasks,
    bd_partnership_collaborators,
    bd_partnership_tasks,
)
