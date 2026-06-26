from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


Phase = Literal["Q1", "Q2", "Q3"]
Language = Literal["English", "Tagalog"]
Role = Literal["admin", "staff"]
ConsentMethod = Literal["Written", "Verbal", "Digital", "Imported with approval"]


class User(BaseModel):
    username: str
    role: Role
    display_name: str


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: User


class Client(BaseModel):
    id: str
    name: str
    contact_number: str
    birthday: date | None = None
    last_visit_date: date | None = None
    fpa_year: int | None = None
    fpa_availed: bool = False
    status: str = "Not Availed"
    sms_consent: bool = False
    consent_recorded_at: datetime | None = None
    consent_method: ConsentMethod | None = None
    opt_out: bool = False
    preferred_language: Language = "English"
    q1_reminders: int = 0
    q2_reminders: int = 0
    q3_reminders: int = 0
    last_reminder_at: datetime | None = None

    def reminder_count(self, phase: Phase) -> int:
        return {
            "Q1": self.q1_reminders,
            "Q2": self.q2_reminders,
            "Q3": self.q3_reminders,
        }[phase]


class OptOutRequest(BaseModel):
    opt_out: bool


class ConsentRequest(BaseModel):
    sms_consent: bool
    consent_method: ConsentMethod | None = None


class DeliveryLog(BaseModel):
    id: str
    timestamp: datetime
    client_id: str
    client_name: str
    phase: Phase
    message: str
    delivery_status: str
    message_id: str | None = None


class PreviewRequest(BaseModel):
    phase: Phase
    client_ids: list[str] = Field(default_factory=list)
    message_template: str | None = Field(default=None, max_length=420)


class PreviewItem(BaseModel):
    client: Client
    eligible: bool
    reasons: list[str]
    overdue: bool
    personalized_message: str


class PreviewResponse(BaseModel):
    phase: Phase
    active_phase: Phase | None
    quiet_hours_blocked: bool
    items: list[PreviewItem]
    eligible_count: int


class SendResponse(BaseModel):
    phase: Phase
    sent_count: int
    skipped_count: int
    logs: list[DeliveryLog]


class TemplateRequest(BaseModel):
    phase: Phase


class TemplateResponse(BaseModel):
    phase: Phase
    templates: dict[Language, str]
    generated_by: str


class DashboardResponse(BaseModel):
    total_clients: int
    availed: int
    not_availed: int
    opted_out: int
    consented: int
    overdue: int
    reminders_by_phase: dict[Phase, int]
    active_phase: Phase | None
    recent_logs: list[DeliveryLog]


class ReadinessCheck(BaseModel):
    key: str
    label: str
    complete: bool
    detail: str


class ReadinessResponse(BaseModel):
    mode: str
    live_sms_enabled: bool
    ready_for_live_sms: bool
    checks: list[ReadinessCheck]
