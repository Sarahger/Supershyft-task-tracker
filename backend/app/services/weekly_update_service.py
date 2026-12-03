from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.company_holidays import is_listed_company_holiday, is_weekend_off, is_working_day
from app.core.constants import (
    ActivityType,
    AttendanceStatus,
    NotificationType,
    TaskStatus,
    UserStatus,
    WeeklyCommitmentType,
    WeeklyCompletionSource,
    WeeklyReportStatus,
)
from app.models import (
    Attendance,
    Task,
    TaskAssignee,
    TaskDeadlineRevision,
    User,
    WeeklyReport,
    WeeklyReportCommitment,
    WeeklyReportCompletion,
    user_departments,
)
from app.repositories.base import ActivityRepository, user_to_brief_dict
from app.services.notification_service import NotificationService
from app.services.task_service import TaskService, due_date_locks_at, is_due_date_locked
from app.utils.mentions import resolve_mentioned_user_ids
from app.utils.week_periods import (
    RESOLVED_STATUSES,
    as_local_date,
    current_week_start,
    due_at_noon,
    editable_until_for,
    is_auto_sync_open,
    is_due_date_overdue,
    is_report_editable,
    monday_of,
    next_monday,
    previous_period_start,
    report_edit_block_reason,
    period_end_for_submit,
    planning_window,
    resolve_period,
    saturday_of,
    today_local,
    week_date_bounds,
    working_week_end,
    working_week_has_ended,
    writable_period_start,
    week_datetime_bounds,
)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _is_overdue(task: Task, now: datetime | None = None) -> bool:
    """Overdue only after the due calendar day has ended (local midnight next day)."""
    return is_due_date_overdue(task.due_date, status=task.status, now=now)


def _author(user: User | None) -> dict | None:
    if not user:
        return None
    brief = user_to_brief_dict(user) or {}
    brief["job_title"] = user.job_title
    return brief


def _task_hours(task: Task | None) -> float | None:
    if not task:
        return None
    if task.estimated_hours is not None:
        return task.estimated_hours
    return task.actual_hours


def _coerce_due(value: datetime | date) -> datetime:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return due_at_noon(value.date())
        return value
    return due_at_noon(value)


class WeeklyUpdateService:
    def __init__(self, db: Session):
        self.db = db
        self.tasks = TaskService(db)
        self.activity = ActivityRepository(db)

    def _period(self, period_start: date | None = None):
        try:
            return resolve_period(period_start)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    def _active_users(self, department_id: int | None = None) -> list[User]:
        query = (
            self.db.query(User)
            .options(joinedload(User.departments))
            .filter(User.status != UserStatus.INACTIVE.value)
            .order_by(User.first_name, User.last_name)
        )
        if department_id:
            query = query.join(user_departments, user_departments.c.user_id == User.id).filter(
                user_departments.c.department_id == department_id
            )
        return query.all()

    def _report_for(self, user_id: int, period_start: date) -> WeeklyReport | None:
        return (
            self.db.query(WeeklyReport)
            .options(
                joinedload(WeeklyReport.completions).joinedload(WeeklyReportCompletion.task),
                joinedload(WeeklyReport.commitments).joinedload(WeeklyReportCommitment.task),
                joinedload(WeeklyReport.user),
            )
            .filter(WeeklyReport.user_id == user_id, WeeklyReport.period_start == period_start)
            .first()
        )

    def leave_context(self, user_id: int, start: date, end: date) -> dict:
        if end < start:
            start, end = end, start
        rows = (
            self.db.query(Attendance)
            .filter(
                Attendance.user_id == user_id,
                Attendance.attendance_date >= start,
                Attendance.attendance_date <= end,
            )
            .all()
        )
        by_day = {r.attendance_date: r.status for r in rows}
        holidays: list[dict] = []
        leave_days: list[dict] = []
        working_days = 0.0
        cursor = start
        while cursor <= end:
            if is_listed_company_holiday(cursor):
                holidays.append({"date": cursor.isoformat(), "kind": "holiday", "label": "Public holiday"})
            elif is_weekend_off(cursor):
                holidays.append({"date": cursor.isoformat(), "kind": "weekend", "label": "Weekend off"})
            status = by_day.get(cursor)
            # Only attendance leave on working days counts; offs are listed under holidays instead.
            if (
                is_working_day(cursor)
                and status in (AttendanceStatus.LEAVE.value, AttendanceStatus.HALF_DAY.value)
            ):
                leave_days.append(
                    {
                        "date": cursor.isoformat(),
                        "status": status,
                        "label": "Half day" if status == AttendanceStatus.HALF_DAY.value else "Annual leave",
                    }
                )
            if is_working_day(cursor):
                if status == AttendanceStatus.LEAVE.value:
                    pass
                elif status == AttendanceStatus.HALF_DAY.value:
                    working_days += 0.5
                else:
                    working_days += 1
            cursor = cursor.fromordinal(cursor.toordinal() + 1)
        return {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "working_days": working_days,
            "holidays": holidays,
            "leave_days": leave_days,
        }

    def get_leave_context(self, user: User, period_start: date | None = None) -> dict:
        period = self._period(period_start)
        reporting_end = max(period.period_end, saturday_of(period.period_start))
        return {
            "period_start": period.period_start.isoformat(),
            "reporting": self.leave_context(user.id, period.period_start, reporting_end),
            "planning": self.leave_context(user.id, period.planning_start, period.planning_end),
        }

    def suggestions(self, user: User, period_start: date | None = None) -> dict:
        period = self._period(period_start)
        self.ensure_writable_report(user)
        self.sync_week_completions(user, period.period_start)
        report = self._report_for(user.id, period.period_start)
        items = []
        if report:
            items = [
                item
                for item in self._completion_views(report)
                if item.get("included") and item.get("task_id")
            ]
        else:
            for task in self._completed_tasks_for_user(user.id, period.period_start):
                # Delay is relative to the current (possibly revised) due date.
                baseline = as_local_date(task.due_date)
                completion_day = as_local_date(task.completed_at) or today_local()
                delayed = bool(baseline and completion_day > baseline)
                items.append(
                    {
                        "task_id": task.id,
                        "title": task.title,
                        "completion_date": completion_day,
                        "completed_at": task.completed_at,
                        "estimated_hours": _task_hours(task),
                        "source": WeeklyCompletionSource.SUGGESTED.value,
                        "included": True,
                        "due_date": task.due_date,
                        "original_due_date": task.original_due_date or task.due_date,
                        "is_carried_forward": delayed,
                        "is_delayed": delayed,
                    }
                )
        return {
            "period_start": period.period_start.isoformat(),
            "period_end": period.period_end.isoformat(),
            "adopted_at": user.weekly_updates_adopted_at,
            "items": items,
        }

    def record_completed_task(self, task: Task) -> None:
        if not task or task.status != TaskStatus.COMPLETED.value:
            return
        completed_day = as_local_date(task.completed_at) or today_local()
        period_start = monday_of(completed_day)
        if not is_auto_sync_open(period_start):
            return
        assignee_ids = [a.user_id for a in (task.assignees or [])]
        if not assignee_ids:
            return
        for user_id in assignee_ids:
            report = self._ensure_editable_report(user_id, period_start)
            if report is None:
                continue
            existing_ids = {c.task_id for c in report.completions if c.task_id}
            if task.id in existing_ids:
                continue
            report.completions.append(
                WeeklyReportCompletion(
                    task_id=task.id,
                    title=task.title,
                    completion_date=completed_day,
                    source=WeeklyCompletionSource.SUGGESTED.value,
                    included=True,
                )
            )
        self.db.commit()

    def remove_completed_task(self, task_id: int) -> None:
        rows = (
            self.db.query(WeeklyReportCompletion)
            .options(joinedload(WeeklyReportCompletion.report))
            .filter(
                WeeklyReportCompletion.task_id == task_id,
                WeeklyReportCompletion.source == WeeklyCompletionSource.SUGGESTED.value,
            )
            .all()
        )
        changed = False
        for row in rows:
            report = row.report
            if report is None or not is_report_editable(report.period_start, report.status):
                continue
            self.db.delete(row)
            changed = True
        # Keep empty DRAFT reports — weekly updates must remain available even with zero completions.
        if changed:
            self.db.commit()

    def sync_week_completions(self, user: User, period_start: date | None = None) -> None:
        period = self._period(period_start)
        if not is_auto_sync_open(period.period_start):
            return
        tasks = self._completed_tasks_for_user(user.id, period.period_start)
        report = self._report_for(user.id, period.period_start)
        if report is None:
            report = self._ensure_editable_report(user.id, period.period_start)
        elif not is_report_editable(report.period_start, report.status):
            return
        if report is None:
            return
        completed_ids = {task.id for task in tasks}
        existing_ids = {c.task_id for c in report.completions if c.task_id}
        for task in tasks:
            if task.id in existing_ids:
                continue
            report.completions.append(
                WeeklyReportCompletion(
                    task_id=task.id,
                    title=task.title,
                    completion_date=as_local_date(task.completed_at) or today_local(),
                    source=WeeklyCompletionSource.SUGGESTED.value,
                    included=True,
                )
            )
            existing_ids.add(task.id)
        for row in list(report.completions):
            if row.source != WeeklyCompletionSource.SUGGESTED.value:
                continue
            if row.task_id and row.task_id not in completed_ids:
                report.completions.remove(row)
        self.db.commit()

    def ensure_writable_report(self, user: User, now: datetime | None = None) -> WeeklyReport | None:
        """Idempotently create the current writable week's report for one user."""
        start = writable_period_start(now)
        report = self._ensure_editable_report(user.id, start)
        if report is not None:
            self.db.commit()
        return report

    def ensure_all_writable_reports(self, now: datetime | None = None) -> dict:
        """Provision writable-week drafts for every active user (Monday 2PM rollover / catch-up)."""
        start = writable_period_start(now)
        previous = previous_period_start(start)
        users = self._active_users()
        created = 0
        finalized = 0
        for user in users:
            prev_report = self._report_for(user.id, previous)
            if prev_report is not None and not is_report_editable(previous, prev_report.status, now):
                if self._finalize_locked_report(user, prev_report, now=now):
                    finalized += 1
            before = self._report_for(user.id, start)
            report = self._ensure_editable_report(user.id, start)
            if report is not None and before is None:
                created += 1
            if report is not None and is_auto_sync_open(start, now):
                # Sync completions without nested commit; outer commit below.
                tasks = self._completed_tasks_for_user(user.id, start)
                completed_ids = {task.id for task in tasks}
                existing_ids = {c.task_id for c in report.completions if c.task_id}
                for task in tasks:
                    if task.id in existing_ids:
                        continue
                    report.completions.append(
                        WeeklyReportCompletion(
                            task_id=task.id,
                            title=task.title,
                            completion_date=as_local_date(task.completed_at) or today_local(now),
                            source=WeeklyCompletionSource.SUGGESTED.value,
                            included=True,
                        )
                    )
                    existing_ids.add(task.id)
                for row in list(report.completions):
                    if row.source != WeeklyCompletionSource.SUGGESTED.value:
                        continue
                    if row.task_id and row.task_id not in completed_ids:
                        report.completions.remove(row)
        self.db.commit()
        return {
            "writable_period_start": start.isoformat(),
            "created": created,
            "finalized": finalized,
            "employee_count": len(users),
        }

    def _finalize_locked_report(
        self,
        user: User,
        report: WeeklyReport,
        *,
        now: datetime | None = None,
    ) -> bool:
        """Materialize live open tasks onto a locked report so history does not vanish."""
        if is_report_editable(report.period_start, report.status, now):
            return False
        # Only snapshot once: skip if commitments already cover live open tasks for that week.
        buckets = self.categorize_open_tasks(user, report.period_start, now=now)
        existing_ids = {c.task_id for c in report.commitments if c.task_id}
        added = False
        for item in buckets["current_week_tasks"] + buckets["next_week_tasks"]:
            task_id = item.get("task_id")
            if not task_id or task_id in existing_ids:
                continue
            task = self.db.query(Task).filter(Task.id == task_id).first()
            if not task or task.is_archived or task.status in RESOLVED_STATUSES:
                continue
            due = task.due_date or due_at_noon(today_local(now))
            report.commitments.append(
                WeeklyReportCommitment(
                    task_id=task.id,
                    title=task.title,
                    description=task.description,
                    estimated_hours=task.estimated_hours,
                    due_date=due,
                    commitment_type=(
                        WeeklyCommitmentType.CARRIED_FORWARD.value
                        if item.get("is_carried_forward")
                        else WeeklyCommitmentType.EXISTING.value
                    ),
                    original_due_date=task.original_due_date or due,
                )
            )
            existing_ids.add(task.id)
            added = True
        # Also backfill completions that completed during the locked week.
        for task in self._completed_tasks_for_user(user.id, report.period_start):
            if any(c.task_id == task.id for c in report.completions):
                continue
            report.completions.append(
                WeeklyReportCompletion(
                    task_id=task.id,
                    title=task.title,
                    completion_date=as_local_date(task.completed_at) or today_local(now),
                    source=WeeklyCompletionSource.SUGGESTED.value,
                    included=True,
                )
            )
            added = True
        return added

    def _completed_tasks_for_user(self, user_id: int, period_start: date) -> list[Task]:
        start_dt, end_dt = week_datetime_bounds(period_start)
        rows = (
            self.db.query(Task)
            .join(TaskAssignee, TaskAssignee.task_id == Task.id)
            .filter(
                TaskAssignee.user_id == user_id,
                Task.status == TaskStatus.COMPLETED.value,
                Task.is_archived.is_(False),
                Task.completed_at.isnot(None),
                Task.completed_at >= start_dt,
                Task.completed_at < end_dt,
            )
            .order_by(Task.completed_at.asc())
            .all()
        )
        seen: set[int] = set()
        unique: list[Task] = []
        for task in rows:
            if task.id in seen:
                continue
            seen.add(task.id)
            unique.append(task)
        return unique

    def _ensure_editable_report(self, user_id: int, period_start: date) -> WeeklyReport | None:
        report = self._report_for(user_id, period_start)
        if report:
            if not is_report_editable(report.period_start, report.status):
                return None
            plan_start, plan_end = planning_window(period_start)
            report.planning_start = plan_start
            report.planning_end = plan_end
            return report
        if not is_auto_sync_open(period_start):
            return None
        today = today_local()
        plan_start, plan_end = planning_window(period_start)
        report = WeeklyReport(
            user_id=user_id,
            period_start=period_start,
            period_end=period_end_for_submit(period_start, today),
            planning_start=plan_start,
            planning_end=plan_end,
            status=WeeklyReportStatus.DRAFT.value,
        )
        self.db.add(report)
        try:
            self.db.flush()
        except IntegrityError:
            self.db.rollback()
            report = self._report_for(user_id, period_start)
            if report is None or not is_report_editable(report.period_start, report.status):
                return None
        return report

    def categorize_open_tasks(
        self,
        user: User,
        period_start: date | None = None,
        now: datetime | None = None,
    ) -> dict:
        """Split open tasks into Current Week vs Next Week by due date.

        Incomplete work due before/in this week stays in Current Week (marked
        carried forward when the due date slipped). Carried-forward work only
        appears on a *future* week's update after the prior working week has
        ended (weekend check) — until then, upcoming weeks show only tasks
        actually due that week.
        """
        period = self._period(period_start)
        cur_start, cur_end = week_date_bounds(period.period_start)
        next_start, next_end = week_date_bounds(next_monday(period.period_start))
        week_ended = working_week_has_ended(period.period_start, now)
        # Incomplete prior-week work rolls into this period only once that prior
        # working week is fully over (typically Sat after Friday close).
        prior_week_ended = working_week_has_ended(previous_period_start(period.period_start), now)

        current_week: list[dict] = []
        next_week: list[dict] = []
        seen: set[int] = set()

        def _annotate(view: dict, *, carried: bool) -> dict:
            out = dict(view)
            out["is_carried_forward"] = carried
            if carried:
                out["commitment_type"] = WeeklyCommitmentType.CARRIED_FORWARD.value
            elif out.get("commitment_type") == WeeklyCommitmentType.CARRIED_FORWARD.value:
                out["commitment_type"] = WeeklyCommitmentType.EXISTING.value
            return out

        def _place(task: Task, view: dict) -> None:
            due = as_local_date(task.due_date)
            # No due date yet → treat as the upcoming calendar week until set.
            # Relative to *today*: park under Next Week when categorizing the
            # current week, or under Current Week when categorizing that upcoming week.
            if due is None:
                upcoming = next_monday(current_week_start(now))
                if upcoming == next_start:
                    next_week.append(_annotate(view, carried=False))
                elif upcoming == cur_start:
                    current_week.append(_annotate(view, carried=False))
                else:
                    next_week.append(_annotate(view, carried=False))
                return
            before_current = due < cur_start
            in_current = cur_start <= due <= cur_end
            in_next = next_start <= due <= next_end

            if week_ended:
                # Week is over: unfinished this-week work stays visible as CF on
                # Current Week until Monday 2PM lock / the next week's update.
                if before_current or in_current:
                    current_week.append(_annotate(view, carried=True))
                elif in_next:
                    next_week.append(_annotate(view, carried=False))
                return

            if before_current:
                # Still mid prior week → keep CF off the upcoming week's card.
                if prior_week_ended:
                    current_week.append(_annotate(view, carried=True))
            elif in_current:
                current_week.append(_annotate(view, carried=False))
            elif in_next:
                next_week.append(_annotate(view, carried=False))

        rows = (
            self.db.query(WeeklyReportCommitment)
            .join(WeeklyReport, WeeklyReportCommitment.weekly_report_id == WeeklyReport.id)
            .options(
                joinedload(WeeklyReportCommitment.task).joinedload(Task.deadline_revisions),
                joinedload(WeeklyReportCommitment.report),
            )
            .filter(
                WeeklyReport.user_id == user.id,
                WeeklyReport.period_start <= period.period_start,
                WeeklyReportCommitment.task_id.isnot(None),
            )
            .order_by(WeeklyReport.period_start.asc())
            .all()
        )
        for row in rows:
            task = row.task
            if not task or task.id in seen or task.is_archived or task.status in RESOLVED_STATUSES:
                continue
            seen.add(task.id)
            due = as_local_date(task.due_date)
            carried = bool(due and due < cur_start)
            _place(task, self._commitment_view(row, carried=carried))

        for task in self._open_assigned_tasks(user.id):
            if task.id in seen:
                continue
            seen.add(task.id)
            due = as_local_date(task.due_date)
            carried = bool(due and due < cur_start)
            _place(task, self._task_commitment_view(task, carried=carried))

        carried_in_current = [t for t in current_week if t.get("is_carried_forward")]
        return {
            "period_start": period.period_start.isoformat(),
            "period_end": period.period_end.isoformat(),
            "planning_start": period.planning_start.isoformat(),
            "planning_end": period.planning_end.isoformat(),
            "working_week_ended": week_ended,
            "current_week_tasks": current_week,
            "next_week_tasks": next_week,
            # Legacy aliases: items = carried forward; due_this_week = next-week plans.
            "items": carried_in_current,
            "due_this_week": [t for t in next_week if not t.get("is_carried_forward")],
        }

    def carry_forward(self, user: User, period_start: date | None = None) -> dict:
        """Backward-compatible wrapper around due-date categorization."""
        start = period_start if period_start is not None else writable_period_start()
        return self.categorize_open_tasks(user, start)

    def _open_assigned_tasks(self, user_id: int) -> list[Task]:
        return (
            self.db.query(Task)
            .join(TaskAssignee, TaskAssignee.task_id == Task.id)
            .options(joinedload(Task.deadline_revisions).joinedload(TaskDeadlineRevision.changed_by))
            .filter(
                TaskAssignee.user_id == user_id,
                Task.is_archived.is_(False),
                Task.status.notin_(tuple(RESOLVED_STATUSES)),
            )
            .order_by(Task.due_date.asc(), Task.id.asc())
            .all()
        )

    def _merge_live_task_sections(
        self,
        reports: list[dict],
        current_week_tasks: list[dict],
        next_week_tasks: list[dict],
        week_start: date,
    ) -> None:
        target = next((row for row in reports if row["period_start"] == week_start.isoformat()), None)
        if target is None:
            return
        if target.get("editable"):
            target["current_week_tasks"] = list(current_week_tasks)
            target["next_week_tasks"] = list(next_week_tasks)
            # Keep commitments as next-week plans for backward-compatible clients.
            target["commitments"] = list(next_week_tasks)
        else:
            target.setdefault("current_week_tasks", [])
            target.setdefault("next_week_tasks", target.get("commitments") or [])

    def overview(self, department_id: int | None = None, period_start: date | None = None) -> dict:
        period = self._period(period_start)
        # Ensure writable drafts exist so overview counts include empty weeks.
        if period.period_start == writable_period_start():
            self.ensure_all_writable_reports()
        users = self._active_users(department_id)
        user_ids = [u.id for u in users]
        reports = (
            self.db.query(WeeklyReport)
            .filter(WeeklyReport.period_start == period.period_start, WeeklyReport.user_id.in_(user_ids or [0]))
            .all()
            if user_ids
            else []
        )
        submitted_ids = {r.user_id for r in reports if r.status == WeeklyReportStatus.SUBMITTED.value}
        start_dt, end_dt = week_datetime_bounds(period.period_start)
        completed = 0
        if user_ids:
            completed = (
                self.db.query(Task.id)
                .join(TaskAssignee, TaskAssignee.task_id == Task.id)
                .filter(
                    TaskAssignee.user_id.in_(user_ids),
                    Task.status == TaskStatus.COMPLETED.value,
                    Task.is_archived.is_(False),
                    Task.completed_at.isnot(None),
                    Task.completed_at >= start_dt,
                    Task.completed_at < end_dt,
                )
                .distinct()
                .count()
            )

        upcoming = 0
        overdue = 0
        carried = 0
        if user_ids:
            commitments = (
                self.db.query(WeeklyReportCommitment)
                .join(WeeklyReport, WeeklyReportCommitment.weekly_report_id == WeeklyReport.id)
                .options(joinedload(WeeklyReportCommitment.task))
                .filter(WeeklyReport.user_id.in_(user_ids), WeeklyReportCommitment.task_id.isnot(None))
                .all()
            )
            upcoming_seen: set[int] = set()
            overdue_seen: set[int] = set()
            carried_seen: set[int] = set()
            for row in commitments:
                task = row.task
                if not task or task.is_archived:
                    continue
                if (
                    row.report.period_start == period.period_start
                    and task.status not in RESOLVED_STATUSES
                    and task.id not in upcoming_seen
                ):
                    upcoming_seen.add(task.id)
                    upcoming += 1
                if _is_overdue(task) and task.id not in overdue_seen:
                    overdue_seen.add(task.id)
                    overdue += 1
                if (
                    row.report.period_start < period.period_start
                    and task.status not in RESOLVED_STATUSES
                    and task.id not in carried_seen
                ):
                    carried_seen.add(task.id)
                    carried += 1

        return {
            "period_start": period.period_start.isoformat(),
            "period_end": period.period_end.isoformat(),
            "planning_start": period.planning_start.isoformat(),
            "planning_end": period.planning_end.isoformat(),
            "department_id": department_id,
            "submitted": len(submitted_ids),
            "pending": max(0, len(users) - len(submitted_ids)),
            "completed": completed,
            "upcoming": upcoming,
            "overdue": overdue,
            "carried_forward": carried,
            "employee_count": len(users),
        }

    def employees(self, department_id: int | None = None, period_start: date | None = None) -> dict:
        period = self._period(period_start)
        # Provisioning all drafts belongs to cron — never on this list endpoint.
        users = self._active_users(department_id)
        user_ids = [u.id for u in users]
        submitted_ids: set[int] = set()
        overdue_ids: set[int] = set()
        if user_ids:
            submitted_ids = {
                user_id
                for (user_id,) in (
                    self.db.query(WeeklyReport.user_id)
                    .filter(
                        WeeklyReport.period_start == period.period_start,
                        WeeklyReport.user_id.in_(user_ids),
                        WeeklyReport.status == WeeklyReportStatus.SUBMITTED.value,
                    )
                    .all()
                )
            }
            # Open assigned tasks past their due day — avoids loading all-history commitments.
            overdue_task_rows = (
                self.db.query(TaskAssignee.user_id, Task.due_date, Task.status)
                .join(Task, Task.id == TaskAssignee.task_id)
                .filter(
                    TaskAssignee.user_id.in_(user_ids),
                    Task.is_archived.is_(False),
                    Task.status.notin_(tuple(RESOLVED_STATUSES)),
                    Task.due_date.isnot(None),
                )
                .all()
            )
            for user_id, due_date, status in overdue_task_rows:
                if is_due_date_overdue(due_date, status=status):
                    overdue_ids.add(user_id)

        items = []
        for user in users:
            items.append(
                {
                    "id": user.id,
                    "first_name": user.first_name,
                    "last_name": user.last_name,
                    "profile_picture": user.profile_picture,
                    "job_title": user.job_title,
                    "departments": [{"id": d.id, "name": d.name} for d in (user.departments or [])],
                    "has_submitted": user.id in submitted_ids,
                    "has_overdue": user.id in overdue_ids,
                }
            )
        return {
            "period_start": period.period_start.isoformat(),
            "items": items,
        }

    def user_history(self, user_id: int, week_start: date | None = None) -> dict:
        user = self.db.query(User).options(joinedload(User.departments)).filter(User.id == user_id).first()
        if not user or user.status == UserStatus.INACTIVE.value:
            raise HTTPException(status_code=404, detail="User not found")
        period = self._period(week_start)
        writable = writable_period_start()
        # Always provision the writable week so employees with zero tasks still see an update.
        self.ensure_writable_report(user)
        # Upcoming (and other still-editable) focused weeks get an empty draft too,
        # so navigating ahead shows an open weekly update even with nothing filled in.
        if period.period_start != writable and is_auto_sync_open(period.period_start):
            focused = self._ensure_editable_report(user.id, period.period_start)
            if focused is not None:
                self.db.commit()
        # Finalize the previous week only when loading the writable week (lock rollover).
        if period.period_start == writable:
            prev = previous_period_start(writable)
            prev_report = self._report_for(user.id, prev)
            if prev_report is not None and not is_report_editable(prev, prev_report.status):
                if self._finalize_locked_report(user, prev_report):
                    self.db.commit()
        # Sync completions only for the focused week — avoid triple sync fan-out.
        if is_auto_sync_open(period.period_start):
            self.sync_week_completions(user, period.period_start)

        # UI shows one week card — only hydrate the focused week (not full history).
        reports = (
            self.db.query(WeeklyReport)
            .options(
                joinedload(WeeklyReport.completions).joinedload(WeeklyReportCompletion.task),
                joinedload(WeeklyReport.commitments).joinedload(WeeklyReportCommitment.task).joinedload(
                    Task.deadline_revisions
                ),
                joinedload(WeeklyReport.user),
            )
            .filter(
                WeeklyReport.user_id == user_id,
                WeeklyReport.period_start == period.period_start,
            )
            .all()
        )
        live = self.categorize_open_tasks(user, period.period_start)
        current_week_tasks = live.get("current_week_tasks") or []
        next_week_tasks = live.get("next_week_tasks") or []
        outstanding = live.get("items") or []
        due_this_week = live.get("due_this_week") or []
        report_views = [self._report_view(r) for r in reports]
        for view in report_views:
            if not view.get("editable"):
                continue
            self._merge_live_task_sections(
                report_views, current_week_tasks, next_week_tasks, period.period_start
            )
        return {
            "user": {
                **(_author(user) or {}),
                "departments": [{"id": d.id, "name": d.name} for d in (user.departments or [])],
                "weekly_updates_adopted_at": user.weekly_updates_adopted_at,
            },
            "current_period_start": period.period_start.isoformat(),
            "current_period_end": period.period_end.isoformat(),
            "planning_start": period.planning_start.isoformat(),
            "planning_end": period.planning_end.isoformat(),
            "writable_period_start": writable.isoformat(),
            "writable_period_end": working_week_end(writable).isoformat(),
            "working_week_ended": live.get("working_week_ended", False),
            "focus_week": period.period_start.isoformat() if week_start else None,
            "reports": report_views,
            "outstanding": outstanding,
            "due_this_week": due_this_week,
            "current_week_tasks": current_week_tasks,
            "next_week_tasks": next_week_tasks,
            # Legacy notes unused by the weekly updates UI — skip the heavy query.
            "legacy_daily_notes": [],
        }

    def upsert(self, user: User, payload: dict) -> dict:
        raw_start = payload.get("period_start")
        if raw_start is None:
            raise HTTPException(status_code=400, detail="period_start is required")
        start = raw_start if isinstance(raw_start, date) else date.fromisoformat(str(raw_start))
        if start != monday_of(start):
            raise HTTPException(status_code=400, detail="period_start must be a Monday")
        today = today_local()

        period_end = period_end_for_submit(start, today)
        plan_start, plan_end = planning_window(start)

        report = self._report_for(user.id, start)
        blocked = report_edit_block_reason(start)
        if blocked:
            raise HTTPException(status_code=403, detail=blocked)

        completions_in: list[dict] = payload.get("completions") or []
        commitments_in: list[dict] = payload.get("commitments") or []
        self._validate_payload(user, completions_in, commitments_in)

        previous_mention_text = "\n".join(
            [(report.leave_notes or "") if report else ""]
            + [row.title or "" for row in (report.completions if report else [])]
            + [row.title or "" for row in (report.commitments if report else [])]
            + [row.description or "" for row in (report.commitments if report else [])]
        )
        previous_mentioned = resolve_mentioned_user_ids(previous_mention_text, self.db)

        if report is None:
            report = WeeklyReport(
                user_id=user.id,
                period_start=start,
                period_end=period_end,
                planning_start=plan_start,
                planning_end=plan_end,
                status=WeeklyReportStatus.DRAFT.value,
            )
            self.db.add(report)
            try:
                self.db.flush()
            except IntegrityError:
                self.db.rollback()
                report = self._report_for(user.id, start)
                if report is None:
                    raise
                blocked_again = report_edit_block_reason(report.period_start)
                if blocked_again:
                    raise HTTPException(status_code=403, detail=blocked_again)

        report.period_end = period_end
        report.planning_start = plan_start
        report.planning_end = plan_end
        report.leave_notes = payload.get("leave_notes") or None
        self.db.flush()

        if user.weekly_updates_adopted_at is None:
            user.weekly_updates_adopted_at = _utc_now()

        self._replace_completions(user, report, completions_in)
        create_errors = self._upsert_commitments(user, report, commitments_in)

        report.status = WeeklyReportStatus.SUBMITTED.value
        if report.submitted_at is None:
            report.submitted_at = _utc_now()
        self.db.commit()
        self.db.refresh(report)

        mention_text = "\n".join(
            [payload.get("leave_notes") or ""]
            + [item.get("title") or "" for item in completions_in]
            + [item.get("title") or "" for item in commitments_in]
            + [item.get("description") or "" for item in commitments_in]
        )
        mentioned_ids = resolve_mentioned_user_ids(
            mention_text,
            self.db,
            payload.get("mentioned_user_ids") or [],
        )
        mentioned_ids.discard(user.id)
        newly_mentioned = mentioned_ids - previous_mentioned
        preview = mention_text.replace("\n", " ").strip()
        if len(preview) > 120:
            preview = preview[:117] + "..."
        for uid in newly_mentioned:
            NotificationService(self.db).notify(
                uid,
                NotificationType.MENTION.value,
                f"Mentioned in {user.full_name}'s weekly update",
                f'{user.full_name}: "{preview}"',
                "/weekly-updates",
            )

        view = self._report_view(self._report_for(user.id, start) or report)
        view["create_errors"] = create_errors
        return view

    def revise_deadline(
        self,
        task: Task,
        user: User,
        reason: str,
        new_due_date: datetime,
        weekly_report_id: int | None = None,
    ) -> dict:
        cleaned = (reason or "").strip()
        if not cleaned:
            raise HTTPException(status_code=400, detail="A reason for the delay is required")
        if weekly_report_id is not None:
            linked = self.db.query(WeeklyReport).filter(WeeklyReport.id == weekly_report_id).first()
            if linked is not None:
                blocked = report_edit_block_reason(linked.period_start)
                if blocked:
                    raise HTTPException(status_code=403, detail=blocked)
        new_due = _coerce_due(new_due_date)
        if as_local_date(new_due) is None:
            raise HTTPException(status_code=400, detail="A revised deadline is required")
        previous = task.due_date
        if task.original_due_date is None and previous is not None:
            task.original_due_date = previous
        revision = TaskDeadlineRevision(
            task_id=task.id,
            previous_due_date=previous,
            new_due_date=new_due,
            reason=cleaned,
            changed_by_id=user.id,
            weekly_report_id=weekly_report_id,
        )
        self.db.add(revision)
        task.due_date = new_due
        self.db.commit()
        self.db.refresh(task)
        self.activity.log(
            user.id,
            ActivityType.DUE_DATE_CHANGED.value,
            f"Revised deadline for {task.title}",
            task.id,
            metadata={
                "previous_due_date": previous.isoformat() if previous else None,
                "new_due_date": new_due.isoformat(),
                "reason": cleaned,
            },
        )
        return self._revision_view(revision, task)

    def list_revisions(self, task: Task) -> list[dict]:
        rows = (
            self.db.query(TaskDeadlineRevision)
            .options(joinedload(TaskDeadlineRevision.changed_by))
            .filter(TaskDeadlineRevision.task_id == task.id)
            .order_by(TaskDeadlineRevision.created_at.asc())
            .all()
        )
        return [self._revision_view(row, task) for row in rows]

    def format_weekly_for_telegram(self, user: User, target: User | None = None) -> dict:
        subject = target or user
        history = self.user_history(subject.id)
        latest = history["reports"][0] if history["reports"] else None
        return {"user": history["user"], "report": latest, "outstanding": history["outstanding"]}

    def _validate_payload(self, user: User, completions: list[dict], commitments: list[dict]) -> None:
        seen_completion_tasks: set[int] = set()
        for item in completions:
            if not item.get("included", True):
                continue
            title = (item.get("title") or "").strip()
            if not title:
                raise HTTPException(status_code=400, detail="Each completed item needs a title")
            task_id = item.get("task_id")
            if task_id:
                if task_id in seen_completion_tasks:
                    raise HTTPException(status_code=400, detail="The same task cannot appear twice in completed work")
                seen_completion_tasks.add(task_id)
            else:
                hours = item.get("estimated_hours")
                if hours is None or float(hours) <= 0:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Add time taken for '{title}', e.g. #3h",
                    )
                if not item.get("completion_date"):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Add the completed day for '{title}', e.g. /thursday",
                    )

        seen_commitment_tasks: set[int] = set()
        for item in commitments:
            title = (item.get("title") or "").strip()
            if not title:
                raise HTTPException(status_code=400, detail="Each planned task needs a title")
            hours = item.get("estimated_hours")
            if hours is None or float(hours) <= 0:
                raise HTTPException(status_code=400, detail="Each planned task needs an estimated effort greater than zero")
            if not item.get("due_date"):
                raise HTTPException(status_code=400, detail="Each planned task needs an exact due date")
            ctype = item.get("commitment_type") or WeeklyCommitmentType.NEW.value
            if ctype not in {t.value for t in WeeklyCommitmentType}:
                raise HTTPException(status_code=400, detail="Invalid commitment type")
            task_id = item.get("task_id")
            if ctype in (WeeklyCommitmentType.EXISTING.value, WeeklyCommitmentType.CARRIED_FORWARD.value) and not task_id:
                raise HTTPException(status_code=400, detail="Existing and carried-forward tasks must reference a tracker task")
            if task_id:
                if task_id in seen_commitment_tasks:
                    raise HTTPException(status_code=400, detail="The same task cannot appear twice in next week's plan")
                seen_commitment_tasks.add(task_id)

    def _replace_completions(self, user: User, report: WeeklyReport, items: list[dict]) -> None:
        previous = list(report.completions)
        by_title = {c.title.strip().lower(): c for c in previous if c.title}
        report.completions.clear()
        self.db.flush()
        seen: set[int] = set()
        for item in items:
            included = bool(item.get("included", True))
            task_id = item.get("task_id")
            if task_id:
                if task_id in seen:
                    continue
                seen.add(task_id)
            title = (item.get("title") or "").strip()
            if included and not title:
                continue
            source = item.get("source") or WeeklyCompletionSource.MANUAL.value
            if source not in {s.value for s in WeeklyCompletionSource}:
                source = WeeklyCompletionSource.MANUAL.value
            if not task_id and title:
                prev = by_title.get(title.lower())
                if prev and prev.task_id and prev.task_id not in seen:
                    task_id = prev.task_id
            completion_day = item.get("completion_date") or today_local()
            if isinstance(completion_day, datetime):
                completion_day = as_local_date(completion_day) or today_local()
            hours = item.get("estimated_hours")
            if included and not task_id:
                created = self._create_completed_from_update(user, title, completion_day, hours)
                task_id = created.id
            elif included and task_id and source == WeeklyCompletionSource.MANUAL.value:
                self._update_completed_from_update(task_id, completion_day, hours)
            if task_id:
                seen.add(task_id)
            report.completions.append(
                WeeklyReportCompletion(
                    task_id=task_id,
                    title=title or "Completed task",
                    completion_date=completion_day,
                    source=source,
                    included=included,
                )
            )
        self.db.flush()

    def _create_completed_from_update(
        self,
        user: User,
        title: str,
        completion_day: date,
        hours: float | None,
    ) -> Task:
        effort = float(hours or 0)
        if effort <= 0:
            raise HTTPException(status_code=400, detail=f"Add time taken for '{title}', e.g. #3h")
        completed_at = due_at_noon(completion_day)
        start_at = completed_at - timedelta(hours=effort)
        created = self.tasks.create_task(
            {
                "title": title,
                "priority": "medium",
                "status": TaskStatus.COMPLETED.value,
                "estimated_hours": effort,
                "start_date": start_at,
                "end_date": completed_at,
                "due_date": completed_at,
                "assignee_ids": [user.id],
            },
            user,
        )
        created.completed_at = completed_at
        created.actual_hours = effort
        for assignee in created.assignees:
            assignee.is_completed = True
            assignee.completed_at = completed_at
        self.db.flush()
        return created

    def _update_completed_from_update(
        self,
        task_id: int,
        completion_day: date,
        hours: float | None,
    ) -> None:
        task = self.db.query(Task).options(joinedload(Task.assignees)).filter(Task.id == task_id).first()
        if not task or task.is_archived:
            return
        completed_at = due_at_noon(completion_day)
        effort = float(hours) if hours is not None and float(hours) > 0 else task.estimated_hours
        task.status = TaskStatus.COMPLETED.value
        task.completed_at = completed_at
        task.end_date = completed_at
        task.due_date = task.due_date or completed_at
        task.original_due_date = task.original_due_date or task.due_date
        if effort:
            task.estimated_hours = effort
            task.start_date = completed_at - timedelta(hours=float(effort))
            task.actual_hours = float(effort)
        for assignee in task.assignees:
            assignee.is_completed = True
            assignee.completed_at = completed_at
        self.db.flush()

    def _upsert_commitments(self, user: User, report: WeeklyReport, items: list[dict]) -> list[dict]:
        existing = list(report.commitments)
        by_task = {c.task_id: c for c in existing if c.task_id}
        by_title = {(c.commitment_type, c.title.strip().lower()): c for c in existing}
        by_title_any = {c.title.strip().lower(): c for c in existing}
        kept: set[int] = set()
        errors: list[dict] = []

        for item in items:
            ctype = item.get("commitment_type") or WeeklyCommitmentType.NEW.value
            title = (item.get("title") or "").strip()
            due = _coerce_due(item["due_date"])
            task_id = item.get("task_id")
            row = None
            if task_id and task_id in by_task:
                row = by_task[task_id]
            elif (ctype, title.lower()) in by_title:
                row = by_title[(ctype, title.lower())]
            elif title.lower() in by_title_any:
                row = by_title_any[title.lower()]
            if row is None:
                row = WeeklyReportCommitment(
                    weekly_report_id=report.id,
                    title=title,
                    due_date=due,
                    commitment_type=ctype,
                )
                self.db.add(row)
                report.commitments.append(row)
                self.db.flush()

            row.title = title
            row.description = item.get("description") or None
            row.estimated_hours = float(item["estimated_hours"])
            previous_due = row.due_date
            row.due_date = due
            row.commitment_type = ctype
            if task_id:
                row.task_id = task_id
            kept.add(row.id)

            try:
                self._apply_commitment_task(user, report, row, item, due)
                row.create_error = None
            except HTTPException as exc:
                row.due_date = previous_due
                row.create_error = str(exc.detail)
                errors.append({"title": title, "task_id": row.task_id, "error": str(exc.detail)})
            except Exception as exc:  # noqa: BLE001 — surface create failures without aborting the report
                row.create_error = str(exc)
                errors.append({"title": title, "task_id": row.task_id, "error": str(exc)})
            self.db.flush()

        for row in list(report.commitments):
            if row.id not in kept:
                self.db.delete(row)
        self.db.flush()
        return errors

    def _apply_commitment_task(
        self,
        user: User,
        report: WeeklyReport,
        row: WeeklyReportCommitment,
        item: dict,
        due: datetime,
    ) -> None:
        ctype = row.commitment_type
        if ctype in (WeeklyCommitmentType.EXISTING.value, WeeklyCommitmentType.CARRIED_FORWARD.value):
            task = self.db.query(Task).options(joinedload(Task.assignees)).filter(Task.id == row.task_id).first()
            if not task or task.is_archived:
                raise HTTPException(status_code=400, detail=f"Task not found for '{row.title}'")
            if user.id not in {a.user_id for a in task.assignees}:
                raise HTTPException(status_code=400, detail=f"You are not assigned to '{task.title}'")
            if row.original_due_date is None:
                row.original_due_date = task.original_due_date or task.due_date or due
            if task.original_due_date is None:
                task.original_due_date = row.original_due_date
            if item.get("estimated_hours"):
                task.estimated_hours = float(item["estimated_hours"])
            self._set_or_revise_due(task, user, due, item.get("revision_reason"), report.id)
            if not is_due_date_locked(task):
                row.original_due_date = task.original_due_date or due
            return

        if row.task_id:
            task = self.db.query(Task).filter(Task.id == row.task_id).first()
            if task:
                if task.original_due_date is None:
                    task.original_due_date = row.original_due_date or due
                if row.original_due_date is None:
                    row.original_due_date = task.original_due_date or due
                self._set_or_revise_due(task, user, due, item.get("revision_reason"), report.id)
                if not is_due_date_locked(task):
                    row.original_due_date = task.original_due_date or due
                if item.get("estimated_hours"):
                    task.estimated_hours = float(item["estimated_hours"])
                return

        created = self.tasks.create_task(
            {
                "title": row.title,
                "description": row.description,
                "priority": "medium",
                "status": TaskStatus.TODO.value,
                "estimated_hours": float(item["estimated_hours"]),
                "due_date": due,
                "assignee_ids": [user.id],
            },
            user,
        )
        row.task_id = created.id
        row.original_due_date = due
        created.original_due_date = created.original_due_date or due
        created.due_date = due
        self.db.flush()

    def _set_or_revise_due(
        self,
        task: Task,
        user: User,
        due: datetime,
        reason: str | None,
        weekly_report_id: int | None,
    ) -> None:
        if task.original_due_date is None and (task.due_date or due):
            task.original_due_date = task.due_date or due
        if task.due_date is None:
            task.due_date = due
            return
        if as_local_date(task.due_date) == as_local_date(due):
            return
        if not is_due_date_locked(task):
            task.due_date = due
            task.original_due_date = due
            return
        cleaned = (reason or "").strip()
        if not cleaned:
            raise HTTPException(
                status_code=400,
                detail=f"'{task.title}' needs a reason for changing the due date",
            )
        self._record_revision(task, user, cleaned, due, weekly_report_id)

    def _record_revision(
        self,
        task: Task,
        user: User,
        reason: str,
        new_due: datetime,
        weekly_report_id: int | None,
    ) -> None:
        previous = task.due_date
        if task.original_due_date is None and previous is not None:
            task.original_due_date = previous
        self.db.add(
            TaskDeadlineRevision(
                task_id=task.id,
                previous_due_date=previous,
                new_due_date=new_due,
                reason=reason,
                changed_by_id=user.id,
                weekly_report_id=weekly_report_id,
            )
        )
        task.due_date = new_due
        self.activity.log(
            user.id,
            ActivityType.DUE_DATE_CHANGED.value,
            f"Revised deadline for {task.title}",
            task.id,
            metadata={
                "previous_due_date": previous.isoformat() if previous else None,
                "new_due_date": new_due.isoformat(),
                "reason": reason,
            },
        )

    def _split_commitment_views(
        self,
        report: WeeklyReport,
        commitment_views: list[dict],
        *,
        editable: bool,
    ) -> tuple[list[dict], list[dict]]:
        """Split stored/live commitments into Current Week vs Next Week by due date."""
        cur_start, cur_end = week_date_bounds(report.period_start)
        next_start, next_end = week_date_bounds(next_monday(report.period_start))
        week_ended = working_week_has_ended(report.period_start) if editable else False
        prior_week_ended = (
            working_week_has_ended(previous_period_start(report.period_start)) if editable else True
        )
        current_week: list[dict] = []
        next_week: list[dict] = []
        upcoming = next_monday(current_week_start())
        for view in commitment_views:
            due = as_local_date(view.get("due_date"))
            if due is None:
                # Undated commitments stay on the upcoming calendar week.
                if upcoming == cur_start:
                    current_week.append(view)
                else:
                    next_week.append(view)
                continue
            before_current = due < cur_start
            in_current = cur_start <= due <= cur_end
            in_next = next_start <= due <= next_end
            if week_ended:
                # Match live categorize: unfinished week work stays on Current Week.
                if before_current or in_current:
                    current_week.append(view)
                elif in_next:
                    next_week.append(view)
                continue
            if before_current:
                if prior_week_ended:
                    current_week.append(view)
            elif in_current:
                current_week.append(view)
            elif in_next:
                next_week.append(view)
            else:
                next_week.append(view)
        return current_week, next_week

    def _report_view(self, report: WeeklyReport) -> dict:
        current = current_week_start()
        period_end = working_week_end(report.period_start)
        editable = is_report_editable(report.period_start, report.status)
        # Editable reports always expose the live next-week planning window.
        if editable:
            plan_start, plan_end = planning_window(report.period_start)
        else:
            plan_start = monday_of(report.planning_start)
            plan_end = working_week_end(plan_start)
        commitment_views = [self._commitment_view(c) for c in report.commitments]
        current_week_tasks, next_week_tasks = self._split_commitment_views(
            report, commitment_views, editable=editable
        )
        return {
            "id": report.id,
            "user_id": report.user_id,
            "period_start": report.period_start.isoformat(),
            "period_end": period_end.isoformat(),
            "planning_start": plan_start.isoformat(),
            "planning_end": plan_end.isoformat(),
            "status": report.status,
            "submitted_at": report.submitted_at,
            "leave_notes": report.leave_notes,
            "editable": editable,
            "editable_until": editable_until_for(report.period_start),
            "is_locked": not editable,
            "is_current": report.period_start == current,
            "working_week_ended": working_week_has_ended(report.period_start) if editable else False,
            "author": _author(report.user),
            "completions": self._completion_views(report),
            "current_week_tasks": current_week_tasks,
            "next_week_tasks": next_week_tasks,
            "commitments": next_week_tasks if editable else commitment_views,
            "leave": self.leave_context(
                report.user_id,
                report.period_start,
                max(period_end, saturday_of(report.period_start)),
            ),
            "planning_leave": self.leave_context(report.user_id, plan_start, plan_end),
            "created_at": report.created_at,
            "updated_at": report.updated_at,
        }

    def _carried_forward_completion_ids(
        self,
        user_id: int,
        period_start: date,
        completions: list[WeeklyReportCompletion],
    ) -> set[int]:
        """Completions that were carried-forward into this week (yellow CF), then done.

        Matches the same yellow CF set as weekly plans:
        - saved commitment_type=carried_forward on this or an earlier week, or
        - on a previous week's plan and due before this week (live CF before submit).
        """
        task_ids = {c.task_id for c in completions if c.task_id}
        if not task_ids:
            return set()
        explicit = {
            task_id
            for (task_id,) in (
                self.db.query(WeeklyReportCommitment.task_id)
                .join(WeeklyReport, WeeklyReportCommitment.weekly_report_id == WeeklyReport.id)
                .filter(
                    WeeklyReport.user_id == user_id,
                    WeeklyReport.period_start <= period_start,
                    WeeklyReportCommitment.task_id.in_(task_ids),
                    WeeklyReportCommitment.commitment_type == WeeklyCommitmentType.CARRIED_FORWARD.value,
                )
                .distinct()
                .all()
            )
            if task_id is not None
        }
        prior = {
            task_id
            for (task_id,) in (
                self.db.query(WeeklyReportCommitment.task_id)
                .join(WeeklyReport, WeeklyReportCommitment.weekly_report_id == WeeklyReport.id)
                .filter(
                    WeeklyReport.user_id == user_id,
                    WeeklyReport.period_start < period_start,
                    WeeklyReportCommitment.task_id.in_(task_ids),
                )
                .distinct()
                .all()
            )
            if task_id is not None
        }
        carried = set(explicit)
        plan_end = period_start + timedelta(days=6)
        for row in completions:
            task_id = row.task_id
            if not task_id or task_id in carried or task_id not in prior:
                continue
            task = row.task
            due = as_local_date((task.original_due_date or task.due_date) if task else None)
            # Same bucket as carry_forward(): slipped / not due-this-week → yellow CF
            if due is None or due < period_start or not (period_start <= due <= plan_end):
                carried.add(task_id)
        return carried

    def _completion_views(self, report: WeeklyReport) -> list[dict]:
        included = [c for c in report.completions if c.included]
        carried_ids = self._carried_forward_completion_ids(report.user_id, report.period_start, included)
        return [self._completion_view(c, c.task_id in carried_ids if c.task_id else False) for c in included]

    def _completion_view(self, row: WeeklyReportCompletion, carried: bool = False) -> dict:
        task = row.task
        completion_day = row.completion_date or as_local_date(task.completed_at if task else None)
        # Delay is relative to the current (possibly revised) due date — meeting a
        # revised deadline should not stay yellow just because the original slipped.
        effective_due = as_local_date(task.due_date) if task is not None else None
        delayed = bool(
            completion_day is not None
            and effective_due is not None
            and completion_day > effective_due
        )
        return {
            "id": row.id,
            "task_id": row.task_id,
            # Prefer live task title so renames show up in weekly updates.
            "title": task.title if task else row.title,
            "completion_date": row.completion_date.isoformat() if row.completion_date else None,
            "source": row.source,
            "included": row.included,
            "task_status": task.status if task else None,
            "completed_at": task.completed_at if task else None,
            "estimated_hours": _task_hours(task),
            "due_date": task.due_date if task else None,
            "original_due_date": (task.original_due_date or task.due_date) if task else None,
            # Yellow only when the effective (revised) deadline was missed — not merely
            # because the task was carried forward earlier and later revised on time.
            "is_carried_forward": carried and delayed,
            "is_delayed": delayed,
        }

    def _task_commitment_view(self, task: Task, carried: bool = False) -> dict:
        revisions = [
            {
                "id": rev.id,
                "previous_due_date": rev.previous_due_date,
                "new_due_date": rev.new_due_date,
                "reason": rev.reason,
                "changed_by": _author(rev.changed_by) if getattr(rev, "changed_by", None) else None,
                "created_at": rev.created_at,
            }
            for rev in (task.deadline_revisions or [])
        ]
        overdue = _is_overdue(task)
        return {
            "id": None,
            "task_id": task.id,
            "title": task.title,
            "description": task.description,
            "estimated_hours": task.estimated_hours,
            "due_date": task.due_date,
            "original_due_date": task.original_due_date or task.due_date,
            "commitment_type": WeeklyCommitmentType.CARRIED_FORWARD.value
            if carried
            else WeeklyCommitmentType.EXISTING.value,
            "create_error": None,
            "task_status": task.status,
            "is_overdue": overdue,
            "is_carried_forward": carried or overdue,
            "is_resolved": task.status in RESOLVED_STATUSES,
            "period_start": None,
            "deadline_revisions": revisions,
            "due_date_locked": is_due_date_locked(task),
            "due_date_locks_at": due_date_locks_at(task.created_at),
            "created_at": task.created_at,
        }

    def _commitment_view(self, row: WeeklyReportCommitment, carried: bool = False) -> dict:
        task = row.task
        revisions = []
        if task is not None:
            revisions = [
                {
                    "id": rev.id,
                    "previous_due_date": rev.previous_due_date,
                    "new_due_date": rev.new_due_date,
                    "reason": rev.reason,
                    "changed_by": _author(rev.changed_by) if getattr(rev, "changed_by", None) else None,
                    "created_at": rev.created_at,
                }
                for rev in (task.deadline_revisions or [])
            ]
        stored_cf = carried or row.commitment_type == WeeklyCommitmentType.CARRIED_FORWARD.value
        report = row.report
        # Locked weeks keep the yellow CF flag from submit time; live status must not rewrite history.
        frozen = bool(
            report is not None and not is_report_editable(report.period_start, report.status)
        )
        overdue = False if frozen else bool(task and _is_overdue(task))
        is_carried_forward = stored_cf if frozen else (stored_cf or overdue)
        return {
            "id": row.id,
            "task_id": row.task_id,
            # Prefer live task title so renames show up in weekly updates (including locked weeks).
            "title": task.title if task else row.title,
            "description": row.description,
            "estimated_hours": row.estimated_hours if row.estimated_hours is not None else (task.estimated_hours if task else None),
            "due_date": row.due_date if frozen else (task.due_date if task and task.due_date else row.due_date),
            "original_due_date": (
                (row.original_due_date or row.due_date)
                if frozen
                else (
                    (task.original_due_date if task and task.original_due_date else row.original_due_date)
                    or row.due_date
                )
            ),
            "commitment_type": WeeklyCommitmentType.CARRIED_FORWARD.value
            if carried
            else row.commitment_type,
            "create_error": row.create_error,
            "task_status": task.status if task else None,
            "is_overdue": overdue,
            "is_carried_forward": is_carried_forward,
            "is_resolved": bool(task and task.status in RESOLVED_STATUSES),
            "period_start": row.report.period_start.isoformat() if row.report else None,
            "deadline_revisions": revisions,
            "due_date_locked": is_due_date_locked(task) if task else False,
            "due_date_locks_at": due_date_locks_at(task.created_at) if task else due_date_locks_at(row.created_at),
            "created_at": (task.created_at if task and task.created_at else row.created_at),
        }

    def _revision_view(self, row: TaskDeadlineRevision, task: Task) -> dict:
        return {
            "id": row.id,
            "task_id": row.task_id,
            "previous_due_date": row.previous_due_date,
            "new_due_date": row.new_due_date,
            "reason": row.reason,
            "changed_by": _author(row.changed_by) if row.changed_by else None,
            "weekly_report_id": row.weekly_report_id,
            "created_at": row.created_at,
            "original_due_date": task.original_due_date,
            "current_due_date": task.due_date,
        }
