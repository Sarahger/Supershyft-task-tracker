"""BD & Ops domain models — additive CRM/ops tables linked to existing users/tasks/clients."""

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.db.base import Base


def utcnow():
    return datetime.now(timezone.utc)

bd_lead_collaborators = Table(
    "bd_lead_collaborators",
    Base.metadata,
    Column("lead_id", Integer, ForeignKey("bd_leads.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
)

bd_partnership_collaborators = Table(
    "bd_partnership_collaborators",
    Base.metadata,
    Column(
        "partnership_id",
        Integer,
        ForeignKey("bd_partnerships.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
)

bd_lead_tasks = Table(
    "bd_lead_tasks",
    Base.metadata,
    Column("lead_id", Integer, ForeignKey("bd_leads.id", ondelete="CASCADE"), primary_key=True),
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
)

bd_partnership_tasks = Table(
    "bd_partnership_tasks",
    Base.metadata,
    Column(
        "partnership_id",
        Integer,
        ForeignKey("bd_partnerships.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
)

bd_ops_client_tasks = Table(
    "bd_ops_client_tasks",
    Base.metadata,
    Column(
        "ops_client_id",
        Integer,
        ForeignKey("bd_ops_clients.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("task_id", Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
)


class BdLead(Base):
    __tablename__ = "bd_leads"
    __table_args__ = (
        Index("ix_bd_leads_stage", "stage"),
        Index("ix_bd_leads_owner_id", "owner_id"),
        Index("ix_bd_leads_company_name", "company_name"),
        Index("ix_bd_leads_next_follow_up", "next_follow_up_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String(200), nullable=False)
    contact_person = Column(String(200), nullable=True)
    designation = Column(String(150), nullable=True)
    email = Column(String(255), nullable=True)
    phone = Column(String(50), nullable=True)
    industry = Column(String(150), nullable=True)
    lead_source = Column(String(50), nullable=False, default="other")
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    priority = Column(String(20), nullable=False, default="medium")
    stage = Column(String(50), nullable=False, default="new")
    next_follow_up_date = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    last_activity_at = Column(DateTime(timezone=True), nullable=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="SET NULL"), nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    owner = relationship("User", foreign_keys=[owner_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    client = relationship("Client", foreign_keys=[client_id])
    collaborators = relationship("User", secondary=bd_lead_collaborators)
    tasks = relationship("Task", secondary=bd_lead_tasks)
    activities = relationship(
        "BdActivity",
        back_populates="lead",
        cascade="all, delete-orphan",
        foreign_keys="BdActivity.lead_id",
    )
    documents = relationship(
        "BdDocument",
        back_populates="lead",
        cascade="all, delete-orphan",
        foreign_keys="BdDocument.lead_id",
    )


class BdPartnership(Base):
    __tablename__ = "bd_partnerships"
    __table_args__ = (
        Index("ix_bd_partnerships_status", "status"),
        Index("ix_bd_partnerships_owner_id", "owner_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    organisation_name = Column(String(200), nullable=False)
    contact_person = Column(String(200), nullable=True)
    contact_details = Column(Text, nullable=True)
    category = Column(String(100), nullable=True)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(50), nullable=False, default="potential")
    agreement_status = Column(String(100), nullable=True)
    start_date = Column(Date, nullable=True)
    renewal_date = Column(Date, nullable=True)
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    owner = relationship("User", foreign_keys=[owner_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    collaborators = relationship("User", secondary=bd_partnership_collaborators)
    tasks = relationship("Task", secondary=bd_partnership_tasks)
    documents = relationship(
        "BdDocument",
        back_populates="partnership",
        cascade="all, delete-orphan",
        foreign_keys="BdDocument.partnership_id",
    )


class BdOpsClient(Base):
    __tablename__ = "bd_ops_clients"
    __table_args__ = (
        Index("ix_bd_ops_clients_stage", "stage"),
        Index("ix_bd_ops_clients_ops_owner_id", "ops_owner_id"),
        UniqueConstraint("client_id", name="uq_bd_ops_clients_client_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    lead_id = Column(Integer, ForeignKey("bd_leads.id", ondelete="SET NULL"), nullable=True)
    company_name = Column(String(200), nullable=False)
    primary_contact = Column(String(200), nullable=True)
    contact_email = Column(String(255), nullable=True)
    contact_phone = Column(String(50), nullable=True)
    stage = Column(String(50), nullable=False, default="handoff_pending")
    is_delayed = Column(Boolean, default=False, nullable=False)
    ops_owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    bd_owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    agreed_service = Column(Text, nullable=True)
    commercial_notes = Column(Text, nullable=True)
    expected_start_date = Column(Date, nullable=True)
    start_date = Column(Date, nullable=True)
    special_requirements = Column(Text, nullable=True)
    handoff_status = Column(String(30), nullable=False, default="pending_ack")
    issue_status = Column(String(30), nullable=True)
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    client = relationship("Client", foreign_keys=[client_id])
    lead = relationship("BdLead", foreign_keys=[lead_id])
    ops_owner = relationship("User", foreign_keys=[ops_owner_id])
    bd_owner = relationship("User", foreign_keys=[bd_owner_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    tasks = relationship("Task", secondary=bd_ops_client_tasks)
    documents = relationship(
        "BdDocument",
        back_populates="ops_client",
        cascade="all, delete-orphan",
        foreign_keys="BdDocument.ops_client_id",
    )


class BdActivity(Base):
    __tablename__ = "bd_activities"
    __table_args__ = (Index("ix_bd_activities_lead_id", "lead_id"),)

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("bd_leads.id", ondelete="CASCADE"), nullable=True)
    partnership_id = Column(
        Integer, ForeignKey("bd_partnerships.id", ondelete="CASCADE"), nullable=True
    )
    ops_client_id = Column(
        Integer, ForeignKey("bd_ops_clients.id", ondelete="CASCADE"), nullable=True
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    activity_type = Column(String(50), nullable=False)
    description = Column(Text, nullable=False)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    lead = relationship("BdLead", back_populates="activities", foreign_keys=[lead_id])
    user = relationship("User", foreign_keys=[user_id])


class BdDocument(Base):
    __tablename__ = "bd_documents"
    __table_args__ = (Index("ix_bd_documents_entity", "entity_type", "entity_id"),)

    id = Column(Integer, primary_key=True, index=True)
    entity_type = Column(String(30), nullable=False)
    entity_id = Column(Integer, nullable=False)
    lead_id = Column(Integer, ForeignKey("bd_leads.id", ondelete="CASCADE"), nullable=True)
    partnership_id = Column(
        Integer, ForeignKey("bd_partnerships.id", ondelete="CASCADE"), nullable=True
    )
    ops_client_id = Column(
        Integer, ForeignKey("bd_ops_clients.id", ondelete="CASCADE"), nullable=True
    )
    work_vault_resource_id = Column(
        Integer, ForeignKey("work_vault_resources.id", ondelete="SET NULL"), nullable=True
    )
    uploaded_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    attachment_type = Column(String(20), nullable=False, default="file")
    filename = Column(String(500), nullable=True)
    file_path = Column(String(1000), nullable=True)
    file_size = Column(Integer, nullable=True)
    mime_type = Column(String(200), nullable=True)
    url = Column(String(2000), nullable=True)
    title = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    lead = relationship("BdLead", back_populates="documents", foreign_keys=[lead_id])
    partnership = relationship(
        "BdPartnership", back_populates="documents", foreign_keys=[partnership_id]
    )
    ops_client = relationship(
        "BdOpsClient", back_populates="documents", foreign_keys=[ops_client_id]
    )
    uploader = relationship("User", foreign_keys=[uploaded_by_id])
    work_vault_resource = relationship("WorkVaultResource", foreign_keys=[work_vault_resource_id])


class BdOutreachEmail(Base):
    """Manual or future-synced outreach email activity (no live inbox sync in v1)."""

    __tablename__ = "bd_outreach_emails"
    __table_args__ = (
        Index("ix_bd_outreach_sent_at", "sent_at"),
        Index("ix_bd_outreach_sender_id", "sender_user_id"),
        Index("ix_bd_outreach_status", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("bd_leads.id", ondelete="SET NULL"), nullable=True)
    company_name = Column(String(200), nullable=True)
    contact_name = Column(String(200), nullable=True)
    sender_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    recipient = Column(String(255), nullable=False)
    subject = Column(String(500), nullable=False)
    sent_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    status = Column(String(40), nullable=False, default="sent")
    direction = Column(String(20), nullable=False, default="outbound")
    is_positive_reply = Column(Boolean, default=False, nullable=False)
    provider = Column(String(40), nullable=True)
    provider_message_id = Column(String(255), nullable=True)
    provider_thread_id = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    lead = relationship("BdLead", foreign_keys=[lead_id])
    sender = relationship("User", foreign_keys=[sender_user_id])


class BdOutreachFollowup(Base):
    __tablename__ = "bd_outreach_followups"
    __table_args__ = (
        Index("ix_bd_followups_next_date", "next_follow_up_date"),
        Index("ix_bd_followups_status", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("bd_leads.id", ondelete="SET NULL"), nullable=True)
    outreach_email_id = Column(
        Integer, ForeignKey("bd_outreach_emails.id", ondelete="SET NULL"), nullable=True
    )
    company_name = Column(String(200), nullable=True)
    contact_name = Column(String(200), nullable=True)
    assigned_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    last_contact_date = Column(DateTime(timezone=True), nullable=True)
    next_follow_up_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), nullable=False, default="pending")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    lead = relationship("BdLead", foreign_keys=[lead_id])
    assigned_user = relationship("User", foreign_keys=[assigned_user_id])
    outreach_email = relationship("BdOutreachEmail", foreign_keys=[outreach_email_id])


class BdEmailConnection(Base):
    """Placeholder for future Gmail / Microsoft 365 OAuth connections."""

    __tablename__ = "bd_email_connections"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", "account_email", name="uq_bd_email_connection"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider = Column(String(40), nullable=False)
    account_email = Column(String(255), nullable=False)
    connection_status = Column(String(40), nullable=False, default="disconnected")
    is_shared_inbox = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", foreign_keys=[user_id])
