"""BD & Ops API — gated to admins, managers, and BD/Operations members."""

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import require_bd_ops_access
from app.db.database import get_db
from app.models import User
from app.models.bd_ops import BdDocument, BdLead, BdOpsClient, BdOutreachEmail, BdOutreachFollowup, BdPartnership
from app.schemas.bd_ops import (
    BdDocumentLinkCreate,
    BdFollowupCreate,
    BdFollowupUpdate,
    BdHandoffCreate,
    BdLeadCreate,
    BdLeadStageUpdate,
    BdLeadUpdate,
    BdLinkedTaskCreate,
    BdOpsClientUpdate,
    BdOutreachEmailCreate,
    BdOutreachEmailUpdate,
    BdPartnershipCreate,
    BdPartnershipUpdate,
)
from app.schemas.common import APIResponse
from app.services.bd_ops_service import BdOpsService, _doc_out
from app.services.storage import StorageError, store_file
from app.services.task_service import TaskService

router = APIRouter(prefix="/bd-ops", tags=["bd-ops"])


def _svc(db: Session) -> BdOpsService:
    return BdOpsService(db)


# ── access / overview ───────────────────────────────────────────


@router.get("/access")
def check_access(current_user: User = Depends(require_bd_ops_access)):
    return APIResponse(
        data={
            "allowed": True,
            "user_id": current_user.id,
            "role": current_user.role,
            "departments": [{"id": d.id, "name": d.name} for d in (current_user.departments or [])],
        }
    )


@router.get("/overview")
def get_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    return APIResponse(data=_svc(db).overview())


# ── leads ───────────────────────────────────────────────────────


@router.get("/leads")
def list_leads(
    search: str | None = None,
    stage: str | None = None,
    owner_id: int | None = None,
    priority: str | None = None,
    follow_up_before: datetime | None = None,
    follow_up_after: datetime | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    leads = svc.list_leads(
        search=search,
        stage=stage,
        owner_id=owner_id,
        priority=priority,
        follow_up_before=follow_up_before,
        follow_up_after=follow_up_after,
    )
    return APIResponse(data=[svc.format_lead(l) for l in leads])


@router.get("/leads/check-duplicates")
def check_lead_duplicates(
    company_name: str = Query(..., min_length=1),
    email: str | None = None,
    contact_person: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    dupes = svc.find_duplicate_leads(
        company_name=company_name, email=email, contact_person=contact_person
    )
    return APIResponse(data=[svc.format_lead(l) for l in dupes])


@router.post("/leads")
def create_lead(
    data: BdLeadCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    try:
        lead, duplicates = svc.create_lead(data.model_dump(), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if duplicates and lead is None:
        return APIResponse(
            success=False,
            message="Potential duplicate leads found",
            data={"duplicates": [svc.format_lead(l) for l in duplicates]},
        )
    return APIResponse(data=svc.format_lead(lead, detail=True), message="Lead created")


@router.get("/leads/{lead_id}")
def get_lead(
    lead_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    lead = svc.get_lead(lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return APIResponse(data=svc.format_lead(lead, detail=True))


@router.put("/leads/{lead_id}")
def update_lead(
    lead_id: int,
    data: BdLeadUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    lead = svc.get_lead(lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    try:
        lead = svc.update_lead(lead, data.model_dump(exclude_unset=True), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_lead(lead, detail=True), message="Lead updated")


@router.patch("/leads/{lead_id}/stage")
def update_lead_stage(
    lead_id: int,
    data: BdLeadStageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    lead = svc.get_lead(lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    try:
        lead = svc.update_lead(lead, {"stage": data.stage}, current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_lead(lead, detail=True), message="Stage updated")


@router.delete("/leads/{lead_id}")
def delete_lead(
    lead_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    lead = db.query(BdLead).filter(BdLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    svc.delete_lead(lead)
    return APIResponse(message="Lead deleted")


@router.post("/leads/{lead_id}/tasks")
def create_lead_task(
    lead_id: int,
    data: BdLinkedTaskCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    lead = svc.get_lead(lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    try:
        task = svc.link_task_to_lead(lead, data.model_dump(), current_user)
    except Exception as exc:
        from fastapi import HTTPException as FastHTTPException
        if isinstance(exc, FastHTTPException):
            raise
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=TaskService(db).task_to_list_dict(task), message="Task created and linked")


# ── partnerships ────────────────────────────────────────────────


@router.get("/partnerships")
def list_partnerships(
    search: str | None = None,
    status: str | None = None,
    owner_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    rows = svc.list_partnerships(search=search, status=status, owner_id=owner_id)
    return APIResponse(data=[svc.format_partnership(p) for p in rows])


@router.post("/partnerships")
def create_partnership(
    data: BdPartnershipCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    try:
        p = svc.create_partnership(data.model_dump(), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_partnership(p, detail=True), message="Partnership created")


@router.get("/partnerships/{partnership_id}")
def get_partnership(
    partnership_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    p = svc.get_partnership(partnership_id)
    if not p:
        raise HTTPException(status_code=404, detail="Partnership not found")
    return APIResponse(data=svc.format_partnership(p, detail=True))


@router.put("/partnerships/{partnership_id}")
def update_partnership(
    partnership_id: int,
    data: BdPartnershipUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    p = svc.get_partnership(partnership_id)
    if not p:
        raise HTTPException(status_code=404, detail="Partnership not found")
    try:
        p = svc.update_partnership(p, data.model_dump(exclude_unset=True), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_partnership(p, detail=True), message="Partnership updated")


@router.delete("/partnerships/{partnership_id}")
def delete_partnership(
    partnership_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    p = db.query(BdPartnership).filter(BdPartnership.id == partnership_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Partnership not found")
    svc.delete_partnership(p)
    return APIResponse(message="Partnership deleted")


@router.post("/partnerships/{partnership_id}/tasks")
def create_partnership_task(
    partnership_id: int,
    data: BdLinkedTaskCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    p = svc.get_partnership(partnership_id)
    if not p:
        raise HTTPException(status_code=404, detail="Partnership not found")
    task = svc.link_task_to_partnership(p, data.model_dump(), current_user)
    return APIResponse(data=TaskService(db).task_to_list_dict(task), message="Task created and linked")


# ── documents ───────────────────────────────────────────────────


@router.post("/documents/{entity_type}/{entity_id}")
async def upload_document(
    entity_type: str,
    entity_id: int,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    if entity_type not in ("lead", "partnership", "ops_client"):
        raise HTTPException(status_code=400, detail="Invalid entity type")
    svc = _svc(db)
    if entity_type == "lead" and not db.query(BdLead).filter(BdLead.id == entity_id).first():
        raise HTTPException(status_code=404, detail="Lead not found")
    if entity_type == "partnership" and not db.query(BdPartnership).filter(BdPartnership.id == entity_id).first():
        raise HTTPException(status_code=404, detail="Partnership not found")
    if entity_type == "ops_client" and not db.query(BdOpsClient).filter(BdOpsClient.id == entity_id).first():
        raise HTTPException(status_code=404, detail="Ops client not found")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE:
        raise HTTPException(status_code=400, detail="File too large")
    oidc_token = request.headers.get("x-vercel-oidc-token")
    try:
        file_path, public_url = await store_file(
            content,
            file.filename or "file",
            file.content_type,
            oidc_token=oidc_token,
        )
    except StorageError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    doc = svc.add_document(
        entity_type=entity_type,
        entity_id=entity_id,
        uploader=current_user,
        filename=file.filename,
        file_path=file_path,
        file_size=len(content),
        mime_type=file.content_type,
        title=file.filename,
        url=public_url,
    )
    return APIResponse(data=_doc_out(doc), message="Document uploaded")


@router.post("/documents/{entity_type}/{entity_id}/link")
def link_document(
    entity_type: str,
    entity_id: int,
    data: BdDocumentLinkCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    if entity_type not in ("lead", "partnership", "ops_client"):
        raise HTTPException(status_code=400, detail="Invalid entity type")
    if not data.work_vault_resource_id and not data.url:
        raise HTTPException(status_code=400, detail="Provide work_vault_resource_id or url")
    svc = _svc(db)
    doc = svc.add_document(
        entity_type=entity_type,
        entity_id=entity_id,
        uploader=current_user,
        work_vault_resource_id=data.work_vault_resource_id,
        url=data.url,
        title=data.title,
    )
    return APIResponse(data=_doc_out(doc), message="Document linked")


@router.delete("/documents/{document_id}")
def delete_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    doc = db.query(BdDocument).filter(BdDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    db.delete(doc)
    db.commit()
    return APIResponse(message="Document deleted")


# ── outreach ────────────────────────────────────────────────────


@router.get("/outreach/snapshot")
def outreach_snapshot(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    return APIResponse(data=_svc(db).outreach_snapshot())


@router.get("/outreach/connection")
def outreach_connection(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    return APIResponse(data=_svc(db).email_connection_status(current_user))


@router.get("/outreach/emails")
def list_outreach_emails(
    sender_user_id: int | None = None,
    status: str | None = None,
    company: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    rows = svc.list_outreach(
        sender_user_id=sender_user_id,
        status=status,
        company=company,
        date_from=date_from,
        date_to=date_to,
    )
    return APIResponse(data=[svc.format_outreach(e) for e in rows])


@router.post("/outreach/emails")
def create_outreach_email(
    data: BdOutreachEmailCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    try:
        email = svc.create_outreach(data.model_dump(), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_outreach(email), message="Outreach logged")


@router.patch("/outreach/emails/{email_id}")
def update_outreach_email(
    email_id: int,
    data: BdOutreachEmailUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    email = db.query(BdOutreachEmail).filter(BdOutreachEmail.id == email_id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Outreach email not found")
    try:
        email = svc.update_outreach(email, data.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_outreach(email), message="Outreach updated")


@router.get("/outreach/followups")
def list_followups(
    status: str | None = "pending",
    assigned_user_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    rows = svc.list_followups(status=status, assigned_user_id=assigned_user_id)
    return APIResponse(data=[svc.format_followup(f) for f in rows])


@router.post("/outreach/followups")
def create_followup(
    data: BdFollowupCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    f = svc.create_followup(data.model_dump(), current_user)
    return APIResponse(data=svc.format_followup(f), message="Follow-up created")


@router.patch("/outreach/followups/{followup_id}")
def update_followup(
    followup_id: int,
    data: BdFollowupUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    f = db.query(BdOutreachFollowup).filter(BdOutreachFollowup.id == followup_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    try:
        f = svc.update_followup(f, data.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_followup(f), message="Follow-up updated")


# ── operations ──────────────────────────────────────────────────


@router.get("/operations/snapshot")
def ops_snapshot(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    return APIResponse(data=_svc(db).ops_snapshot())


@router.get("/operations/clients")
def list_ops_clients(
    stage: str | None = None,
    ops_owner_id: int | None = None,
    delayed_only: bool | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    rows = svc.list_ops_clients(
        stage=stage, ops_owner_id=ops_owner_id, delayed_only=delayed_only, search=search
    )
    return APIResponse(data=[svc.format_ops_client(c) for c in rows])


@router.get("/operations/clients/{ops_client_id}")
def get_ops_client(
    ops_client_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    oc = svc.get_ops_client(ops_client_id)
    if not oc:
        raise HTTPException(status_code=404, detail="Ops client not found")
    return APIResponse(data=svc.format_ops_client(oc, detail=True))


@router.post("/operations/handoff")
def initiate_handoff(
    data: BdHandoffCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    try:
        oc = svc.initiate_handoff(data.model_dump(), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_ops_client(oc, detail=True), message="Handoff initiated")


@router.put("/operations/clients/{ops_client_id}")
def update_ops_client(
    ops_client_id: int,
    data: BdOpsClientUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    oc = svc.get_ops_client(ops_client_id)
    if not oc:
        raise HTTPException(status_code=404, detail="Ops client not found")
    try:
        oc = svc.update_ops_client(oc, data.model_dump(exclude_unset=True), current_user)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return APIResponse(data=svc.format_ops_client(oc, detail=True), message="Client updated")


@router.post("/operations/clients/{ops_client_id}/acknowledge")
def acknowledge_handoff(
    ops_client_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    oc = svc.get_ops_client(ops_client_id)
    if not oc:
        raise HTTPException(status_code=404, detail="Ops client not found")
    oc = svc.acknowledge_handoff(oc, current_user)
    return APIResponse(data=svc.format_ops_client(oc, detail=True), message="Handoff acknowledged")


@router.post("/operations/clients/{ops_client_id}/tasks")
def create_ops_task(
    ops_client_id: int,
    data: BdLinkedTaskCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_bd_ops_access),
):
    svc = _svc(db)
    oc = svc.get_ops_client(ops_client_id)
    if not oc:
        raise HTTPException(status_code=404, detail="Ops client not found")
    task = svc.link_task_to_ops(oc, data.model_dump(), current_user)
    return APIResponse(data=TaskService(db).task_to_list_dict(task), message="Task created and linked")
