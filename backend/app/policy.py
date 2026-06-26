from __future__ import annotations

import re
from datetime import datetime
from zoneinfo import ZoneInfo

from .schemas import Client, Phase


DISCLAIMER = "Disregard this message if you have already availed of the service."


def manila_now() -> datetime:
    return datetime.now(ZoneInfo("Asia/Manila"))


def active_phase(now: datetime) -> Phase | None:
    if now.month <= 3:
        return "Q1"
    if now.month <= 6:
        return "Q2"
    if now.month <= 9:
        return "Q3"
    return None


def is_quiet_hours(now: datetime) -> bool:
    return now.hour >= 21 or now.hour < 7


def is_overdue(client: Client, year: int) -> bool:
    return not client.fpa_availed and (client.last_visit_date is None or client.last_visit_date.year < year)


def valid_philippine_mobile(number: str) -> bool:
    normalized = re.sub(r"[\s()-]", "", number)
    return bool(re.fullmatch(r"(?:\+63|63|0)9\d{9}", normalized))


def eligibility_reasons(client: Client, phase: Phase, year: int, limit: int) -> list[str]:
    reasons: list[str] = []
    if client.fpa_availed and client.fpa_year == year:
        reasons.append("Annual FPA already availed")
    if client.opt_out:
        reasons.append("Client opted out of SMS")
    if not client.sms_consent:
        reasons.append("No recorded SMS consent")
    if client.reminder_count(phase) >= limit:
        reasons.append(f"{phase} reminder limit reached")
    if not client.contact_number:
        reasons.append("No contact number")
    elif not valid_philippine_mobile(client.contact_number):
        reasons.append("Invalid Philippine mobile number")
    return reasons
