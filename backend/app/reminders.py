from __future__ import annotations

from collections.abc import Callable
from datetime import datetime

from fastapi import HTTPException, status

from .config import Settings
from .integrations import FALLBACK_TEMPLATES, SemaphoreGateway
from .policy import DISCLAIMER, active_phase, eligibility_reasons, is_overdue, is_quiet_hours, manila_now
from .repository import ClientRepository, make_log
from .schemas import Phase, PreviewItem, PreviewResponse, SendResponse


class ReminderService:
    def __init__(
        self,
        settings: Settings,
        repository: ClientRepository,
        sms: SemaphoreGateway,
        clock: Callable[[], datetime] = manila_now,
    ) -> None:
        self.settings = settings
        self.repository = repository
        self.sms = sms
        self.clock = clock

    def _message(self, client, phase: Phase, template: str | None) -> str:
        selected = template or FALLBACK_TEMPLATES[phase][client.preferred_language]
        if "{name}" not in selected:
            selected = f"{selected} {{name}}"
        if DISCLAIMER not in selected:
            selected = f"{selected.rstrip()} {DISCLAIMER}"
        return selected.replace("{name}", client.name)

    def preview(
        self, phase: Phase, client_ids: list[str] | None = None, template: str | None = None
    ) -> PreviewResponse:
        now = self.clock()
        selected_ids = set(client_ids or [])
        clients = self.repository.list_clients()
        if selected_ids:
            clients = [client for client in clients if client.id in selected_ids]
        items: list[PreviewItem] = []
        for client in clients:
            reasons = eligibility_reasons(
                client, phase, now.year, self.settings.max_reminders_per_quarter
            )
            items.append(
                PreviewItem(
                    client=client,
                    eligible=not reasons,
                    reasons=reasons,
                    overdue=is_overdue(client, now.year),
                    personalized_message=self._message(client, phase, template),
                )
            )
        return PreviewResponse(
            phase=phase,
            active_phase=active_phase(now),
            quiet_hours_blocked=is_quiet_hours(now),
            items=items,
            eligible_count=sum(item.eligible for item in items),
        )

    async def send(
        self, phase: Phase, client_ids: list[str] | None = None, template: str | None = None
    ) -> SendResponse:
        now = self.clock()
        if is_quiet_hours(now):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="SMS sending is blocked between 9:00 PM and 7:00 AM Asia/Manila.",
            )
        if active_phase(now) != phase:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{phase} reminders cannot be sent during the current campaign period.",
            )
        preview = self.preview(phase, client_ids, template)
        logs = []
        for item in preview.items:
            if not item.eligible:
                continue
            result = await self.sms.send(
                item.client.contact_number, item.personalized_message
            )
            log = make_log(
                item.client,
                phase,
                item.personalized_message,
                result.status,
                now,
                result.message_id,
            )
            self.repository.append_log(log)
            if self.settings.demo_mode or (not self.settings.sms_dry_run and result.status != "failed"):
                self.repository.record_reminder(item.client, phase, now)
            logs.append(log)
        return SendResponse(
            phase=phase,
            sent_count=len(logs),
            skipped_count=len(preview.items) - len(logs),
            logs=logs,
        )
