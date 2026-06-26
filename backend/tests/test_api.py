from __future__ import annotations

from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.repository import JsonDemoRepository


ROOT = Path(__file__).resolve().parents[1]


def app_client(tmp_path, hour: int = 8) -> TestClient:
    settings = Settings(
        demo_mode=True,
        sms_dry_run=True,
        jwt_secret="test-secret-that-is-longer-than-thirty-two-characters",
        demo_seed_path=ROOT / "data" / "demo_seed.json",
        demo_store_path=tmp_path / "demo_store.json",
        admin_password="Admin123!",
        staff_password="Staff123!",
    )
    clock = lambda: datetime(2026, 5, 27, hour, 0, tzinfo=ZoneInfo("Asia/Manila"))
    return TestClient(create_app(settings=settings, clock=clock))


def login(client: TestClient, username: str = "staff", password: str = "Staff123!") -> dict[str, str]:
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_protected_dashboard_and_role_access(tmp_path):
    client = app_client(tmp_path)
    assert client.get("/api/dashboard").status_code == 401
    staff_headers = login(client)
    dashboard = client.get("/api/dashboard", headers=staff_headers)
    assert dashboard.status_code == 200
    assert dashboard.json()["total_clients"] == 6
    assert client.post("/api/logs/sync", headers=staff_headers).status_code == 403


def test_preview_filters_availed_and_opted_out_clients(tmp_path):
    client = app_client(tmp_path)
    headers = login(client)
    response = client.post("/api/reminders/preview", headers=headers, json={"phase": "Q2"})
    assert response.status_code == 200
    items = {item["client"]["id"]: item for item in response.json()["items"]}
    assert items["USM-0001"]["eligible"] is True
    assert items["USM-0002"]["eligible"] is False
    assert items["USM-0004"]["eligible"] is False
    assert "Disregard this message" in items["USM-0001"]["personalized_message"]


def test_send_marks_demo_client_and_prevents_third_quarterly_reminder(tmp_path):
    client = app_client(tmp_path)
    headers = login(client, "admin", "Admin123!")
    request = {"phase": "Q2", "client_ids": ["USM-0001"]}
    first = client.post("/api/reminders/send", headers=headers, json=request)
    second = client.post("/api/reminders/send", headers=headers, json=request)
    third = client.post("/api/reminders/send", headers=headers, json=request)
    assert first.json()["sent_count"] == 1
    assert second.json()["sent_count"] == 1
    assert third.json()["sent_count"] == 0
    records = client.get("/api/clients", headers=headers).json()
    target = next(record for record in records if record["id"] == "USM-0001")
    assert target["q2_reminders"] == 2


def test_quiet_hours_blocks_send(tmp_path):
    client = app_client(tmp_path, hour=22)
    headers = login(client, "admin", "Admin123!")
    response = client.post(
        "/api/reminders/send",
        headers=headers,
        json={"phase": "Q2", "client_ids": ["USM-0001"]},
    )
    assert response.status_code == 409
    assert "9:00 PM" in response.json()["detail"]


def test_staff_can_record_opt_out_and_client_is_excluded(tmp_path):
    client = app_client(tmp_path)
    headers = login(client)
    updated = client.patch(
        "/api/clients/USM-0001/opt-out", headers=headers, json={"opt_out": True}
    )
    assert updated.status_code == 200
    assert updated.json()["opt_out"] is True
    preview = client.post(
        "/api/reminders/preview",
        headers=headers,
        json={"phase": "Q2", "client_ids": ["USM-0001"]},
    ).json()
    assert preview["items"][0]["eligible"] is False
    assert "Client opted out of SMS" in preview["items"][0]["reasons"]


def test_missing_consent_blocks_reminder_until_recorded(tmp_path):
    client = app_client(tmp_path)
    headers = login(client)
    initial = client.post(
        "/api/reminders/preview",
        headers=headers,
        json={"phase": "Q2", "client_ids": ["USM-0006"]},
    ).json()
    assert initial["items"][0]["eligible"] is False
    assert "No recorded SMS consent" in initial["items"][0]["reasons"]
    recorded = client.patch(
        "/api/clients/USM-0006/consent",
        headers=headers,
        json={"sms_consent": True, "consent_method": "Written"},
    )
    assert recorded.status_code == 200
    after = client.post(
        "/api/reminders/preview",
        headers=headers,
        json={"phase": "Q2", "client_ids": ["USM-0006"]},
    ).json()
    assert "No recorded SMS consent" not in after["items"][0]["reasons"]


def test_only_admin_can_release_sms(tmp_path):
    client = app_client(tmp_path)
    staff_headers = login(client)
    response = client.post(
        "/api/reminders/send",
        headers=staff_headers,
        json={"phase": "Q2", "client_ids": ["USM-0001"]},
    )
    assert response.status_code == 403


def test_existing_demo_store_gets_new_consent_fields_without_resetting_opt_out(tmp_path):
    store = tmp_path / "demo_store.json"
    store.write_text(
        '{"clients": [{"id": "USM-0001", "name": "Maria Santos", "contact_number": "09171234567", "status": "Opted Out", "opt_out": true}], "logs": []}',
        encoding="utf-8",
    )
    repository = JsonDemoRepository(store, ROOT / "data" / "demo_seed.json")
    client = repository.list_clients()[0]
    assert client.sms_consent is True
    assert client.opt_out is True


def test_existing_language_values_are_normalized_to_tagalog(tmp_path):
    store = tmp_path / "demo_store.json"
    store.write_text(
        '{"clients": [{"id": "USM-0005", "name": "Luzviminda Ramos", "contact_number": "09261234567", "preferred_language": "Bisaya"}], "logs": []}',
        encoding="utf-8",
    )
    repository = JsonDemoRepository(store, ROOT / "data" / "demo_seed.json")
    assert repository.list_clients()[0].preferred_language == "Tagalog"
