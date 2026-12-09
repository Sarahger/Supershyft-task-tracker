import hmac
import os

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.schemas.common import APIResponse
from app.services.task_cleanup import (
    CANCELLED_RETENTION_DAYS,
    COMPLETED_RETENTION_DAYS,
    DELETED_RETENTION_DAYS,
    run_task_retention_cleanup,
)

router = APIRouter(prefix="/cron", tags=["cron"])


def _verify_cron(authorization: str | None) -> None:
    secret = (settings.CRON_SECRET or os.getenv("CRON_SECRET", "")).strip()
    if not secret:
        # Local / unset: allow. Set CRON_SECRET on Vercel for production.
        return
    expected = f"Bearer {secret}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")


@router.post("/archive-completed-tasks")
@router.get("/archive-completed-tasks")
def cron_task_retention(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
):
    """Daily job: archive completed (>30d), delete cancelled (>90d), purge archived (>180d)."""
    _verify_cron(authorization)
    result = run_task_retention_cleanup(db)
    return APIResponse(
        data={
            **result,
            "completed_retention_days": COMPLETED_RETENTION_DAYS,
            "cancelled_retention_days": CANCELLED_RETENTION_DAYS,
            "deleted_retention_days": DELETED_RETENTION_DAYS,
        },
        message=(
            f"Archived {result['archived_count']} completed task(s); "
            f"permanently deleted {result.get('cancelled_purged_count', 0)} cancelled task(s); "
            f"permanently deleted {result['purged_count']} old deleted task(s)"
        ),
    )


@router.post("/telegram-daily-digest")
@router.get("/telegram-daily-digest")
def cron_telegram_daily_digest(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
):
    """Daily job: send Telegram digests to opted-in managers."""
    _verify_cron(authorization)
    from app.services.telegram_digest_service import TelegramDigestService

    result = TelegramDigestService(db).run()
    return APIResponse(
        data=result,
        message=f"Telegram digests sent={result.get('sent', 0)} errors={result.get('errors', 0)}",
    )


@router.post("/weekly-updates-rollover")
@router.get("/weekly-updates-rollover")
def cron_weekly_updates_rollover(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
):
    """Monday 2:00 PM IST: lock previous week snapshots and open empty drafts for all employees."""
    _verify_cron(authorization)
    from app.services.weekly_update_service import WeeklyUpdateService

    result = WeeklyUpdateService(db).ensure_all_writable_reports()
    return APIResponse(
        data=result,
        message=(
            f"Weekly updates rollover: created={result.get('created', 0)} "
            f"finalized={result.get('finalized', 0)} "
            f"employees={result.get('employee_count', 0)}"
        ),
    )


@router.post("/attendance-reminder")
@router.get("/attendance-reminder")
def cron_attendance_reminder(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
):
    """1:00 PM IST on working days: email employees who have not marked today's attendance."""
    _verify_cron(authorization)
    from app.services.attendance_reminder_service import AttendanceReminderService

    result = AttendanceReminderService(db).run()
    if result.get("skipped"):
        reason = result.get("reason", "skipped")
        return APIResponse(
            data=result,
            message=f"Attendance reminder skipped ({reason}); recipients={result.get('recipients', 0)}",
        )
    return APIResponse(
        data=result,
        message=(
            f"Attendance reminders sent={result.get('sent', 0)} "
            f"failed={result.get('failed', 0)} "
            f"recipients={result.get('recipients', 0)}"
        ),
    )
