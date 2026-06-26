from __future__ import annotations

from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import OAuth2PasswordBearer
from fastapi.staticfiles import StaticFiles

from .config import Settings
from .integrations import ClaudeTemplateGenerator, SemaphoreGateway
from .policy import active_phase, is_overdue, manila_now
from .reminders import ReminderService
from .repository import ClientRepository, build_repository
from .schemas import (
    Client,
    ConsentRequest,
    DashboardResponse,
    DeliveryLog,
    LoginRequest,
    LoginResponse,
    OptOutRequest,
    PreviewRequest,
    PreviewResponse,
    ReadinessCheck,
    ReadinessResponse,
    SendResponse,
    TemplateRequest,
    TemplateResponse,
    User,
)
from .security import SecurityManager


def create_app(
    settings: Settings | None = None,
    repository: ClientRepository | None = None,
    clock: Callable[[], datetime] = manila_now,
) -> FastAPI:
    settings = settings or Settings()
    repository = repository or build_repository(settings)
    sms_gateway = SemaphoreGateway(settings)
    template_generator = ClaudeTemplateGenerator(settings)
    security_manager = SecurityManager(settings)
    reminders = ReminderService(settings, repository, sms_gateway, clock)
    oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
    scheduler: AsyncIOScheduler | None = None

    def readiness() -> ReadinessResponse:
        credentials_path = Path(settings.google_credentials_path) if settings.google_credentials_path else None
        if credentials_path and not credentials_path.is_absolute():
            credentials_path = Path(__file__).resolve().parents[2] / credentials_path
        checks = [
            ReadinessCheck(
                key="live_data",
                label="Google Sheets live data configured",
                complete=not settings.demo_mode and bool(settings.spreadsheet_id) and bool(credentials_path and credentials_path.exists()),
                detail="Use an authorized hospital-owned sheet and service account.",
            ),
            ReadinessCheck(
                key="sms_gateway",
                label="Semaphore sender and API key configured",
                complete=bool(settings.semaphore_api_key and settings.semaphore_sender_name),
                detail="Confirm an approved sender name and account credits before release.",
            ),
            ReadinessCheck(
                key="privacy_review",
                label="DPO/privacy review confirmed",
                complete=settings.dpo_review_confirmed,
                detail="Confirm lawful outreach basis, consent wording, retention, and opt-out handling.",
            ),
            ReadinessCheck(
                key="secure_hosting",
                label="Secure deployment confirmed",
                complete=settings.secure_deployment_confirmed,
                detail="Serve the live app through HTTPS with protected credentials and backups.",
            ),
            ReadinessCheck(
                key="release_switch",
                label="Live SMS release enabled",
                complete=settings.live_sms_enabled and not settings.sms_dry_run,
                detail="Keep disabled until a supervised send test is approved.",
            ),
        ]
        return ReadinessResponse(
            mode="demo" if settings.demo_mode else "live",
            live_sms_enabled=settings.live_sms_enabled and not settings.sms_dry_run,
            ready_for_live_sms=all(check.complete for check in checks),
            checks=checks,
        )

    def require_live_release_ready() -> None:
        if settings.demo_mode or settings.sms_dry_run:
            return
        state = readiness()
        if not state.ready_for_live_sms:
            incomplete = ", ".join(check.label for check in state.checks if not check.complete)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Live SMS is locked until setup is complete: {incomplete}.",
            )

    async def scheduled_cycle() -> None:
        phase = active_phase(clock())
        if phase:
            require_live_release_ready()
            await reminders.send(phase)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        nonlocal scheduler
        if settings.scheduler_enabled:
            scheduler = AsyncIOScheduler(timezone=settings.timezone)
            scheduler.add_job(
                scheduled_cycle,
                "cron",
                hour=settings.scheduler_hour,
                minute=0,
                id="daily-reminder-cycle",
                replace_existing=True,
            )
            scheduler.start()
        yield
        if scheduler:
            scheduler.shutdown(wait=False)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="PhilHealth UHC FPA client retention reminder prototype.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.frontend_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    async def current_user(token: str = Depends(oauth2)) -> User:
        return security_manager.decode_token(token)

    async def admin_only(user: User = Depends(current_user)) -> User:
        if user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator access is required.",
            )
        return user

    @app.get("/api/health")
    async def health() -> dict:
        return {
            "status": "ok",
            "mode": "demo" if settings.demo_mode else "google-sheets",
            "sms": "simulated" if settings.demo_mode else ("dry-run" if settings.sms_dry_run else "live"),
        }

    @app.post("/api/auth/login", response_model=LoginResponse)
    async def login(request: LoginRequest) -> LoginResponse:
        user = security_manager.authenticate(request.username, request.password)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password.",
            )
        return LoginResponse(access_token=security_manager.issue_token(user), user=user)

    @app.get("/api/auth/me", response_model=User)
    async def me(user: User = Depends(current_user)) -> User:
        return user

    @app.get("/api/config")
    async def client_config(user: User = Depends(current_user)) -> dict:
        return {
            "demo_mode": settings.demo_mode,
            "sms_dry_run": settings.sms_dry_run,
            "scheduler_enabled": settings.scheduler_enabled,
            "active_phase": active_phase(clock()),
            "user_role": user.role,
            "can_send": user.role == "admin",
            "max_reminders_per_quarter": settings.max_reminders_per_quarter,
        }

    @app.get("/api/readiness", response_model=ReadinessResponse)
    async def deployment_readiness(_: User = Depends(current_user)) -> ReadinessResponse:
        return readiness()

    @app.get("/api/dashboard", response_model=DashboardResponse)
    async def dashboard(_: User = Depends(current_user)) -> DashboardResponse:
        now = clock()
        clients = repository.list_clients()
        logs = repository.list_logs()
        availed = sum(client.fpa_availed and client.fpa_year == now.year for client in clients)
        return DashboardResponse(
            total_clients=len(clients),
            availed=availed,
            not_availed=len(clients) - availed,
            opted_out=sum(client.opt_out for client in clients),
            consented=sum(client.sms_consent and not client.opt_out for client in clients),
            overdue=sum(is_overdue(client, now.year) for client in clients),
            reminders_by_phase={
                "Q1": sum(client.q1_reminders for client in clients),
                "Q2": sum(client.q2_reminders for client in clients),
                "Q3": sum(client.q3_reminders for client in clients),
            },
            active_phase=active_phase(now),
            recent_logs=logs[:5],
        )

    @app.get("/api/clients", response_model=list[Client])
    async def clients(
        search: str = Query(default="", max_length=80),
        status_filter: str = Query(default="all", alias="status"),
        _: User = Depends(current_user),
    ) -> list[Client]:
        records = repository.list_clients()
        needle = search.strip().lower()
        if needle:
            records = [
                client
                for client in records
                if needle in client.name.lower() or needle in client.id.lower()
            ]
        if status_filter == "availed":
            records = [client for client in records if client.fpa_availed]
        elif status_filter == "not_availed":
            records = [client for client in records if not client.fpa_availed and not client.opt_out]
        elif status_filter == "opted_out":
            records = [client for client in records if client.opt_out]
        return records

    @app.patch("/api/clients/{client_id}/opt-out", response_model=Client)
    async def update_opt_out(
        client_id: str, request: OptOutRequest, _: User = Depends(current_user)
    ) -> Client:
        try:
            return repository.set_opt_out(client_id, request.opt_out)
        except KeyError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found.") from exc

    @app.patch("/api/clients/{client_id}/consent", response_model=Client)
    async def update_consent(
        client_id: str, request: ConsentRequest, _: User = Depends(current_user)
    ) -> Client:
        if request.sms_consent and request.consent_method is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Select how SMS consent was recorded.",
            )
        try:
            return repository.set_sms_consent(
                client_id, request.sms_consent, request.consent_method, clock()
            )
        except KeyError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found.") from exc

    @app.post("/api/reminders/preview", response_model=PreviewResponse)
    async def preview(
        request: PreviewRequest, _: User = Depends(current_user)
    ) -> PreviewResponse:
        return reminders.preview(request.phase, request.client_ids, request.message_template)

    @app.post("/api/reminders/send", response_model=SendResponse)
    async def send(request: PreviewRequest, _: User = Depends(admin_only)) -> SendResponse:
        require_live_release_ready()
        return await reminders.send(request.phase, request.client_ids, request.message_template)

    @app.post("/api/reminders/run-scheduled", response_model=SendResponse)
    async def run_scheduled(_: User = Depends(admin_only)) -> SendResponse:
        require_live_release_ready()
        phase = active_phase(clock())
        if phase is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No active reminder cycle during Q4.",
            )
        return await reminders.send(phase)

    @app.post("/api/templates/generate", response_model=TemplateResponse)
    async def generate_templates(
        request: TemplateRequest, _: User = Depends(current_user)
    ) -> TemplateResponse:
        templates, source = await template_generator.generate(request.phase)
        return TemplateResponse(phase=request.phase, templates=templates, generated_by=source)

    @app.get("/api/logs", response_model=list[DeliveryLog])
    async def logs(_: User = Depends(current_user)) -> list[DeliveryLog]:
        return repository.list_logs()

    @app.post("/api/logs/sync", response_model=list[DeliveryLog])
    async def sync_delivery_status(_: User = Depends(admin_only)) -> list[DeliveryLog]:
        for message_id, delivery_status in (await sms_gateway.statuses()).items():
            repository.update_delivery_status(message_id, delivery_status)
        return repository.list_logs()

    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if frontend_dist.exists():
        app.mount("/assets", StaticFiles(directory=frontend_dist / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def frontend(path: str):
            candidate = frontend_dist / path
            if path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(frontend_dist / "index.html")

    return app


app = create_app()
