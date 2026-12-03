"""Business logic for BD & Ops module."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session, joinedload

from app.core.constants import (
    BD_ACTIVE_LEAD_STAGES,
    BD_FOLLOWUP_STATUSES,
    BD_LEAD_SOURCES,
    BD_LEAD_STAGES,
    BD_OPS_STAGES,
    BD_OUTREACH_STATUSES,
    BD_PARTNERSHIP_STATUSES,
    BD_PRIORITIES,
    NotificationType,
)
from app.models import Client, MeetingLog, Task, TaskAssignee, User
from app.models.bd_ops import (
    BdActivity,
    BdDocument,
    BdEmailConnection,
    BdLead,
    BdOpsClient,
    BdOutreachEmail,
    BdOutreachFollowup,
    BdPartnership,
)
from app.services.notification_service import NotificationService
from app.services.task_service import TaskService


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _user_brief(user: User | None) -> dict | None:
    if not user:
        return None
    return {
        "id": user.id,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role": user.role,
        "profile_picture": user.profile_picture,
        "job_title": user.job_title,
    }


def _task_brief(task: Task) -> dict:
    return {
        "id": task.id,
        "title": task.title,
        "status": task.status,
        "priority": task.priority,
        "due_date": task.due_date,
        "assignees": [
            {
                "user_id": a.user_id,
                "is_completed": a.is_completed,
                "user": _user_brief(a.user),
            }
            for a in (task.assignees or [])
        ],
    }


def _doc_out(doc: BdDocument) -> dict:
    return {
        "id": doc.id,
        "entity_type": doc.entity_type,
        "entity_id": doc.entity_id,
        "title": doc.title or doc.filename,
        "filename": doc.filename,
        "file_path": doc.file_path,
        "file_size": doc.file_size,
        "mime_type": doc.mime_type,
        "url": doc.url,
        "attachment_type": doc.attachment_type,
        "work_vault_resource_id": doc.work_vault_resource_id,
        "uploaded_by": _user_brief(doc.uploader),
        "created_at": doc.created_at,
    }


def _validate_choice(value: str, allowed: tuple[str, ...], label: str) -> None:
    if value not in allowed:
        raise ValueError(f"Invalid {label}: {value}")


class BdOpsService:
    def __init__(self, db: Session):
        self.db = db
        self.tasks = TaskService(db)
        self.notifications = NotificationService(db)

    # ── formatting ──────────────────────────────────────────────

    def format_lead(self, lead: BdLead, *, detail: bool = False) -> dict:
        data = {
            "id": lead.id,
            "company_name": lead.company_name,
            "contact_person": lead.contact_person,
            "designation": lead.designation,
            "email": lead.email,
            "phone": lead.phone,
            "industry": lead.industry,
            "lead_source": lead.lead_source,
            "owner_id": lead.owner_id,
            "owner": _user_brief(lead.owner),
            "collaborators": [_user_brief(u) for u in (lead.collaborators or [])],
            "priority": lead.priority,
            "stage": lead.stage,
            "next_follow_up_date": lead.next_follow_up_date,
            "notes": lead.notes,
            "last_activity_at": lead.last_activity_at,
            "client_id": lead.client_id,
            "created_by": _user_brief(lead.created_by),
            "created_at": lead.created_at,
            "updated_at": lead.updated_at,
        }
        if detail:
            data["tasks"] = [_task_brief(t) for t in (lead.tasks or [])]
            data["documents"] = [_doc_out(d) for d in (lead.documents or [])]
            data["activities"] = [
                {
                    "id": a.id,
                    "activity_type": a.activity_type,
                    "description": a.description,
                    "user": _user_brief(a.user),
                    "created_at": a.created_at,
                }
                for a in sorted(lead.activities or [], key=lambda x: x.created_at or _utcnow(), reverse=True)[:50]
            ]
            data["outreach"] = [
                self.format_outreach(e)
                for e in self.db.query(BdOutreachEmail)
                .filter(BdOutreachEmail.lead_id == lead.id)
                .order_by(BdOutreachEmail.sent_at.desc())
                .limit(50)
                .all()
            ]
        return data

    def format_partnership(self, p: BdPartnership, *, detail: bool = False) -> dict:
        data = {
            "id": p.id,
            "organisation_name": p.organisation_name,
            "contact_person": p.contact_person,
            "contact_details": p.contact_details,
            "category": p.category,
            "owner_id": p.owner_id,
            "owner": _user_brief(p.owner),
            "collaborators": [_user_brief(u) for u in (p.collaborators or [])],
            "status": p.status,
            "agreement_status": p.agreement_status,
            "start_date": p.start_date,
            "renewal_date": p.renewal_date,
            "notes": p.notes,
            "created_by": _user_brief(p.created_by),
            "created_at": p.created_at,
            "updated_at": p.updated_at,
        }
        if detail:
            data["tasks"] = [_task_brief(t) for t in (p.tasks or [])]
            data["documents"] = [_doc_out(d) for d in (p.documents or [])]
        return data

    def format_ops_client(self, oc: BdOpsClient, *, detail: bool = False) -> dict:
        pending = 0
        if oc.tasks:
            pending = sum(1 for t in oc.tasks if t.status not in ("completed", "cancelled"))
        data = {
            "id": oc.id,
            "client_id": oc.client_id,
            "lead_id": oc.lead_id,
            "company_name": oc.company_name,
            "primary_contact": oc.primary_contact,
            "contact_email": oc.contact_email,
            "contact_phone": oc.contact_phone,
            "stage": oc.stage,
            "is_delayed": oc.is_delayed,
            "ops_owner_id": oc.ops_owner_id,
            "ops_owner": _user_brief(oc.ops_owner),
            "bd_owner_id": oc.bd_owner_id,
            "bd_owner": _user_brief(oc.bd_owner),
            "agreed_service": oc.agreed_service,
            "commercial_notes": oc.commercial_notes,
            "expected_start_date": oc.expected_start_date,
            "start_date": oc.start_date,
            "special_requirements": oc.special_requirements,
            "handoff_status": oc.handoff_status,
            "issue_status": oc.issue_status,
            "notes": oc.notes,
            "pending_tasks": pending,
            "created_at": oc.created_at,
            "updated_at": oc.updated_at,
        }
        if detail:
            data["tasks"] = [_task_brief(t) for t in (oc.tasks or [])]
            data["documents"] = [_doc_out(d) for d in (oc.documents or [])]
        return data

    def format_outreach(self, e: BdOutreachEmail) -> dict:
        return {
            "id": e.id,
            "lead_id": e.lead_id,
            "company_name": e.company_name,
            "contact_name": e.contact_name,
            "sender_user_id": e.sender_user_id,
            "sender": _user_brief(e.sender),
            "recipient": e.recipient,
            "subject": e.subject,
            "sent_at": e.sent_at,
            "status": e.status,
            "direction": e.direction,
            "is_positive_reply": e.is_positive_reply,
            "provider": e.provider,
            "notes": e.notes,
            "created_at": e.created_at,
        }

    def format_followup(self, f: BdOutreachFollowup) -> dict:
        return {
            "id": f.id,
            "lead_id": f.lead_id,
            "outreach_email_id": f.outreach_email_id,
            "company_name": f.company_name,
            "contact_name": f.contact_name,
            "assigned_user_id": f.assigned_user_id,
            "assigned_user": _user_brief(f.assigned_user),
            "last_contact_date": f.last_contact_date,
            "next_follow_up_date": f.next_follow_up_date,
            "status": f.status,
            "notes": f.notes,
            "created_at": f.created_at,
            "updated_at": f.updated_at,
        }

    def _log_activity(
        self,
        *,
        user: User,
        activity_type: str,
        description: str,
        lead_id: int | None = None,
        partnership_id: int | None = None,
        ops_client_id: int | None = None,
    ) -> None:
        self.db.add(
            BdActivity(
                lead_id=lead_id,
                partnership_id=partnership_id,
                ops_client_id=ops_client_id,
                user_id=user.id,
                activity_type=activity_type,
                description=description,
            )
        )
        if lead_id:
            lead = self.db.query(BdLead).filter(BdLead.id == lead_id).first()
            if lead:
                lead.last_activity_at = _utcnow()

    def _users_by_ids(self, ids: list[int]) -> list[User]:
        if not ids:
            return []
        return self.db.query(User).filter(User.id.in_(ids)).all()

    # ── leads ───────────────────────────────────────────────────

    def find_duplicate_leads(
        self,
        *,
        company_name: str,
        email: str | None = None,
        contact_person: str | None = None,
    ) -> list[BdLead]:
        q = self.db.query(BdLead).options(
            joinedload(BdLead.owner),
            joinedload(BdLead.collaborators),
        )
        clauses = [func.lower(BdLead.company_name) == company_name.strip().lower()]
        if email and email.strip():
            clauses.append(func.lower(BdLead.email) == email.strip().lower())
        if contact_person and contact_person.strip():
            clauses.append(
                and_(
                    func.lower(BdLead.company_name) == company_name.strip().lower(),
                    func.lower(BdLead.contact_person) == contact_person.strip().lower(),
                )
            )
        return q.filter(or_(*clauses)).limit(10).all()

    def list_leads(
        self,
        *,
        search: str | None = None,
        stage: str | None = None,
        owner_id: int | None = None,
        priority: str | None = None,
        follow_up_before: datetime | None = None,
        follow_up_after: datetime | None = None,
    ) -> list[BdLead]:
        q = self.db.query(BdLead).options(
            joinedload(BdLead.owner),
            joinedload(BdLead.collaborators),
            joinedload(BdLead.created_by),
        )
        if search:
            like = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    BdLead.company_name.ilike(like),
                    BdLead.contact_person.ilike(like),
                    BdLead.email.ilike(like),
                    BdLead.industry.ilike(like),
                )
            )
        if stage:
            q = q.filter(BdLead.stage == stage)
        if owner_id:
            q = q.filter(BdLead.owner_id == owner_id)
        if priority:
            q = q.filter(BdLead.priority == priority)
        if follow_up_before:
            q = q.filter(BdLead.next_follow_up_date <= follow_up_before)
        if follow_up_after:
            q = q.filter(BdLead.next_follow_up_date >= follow_up_after)
        return q.order_by(BdLead.updated_at.desc()).all()

    def get_lead(self, lead_id: int) -> BdLead | None:
        return (
            self.db.query(BdLead)
            .options(
                joinedload(BdLead.owner),
                joinedload(BdLead.collaborators),
                joinedload(BdLead.created_by),
                joinedload(BdLead.tasks).joinedload(Task.assignees).joinedload(TaskAssignee.user),
                joinedload(BdLead.documents).joinedload(BdDocument.uploader),
                joinedload(BdLead.activities).joinedload(BdActivity.user),
            )
            .filter(BdLead.id == lead_id)
            .first()
        )

    def create_lead(self, data: dict, creator: User) -> tuple[BdLead | None, list[BdLead]]:
        force = data.pop("force_create", False)
        collaborator_ids = data.pop("collaborator_ids", []) or []
        if data.get("lead_source"):
            _validate_choice(data["lead_source"], BD_LEAD_SOURCES, "lead_source")
        if data.get("priority"):
            _validate_choice(data["priority"], BD_PRIORITIES, "priority")
        if data.get("stage"):
            _validate_choice(data["stage"], BD_LEAD_STAGES, "stage")

        duplicates = self.find_duplicate_leads(
            company_name=data["company_name"],
            email=data.get("email"),
            contact_person=data.get("contact_person"),
        )
        if duplicates and not force:
            return None, duplicates

        lead = BdLead(
            **{k: v for k, v in data.items() if k in {
                "company_name", "contact_person", "designation", "email", "phone",
                "industry", "lead_source", "owner_id", "priority", "stage",
                "next_follow_up_date", "notes",
            }},
            created_by_id=creator.id,
            last_activity_at=_utcnow(),
        )
        if lead.owner_id is None:
            lead.owner_id = creator.id
        lead.collaborators = self._users_by_ids(collaborator_ids)
        self.db.add(lead)
        self.db.flush()
        self._log_activity(
            user=creator,
            activity_type="lead_created",
            description=f"Lead created for {lead.company_name}",
            lead_id=lead.id,
        )
        self.db.commit()
        return self.get_lead(lead.id), []

    def update_lead(self, lead: BdLead, data: dict, actor: User) -> BdLead:
        if "collaborator_ids" in data:
            ids = data.pop("collaborator_ids")
            if ids is not None:
                lead.collaborators = self._users_by_ids(ids)
        if data.get("lead_source"):
            _validate_choice(data["lead_source"], BD_LEAD_SOURCES, "lead_source")
        if data.get("priority"):
            _validate_choice(data["priority"], BD_PRIORITIES, "priority")
        if data.get("stage"):
            _validate_choice(data["stage"], BD_LEAD_STAGES, "stage")

        stage_changed = "stage" in data and data["stage"] != lead.stage
        old_stage = lead.stage
        for key, value in data.items():
            if value is not None or key in ("notes", "next_follow_up_date", "owner_id", "contact_person",
                                            "designation", "email", "phone", "industry"):
                setattr(lead, key, value)

        lead.last_activity_at = _utcnow()
        if stage_changed:
            self._log_activity(
                user=actor,
                activity_type="stage_changed",
                description=f"Stage changed from {old_stage} to {lead.stage}",
                lead_id=lead.id,
            )
        else:
            self._log_activity(
                user=actor,
                activity_type="lead_updated",
                description="Lead details updated",
                lead_id=lead.id,
            )
        self.db.commit()
        return self.get_lead(lead.id)  # type: ignore[return-value]

    def delete_lead(self, lead: BdLead) -> None:
        self.db.delete(lead)
        self.db.commit()

    def link_task_to_lead(self, lead: BdLead, task_data: dict, creator: User) -> Task:
        task = self.tasks.create_task(task_data, creator)
        lead.tasks.append(task)
        self._log_activity(
            user=creator,
            activity_type="task_linked",
            description=f"Linked task: {task.title}",
            lead_id=lead.id,
        )
        self.db.commit()
        return task

    # ── partnerships ────────────────────────────────────────────

    def list_partnerships(
        self,
        *,
        search: str | None = None,
        status: str | None = None,
        owner_id: int | None = None,
    ) -> list[BdPartnership]:
        q = self.db.query(BdPartnership).options(
            joinedload(BdPartnership.owner),
            joinedload(BdPartnership.collaborators),
            joinedload(BdPartnership.created_by),
        )
        if search:
            like = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    BdPartnership.organisation_name.ilike(like),
                    BdPartnership.contact_person.ilike(like),
                    BdPartnership.category.ilike(like),
                )
            )
        if status:
            q = q.filter(BdPartnership.status == status)
        if owner_id:
            q = q.filter(BdPartnership.owner_id == owner_id)
        return q.order_by(BdPartnership.updated_at.desc()).all()

    def get_partnership(self, partnership_id: int) -> BdPartnership | None:
        return (
            self.db.query(BdPartnership)
            .options(
                joinedload(BdPartnership.owner),
                joinedload(BdPartnership.collaborators),
                joinedload(BdPartnership.created_by),
                joinedload(BdPartnership.tasks).joinedload(Task.assignees).joinedload(TaskAssignee.user),
                joinedload(BdPartnership.documents).joinedload(BdDocument.uploader),
            )
            .filter(BdPartnership.id == partnership_id)
            .first()
        )

    def create_partnership(self, data: dict, creator: User) -> BdPartnership:
        collaborator_ids = data.pop("collaborator_ids", []) or []
        if data.get("status"):
            _validate_choice(data["status"], BD_PARTNERSHIP_STATUSES, "status")
        p = BdPartnership(
            **{k: v for k, v in data.items() if k in {
                "organisation_name", "contact_person", "contact_details", "category",
                "owner_id", "status", "agreement_status", "start_date", "renewal_date", "notes",
            }},
            created_by_id=creator.id,
        )
        if p.owner_id is None:
            p.owner_id = creator.id
        p.collaborators = self._users_by_ids(collaborator_ids)
        self.db.add(p)
        self.db.commit()
        return self.get_partnership(p.id)  # type: ignore[return-value]

    def update_partnership(self, p: BdPartnership, data: dict, actor: User) -> BdPartnership:
        if "collaborator_ids" in data:
            ids = data.pop("collaborator_ids")
            if ids is not None:
                p.collaborators = self._users_by_ids(ids)
        if data.get("status"):
            _validate_choice(data["status"], BD_PARTNERSHIP_STATUSES, "status")
        for key, value in data.items():
            setattr(p, key, value)
        self.db.commit()
        return self.get_partnership(p.id)  # type: ignore[return-value]

    def delete_partnership(self, p: BdPartnership) -> None:
        self.db.delete(p)
        self.db.commit()

    def link_task_to_partnership(self, p: BdPartnership, task_data: dict, creator: User) -> Task:
        task = self.tasks.create_task(task_data, creator)
        p.tasks.append(task)
        self.db.commit()
        return task

    # ── documents ───────────────────────────────────────────────

    def add_document(
        self,
        *,
        entity_type: str,
        entity_id: int,
        uploader: User,
        work_vault_resource_id: int | None = None,
        url: str | None = None,
        title: str | None = None,
        filename: str | None = None,
        file_path: str | None = None,
        file_size: int | None = None,
        mime_type: str | None = None,
    ) -> BdDocument:  # noqa: PLR0913
        doc = BdDocument(
            entity_type=entity_type,
            entity_id=entity_id,
            uploaded_by_id=uploader.id,
            work_vault_resource_id=work_vault_resource_id,
            url=url,
            title=title,
            filename=filename,
            file_path=file_path,
            file_size=file_size,
            mime_type=mime_type,
            attachment_type="link" if url and not file_path else "file",
        )
        if entity_type == "lead":
            doc.lead_id = entity_id
        elif entity_type == "partnership":
            doc.partnership_id = entity_id
        elif entity_type == "ops_client":
            doc.ops_client_id = entity_id
        self.db.add(doc)
        self.db.commit()
        self.db.refresh(doc)
        return doc

    # ── outreach ────────────────────────────────────────────────

    def list_outreach(
        self,
        *,
        sender_user_id: int | None = None,
        status: str | None = None,
        company: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
    ) -> list[BdOutreachEmail]:
        q = self.db.query(BdOutreachEmail).options(joinedload(BdOutreachEmail.sender))
        if sender_user_id:
            q = q.filter(BdOutreachEmail.sender_user_id == sender_user_id)
        if status:
            q = q.filter(BdOutreachEmail.status == status)
        if company:
            q = q.filter(BdOutreachEmail.company_name.ilike(f"%{company.strip()}%"))
        if date_from:
            q = q.filter(BdOutreachEmail.sent_at >= date_from)
        if date_to:
            q = q.filter(BdOutreachEmail.sent_at <= date_to)
        return q.order_by(BdOutreachEmail.sent_at.desc()).limit(500).all()

    def create_outreach(self, data: dict, sender: User) -> BdOutreachEmail:
        if data.get("status"):
            _validate_choice(data["status"], BD_OUTREACH_STATUSES, "status")
        email = BdOutreachEmail(
            lead_id=data.get("lead_id"),
            company_name=data.get("company_name"),
            contact_name=data.get("contact_name"),
            sender_user_id=sender.id,
            recipient=data["recipient"],
            subject=data["subject"],
            sent_at=data.get("sent_at") or _utcnow(),
            status=data.get("status") or "sent",
            is_positive_reply=bool(data.get("is_positive_reply")),
            notes=data.get("notes"),
            provider="manual",
        )
        if email.lead_id:
            lead = self.db.query(BdLead).filter(BdLead.id == email.lead_id).first()
            if lead:
                if not email.company_name:
                    email.company_name = lead.company_name
                if not email.contact_name:
                    email.contact_name = lead.contact_person
                lead.last_activity_at = _utcnow()
                self._log_activity(
                    user=sender,
                    activity_type="email_logged",
                    description=f"Email logged: {email.subject}",
                    lead_id=lead.id,
                )
        self.db.add(email)
        self.db.commit()
        self.db.refresh(email)
        return email

    def update_outreach(self, email: BdOutreachEmail, data: dict) -> BdOutreachEmail:
        if data.get("status"):
            _validate_choice(data["status"], BD_OUTREACH_STATUSES, "status")
        for key, value in data.items():
            if value is not None:
                setattr(email, key, value)
        self.db.commit()
        self.db.refresh(email)
        return email

    def list_followups(self, *, status: str | None = "pending", assigned_user_id: int | None = None):
        q = self.db.query(BdOutreachFollowup).options(joinedload(BdOutreachFollowup.assigned_user))
        if status:
            q = q.filter(BdOutreachFollowup.status == status)
        if assigned_user_id:
            q = q.filter(BdOutreachFollowup.assigned_user_id == assigned_user_id)
        return q.order_by(BdOutreachFollowup.next_follow_up_date.asc().nullslast()).all()

    def create_followup(self, data: dict, actor: User) -> BdOutreachFollowup:
        f = BdOutreachFollowup(
            lead_id=data.get("lead_id"),
            outreach_email_id=data.get("outreach_email_id"),
            company_name=data.get("company_name"),
            contact_name=data.get("contact_name"),
            assigned_user_id=data.get("assigned_user_id") or actor.id,
            last_contact_date=data.get("last_contact_date"),
            next_follow_up_date=data.get("next_follow_up_date"),
            notes=data.get("notes"),
            status="pending",
        )
        self.db.add(f)
        self.db.commit()
        self.db.refresh(f)
        return f

    def update_followup(self, f: BdOutreachFollowup, data: dict) -> BdOutreachFollowup:
        if data.get("status"):
            _validate_choice(data["status"], BD_FOLLOWUP_STATUSES, "status")
        for key, value in data.items():
            if value is not None:
                setattr(f, key, value)
            elif key in ("notes", "next_follow_up_date"):
                setattr(f, key, value)
        self.db.commit()
        self.db.refresh(f)
        return f

    def email_connection_status(self, user: User) -> dict:
        rows = (
            self.db.query(BdEmailConnection)
            .filter(BdEmailConnection.user_id == user.id)
            .all()
        )
        connected = [r for r in rows if r.connection_status == "connected"]
        return {
            "connected": len(connected) > 0,
            "connections": [
                {
                    "id": r.id,
                    "provider": r.provider,
                    "account_email": r.account_email,
                    "connection_status": r.connection_status,
                    "is_shared_inbox": r.is_shared_inbox,
                }
                for r in rows
            ],
            "message": (
                "Email inbox sync is not connected. Connect a Gmail or Microsoft 365 account when ready. "
                "You can still log outreach activity manually."
                if not connected
                else "Email account connected."
            ),
        }

    # ── operations / handoff ────────────────────────────────────

    def list_ops_clients(
        self,
        *,
        stage: str | None = None,
        ops_owner_id: int | None = None,
        delayed_only: bool | None = None,
        search: str | None = None,
    ) -> list[BdOpsClient]:
        q = self.db.query(BdOpsClient).options(
            joinedload(BdOpsClient.ops_owner),
            joinedload(BdOpsClient.bd_owner),
            joinedload(BdOpsClient.tasks),
        )
        if stage:
            q = q.filter(BdOpsClient.stage == stage)
        if ops_owner_id:
            q = q.filter(BdOpsClient.ops_owner_id == ops_owner_id)
        if delayed_only:
            q = q.filter(BdOpsClient.is_delayed == True)  # noqa: E712
        if search:
            like = f"%{search.strip()}%"
            q = q.filter(BdOpsClient.company_name.ilike(like))
        return q.order_by(BdOpsClient.updated_at.desc()).all()

    def get_ops_client(self, ops_client_id: int) -> BdOpsClient | None:
        return (
            self.db.query(BdOpsClient)
            .options(
                joinedload(BdOpsClient.ops_owner),
                joinedload(BdOpsClient.bd_owner),
                joinedload(BdOpsClient.tasks).joinedload(Task.assignees).joinedload(TaskAssignee.user),
                joinedload(BdOpsClient.documents).joinedload(BdDocument.uploader),
            )
            .filter(BdOpsClient.id == ops_client_id)
            .first()
        )

    def _find_or_create_client(self, company_name: str) -> Client:
        existing = (
            self.db.query(Client)
            .filter(func.lower(Client.name) == company_name.strip().lower(), Client.is_archived == False)  # noqa: E712
            .first()
        )
        if existing:
            return existing
        client = Client(name=company_name.strip())
        self.db.add(client)
        self.db.flush()
        return client

    def initiate_handoff(self, data: dict, actor: User) -> BdOpsClient:
        lead = self.get_lead(data["lead_id"])
        if not lead:
            raise ValueError("Lead not found")
        if lead.stage != "won":
            raise ValueError("Lead must be marked Won before handoff")

        existing_ops = (
            self.db.query(BdOpsClient).filter(BdOpsClient.lead_id == lead.id).first()
        )
        if existing_ops:
            raise ValueError("Handoff already exists for this lead")

        client = lead.client or self._find_or_create_client(lead.company_name)
        lead.client_id = client.id

        oc = BdOpsClient(
            client_id=client.id,
            lead_id=lead.id,
            company_name=lead.company_name,
            primary_contact=data.get("primary_contact") or lead.contact_person,
            contact_email=data.get("contact_email") or lead.email,
            contact_phone=data.get("contact_phone") or lead.phone,
            stage="handoff_pending",
            ops_owner_id=data.get("ops_owner_id"),
            bd_owner_id=lead.owner_id or actor.id,
            agreed_service=data.get("agreed_service"),
            commercial_notes=data.get("commercial_notes"),
            expected_start_date=data.get("expected_start_date"),
            special_requirements=data.get("special_requirements"),
            handoff_status="pending_ack",
            created_by_id=actor.id,
        )
        self.db.add(oc)
        self.db.flush()
        self._log_activity(
            user=actor,
            activity_type="handoff_initiated",
            description=f"Operations handoff initiated for {lead.company_name}",
            lead_id=lead.id,
            ops_client_id=oc.id,
        )

        notify_ids: set[int] = set()
        if oc.ops_owner_id:
            notify_ids.add(oc.ops_owner_id)
        from app.services.bd_ops_access import OPERATIONS_DEPARTMENT_NAME
        from app.models import Department

        ops_dept = (
            self.db.query(Department)
            .options(joinedload(Department.members))
            .filter(Department.name == OPERATIONS_DEPARTMENT_NAME)
            .first()
        )
        if ops_dept:
            for m in ops_dept.members or []:
                if m.status != "inactive":
                    notify_ids.add(m.id)
        for uid in notify_ids:
            if uid == actor.id:
                continue
            self.notifications.notify(
                uid,
                NotificationType.BD_HANDOFF.value,
                f"New client handoff: {oc.company_name}",
                f"{actor.full_name} initiated an Operations handoff for {oc.company_name}.",
                link="/bd-ops?tab=operations",
            )

        self.db.commit()
        return self.get_ops_client(oc.id)  # type: ignore[return-value]

    def update_ops_client(self, oc: BdOpsClient, data: dict, actor: User) -> BdOpsClient:
        if data.get("stage"):
            _validate_choice(data["stage"], BD_OPS_STAGES, "stage")
        for key, value in data.items():
            setattr(oc, key, value)
        self.db.commit()
        return self.get_ops_client(oc.id)  # type: ignore[return-value]

    def acknowledge_handoff(self, oc: BdOpsClient, actor: User) -> BdOpsClient:
        oc.handoff_status = "acknowledged"
        if oc.stage == "handoff_pending":
            oc.stage = "onboarding"
        if not oc.ops_owner_id:
            oc.ops_owner_id = actor.id
        self._log_activity(
            user=actor,
            activity_type="handoff_acknowledged",
            description="Operations handoff acknowledged",
            ops_client_id=oc.id,
            lead_id=oc.lead_id,
        )
        if oc.bd_owner_id and oc.bd_owner_id != actor.id:
            self.notifications.notify(
                oc.bd_owner_id,
                NotificationType.BD_HANDOFF.value,
                f"Handoff acknowledged: {oc.company_name}",
                f"{actor.full_name} acknowledged the Operations handoff.",
                link=f"/bd-ops?tab=operations&ops={oc.id}",
            )
        self.db.commit()
        return self.get_ops_client(oc.id)  # type: ignore[return-value]

    def link_task_to_ops(self, oc: BdOpsClient, task_data: dict, creator: User) -> Task:
        if not task_data.get("client_id"):
            task_data["client_id"] = oc.client_id
        task = self.tasks.create_task(task_data, creator)
        oc.tasks.append(task)
        self.db.commit()
        return task

    # ── overview ────────────────────────────────────────────────

    def overview(self) -> dict:
        now = _utcnow()
        today_start = datetime.combine(now.date(), time.min, tzinfo=timezone.utc)
        today_end = today_start + timedelta(days=1)
        stale_before = now - timedelta(days=14)

        active_leads = (
            self.db.query(func.count(BdLead.id))
            .filter(BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES))
            .scalar()
            or 0
        )
        active_partnerships = (
            self.db.query(func.count(BdPartnership.id))
            .filter(BdPartnership.status == "active")
            .scalar()
            or 0
        )
        negotiation = (
            self.db.query(func.count(BdLead.id))
            .filter(BdLead.stage == "negotiation")
            .scalar()
            or 0
        )
        emails_today = (
            self.db.query(func.count(BdOutreachEmail.id))
            .filter(BdOutreachEmail.sent_at >= today_start, BdOutreachEmail.sent_at < today_end)
            .scalar()
            or 0
        )
        meetings_today = (
            self.db.query(func.count(MeetingLog.id))
            .filter(MeetingLog.click_time >= today_start, MeetingLog.click_time < today_end)
            .scalar()
            or 0
        )
        followups_due = (
            self.db.query(func.count(BdLead.id))
            .filter(
                BdLead.next_follow_up_date != None,  # noqa: E711
                BdLead.next_follow_up_date < today_end,
                BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES),
            )
            .scalar()
            or 0
        )
        followups_due += (
            self.db.query(func.count(BdOutreachFollowup.id))
            .filter(
                BdOutreachFollowup.status == "pending",
                BdOutreachFollowup.next_follow_up_date != None,  # noqa: E711
                BdOutreachFollowup.next_follow_up_date < today_end,
            )
            .scalar()
            or 0
        )

        # Team activity: BD + Operations members
        from app.models import Department
        from app.services.bd_ops_access import BD_OPS_DEPARTMENT_NAMES

        depts = (
            self.db.query(Department)
            .options(joinedload(Department.members))
            .filter(Department.name.in_(BD_OPS_DEPARTMENT_NAMES))
            .all()
        )
        members: dict[int, User] = {}
        for d in depts:
            for m in d.members or []:
                if m.status != "inactive":
                    members[m.id] = m

        team_activity = []
        for uid, user in members.items():
            active_assigned = (
                self.db.query(func.count(BdLead.id))
                .filter(BdLead.owner_id == uid, BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES))
                .scalar()
                or 0
            )
            tasks_due = (
                self.db.query(func.count(Task.id))
                .join(TaskAssignee, TaskAssignee.task_id == Task.id)
                .filter(
                    TaskAssignee.user_id == uid,
                    Task.is_archived == False,  # noqa: E712
                    Task.status.notin_(["completed", "cancelled"]),
                    Task.due_date >= today_start,
                    Task.due_date < today_end,
                )
                .scalar()
                or 0
            )
            meetings = (
                self.db.query(func.count(MeetingLog.id))
                .filter(
                    MeetingLog.user_id == uid,
                    MeetingLog.click_time >= today_start,
                    MeetingLog.click_time < today_end,
                )
                .scalar()
                or 0
            )
            team_activity.append(
                {
                    "user": _user_brief(user),
                    "active_leads_assigned": active_assigned,
                    "tasks_due_today": tasks_due,
                    "meetings_today": meetings,
                }
            )
        team_activity.sort(key=lambda r: r["user"]["first_name"] if r["user"] else "")

        needs_attention: list[dict] = []

        overdue_leads = (
            self.db.query(BdLead)
            .options(joinedload(BdLead.owner))
            .filter(
                BdLead.next_follow_up_date != None,  # noqa: E711
                BdLead.next_follow_up_date < today_start,
                BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES),
            )
            .limit(10)
            .all()
        )
        for lead in overdue_leads:
            needs_attention.append(
                {
                    "type": "overdue_followup",
                    "label": f"Overdue follow-up: {lead.company_name}",
                    "entity_type": "lead",
                    "entity_id": lead.id,
                    "link": f"/bd-ops?tab=leads&lead={lead.id}",
                }
            )

        unowned = (
            self.db.query(BdLead)
            .filter(BdLead.owner_id == None, BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES))  # noqa: E711
            .limit(10)
            .all()
        )
        for lead in unowned:
            needs_attention.append(
                {
                    "type": "unowned_lead",
                    "label": f"No owner: {lead.company_name}",
                    "entity_type": "lead",
                    "entity_id": lead.id,
                    "link": f"/bd-ops?tab=leads&lead={lead.id}",
                }
            )

        stale = (
            self.db.query(BdLead)
            .filter(
                BdLead.stage.in_(BD_ACTIVE_LEAD_STAGES),
                or_(
                    BdLead.last_activity_at == None,  # noqa: E711
                    BdLead.last_activity_at < stale_before,
                ),
            )
            .limit(10)
            .all()
        )
        for lead in stale:
            needs_attention.append(
                {
                    "type": "stale_lead",
                    "label": f"No recent activity: {lead.company_name}",
                    "entity_type": "lead",
                    "entity_id": lead.id,
                    "link": f"/bd-ops?tab=leads&lead={lead.id}",
                }
            )

        need_reply = (
            self.db.query(BdOutreachEmail)
            .filter(BdOutreachEmail.status == "follow_up_required")
            .order_by(BdOutreachEmail.sent_at.desc())
            .limit(10)
            .all()
        )
        for e in need_reply:
            needs_attention.append(
                {
                    "type": "email_response",
                    "label": f"Email needs response: {e.subject}",
                    "entity_type": "outreach",
                    "entity_id": e.id,
                    "link": "/bd-ops?tab=outreach",
                }
            )

        delayed_ops = (
            self.db.query(BdOpsClient)
            .filter(
                or_(
                    BdOpsClient.is_delayed == True,  # noqa: E712
                    and_(
                        BdOpsClient.stage.in_(["handoff_pending", "onboarding"]),
                        BdOpsClient.expected_start_date != None,  # noqa: E711
                        BdOpsClient.expected_start_date < now.date(),
                    ),
                )
            )
            .limit(10)
            .all()
        )
        for oc in delayed_ops:
            needs_attention.append(
                {
                    "type": "delayed_ops",
                    "label": f"Delayed ops: {oc.company_name}",
                    "entity_type": "ops_client",
                    "entity_id": oc.id,
                    "link": f"/bd-ops?tab=operations&ops={oc.id}",
                }
            )

        return {
            "snapshot": {
                "active_leads": active_leads,
                "active_partnerships": active_partnerships,
                "leads_in_negotiation": negotiation,
                "emails_sent_today": emails_today,
                "meetings_today": meetings_today,
                "followups_due": followups_due,
            },
            "team_activity": team_activity,
            "needs_attention": needs_attention[:25],
        }

    def outreach_snapshot(self) -> dict:
        now = _utcnow()
        today_start = datetime.combine(now.date(), time.min, tzinfo=timezone.utc)
        today_end = today_start + timedelta(days=1)
        month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)

        emails_today = (
            self.db.query(func.count(BdOutreachEmail.id))
            .filter(BdOutreachEmail.sent_at >= today_start, BdOutreachEmail.sent_at < today_end)
            .scalar()
            or 0
        )
        emails_month = (
            self.db.query(func.count(BdOutreachEmail.id))
            .filter(BdOutreachEmail.sent_at >= month_start)
            .scalar()
            or 0
        )
        replies = (
            self.db.query(func.count(BdOutreachEmail.id))
            .filter(BdOutreachEmail.status == "replied")
            .scalar()
            or 0
        )
        positive = (
            self.db.query(func.count(BdOutreachEmail.id))
            .filter(BdOutreachEmail.is_positive_reply == True)  # noqa: E712
            .scalar()
            or 0
        )
        followups_pending = (
            self.db.query(func.count(BdOutreachFollowup.id))
            .filter(BdOutreachFollowup.status == "pending")
            .scalar()
            or 0
        )
        return {
            "emails_sent_today": emails_today,
            "emails_sent_this_month": emails_month,
            "replies_received": replies,
            "positive_responses": positive,
            "followups_pending": followups_pending,
        }

    def ops_snapshot(self) -> dict:
        active = (
            self.db.query(func.count(BdOpsClient.id))
            .filter(BdOpsClient.stage != "completed")
            .scalar()
            or 0
        )
        onboarding = (
            self.db.query(func.count(BdOpsClient.id))
            .filter(BdOpsClient.stage.in_(["handoff_pending", "onboarding"]))
            .scalar()
            or 0
        )
        execution = (
            self.db.query(func.count(BdOpsClient.id))
            .filter(BdOpsClient.stage.in_(["planning", "execution"]))
            .scalar()
            or 0
        )
        delayed = (
            self.db.query(func.count(BdOpsClient.id))
            .filter(BdOpsClient.is_delayed == True)  # noqa: E712
            .scalar()
            or 0
        )
        return {
            "active_clients": active,
            "onboarding": onboarding,
            "in_execution": execution,
            "delayed_pending": delayed,
        }
