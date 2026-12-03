"""BD & Ops access and core flow tests."""

import pytest
from fastapi.testclient import TestClient

from app.core.constants import BD_DEPARTMENT_NAME, OPERATIONS_DEPARTMENT_NAME
from app.db.database import SessionLocal
from app.main import app
from app.models import User
from app.services.bd_ops_access import ensure_bd_department


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def _token_for(user: User) -> dict:
    from app.core.security import create_access_token

    return {"Authorization": f"Bearer {create_access_token({'sub': str(user.id)})}"}


def test_ensure_bd_department(db):
    dept = ensure_bd_department(db)
    assert dept.name == BD_DEPARTMENT_NAME
    again = ensure_bd_department(db)
    assert again.id == dept.id


def test_bd_ops_denied_for_non_member(client, db):
    ensure_bd_department(db)
    outsider = (
        db.query(User)
        .filter(User.role == "employee", User.status == "active")
        .all()
    )
    target = None
    for u in outsider:
        db.refresh(u)
        names = {d.name for d in (u.departments or [])}
        if BD_DEPARTMENT_NAME not in names and OPERATIONS_DEPARTMENT_NAME not in names:
            target = u
            break
    if not target:
        pytest.skip("No non-BD/Ops employee available")
    res = client.get("/api/bd-ops/overview", headers=_token_for(target))
    assert res.status_code == 403


def test_admin_can_create_lead_and_detect_duplicate(client, db):
    admin = db.query(User).filter(User.role == "administrator").first()
    if not admin:
        pytest.skip("No administrator")
    headers = _token_for(admin)
    company = "Pytest Unique BD Co"
    r1 = client.post(
        "/api/bd-ops/leads",
        headers=headers,
        json={"company_name": company, "email": "pytest-bd@example.com", "force_create": True},
    )
    assert r1.status_code == 200
    assert r1.json()["success"] is True
    lead_id = r1.json()["data"]["id"]

    r2 = client.post(
        "/api/bd-ops/leads",
        headers=headers,
        json={"company_name": company, "email": "pytest-bd@example.com"},
    )
    assert r2.status_code == 200
    assert r2.json()["success"] is False
    assert "duplicates" in r2.json()["data"]

    r3 = client.patch(
        f"/api/bd-ops/leads/{lead_id}/stage",
        headers=headers,
        json={"stage": "won"},
    )
    assert r3.status_code == 200

    r4 = client.post(
        "/api/bd-ops/operations/handoff",
        headers=headers,
        json={"lead_id": lead_id, "agreed_service": "Pilot"},
    )
    assert r4.status_code == 200
    assert r4.json()["data"]["company_name"] == company
