from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import get_password_hash
from app.db.base import Base
from app.models import Department, User
from app.utils.mentions import resolve_work_vault_tag_user_ids


def _session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return TestingSessionLocal(), engine


def test_resolve_work_vault_tag_user_ids_users_and_teams():
    session, engine = _session()
    try:
        tech = Department(name="Tech")
        session.add(tech)
        session.flush()

        sarah = User(
            first_name="Sarah",
            last_name="Ger",
            email="sarah@test.com",
            hashed_password=get_password_hash("x"),
            role="employee",
            status="active",
        )
        mate = User(
            first_name="Team",
            last_name="Mate",
            email="mate@test.com",
            hashed_password=get_password_hash("x"),
            role="employee",
            status="active",
        )
        inactive = User(
            first_name="Old",
            last_name="Member",
            email="old@test.com",
            hashed_password=get_password_hash("x"),
            role="employee",
            status="inactive",
        )
        mate.departments = [tech]
        inactive.departments = [tech]
        session.add_all([sarah, mate, inactive])
        session.commit()

        ids = resolve_work_vault_tag_user_ids("@Sarah Ger, @Tech", session)
        assert ids == {sarah.id, mate.id}
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()
