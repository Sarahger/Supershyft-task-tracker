import re

from sqlalchemy.orm import Session, joinedload

from app.models import Department, User

MENTION_PATTERN = re.compile(r"@([\w]+(?:\s[\w]+)?)")


def _tag_tokens(raw: str | list[str] | None) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, list):
        parts = raw
    else:
        parts = str(raw).replace(";", ",").replace("/", ",").split(",")
    tokens: list[str] = []
    for part in parts:
        token = " ".join(str(part).strip().lstrip("@").split())
        if token:
            tokens.append(token)
    return tokens


def resolve_mentioned_user_ids(
    content: str,
    db: Session,
    explicit_ids: list[int] | None = None,
) -> set[int]:
    """Resolve @mentions in comment text to user IDs."""
    result = set(explicit_ids or [])
    users = db.query(User).filter(User.status != "inactive").all()
    if not users:
        return result

    lookup: dict[str, int] = {}
    for user in users:
        full = user.full_name.lower()
        lookup[full] = user.id
        lookup[user.first_name.lower()] = user.id
        lookup[user.email.split("@")[0].lower()] = user.id

    for match in MENTION_PATTERN.finditer(content or ""):
        token = match.group(1).strip().lower()
        if token in lookup:
            result.add(lookup[token])
            continue
        for full_name, user_id in lookup.items():
            if " " in full_name and (full_name == token or full_name.startswith(f"{token} ")):
                result.add(user_id)
                break

    return result


def resolve_work_vault_tag_user_ids(
    tags: str | list[str] | None,
    db: Session,
) -> set[int]:
    """Resolve Work Vault @user / @team tags to active user IDs.

    User tags match full name, first name, or email local-part.
    Team tags match department names and expand to all active members.
    """
    tokens = _tag_tokens(tags)
    if not tokens:
        return set()

    # Keep mention parsing for free-form "@Name" strings too.
    mention_blob = " ".join(f"@{token}" for token in tokens)
    result = resolve_mentioned_user_ids(mention_blob, db)

    departments = (
        db.query(Department)
        .options(joinedload(Department.members))
        .all()
    )
    dept_by_name = {dept.name.strip().lower(): dept for dept in departments if dept.name}

    for token in tokens:
        key = token.lower()
        dept = dept_by_name.get(key)
        if not dept:
            continue
        for member in dept.members or []:
            if member.status != "inactive":
                result.add(member.id)

    return result
