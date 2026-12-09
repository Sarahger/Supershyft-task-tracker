from datetime import timedelta
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import (
    create_attendance_email_mark_token,
    decode_attendance_email_mark_token,
    get_password_hash,
)
from app.db.base import Base
from app.db.database import get_db
from app.main import app
from app.models import Attendance, User
from app.services.attendance_reminder_service import AttendanceReminderService
from app.services.attendance_service import now_utc, today_local


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session):
    def _override():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def people(db_session):
    emp = User(
        first_name="Priya",
        last_name="Shah",
        email="priya@test.com",
        hashed_password=get_password_hash("x"),
        role="employee",
        status="active",
    )
    marked = User(
        first_name="Ravi",
        last_name="Marked",
        email="ravi@test.com",
        hashed_password=get_password_hash("x"),
        role="employee",
        status="active",
    )
    divyanshu = User(
        first_name="Divyanshu",
        last_name="X",
        email="divyanshu@test.com",
        hashed_password=get_password_hash("x"),
        role="employee",
        status="active",
    )
    aman = User(
        first_name="Aman",
        last_name="Y",
        email="aman@test.com",
        hashed_password=get_password_hash("x"),
        role="employee",
        status="active",
    )
    manager = User(
        first_name="Man",
        last_name="Ager",
        email="mgr@test.com",
        hashed_password=get_password_hash("x"),
        role="manager",
        status="active",
    )
    inactive = User(
        first_name="Old",
        last_name="Emp",
        email="old@test.com",
        hashed_password=get_password_hash("x"),
        role="employee",
        status="inactive",
    )
    db_session.add_all([emp, marked, divyanshu, aman, manager, inactive])
    db_session.flush()

    db_session.add(
        Attendance(
            user_id=marked.id,
            attendance_date=today_local(),
            status="WFO",
            recorded_at=now_utc(),
        )
    )
    db_session.commit()
    return {
        "emp": emp,
        "marked": marked,
        "divyanshu": divyanshu,
        "aman": aman,
        "manager": manager,
        "inactive": inactive,
    }


def test_recipients_only_unmarked_employees_excluding_named(people, db_session):
    recipients = AttendanceReminderService(db_session).recipients_unmarked_today()
    emails = {u.email for u in recipients}
    assert emails == {"priya@test.com"}


def test_run_skips_non_working_day(people, db_session):
    with patch(
        "app.services.attendance_reminder_service.is_working_day",
        return_value=False,
    ):
        result = AttendanceReminderService(db_session).run()
    assert result["skipped"] is True
    assert result["reason"] == "non_working_day"
    assert result["sent"] == 0


def test_run_skips_when_email_disabled(people, db_session):
    with (
        patch("app.services.attendance_reminder_service.is_working_day", return_value=True),
        patch("app.services.attendance_reminder_service.settings") as mock_settings,
    ):
        mock_settings.EMAIL_ENABLED = False
        mock_settings.SMTP_USER = ""
        mock_settings.FRONTEND_URL = "http://localhost:5173"
        result = AttendanceReminderService(db_session).run()
    assert result["skipped"] is True
    assert result["reason"] == "email_disabled"
    assert result["recipients"] == 1


def test_run_sends_to_unmarked_employee(people, db_session):
    with (
        patch("app.services.attendance_reminder_service.is_working_day", return_value=True),
        patch("app.services.attendance_reminder_service.settings") as mock_settings,
        patch(
            "app.services.attendance_reminder_service.send_attendance_reminder_email",
            return_value=True,
        ) as send_mock,
    ):
        mock_settings.EMAIL_ENABLED = True
        mock_settings.SMTP_USER = "smtp@test.com"
        mock_settings.FRONTEND_URL = "http://localhost:5173"
        mock_settings.SECRET_KEY = "test-secret"
        mock_settings.ALGORITHM = "HS256"
        result = AttendanceReminderService(db_session).run()

    assert result["skipped"] is False
    assert result["sent"] == 1
    assert result["recipients"] == 1
    assert send_mock.call_count == 1
    kwargs = send_mock.call_args.kwargs
    assert kwargs["to"] == "priya@test.com"
    assert len(kwargs["mark_links"]) == 5


def test_attendance_email_mark_token_roundtrip(people):
    today = today_local()
    token = create_attendance_email_mark_token(people["emp"].id, today, "WFH")
    payload = decode_attendance_email_mark_token(token)
    assert payload is not None
    assert int(payload["sub"]) == people["emp"].id
    assert payload["date"] == today.isoformat()
    assert payload["status"] == "WFH"


def test_email_mark_endpoint_marks_and_redirects(client, people, db_session):
    today = today_local()
    token = create_attendance_email_mark_token(people["emp"].id, today, "WFH")
    response = client.get(f"/api/attendance/email-mark?token={token}", follow_redirects=False)
    assert response.status_code == 303
    assert "marked=WFH" in response.headers["location"]

    record = (
        db_session.query(Attendance)
        .filter(Attendance.user_id == people["emp"].id, Attendance.attendance_date == today)
        .first()
    )
    assert record is not None
    assert record.status == "WFH"


def test_email_mark_rejects_expired_date(client, people):
    old = today_local() - timedelta(days=3)
    token = create_attendance_email_mark_token(people["emp"].id, old, "WFO")
    response = client.get(f"/api/attendance/email-mark?token={token}", follow_redirects=False)
    assert response.status_code == 303
    assert "mark_error=link_expired" in response.headers["location"]


def test_cron_attendance_reminder(client, people, db_session):
    with (
        patch("app.services.attendance_reminder_service.is_working_day", return_value=True),
        patch("app.services.attendance_reminder_service.settings") as mock_settings,
        patch(
            "app.services.attendance_reminder_service.send_attendance_reminder_email",
            return_value=True,
        ),
    ):
        mock_settings.EMAIL_ENABLED = True
        mock_settings.SMTP_USER = "smtp@test.com"
        mock_settings.FRONTEND_URL = "http://localhost:5173"
        mock_settings.SECRET_KEY = "test-secret"
        mock_settings.ALGORITHM = "HS256"
        response = client.post("/api/cron/attendance-reminder")
    assert response.status_code == 200
    body = response.json()
    assert body["data"]["sent"] == 1
    assert body["data"]["recipients"] == 1
