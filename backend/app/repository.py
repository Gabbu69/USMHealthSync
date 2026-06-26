from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from threading import Lock
from typing import Protocol
from uuid import uuid4

from .config import Settings
from .schemas import Client, ConsentMethod, DeliveryLog, Phase


class ClientRepository(Protocol):
    def list_clients(self) -> list[Client]: ...

    def list_logs(self) -> list[DeliveryLog]: ...

    def record_reminder(self, client: Client, phase: Phase, sent_at: datetime) -> Client: ...

    def set_opt_out(self, client_id: str, opt_out: bool) -> Client: ...

    def set_sms_consent(
        self, client_id: str, sms_consent: bool, consent_method: ConsentMethod | None, recorded_at: datetime
    ) -> Client: ...

    def append_log(self, log: DeliveryLog) -> None: ...

    def update_delivery_status(self, message_id: str, status: str) -> None: ...


class JsonDemoRepository:
    """A local stand-in for Google Sheets, seeded only with fictitious people."""

    def __init__(self, store_path: Path, seed_path: Path) -> None:
        self.store_path = store_path
        self.seed_path = seed_path
        self._lock = Lock()

    def _read(self) -> dict:
        path = self.store_path if self.store_path.exists() else self.seed_path
        data = json.loads(path.read_text(encoding="utf-8"))
        if path == self.store_path:
            seed = json.loads(self.seed_path.read_text(encoding="utf-8"))
            defaults = {row["id"]: row for row in seed["clients"]}
            changed = False
            for row in data["clients"]:
                baseline = defaults.get(row["id"], {})
                for field in ("sms_consent", "consent_recorded_at", "consent_method"):
                    if field not in row and field in baseline:
                        row[field] = baseline[field]
                        changed = True
                if row.get("preferred_language") in {"Filipino", "Bisaya"}:
                    row["preferred_language"] = "Tagalog"
                    changed = True
            seed_logs = {row["id"]: row for row in seed.get("logs", [])}
            for row in data.get("logs", []):
                baseline_log = seed_logs.get(row.get("id"))
                if baseline_log and "Maayong adlaw" in row.get("message", ""):
                    row["message"] = baseline_log["message"]
                    changed = True
            if changed:
                self._write(data)
        return data

    def _write(self, data: dict) -> None:
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        self.store_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def list_clients(self) -> list[Client]:
        with self._lock:
            return [Client.model_validate(row) for row in self._read()["clients"]]

    def list_logs(self) -> list[DeliveryLog]:
        with self._lock:
            logs = [DeliveryLog.model_validate(row) for row in self._read().get("logs", [])]
        return sorted(logs, key=lambda log: log.timestamp, reverse=True)

    def record_reminder(self, client: Client, phase: Phase, sent_at: datetime) -> Client:
        with self._lock:
            data = self._read()
            for row in data["clients"]:
                if row["id"] == client.id:
                    key = f"{phase.lower()}_reminders"
                    row[key] = int(row.get(key, 0)) + 1
                    row["last_reminder_at"] = sent_at.isoformat()
                    row["status"] = f"Reminded ({phase})"
                    updated = Client.model_validate(row)
                    self._write(data)
                    return updated
        raise KeyError(f"Client not found: {client.id}")

    def set_opt_out(self, client_id: str, opt_out: bool) -> Client:
        with self._lock:
            data = self._read()
            for row in data["clients"]:
                if row["id"] == client_id:
                    row["opt_out"] = opt_out
                    row["status"] = "Opted Out" if opt_out else ("Availed" if row["fpa_availed"] else "Not Availed")
                    updated = Client.model_validate(row)
                    self._write(data)
                    return updated
        raise KeyError(f"Client not found: {client_id}")

    def set_sms_consent(
        self, client_id: str, sms_consent: bool, consent_method: ConsentMethod | None, recorded_at: datetime
    ) -> Client:
        with self._lock:
            data = self._read()
            for row in data["clients"]:
                if row["id"] == client_id:
                    row["sms_consent"] = sms_consent
                    row["consent_method"] = consent_method if sms_consent else None
                    row["consent_recorded_at"] = recorded_at.isoformat() if sms_consent else None
                    if not sms_consent:
                        row["opt_out"] = True
                        row["status"] = "Opted Out"
                    updated = Client.model_validate(row)
                    self._write(data)
                    return updated
        raise KeyError(f"Client not found: {client_id}")

    def append_log(self, log: DeliveryLog) -> None:
        with self._lock:
            data = self._read()
            data.setdefault("logs", []).append(log.model_dump(mode="json"))
            self._write(data)

    def update_delivery_status(self, message_id: str, status: str) -> None:
        with self._lock:
            data = self._read()
            for row in data.get("logs", []):
                if row.get("message_id") == message_id:
                    row["delivery_status"] = status
            self._write(data)


class GoogleSheetsRepository:
    """Google Sheets-backed client and SMS log repository for configured deployments."""

    HEADERS = {
        "id": "ID",
        "name": "Name",
        "contact_number": "Contact Number",
        "birthday": "Birthday",
        "last_visit_date": "Last Visit Date",
        "fpa_year": "FPA Year",
        "fpa_availed": "FPA Availed",
        "status": "Status",
        "sms_consent": "SMS Consent",
        "consent_recorded_at": "Consent Date",
        "consent_method": "Consent Method",
        "opt_out": "Opt Out",
        "preferred_language": "Preferred Language",
        "q1_reminders": "Q1 Reminder Count",
        "q2_reminders": "Q2 Reminder Count",
        "q3_reminders": "Q3 Reminder Count",
        "last_reminder_at": "Last Reminder Date",
    }

    LOG_HEADERS = [
        "Log ID",
        "Timestamp",
        "Client ID",
        "Client Name",
        "Phase",
        "Message",
        "Delivery Status",
        "Message ID",
    ]

    def __init__(self, settings: Settings) -> None:
        if not settings.spreadsheet_id:
            raise ValueError("GOOGLE_SPREADSHEET_ID is required when DEMO_MODE=false.")
        from google.oauth2.service_account import Credentials
        from googleapiclient.discovery import build

        if not settings.google_credentials_path:
            raise ValueError("GOOGLE_APPLICATION_CREDENTIALS is required when DEMO_MODE=false.")
        credentials_path = Path(settings.google_credentials_path)
        if not credentials_path.is_absolute():
            credentials_path = Path(__file__).resolve().parents[2] / credentials_path
        credentials = Credentials.from_service_account_file(
            str(credentials_path),
            scopes=["https://www.googleapis.com/auth/spreadsheets"],
        )
        self._service = build("sheets", "v4", credentials=credentials, cache_discovery=False)
        self.spreadsheet_id = settings.spreadsheet_id
        self.clients_range = settings.clients_range
        self.logs_range = settings.logs_range
        self.clients_sheet = settings.clients_range.split("!", maxsplit=1)[0]
        self.logs_sheet = settings.logs_range.split("!", maxsplit=1)[0]
        self._client_rows: dict[str, int] = {}
        self._client_columns: dict[str, int] = {}
        self._log_rows: dict[str, int] = {}
        self._log_status_column: int | None = None

    @staticmethod
    def _bool(value: str) -> bool:
        return str(value).strip().lower() in {"yes", "true", "1", "availed", "y"}

    @staticmethod
    def _date(value: str):
        if not value:
            return None
        try:
            return datetime.fromisoformat(value).date()
        except ValueError:
            return None

    @staticmethod
    def _datetime(value: str):
        if not value:
            return None
        try:
            return datetime.fromisoformat(value)
        except ValueError:
            return None

    def list_clients(self) -> list[Client]:
        rows = (
            self._service.spreadsheets()
            .values()
            .get(spreadsheetId=self.spreadsheet_id, range=self.clients_range)
            .execute()
            .get("values", [])
        )
        if not rows:
            return []
        columns = {header.strip(): index for index, header in enumerate(rows[0])}
        self._client_columns = {
            field: columns[header]
            for field, header in self.HEADERS.items()
            if header in columns
        }

        def cell(row: list[str], field: str) -> str:
            index = self._client_columns.get(field)
            return row[index].strip() if index is not None and index < len(row) else ""

        clients: list[Client] = []
        self._client_rows = {}
        for row_number, row in enumerate(rows[1:], start=2):
            client_id = cell(row, "id")
            if not client_id:
                continue
            self._client_rows[client_id] = row_number
            language = cell(row, "preferred_language") or "English"
            if language in {"Filipino", "Bisaya"}:
                language = "Tagalog"
            if language not in {"English", "Tagalog"}:
                language = "English"
            clients.append(
                Client(
                    id=client_id,
                    name=cell(row, "name"),
                    contact_number=cell(row, "contact_number"),
                    birthday=self._date(cell(row, "birthday")),
                    last_visit_date=self._date(cell(row, "last_visit_date")),
                    fpa_year=int(cell(row, "fpa_year")) if cell(row, "fpa_year").isdigit() else None,
                    fpa_availed=self._bool(cell(row, "fpa_availed")),
                    status=cell(row, "status") or "Not Availed",
                    sms_consent=self._bool(cell(row, "sms_consent")),
                    consent_recorded_at=self._datetime(cell(row, "consent_recorded_at")),
                    consent_method=cell(row, "consent_method") or None,
                    opt_out=self._bool(cell(row, "opt_out")),
                    preferred_language=language,
                    q1_reminders=int(cell(row, "q1_reminders") or 0),
                    q2_reminders=int(cell(row, "q2_reminders") or 0),
                    q3_reminders=int(cell(row, "q3_reminders") or 0),
                    last_reminder_at=self._datetime(cell(row, "last_reminder_at")),
                )
            )
        return clients

    def _cell_range(self, sheet: str, row: int, zero_based_column: int) -> str:
        column = ""
        value = zero_based_column + 1
        while value:
            value, remainder = divmod(value - 1, 26)
            column = chr(65 + remainder) + column
        return f"{sheet}!{column}{row}"

    def record_reminder(self, client: Client, phase: Phase, sent_at: datetime) -> Client:
        if client.id not in self._client_rows:
            self.list_clients()
        row = self._client_rows[client.id]
        count_field = f"{phase.lower()}_reminders"
        count = client.reminder_count(phase) + 1
        updates = [
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns[count_field]),
                "values": [[count]],
            },
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["status"]),
                "values": [[f"Reminded ({phase})"]],
            },
            {
                "range": self._cell_range(
                    self.clients_sheet, row, self._client_columns["last_reminder_at"]
                ),
                "values": [[sent_at.isoformat()]],
            },
        ]
        (
            self._service.spreadsheets()
            .values()
            .batchUpdate(
                spreadsheetId=self.spreadsheet_id,
                body={"valueInputOption": "RAW", "data": updates},
            )
            .execute()
        )
        return client.model_copy(
            update={
                count_field: count,
                "status": f"Reminded ({phase})",
                "last_reminder_at": sent_at,
            }
        )

    def set_opt_out(self, client_id: str, opt_out: bool) -> Client:
        clients = self.list_clients()
        client = next((record for record in clients if record.id == client_id), None)
        if client is None:
            raise KeyError(f"Client not found: {client_id}")
        row = self._client_rows[client_id]
        status_value = "Opted Out" if opt_out else ("Availed" if client.fpa_availed else "Not Availed")
        updates = [
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["opt_out"]),
                "values": [[opt_out]],
            },
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["status"]),
                "values": [[status_value]],
            },
        ]
        (
            self._service.spreadsheets()
            .values()
            .batchUpdate(
                spreadsheetId=self.spreadsheet_id,
                body={"valueInputOption": "RAW", "data": updates},
            )
            .execute()
        )
        return client.model_copy(update={"opt_out": opt_out, "status": status_value})

    def set_sms_consent(
        self, client_id: str, sms_consent: bool, consent_method: ConsentMethod | None, recorded_at: datetime
    ) -> Client:
        clients = self.list_clients()
        client = next((record for record in clients if record.id == client_id), None)
        if client is None:
            raise KeyError(f"Client not found: {client_id}")
        row = self._client_rows[client_id]
        updates = [
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["sms_consent"]),
                "values": [[sms_consent]],
            },
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["consent_recorded_at"]),
                "values": [[recorded_at.isoformat() if sms_consent else ""]],
            },
            {
                "range": self._cell_range(self.clients_sheet, row, self._client_columns["consent_method"]),
                "values": [[consent_method or ""]],
            },
        ]
        if not sms_consent:
            updates.extend(
                [
                    {
                        "range": self._cell_range(self.clients_sheet, row, self._client_columns["opt_out"]),
                        "values": [[True]],
                    },
                    {
                        "range": self._cell_range(self.clients_sheet, row, self._client_columns["status"]),
                        "values": [["Opted Out"]],
                    },
                ]
            )
        (
            self._service.spreadsheets()
            .values()
            .batchUpdate(
                spreadsheetId=self.spreadsheet_id,
                body={"valueInputOption": "RAW", "data": updates},
            )
            .execute()
        )
        return client.model_copy(
            update={
                "sms_consent": sms_consent,
                "consent_recorded_at": recorded_at if sms_consent else None,
                "consent_method": consent_method if sms_consent else None,
                "opt_out": True if not sms_consent else client.opt_out,
                "status": "Opted Out" if not sms_consent else client.status,
            }
        )

    def list_logs(self) -> list[DeliveryLog]:
        rows = (
            self._service.spreadsheets()
            .values()
            .get(spreadsheetId=self.spreadsheet_id, range=self.logs_range)
            .execute()
            .get("values", [])
        )
        if len(rows) < 2:
            return []
        columns = {header.strip(): index for index, header in enumerate(rows[0])}
        self._log_status_column = columns.get("Delivery Status")
        logs: list[DeliveryLog] = []
        self._log_rows = {}
        for row_number, row in enumerate(rows[1:], start=2):
            padded = row + [""] * (len(self.LOG_HEADERS) - len(row))
            if not padded[0]:
                continue
            self._log_rows[padded[7]] = row_number
            logs.append(
                DeliveryLog(
                    id=padded[0],
                    timestamp=datetime.fromisoformat(padded[1]),
                    client_id=padded[2],
                    client_name=padded[3],
                    phase=padded[4],
                    message=padded[5],
                    delivery_status=padded[6],
                    message_id=padded[7] or None,
                )
            )
        return sorted(logs, key=lambda log: log.timestamp, reverse=True)

    def append_log(self, log: DeliveryLog) -> None:
        values = [[
            log.id,
            log.timestamp.isoformat(),
            log.client_id,
            log.client_name,
            log.phase,
            log.message,
            log.delivery_status,
            log.message_id or "",
        ]]
        (
            self._service.spreadsheets()
            .values()
            .append(
                spreadsheetId=self.spreadsheet_id,
                range=self.logs_range,
                valueInputOption="RAW",
                insertDataOption="INSERT_ROWS",
                body={"values": values},
            )
            .execute()
        )

    def update_delivery_status(self, message_id: str, status: str) -> None:
        if not self._log_rows or self._log_status_column is None:
            self.list_logs()
        row = self._log_rows.get(message_id)
        if not row or self._log_status_column is None:
            return
        cell = self._cell_range(self.logs_sheet, row, self._log_status_column)
        (
            self._service.spreadsheets()
            .values()
            .update(
                spreadsheetId=self.spreadsheet_id,
                range=cell,
                valueInputOption="RAW",
                body={"values": [[status]]},
            )
            .execute()
        )


def build_repository(settings: Settings) -> ClientRepository:
    if settings.demo_mode:
        return JsonDemoRepository(settings.demo_store_path, settings.demo_seed_path)
    return GoogleSheetsRepository(settings)


def make_log(
    client: Client,
    phase: Phase,
    message: str,
    status: str,
    timestamp: datetime,
    message_id: str | None,
) -> DeliveryLog:
    return DeliveryLog(
        id=f"LOG-{uuid4().hex[:10].upper()}",
        timestamp=timestamp,
        client_id=client.id,
        client_name=client.name,
        phase=phase,
        message=message,
        delivery_status=status,
        message_id=message_id,
    )
