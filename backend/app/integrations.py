from __future__ import annotations

import json
from dataclasses import dataclass
from uuid import uuid4

import httpx

from .config import Settings
from .policy import DISCLAIMER
from .schemas import Language, Phase


FALLBACK_TEMPLATES: dict[Phase, dict[Language, str]] = {
    "Q1": {
        "English": "Hello {name}, USM Hospital invites you for your annual PhilHealth FPA. Please visit at your convenience. "
        + DISCLAIMER,
        "Tagalog": "Magandang araw, {name}. Inaanyayahan kayo ng USM Hospital para sa taunang PhilHealth FPA. "
        + DISCLAIMER,
    },
    "Q2": {
        "English": "Hello {name}, this is a follow-up reminder to complete your annual PhilHealth FPA at USM Hospital. "
        + DISCLAIMER,
        "Tagalog": "Magandang araw, {name}. Paalala po na kumpletuhin ang inyong taunang PhilHealth FPA sa USM Hospital. "
        + DISCLAIMER,
    },
    "Q3": {
        "English": "Hello {name}, final reminder: please visit USM Hospital soon to complete your annual PhilHealth FPA. "
        + DISCLAIMER,
        "Tagalog": "Magandang araw, {name}. Huling paalala: bumisita sa USM Hospital para sa taunang PhilHealth FPA. "
        + DISCLAIMER,
    },
}


@dataclass
class SmsResult:
    message_id: str | None
    status: str


class SemaphoreGateway:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.url = "https://api.semaphore.co/api/v4/messages"

    async def send(self, number: str, message: str) -> SmsResult:
        if self.settings.demo_mode:
            return SmsResult(message_id=f"demo-{uuid4().hex[:10]}", status="simulated")
        if self.settings.sms_dry_run:
            return SmsResult(message_id=None, status="dry_run")
        if not self.settings.live_sms_enabled:
            raise RuntimeError("Live SMS release is disabled.")
        if not self.settings.semaphore_api_key:
            raise RuntimeError("SEMAPHORE_API_KEY is not configured.")
        data = {
            "apikey": self.settings.semaphore_api_key,
            "number": number,
            "message": message,
            "sendername": self.settings.semaphore_sender_name,
        }
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(self.url, data=data)
            response.raise_for_status()
            result = response.json()
        payload = result[0] if isinstance(result, list) else result
        return SmsResult(
            message_id=str(payload.get("message_id", "")) or None,
            status=str(payload.get("status", "pending")).lower(),
        )

    async def statuses(self) -> dict[str, str]:
        if self.settings.demo_mode or self.settings.sms_dry_run or not self.settings.semaphore_api_key:
            return {}
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                self.url, params={"apikey": self.settings.semaphore_api_key, "limit": 100}
            )
            response.raise_for_status()
            rows = response.json()
        return {
            str(row["message_id"]): str(row.get("status", "pending")).lower()
            for row in rows
            if row.get("message_id")
        }


class ClaudeTemplateGenerator:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def generate(self, phase: Phase) -> tuple[dict[Language, str], str]:
        if not self.settings.anthropic_api_key:
            return FALLBACK_TEMPLATES[phase], "approved defaults"
        prompt = (
            "Generate two concise patient SMS reminder templates for USM Hospital's annual "
            f"PhilHealth FPA retention campaign, phase {phase}. Return JSON only with keys "
            '"English" and "Tagalog". Each value must contain the literal placeholder '
            "'{name}', be professional, avoid medical details, and end with the exact English "
            f'disclaimer: "{DISCLAIMER}" Do not include client data.'
        )
        body = {
            "model": self.settings.anthropic_model,
            "max_tokens": 600,
            "messages": [{"role": "user", "content": prompt}],
        }
        headers = {
            "x-api-key": self.settings.anthropic_api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(
                    "https://api.anthropic.com/v1/messages", headers=headers, json=body
                )
                response.raise_for_status()
            text = response.json()["content"][0]["text"].strip().removeprefix("```json").removesuffix("```").strip()
            templates = json.loads(text)
            validated: dict[Language, str] = {}
            for language in ("English", "Tagalog"):
                value = str(templates[language])
                if "{name}" not in value or DISCLAIMER not in value:
                    raise ValueError("Generated message lacks required content.")
                validated[language] = value
            return validated, "Claude API"
        except (httpx.HTTPError, KeyError, TypeError, ValueError, json.JSONDecodeError):
            return FALLBACK_TEMPLATES[phase], "approved defaults (Claude unavailable)"
