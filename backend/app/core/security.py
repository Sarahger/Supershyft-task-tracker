from datetime import date, datetime, timedelta, timezone
from typing import Any

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings

ATTENDANCE_EMAIL_MARK_TYPE = "attendance_email_mark"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(plain_password.encode(), hashed_password.encode())


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    if "sub" in to_encode:
        to_encode["sub"] = str(to_encode["sub"])
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token(data: dict[str, Any]) -> str:
    to_encode = data.copy()
    if "sub" in to_encode:
        to_encode["sub"] = str(to_encode["sub"])
    expire = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire, "type": "refresh"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None


def create_attendance_email_mark_token(
    user_id: int,
    attendance_date: date,
    status: str,
    *,
    expires_delta: timedelta | None = None,
) -> str:
    """Signed one-click mark link for attendance reminder emails (expires same day)."""
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(hours=14))
    payload = {
        "sub": str(user_id),
        "type": ATTENDANCE_EMAIL_MARK_TYPE,
        "date": attendance_date.isoformat(),
        "status": status,
        "exp": expire,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_attendance_email_mark_token(token: str) -> dict[str, Any] | None:
    payload = decode_token(token)
    if not payload or payload.get("type") != ATTENDANCE_EMAIL_MARK_TYPE:
        return None
    if not payload.get("sub") or not payload.get("date") or not payload.get("status"):
        return None
    return payload
