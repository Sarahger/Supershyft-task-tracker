"""Task analytics for the Reports overview graphs. Does not score KRA/KPI."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session, joinedload

from app.core.company_holidays import is_working_day
from app.core.constants import AttendanceStatus
from app.core.datetime_utils import as_utc, utcnow
from app.models import Attendance, Department, EmployeeEvaluation, Task, TaskAssignee, User
from app.utils.week_periods import as_local_date, is_due_date_overdue, monday_of

CANCELLED = "cancelled"
COMPLETED = "completed"
DEFAULT_ANNUAL_LEAVE_DAYS = 12
WORKLOAD_BUCKETS = (
    "pending",
    "in_progress",
    "overdue",
    "blocked",
    "due_this_week",
    "completed",
    "in_review",
    "cancelled",
)


def _month_end(day: date) -> date:
    if day.month == 12:
        return date(day.year, 12, 31)
    return date(day.year, day.month + 1, 1) - timedelta(days=1)


def _buckets(start: date, end: date) -> list[tuple[date, date]]:
    span = (end - start).days
    buckets: list[tuple[date, date]] = []
    if span <= 10:
        cursor = start
        while cursor <= end:
            buckets.append((cursor, cursor))
            cursor += timedelta(days=1)
        return buckets
    if span <= 45:
        cursor = start
        while cursor <= end:
            week_end = min(monday_of(cursor) + timedelta(days=6), end)
            buckets.append((cursor, week_end))
            cursor = week_end + timedelta(days=1)
        return buckets
    cursor = start
    while cursor <= end:
        month_end = min(_month_end(cursor), end)
        buckets.append((cursor, month_end))
        cursor = month_end + timedelta(days=1)
    return buckets


def _in_bucket(day: date | None, start: date, end: date) -> bool:
    return bool(day and start <= day <= end)


def _department_filter(query, department_id: int | None):
    if department_id is None:
        return query
    return query.filter(Task.departments.any(Department.id == department_id))


def _load_tasks(db: Session, department_id: int | None) -> list[Task]:
    query = db.query(Task).filter(Task.is_archived.is_(False))
    rows = _department_filter(query, department_id).all()
    return list({row.id: row for row in rows}.values())


def _rate(numerator: int, denominator: int) -> float | None:
    if denominator <= 0:
        return None
    return round((numerator / denominator) * 100, 1)


def _completion_trend(tasks: list[Task], start: date, end: date) -> list[dict]:
    points = []
    for bucket_start, bucket_end in _buckets(start, end):
        due = 0
        completed = 0
        for task in tasks:
            if task.status == CANCELLED:
                continue
            due_day = as_local_date(task.due_date)
            if not _in_bucket(due_day, bucket_start, bucket_end):
                continue
            due += 1
            completed_day = as_local_date(task.completed_at) if task.status == COMPLETED else None
            if completed_day and completed_day <= bucket_end:
                completed += 1
        points.append(
            {
                "start": bucket_start.isoformat(),
                "end": bucket_end.isoformat(),
                "due": due,
                "completed": completed,
                "rate": _rate(completed, due),
            }
        )
    return points


def _status_counts(tasks: list[Task]) -> list[dict]:
    counts: dict[str, int] = {}
    for task in tasks:
        counts[task.status] = counts.get(task.status, 0) + 1
    return [
        {"status": status, "count": count}
        for status, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))
        if count > 0
    ]


def _top_performers(db: Session, start: date, end: date, department_id: int | None) -> list[dict]:
    """Rank by submitted scorecards whose period overlaps the selected range.

    Weekly, bi/tri-week, and monthly evaluations are all eligible when they
    cover any day of the selected week/range.
    """
    rows = (
        db.query(EmployeeEvaluation)
        .options(joinedload(EmployeeEvaluation.employee).joinedload(User.departments))
        .filter(EmployeeEvaluation.status == "submitted")
        .all()
    )
    by_user: dict[int, list[EmployeeEvaluation]] = {}
    for row in rows:
        period_end = row.period_end or _month_end(row.period_start)
        # Keep evals that overlap the selected week/range (not merely the calendar month).
        if row.period_start > end or period_end < start:
            continue
        employee = row.employee
        if employee is None or employee.status != "active":
            continue
        if department_id is not None and not any(d.id == department_id for d in (employee.departments or [])):
            continue
        if row.overall_score is None:
            continue
        by_user.setdefault(row.user_id, []).append(row)

    ranked = []
    for user_id, evals in by_user.items():
        avg = round(sum(r.overall_score for r in evals) / len(evals), 2)
        # Prefer the latest overlapping period for deep-link into the Evaluations tab.
        anchor = max(evals, key=lambda r: (r.period_start, r.id))
        employee = anchor.employee
        anchor_end = anchor.period_end or _month_end(anchor.period_start)
        ranked.append(
            {
                "user_id": user_id,
                "evaluation_id": anchor.id,
                "name": employee.full_name if employee else "Unknown",
                "score": avg,
                "period_start": anchor.period_start.isoformat(),
                "period_end": anchor_end.isoformat(),
                "evaluation_count": len(evals),
            }
        )
    ranked.sort(key=lambda item: (-(item["score"] or 0), item["name"]))
    return ranked


def _leave_days_taken(status: str) -> float:
    if status == AttendanceStatus.LEAVE.value:
        return 1.0
    if status == AttendanceStatus.HALF_DAY.value:
        return 0.5
    return 0.0


def _leave_balances(db: Session, department_id: int | None = None) -> list[dict]:
    """Per-person annual leave: assigned, taken through current week, remaining."""
    today = date.today()
    year_start = date(today.year, 1, 1)
    week_end = monday_of(today) + timedelta(days=6)

    users_query = (
        db.query(User)
        .options(joinedload(User.departments))
        .filter(User.status.in_(["active", "on_leave"]))
    )
    users = users_query.all()
    if department_id is not None:
        users = [u for u in users if any(d.id == department_id for d in (u.departments or []))]

    if not users:
        return []

    user_ids = [u.id for u in users]
    rows = (
        db.query(Attendance)
        .filter(
            Attendance.user_id.in_(user_ids),
            Attendance.attendance_date >= year_start,
            Attendance.attendance_date <= week_end,
            Attendance.status.in_([AttendanceStatus.LEAVE.value, AttendanceStatus.HALF_DAY.value]),
        )
        .all()
    )
    taken_by_user: dict[int, float] = {uid: 0.0 for uid in user_ids}
    for row in rows:
        day = row.attendance_date
        # Attendance is the source of truth, but leave marked on designated offs
        # (Sundays, 2nd/4th Saturdays, public holidays) never consumes balance.
        if not is_working_day(day):
            continue
        taken_by_user[row.user_id] = taken_by_user.get(row.user_id, 0.0) + _leave_days_taken(row.status)

    balances = []
    for user in users:
        assigned = int(getattr(user, "annual_leave_days", None) or DEFAULT_ANNUAL_LEAVE_DAYS)
        taken = round(taken_by_user.get(user.id, 0.0), 1)
        pending = round(max(0.0, assigned - taken), 1)
        balances.append(
            {
                "user_id": user.id,
                "name": user.full_name,
                "departments": [d.name for d in (user.departments or [])],
                "assigned": assigned,
                "taken": taken,
                "pending": pending,
                "year": today.year,
                "through": week_end.isoformat(),
            }
        )
    balances.sort(key=lambda item: (-item["taken"], item["name"]))
    return balances


def leave_taken_days(db: Session, user_id: int) -> dict:
    """Working-day leave/half-day attendance markers for one user, YTD through current week."""
    user = (
        db.query(User)
        .options(joinedload(User.departments))
        .filter(User.id == user_id)
        .first()
    )
    if user is None:
        raise ValueError("Employee not found")

    today = date.today()
    year_start = date(today.year, 1, 1)
    week_end = monday_of(today) + timedelta(days=6)
    rows = (
        db.query(Attendance)
        .filter(
            Attendance.user_id == user_id,
            Attendance.attendance_date >= year_start,
            Attendance.attendance_date <= week_end,
            Attendance.status.in_([AttendanceStatus.LEAVE.value, AttendanceStatus.HALF_DAY.value]),
        )
        .order_by(Attendance.attendance_date.asc())
        .all()
    )
    days: list[dict] = []
    taken = 0.0
    for row in rows:
        day = row.attendance_date
        if not is_working_day(day):
            continue
        taken += _leave_days_taken(row.status)
        days.append(
            {
                "date": day.isoformat(),
                "status": row.status,
                "label": "Half day" if row.status == AttendanceStatus.HALF_DAY.value else "Leave",
            }
        )
    return {
        "user_id": user.id,
        "name": user.full_name,
        "year": today.year,
        "through": week_end.isoformat(),
        "taken": round(taken, 1),
        "days": days,
    }


def _task_matches_bucket(task: Task, bucket: str, now: datetime, week_end: datetime) -> bool:
    is_pending = task.status not in {COMPLETED, CANCELLED}
    if bucket == "pending":
        return is_pending
    if bucket == "in_progress":
        return task.status == "in_progress"
    if bucket == "overdue":
        return bool(is_pending and is_due_date_overdue(task.due_date, status=task.status))
    if bucket == "blocked":
        return task.status == "blocked"
    if bucket == "due_this_week":
        return bool(
            task.due_date
            and is_pending
            and now <= as_utc(task.due_date) <= week_end
        )
    if bucket == "completed":
        return task.status == COMPLETED
    if bucket == "in_review":
        return task.status == "in_review"
    if bucket == "cancelled":
        return task.status == CANCELLED
    return False


def workload_tasks(
    db: Session,
    user_id: int,
    bucket: str,
    department_id: int | None = None,
) -> dict:
    if bucket not in WORKLOAD_BUCKETS:
        raise ValueError(f"Unknown workload bucket: {bucket}")

    user = db.query(User).options(joinedload(User.departments)).filter(User.id == user_id).first()
    if user is None:
        return {"user_id": user_id, "name": "Unknown", "bucket": bucket, "tasks": []}

    query = (
        db.query(Task)
        .join(TaskAssignee)
        .options(joinedload(Task.assignees))
        .filter(Task.is_archived.is_(False), TaskAssignee.user_id == user_id)
    )
    if department_id is not None:
        query = query.filter(Task.departments.any(Department.id == department_id))
    tasks = query.all()

    now = utcnow()
    week_end = now + timedelta(days=7)
    matched = [task for task in tasks if _task_matches_bucket(task, bucket, now, week_end)]
    matched.sort(
        key=lambda task: (
            as_utc(task.due_date) if task.due_date else datetime.max.replace(tzinfo=now.tzinfo),
            task.title or "",
        )
    )
    return {
        "user_id": user.id,
        "name": user.full_name,
        "bucket": bucket,
        "tasks": [
            {
                "id": task.id,
                "title": task.title,
                "status": task.status,
                "due_date": task.due_date.isoformat() if task.due_date else None,
            }
            for task in matched
        ],
    }


def build_analytics(
    db: Session,
    start: date,
    end: date,
    department_id: int | None = None,
) -> dict:
    if end < start:
        start, end = end, start
    tasks = _load_tasks(db, department_id)
    return {
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "completion_trend": _completion_trend(tasks, start, end),
        "by_status": _status_counts(tasks),
        # Annual leave is always YTD org-wide — not scoped by report range or department.
        "leave_balances": _leave_balances(db),
        "top_performers": _top_performers(db, start, end, department_id),
    }
