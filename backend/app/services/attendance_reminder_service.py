"""Working-day 1pm attendance reminders for unmarked employees."""

from __future__ import annotations

import logging
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import AttendanceStatus, UserRole, UserStatus
from app.core.company_holidays import is_working_day
from app.core.security import create_attendance_email_mark_token
from app.models import Attendance, User
from app.services.attendance_service import today_local
from app.utils.email import send_attendance_reminder_email

logger = logging.getLogger(__name__)

# First names excluded from attendance reminder emails (case-insensitive).
ATTENDANCE_REMINDER_EXCLUDED_FIRST_NAMES = frozenset({"divyanshu", "aman"})

STATUS_BUTTONS: tuple[tuple[str, str], ...] = (
    (AttendanceStatus.WFO.value, "Work From Office"),
    (AttendanceStatus.WFH.value, "Work From Home"),
    (AttendanceStatus.HALF_DAY.value, "Half Day"),
    (AttendanceStatus.LEAVE.value, "On Leave"),
    (AttendanceStatus.CAMP.value, "Camp / Meeting"),
)


def _is_excluded_employee(user: User) -> bool:
    first = (user.first_name or "").strip().lower()
    return first in ATTENDANCE_REMINDER_EXCLUDED_FIRST_NAMES


class AttendanceReminderService:
    def __init__(self, db: Session):
        self.db = db

    def recipients_unmarked_today(self) -> list[User]:
        """Active employees who have not marked today's attendance (excl. named people)."""
        today = today_local()
        marked_ids = {
            uid
            for (uid,) in (
                self.db.query(Attendance.user_id)
                .filter(Attendance.attendance_date == today)
                .all()
            )
        }
        employees = (
            self.db.query(User)
            .filter(
                User.role == UserRole.EMPLOYEE.value,
                User.status != UserStatus.INACTIVE.value,
            )
            .order_by(User.first_name.asc(), User.last_name.asc())
            .all()
        )
        return [
            u
            for u in employees
            if u.id not in marked_ids and not _is_excluded_employee(u) and (u.email or "").strip()
        ]

    def _mark_links(self, user: User) -> list[dict[str, str]]:
        today = today_local()
        api_base = settings.FRONTEND_URL.rstrip("/")
        # Mark endpoint lives on the same host as the app (/api rewrite on Vercel).
        links: list[dict[str, str]] = []
        for status, label in STATUS_BUTTONS:
            token = create_attendance_email_mark_token(user.id, today, status)
            links.append(
                {
                    "label": label,
                    "url": f"{api_base}/api/attendance/email-mark?token={quote(token, safe='')}",
                }
            )
        return links

    def run(self) -> dict:
        today = today_local()
        if not is_working_day(today):
            return {
                "skipped": True,
                "reason": "non_working_day",
                "date": today.isoformat(),
                "sent": 0,
                "failed": 0,
                "recipients": 0,
            }

        recipients = self.recipients_unmarked_today()
        if not settings.EMAIL_ENABLED or not settings.SMTP_USER:
            logger.info(
                "Attendance reminder skipped: email disabled (would notify %s employee(s))",
                len(recipients),
            )
            return {
                "skipped": True,
                "reason": "email_disabled",
                "date": today.isoformat(),
                "sent": 0,
                "failed": 0,
                "recipients": len(recipients),
            }

        open_url = f"{settings.FRONTEND_URL.rstrip('/')}/attendance"
        sent = failed = 0
        for user in recipients:
            ok = send_attendance_reminder_email(
                to=user.email,
                first_name=user.first_name or "there",
                open_url=open_url,
                mark_links=self._mark_links(user),
                attendance_date=today,
            )
            if ok:
                sent += 1
            else:
                failed += 1
                logger.info(
                    "Attendance reminder not delivered to user_id=%s email=%s",
                    user.id,
                    user.email,
                )

        return {
            "skipped": False,
            "date": today.isoformat(),
            "sent": sent,
            "failed": failed,
            "recipients": len(recipients),
        }
