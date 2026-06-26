# USM HealthSync

**PhilHealth Universal Health Care — First Patient Assessment (FPA) Retention Reminder System**

USM HealthSync is a full-stack web application built for the **University of Southern Mindanao (USM) Hospital** to help staff manage and send **SMS reminders** to clients who have not yet completed their annual PhilHealth First Patient Assessment (FPA). The goal is to improve annual FPA uptake rates by proactively reaching out to eligible clients through a structured, quarterly reminder campaign.

> **Current Status:** Working prototype in demo mode. All client data is synthetic and SMS transmissions are simulated. Not yet deployed to production.

---

## Why This Exists

Under the PhilHealth Universal Health Care Act, every Filipino is entitled to an annual First Patient Assessment. Many clients forget or do not return for their yearly check. USM Hospital needed a lightweight, staff-operated tool to:

1. **Track** which clients have and have not completed their annual FPA.
2. **Remind** eligible clients via SMS across a structured Q1 → Q2 → Q3 campaign.
3. **Respect consent** — only contact clients who have explicitly opted in, and immediately honor opt-outs.
4. **Enforce safety** — prevent real SMS from being sent until all privacy, deployment, and gateway prerequisites are met.

This is **not** a medical records system, billing portal, PhilHealth submission tool, OPD queue, triage system, or appointment scheduler. It is intentionally limited to **outreach reminders only**.

---

## What It Can Do (Current Features)

### Staff Portal
- Green-and-gold themed React + Tailwind CSS responsive interface
- Role-based access: **Administrator** (full control, can send SMS) and **Staff** (view and prepare, cannot release SMS)
- JWT-based authentication with Argon2-hashed passwords

### Dashboard
- Real-time summary: total clients, annual FPA uptake, overdue count, opted-out count
- Quarterly reminder activity breakdown (Q1 / Q2 / Q3 reminders sent)
- Active campaign phase indicator (automatically determined from the current date)
- Recent SMS delivery log

### Client Management
- View, search, and filter client list (by name, ID, availed/not-availed/opted-out status)
- Record and revoke **SMS consent** with method tracking (Written, Verbal, Digital, Imported with approval)
- Mark clients as opted out — opted-out clients are automatically excluded from all reminders

### Reminder Workflow
- **Preview** before sending: see exactly which clients will receive messages, why others are excluded, and the personalized message text
- **Language-aware** templates: English and Tagalog versions with `{name}` personalization
- **AI-generated templates** via Claude API (only campaign tone is sent — never client data)
- Safe fallback to approved built-in templates when Claude is unavailable
- **Server-enforced guardrails**:
  - Q1 (Jan–Mar), Q2 (Apr–Jun), Q3 (Jul–Sep) campaign windows — no reminders in Q4
  - Quiet hours (9 PM – 7 AM Manila time) blocking
  - Per-quarter reminder limit (default: 2 per client per quarter)
  - Opt-out and consent checks
  - Go-live readiness panel that locks real SMS until all prerequisites pass

### SMS Delivery
- **Semaphore SMS API** integration for Philippine mobile numbers
- Delivery status synchronization
- Full audit log (stored in demo store or Google Sheets log tab)

### Scheduling
- Optional daily automated reminder processing at a configurable hour (Asia/Manila)
- Uses APScheduler for cron-style execution

### Data Modes
| Mode | Client Data | SMS | Use Case |
|------|-------------|-----|----------|
| **Demo** (default) | Synthetic local JSON | Simulated | Evaluation, development |
| **Live** | Google Sheets | Real via Semaphore | Production with hospital data |

### Go-Live Readiness Panel
A built-in checklist that prevents live SMS until:
- Google Sheets data source is configured
- Semaphore API key and sender name are set
- DPO/privacy review is confirmed
- Secure deployment is confirmed
- Live SMS release switch is enabled

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, TypeScript, Tailwind CSS 4, Vite 6, Lucide Icons |
| **Backend** | Python 3.12+, FastAPI, Uvicorn, Pydantic v2 |
| **Auth** | JWT (PyJWT) + Argon2 password hashing (pwdlib) |
| **SMS** | Semaphore SMS API (Philippines) |
| **AI Templates** | Anthropic Claude API (optional) |
| **Live Data** | Google Sheets API v4 |
| **Scheduler** | APScheduler (AsyncIO) |
| **Testing** | Pytest |

---

## Project Structure

```
USM HealthSync/
├── .env.example              # Template for all environment variables
├── .gitignore
├── README.md
├── backend/
│   ├── requirements.txt      # Python dependencies
│   ├── app/
│   │   ├── main.py           # FastAPI app factory, all API routes
│   │   ├── config.py         # Settings dataclass, loads from .env
│   │   ├── schemas.py        # Pydantic models (Client, User, Log, etc.)
│   │   ├── repository.py     # Data layer — demo JSON store & Google Sheets
│   │   ├── policy.py         # Business rules: phases, eligibility, quiet hours
│   │   ├── reminders.py      # ReminderService: preview, send, personalization
│   │   ├── integrations.py   # Semaphore SMS gateway, Claude template generator
│   │   └── security.py       # JWT issuing/decoding, password verification
│   ├── data/
│   │   └── demo_seed.json    # Synthetic client data for demo mode
│   ├── scripts/
│   │   └── create_user.py    # CLI tool to create hashed user credentials
│   └── tests/
│       └── test_api.py       # API integration tests
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx           # React entry point
        ├── App.tsx            # Main application (all views and state)
        ├── api.ts             # Axios-style API client
        ├── types.ts           # TypeScript interfaces matching backend schemas
        └── index.css          # Global styles
```

---

## How to Run Locally

### Prerequisites
- **Python 3.12+**
- **Node.js 20+**
- **Git**

### 1. Clone and configure

```powershell
git clone https://github.com/Gabbu69/USMHealthSync.git
cd USMHealthSync
Copy-Item .env.example .env
```

### 2. Start the backend API

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Start the frontend (in a second terminal)

```powershell
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

### 4. Open the app

Navigate to **http://localhost:5173** in your browser.

**Demo accounts:**

| Role | Username | Password |
|------|----------|----------|
| Administrator | `admin` | `Admin123!` |
| Staff | `staff` | `Staff123!` |

> ⚠️ Change both passwords and `JWT_SECRET` in `.env` before any shared demonstration.

### Single-Server Build (Optional)

To serve the frontend from FastAPI directly:

```powershell
cd frontend
npm run build
# Restart the backend — FastAPI auto-serves frontend/dist
# Open http://localhost:8000
```

---

## Configuration Reference

All settings live in `.env` (copied from `.env.example`). Key variables:

| Variable | Default | Purpose |
|----------|---------|---------|
| `DEMO_MODE` | `true` | Use synthetic data and simulated SMS |
| `JWT_SECRET` | (placeholder) | Secret key for JWT signing — **change before sharing** |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `Admin123!` | Demo admin credentials |
| `STAFF_USERNAME` / `STAFF_PASSWORD` | `staff` / `Staff123!` | Demo staff credentials |
| `MAX_REMINDERS_PER_QUARTER` | `2` | Max SMS per client per quarter |
| `REMINDER_SCHEDULER_ENABLED` | `false` | Enable daily auto-processing |
| `REMINDER_SCHEDULER_HOUR` | `8` | Hour (Manila time) for scheduled run |
| `SMS_DRY_RUN` | `true` | Log SMS without transmitting |
| `LIVE_SMS_ENABLED` | `false` | Master switch for real SMS |
| `SEMAPHORE_API_KEY` | (empty) | Semaphore SMS API key |
| `SEMAPHORE_SENDER_NAME` | `USMHealth` | Approved SMS sender name |
| `GOOGLE_SPREADSHEET_ID` | (empty) | Google Sheet ID for live data |
| `GOOGLE_APPLICATION_CREDENTIALS` | (empty) | Path to service account JSON |
| `ANTHROPIC_API_KEY` | (empty) | Claude API key for template generation |
| `SECURE_DEPLOYMENT_CONFIRMED` | `false` | Acknowledge secure hosting |
| `DPO_REVIEW_CONFIRMED` | `false` | Acknowledge privacy review |

### Google Sheets Setup (Live Mode)

1. Set `DEMO_MODE=false`
2. Create a Google Sheet with a `Clients` tab (headers in row 1):

   | ID | Name | Contact Number | Birthday | Last Visit Date | FPA Year | FPA Availed | Status | SMS Consent | Consent Date | Consent Method | Opt Out | Preferred Language | Q1 Reminder Count | Q2 Reminder Count | Q3 Reminder Count | Last Reminder Date |
   |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

3. Create a `Logs` tab:

   | Log ID | Timestamp | Client ID | Client Name | Phase | Message | Delivery Status | Message ID |
   |---|---|---|---|---|---|---|---|

4. Share the sheet with your GCP service account email
5. Set `GOOGLE_SPREADSHEET_ID` and `GOOGLE_APPLICATION_CREDENTIALS` in `.env`

---

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/api/health` | None | Health check (mode, SMS status) |
| `POST` | `/api/auth/login` | None | Login → JWT token |
| `GET` | `/api/auth/me` | Token | Current user info |
| `GET` | `/api/config` | Token | App config for frontend |
| `GET` | `/api/readiness` | Token | Go-live checklist status |
| `GET` | `/api/dashboard` | Token | Dashboard statistics |
| `GET` | `/api/clients` | Token | List/search/filter clients |
| `PATCH` | `/api/clients/{id}/consent` | Token | Record/revoke SMS consent |
| `PATCH` | `/api/clients/{id}/opt-out` | Token | Set opt-out status |
| `POST` | `/api/reminders/preview` | Token | Preview eligible clients and messages |
| `POST` | `/api/reminders/send` | Admin | Send reminders to eligible clients |
| `POST` | `/api/reminders/run-scheduled` | Admin | Trigger scheduled cycle manually |
| `POST` | `/api/templates/generate` | Token | Generate AI / fallback templates |
| `GET` | `/api/logs` | Token | SMS delivery log history |
| `POST` | `/api/logs/sync` | Admin | Sync delivery statuses from Semaphore |

---

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python -m pytest tests/ -v
```

---

## Roadmap — Next Updates

The following improvements are planned for future versions. **If you are an AI assistant working on this project, prioritize items at the top of the list.**

### High Priority
1. **Component Refactor** — Break `App.tsx` (currently ~67KB, one large file) into smaller, reusable React components: `LoginForm`, `Dashboard`, `ClientTable`, `ReminderPanel`, `LogsView`, `ReadinessPanel`, `ConsentModal`, etc.
2. **Client-side Routing** — Add React Router for proper URL-based navigation instead of in-component tab state.
3. **Responsive Mobile Polish** — Improve the mobile experience for staff using tablets or phones during rounds.
4. **Error Boundaries and Toast Notifications** — Add user-facing error handling with toast/snackbar notifications instead of silent console errors.

### Medium Priority
5. **Batch Consent Upload** — Allow importing consent records from a CSV to support large-scale onboarding.
6. **Client Detail View** — Individual client page showing full history: all reminders sent, consent timeline, visit history.
7. **SMS Template Library** — Save, edit, and reuse custom templates (currently only AI-generated or built-in).
8. **Dashboard Charts** — Add visual charts (bar/line) for FPA uptake trends, monthly reminder volume, consent rates over time.
9. **Pagination and Virtual Scrolling** — Client list needs pagination or virtualization for performance when the client count grows beyond ~500.
10. **Accessibility (a11y)** — ARIA labels, keyboard navigation, screen reader support across the portal.

### Lower Priority
11. **Email Channel** — Add email as a secondary outreach channel alongside SMS.
12. **Multi-hospital Tenancy** — Support multiple hospitals sharing the same deployment with isolated data.
13. **Offline/PWA Support** — Allow staff to view client lists offline and queue reminder actions.
14. **Audit Trail Dashboard** — Visual audit log with filtering, export, and admin-level review.
15. **Automated E2E Tests** — Playwright or Cypress browser tests for the full login → preview → send flow.
16. **CI/CD Pipeline** — GitHub Actions workflow for linting, testing, building, and deploying.
17. **Docker Compose** — One-command local setup with Docker for both backend and frontend.
18. **Rate Limiting and Abuse Prevention** — Add request rate limiting to the API to prevent abuse.

---

## For AI Contributors — Architecture Guide

> **If you are an AI (Gemini, Claude, GPT, Copilot, etc.) that has been asked to work on this project, read this section carefully before making changes.**

### How the App Works (End-to-End Flow)

1. **Staff logs in** → `POST /api/auth/login` → receives a JWT.
2. **Dashboard loads** → `GET /api/dashboard` → shows client totals, FPA uptake, reminder counts.
3. **Staff views clients** → `GET /api/clients?search=&status=all` → filterable list.
4. **Staff records consent** → `PATCH /api/clients/{id}/consent` → marks SMS consent with method and timestamp.
5. **Admin previews reminders** → `POST /api/reminders/preview` → server evaluates eligibility for each client against the policy engine (consent, opt-out, quarterly limits, phone validation).
6. **Admin sends** → `POST /api/reminders/send` → server re-checks eligibility, enforces quiet hours, sends via Semaphore (or simulates), logs results, updates reminder counts.
7. **Logs sync** → `POST /api/logs/sync` → pulls delivery status updates from Semaphore API.

### Key Design Decisions

- **All business rules are server-enforced.** The frontend is a presentation layer only. Never add eligibility, consent, or sending logic to the React app.
- **Demo mode is the default.** All data in demo mode comes from `backend/data/demo_seed.json`. No real SMS are ever sent. The demo store resets from the seed on startup.
- **No client data goes to Claude.** The template generator only sends campaign tone instructions. The `{name}` placeholder is filled server-side after templates are generated.
- **Safety locks are layered.** Multiple boolean flags (`DEMO_MODE`, `SMS_DRY_RUN`, `LIVE_SMS_ENABLED`, `SECURE_DEPLOYMENT_CONFIRMED`, `DPO_REVIEW_CONFIRMED`) must all be configured correctly before a real SMS can be sent. The readiness panel checks all of them.
- **Repository pattern abstracts data storage.** `repository.py` has `DemoRepository` (JSON file) and `GoogleSheetsRepository`. Adding a new data backend (e.g., PostgreSQL) means implementing the `ClientRepository` protocol.

### Where Things Live

| What | Where | Notes |
|------|-------|-------|
| All API routes | `backend/app/main.py` | Single file, `create_app()` factory |
| Business rules | `backend/app/policy.py` | Phase logic, eligibility, quiet hours |
| Reminder logic | `backend/app/reminders.py` | Preview + send orchestration |
| Data models | `backend/app/schemas.py` | Pydantic models, shared types |
| Data access | `backend/app/repository.py` | Demo JSON + Google Sheets |
| External APIs | `backend/app/integrations.py` | Semaphore SMS, Claude templates |
| Auth | `backend/app/security.py` | JWT + Argon2 password handling |
| Config | `backend/app/config.py` | All env vars, loaded once |
| Frontend (all) | `frontend/src/App.tsx` | ⚠️ Monolithic — refactoring is the #1 priority |
| Type contracts | `frontend/src/types.ts` | Must stay in sync with `schemas.py` |

### Rules for Making Changes

1. **Keep `schemas.py` and `types.ts` in sync.** If you add a field to a Pydantic model, add the matching TypeScript interface field.
2. **Do not bypass safety checks.** Never remove or weaken the readiness panel, quiet hours, or consent enforcement.
3. **Preserve demo mode.** All features must work correctly in demo mode without any external API keys.
4. **Run tests after changes.** Execute `pytest tests/ -v` from the backend directory.
5. **Keep the `.env.example` updated.** If you add a new env var, add it to `.env.example` with a sensible default and a comment.
6. **Don't commit secrets.** `.env`, credentials, and API keys are gitignored. Never hardcode them.
7. **Filipino context matters.** Phone validation targets Philippine mobile numbers (09xx). Times use Asia/Manila. Templates include Tagalog variants.

### Suggested First Tasks for AI

If you've been asked to "improve" or "upgrade" this project with no specific instructions, start here:

1. **Split `App.tsx`** into components — this is the single biggest code quality issue.
2. **Add React Router** — replace the tab state with proper URL navigation.
3. **Add loading states and error toasts** — the UX silently fails on API errors.
4. **Add dashboard charts** — use a lightweight charting library (e.g., Recharts).
5. **Write more tests** — `test_api.py` exists but coverage is limited.

---

## Safety and Privacy Notice

- Default configuration is **`DEMO_MODE=true`**: all displayed clients are fictitious and SMS transmissions are simulated.
- **Do not enter real patient or client information** during prototype evaluation.
- Before handling real client contact data, USM Hospital must:
  - Complete its privacy and security approval process
  - Confirm consent and opt-out procedures comply with Philippine data privacy law
  - Secure the deployment environment and all credentials
  - Review Google Sheet ownership and access controls
  - Conduct a supervised pilot with DPO oversight

---

## License

This project is developed for the University of Southern Mindanao Hospital. Contact the repository owner for usage terms.
