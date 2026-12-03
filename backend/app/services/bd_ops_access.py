"""BD & Ops access helpers — role or BD/Operations department membership."""

from sqlalchemy.orm import Session, joinedload

from app.core.constants import BD_DEPARTMENT_NAME, OPERATIONS_DEPARTMENT_NAME, UserRole
from app.models import Department, User

BD_OPS_DEPARTMENT_NAMES = {BD_DEPARTMENT_NAME, OPERATIONS_DEPARTMENT_NAME}


def ensure_bd_department(db: Session) -> Department:
    """Create the BD department if missing (idempotent)."""
    dept = db.query(Department).filter(Department.name == BD_DEPARTMENT_NAME).first()
    if dept:
        return dept
    dept = Department(name=BD_DEPARTMENT_NAME, description="Business Development")
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return dept


def user_in_bd_ops_department(user: User) -> bool:
    departments = getattr(user, "departments", None) or []
    return any(d.name in BD_OPS_DEPARTMENT_NAMES for d in departments)


def can_access_bd_ops(user: User) -> bool:
    if user.role in (UserRole.ADMIN.value, UserRole.MANAGER.value):
        return True
    return user_in_bd_ops_department(user)


def load_user_with_departments(db: Session, user_id: int) -> User | None:
    return (
        db.query(User)
        .options(joinedload(User.departments))
        .filter(User.id == user_id)
        .first()
    )
