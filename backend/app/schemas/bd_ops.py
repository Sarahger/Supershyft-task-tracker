from datetime import date, datetime

from pydantic import BaseModel, Field


class UserBriefOut(BaseModel):
    id: int
    first_name: str
    last_name: str
    email: str
    role: str | None = None
    profile_picture: str | None = None
    job_title: str | None = None

    model_config = {"from_attributes": True}


class BdLeadCreate(BaseModel):
    company_name: str = Field(..., min_length=1, max_length=200)
    contact_person: str | None = None
    designation: str | None = None
    email: str | None = None
    phone: str | None = None
    industry: str | None = None
    lead_source: str = "other"
    owner_id: int | None = None
    collaborator_ids: list[int] = []
    priority: str = "medium"
    stage: str = "new"
    next_follow_up_date: datetime | None = None
    notes: str | None = None
    force_create: bool = False


class BdLeadUpdate(BaseModel):
    company_name: str | None = Field(None, min_length=1, max_length=200)
    contact_person: str | None = None
    designation: str | None = None
    email: str | None = None
    phone: str | None = None
    industry: str | None = None
    lead_source: str | None = None
    owner_id: int | None = None
    collaborator_ids: list[int] | None = None
    priority: str | None = None
    stage: str | None = None
    next_follow_up_date: datetime | None = None
    notes: str | None = None


class BdLeadStageUpdate(BaseModel):
    stage: str


class BdPartnershipCreate(BaseModel):
    organisation_name: str = Field(..., min_length=1, max_length=200)
    contact_person: str | None = None
    contact_details: str | None = None
    category: str | None = None
    owner_id: int | None = None
    collaborator_ids: list[int] = []
    status: str = "potential"
    agreement_status: str | None = None
    start_date: date | None = None
    renewal_date: date | None = None
    notes: str | None = None


class BdPartnershipUpdate(BaseModel):
    organisation_name: str | None = Field(None, min_length=1, max_length=200)
    contact_person: str | None = None
    contact_details: str | None = None
    category: str | None = None
    owner_id: int | None = None
    collaborator_ids: list[int] | None = None
    status: str | None = None
    agreement_status: str | None = None
    start_date: date | None = None
    renewal_date: date | None = None
    notes: str | None = None


class BdLinkedTaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    description: str | None = None
    priority: str = "medium"
    due_date: datetime | None = None
    estimated_hours: float = Field(..., gt=0)
    assignee_ids: list[int] = []
    department_ids: list[int] = []
    client_id: int | None = None


class BdDocumentLinkCreate(BaseModel):
    work_vault_resource_id: int | None = None
    url: str | None = None
    title: str | None = None


class BdOutreachEmailCreate(BaseModel):
    lead_id: int | None = None
    company_name: str | None = None
    contact_name: str | None = None
    recipient: str = Field(..., min_length=1, max_length=255)
    subject: str = Field(..., min_length=1, max_length=500)
    sent_at: datetime | None = None
    status: str = "sent"
    is_positive_reply: bool = False
    notes: str | None = None


class BdOutreachEmailUpdate(BaseModel):
    status: str | None = None
    is_positive_reply: bool | None = None
    notes: str | None = None
    lead_id: int | None = None


class BdFollowupCreate(BaseModel):
    lead_id: int | None = None
    outreach_email_id: int | None = None
    company_name: str | None = None
    contact_name: str | None = None
    assigned_user_id: int | None = None
    last_contact_date: datetime | None = None
    next_follow_up_date: datetime | None = None
    notes: str | None = None


class BdFollowupUpdate(BaseModel):
    status: str | None = None
    next_follow_up_date: datetime | None = None
    assigned_user_id: int | None = None
    notes: str | None = None


class BdHandoffCreate(BaseModel):
    lead_id: int
    ops_owner_id: int | None = None
    agreed_service: str | None = None
    commercial_notes: str | None = None
    expected_start_date: date | None = None
    special_requirements: str | None = None
    primary_contact: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None


class BdOpsClientUpdate(BaseModel):
    stage: str | None = None
    is_delayed: bool | None = None
    ops_owner_id: int | None = None
    start_date: date | None = None
    expected_start_date: date | None = None
    agreed_service: str | None = None
    commercial_notes: str | None = None
    special_requirements: str | None = None
    issue_status: str | None = None
    notes: str | None = None
    primary_contact: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None
