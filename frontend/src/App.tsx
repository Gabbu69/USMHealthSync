import {
  BellRing,
  CalendarClock,
  ChartNoAxesColumnIncreasing,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { api, clearToken, getToken, login, saveToken } from "./api";
import type {
  AppConfig,
  Client,
  ConsentMethod,
  Dashboard,
  Language,
  Log,
  Phase,
  PreviewResponse,
  Readiness,
  TemplateResponse,
  User,
} from "./types";

type Section = "dashboard" | "clients" | "reminders" | "templates" | "logs" | "compliance";
type TourStep = {
  section: Section;
  selector: string;
  title: string;
  body: string;
};
type HelpTopic = {
  question: string;
  answer: string;
};

const navigation: Array<{ key: Section; label: string; icon: typeof Users }> = [
  { key: "dashboard", label: "Dashboard", icon: ChartNoAxesColumnIncreasing },
  { key: "clients", label: "Client List", icon: Users },
  { key: "reminders", label: "Reminders", icon: BellRing },
  { key: "templates", label: "Message Templates", icon: Sparkles },
  { key: "logs", label: "SMS Logs", icon: ClipboardList },
  { key: "compliance", label: "Setup & Safety", icon: ShieldCheck },
];

const tourSteps: TourStep[] = [
  {
    section: "dashboard",
    selector: "[data-tour='dashboard-overview']",
    title: "Start on the dashboard",
    body: "Use these cards to quickly check total clients, completed FPA visits, clients who still need follow-up, and overdue cases.",
  },
  {
    section: "dashboard",
    selector: "[data-tour='dashboard-activity']",
    title: "Review reminder activity",
    body: "This chart shows how many reminders were handled in each campaign quarter. The active quarter is highlighted.",
  },
  {
    section: "clients",
    selector: "[data-tour='clients-nav']",
    title: "Open the client list",
    body: "Go here to search the roster, check FPA status, record SMS consent, and manage opt-outs.",
  },
  {
    section: "clients",
    selector: "[data-tour='client-search']",
    title: "Find a client",
    body: "Search by client name or ID, then filter by All, Availed, Not Availed, or Opted Out to narrow the table.",
  },
  {
    section: "clients",
    selector: "[data-tour='client-consent']",
    title: "Record SMS consent",
    body: "Click this when a client has given permission to receive reminders. The app asks how consent was collected before saving.",
  },
  {
    section: "clients",
    selector: "[data-tour='prepare-reminders']",
    title: "Prepare reminders",
    body: "After reviewing clients, use this button to move to the reminder workflow with eligible clients selected.",
  },
  {
    section: "reminders",
    selector: "[data-tour='reminder-phase']",
    title: "Choose the campaign quarter",
    body: "Select Q1, Q2, or Q3. Sending is only allowed for the currently active campaign period.",
  },
  {
    section: "reminders",
    selector: "[data-tour='recipient-list']",
    title: "Select recipients",
    body: "Check or uncheck clients before previewing. Opted-out clients and clients who already availed are clearly marked.",
  },
  {
    section: "reminders",
    selector: "[data-tour='preview-reminders']",
    title: "Preview before sending",
    body: "Always preview first. The system shows final message text, eligibility, quiet-hours blocks, and required disclaimers.",
  },
  {
    section: "templates",
    selector: "[data-tour='template-generator']",
    title: "Generate message templates",
    body: "Admins can create English and Tagalog reminder drafts for each phase without sending client names or phone numbers to AI.",
  },
  {
    section: "logs",
    selector: "[data-tour='sms-logs']",
    title: "Check SMS logs",
    body: "Use logs as the audit trail for processed reminders, delivery status, message content, and timestamps.",
  },
  {
    section: "compliance",
    selector: "[data-tour='safety-controls']",
    title: "Review setup and safety",
    body: "This page lists live SMS safeguards such as quiet hours, consent rules, reminder limits, opt-outs, and readiness checks.",
  },
];

const sectionHelp: Record<Section, { title: string; answer: string }> = {
  dashboard: {
    title: "What should I do on the dashboard?",
    answer:
      "Use the dashboard to check the current FPA reminder status. Look at Total Clients, FPA Availed, Not Availed, and Overdue first, then review recent SMS activity to see what has already happened.",
  },
  clients: {
    title: "What should I do in Client List?",
    answer:
      "Search for a client, check their FPA status, then record SMS consent before including them in reminders. If a client refuses texts, use Opt out so the system excludes them.",
  },
  reminders: {
    title: "How do I send reminders?",
    answer:
      "Choose the campaign quarter, review the selected recipients, optionally adjust the message template, then click Preview reminders. Administrators can release approved reminders after checking the preview.",
  },
  templates: {
    title: "What are Message Templates for?",
    answer:
      "Admins use this page to generate approved reminder drafts for Q1, Q2, or Q3. These drafts do not include client names or phone numbers.",
  },
  logs: {
    title: "What are SMS Logs for?",
    answer:
      "Use SMS Logs to confirm when reminders were processed, which client was involved, what message was used, and whether delivery succeeded or failed.",
  },
  compliance: {
    title: "What should I check in Setup & Safety?",
    answer:
      "Review the safety rules before live use: quiet hours, consent requirements, opt-outs, reminder limits, disclaimers, and go-live readiness.",
  },
};

const helpTopics: HelpTopic[] = [
  {
    question: "I am new. What is the safest first step?",
    answer:
      "Start with Dashboard to understand the current status, then open Client List to confirm consent and opt-out details before preparing reminders.",
  },
  {
    question: "Why can I not send SMS?",
    answer:
      "Sending can be disabled when you are not an administrator, the selected quarter is not active, it is quiet hours, no eligible clients are selected, or live SMS safety settings are not ready.",
  },
  {
    question: "Who is eligible for reminders?",
    answer:
      "A client is eligible only if they have SMS consent, have not availed FPA yet, are not opted out, and have not reached the reminder limit for the quarter.",
  },
  {
    question: "What does Record consent mean?",
    answer:
      "Use Record consent when the client has agreed to receive SMS reminders. Choose whether consent was written, verbal, digital, or imported with approval.",
  },
  {
    question: "What does Opt out do?",
    answer:
      "Opt out stops SMS reminders for that client. The client stays in the roster, but the system excludes them from reminder sending.",
  },
  {
    question: "Should I use Preview reminders?",
    answer:
      "Yes. Preview reminders lets you check the recipients, message text, eligibility, disclaimers, and blocked sends before anything is released.",
  },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [section, setSection] = useState<Section>("dashboard");
  const [mobileNav, setMobileNav] = useState(false);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState("");
  const [tourOpen, setTourOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api<User>("/auth/me")
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setChecking(false));
  }, []);

  async function refresh() {
    try {
      const [nextConfig, nextDashboard, nextClients, nextLogs, nextReadiness] = await Promise.all([
        api<AppConfig>("/config"),
        api<Dashboard>("/dashboard"),
        api<Client[]>("/clients"),
        api<Log[]>("/logs"),
        api<Readiness>("/readiness"),
      ]);
      setConfig(nextConfig);
      setDashboard(nextDashboard);
      setClients(nextClients);
      setLogs(nextLogs);
      setReadiness(nextReadiness);
      setError("");
    } catch (requestError) {
      setError((requestError as Error).message);
    }
  }

  useEffect(() => {
    if (user) {
      void refresh();
    }
  }, [user]);

  const visibleNavigation =
    user?.role === "admin"
      ? navigation
      : navigation.filter((item) => item.key !== "templates" && item.key !== "compliance");
  const availableTourSteps = tourSteps.filter((step) =>
    step.section === "dashboard" || visibleNavigation.some((item) => item.key === step.section),
  );
  const activeTourStep = availableTourSteps[Math.min(tourIndex, availableTourSteps.length - 1)];

  useEffect(() => {
    if (tourOpen && activeTourStep && section !== activeTourStep.section) {
      setSection(activeTourStep.section);
      setMobileNav(false);
    }
  }, [activeTourStep, section, tourOpen]);

  function logout() {
    clearToken();
    setUser(null);
    setConfig(null);
  }

  if (checking) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <LoginScreen onAuthenticated={setUser} />;
  }

  function startTour() {
    setTourIndex(0);
    setTourOpen(true);
  }

  return (
    <div className="min-h-screen bg-usm-cream lg:flex">
      <aside
        className={`${mobileNav ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-30 w-72 bg-usm-green-deep px-5 py-6 text-white transition-transform lg:static lg:translate-x-0`}
      >
        <div className="flex items-start justify-between">
          <Brand inverted />
          <button className="mt-1 lg:hidden" onClick={() => setMobileNav(false)} aria-label="Close menu">
            <X size={22} />
          </button>
        </div>
        <div className="mt-10 space-y-1">
          {visibleNavigation.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => {
                setSection(key);
                setMobileNav(false);
              }}
              data-tour={`${key === "clients" ? "clients" : key === "templates" ? "templates" : key === "logs" ? "logs" : key === "compliance" ? "safety" : key}-nav`}
              className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition ${
                section === key
                  ? "bg-white text-usm-green-deep shadow"
                  : "text-green-50 hover:bg-white/10"
              }`}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </div>
        <div className="absolute bottom-6 left-5 right-5 rounded-xl border border-white/15 bg-white/5 p-4 text-xs text-green-50">
          <p className="font-semibold text-white">PhilHealth UHC Retention</p>
          <p className="mt-1">Annual FPA reminder management for authorized hospital staff.</p>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="fixed inset-0 z-20 bg-black/35 lg:hidden"
          aria-label="Close navigation overlay"
          onClick={() => setMobileNav(false)}
        />
      )}

      <main className="min-w-0 flex-1">
        <header className="flex h-18 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button className="text-usm-green lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open menu">
              <Menu />
            </button>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-400">USM Hospital</p>
              <p className="font-semibold text-slate-800">{navigation.find((item) => item.key === section)?.label}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {config?.demo_mode && (
              <span className="hidden rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 sm:inline">
                Synthetic Demo Data
              </span>
            )}
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">{user.display_name}</p>
              <p className="text-xs uppercase text-slate-400">{user.role}</p>
            </div>
            <button
              onClick={startTour}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              <HelpCircle size={17} />
              <span className="hidden sm:inline">Guide</span>
            </button>
            <button
              onClick={() => setHelpOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-usm-green text-white shadow-sm hover:bg-usm-green-deep"
              aria-label="Open help"
              title="Help"
            >
              <HelpCircle size={20} />
            </button>
            <button
              onClick={logout}
              className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
              aria-label="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <div className="p-4 sm:p-8">
          {config?.demo_mode && (
            <div className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <ShieldCheck className="shrink-0" size={20} />
              <p>
                Prototype mode: all client records shown are synthetic and SMS actions are simulated.
                Do not enter real patient information.
              </p>
            </div>
          )}
          {error && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}
          {section === "dashboard" && <DashboardScreen dashboard={dashboard} />}
          {section === "clients" && (
            <ClientsScreen clients={clients} onUpdated={refresh} onOpenReminders={() => setSection("reminders")} />
          )}
          {section === "reminders" && config && (
            <RemindersScreen config={config} clients={clients} onCompleted={refresh} />
          )}
          {section === "templates" && config && <TemplatesScreen phase={config.active_phase ?? "Q1"} />}
          {section === "logs" && config && (
            <LogsScreen logs={logs} isAdmin={config.user_role === "admin"} onRefresh={refresh} />
          )}
          {section === "compliance" && <ComplianceScreen config={config} readiness={readiness} />}
        </div>
      </main>
      {tourOpen && activeTourStep && (
        <TourOverlay
          step={activeTourStep}
          index={Math.min(tourIndex, availableTourSteps.length - 1)}
          total={availableTourSteps.length}
          onBack={() => setTourIndex((current) => Math.max(0, current - 1))}
          onNext={() => {
            if (tourIndex >= availableTourSteps.length - 1) {
              setTourOpen(false);
              return;
            }
            setTourIndex((current) => current + 1);
          }}
          onClose={() => setTourOpen(false)}
        />
      )}
      <button
        onClick={() => setHelpOpen(true)}
        className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-usm-green text-white shadow-xl ring-4 ring-white/80 hover:bg-usm-green-deep"
        aria-label="Open help"
        title="Help"
      >
        <HelpCircle size={27} />
      </button>
      {helpOpen && <HelpDialog section={section} onStartTour={startTour} onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function Brand({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/usm-hospital-logo.png"
        alt="USM Hospital logo"
        className="h-14 w-14 shrink-0 object-contain"
      />
      <div>
        <p className={`text-lg font-bold leading-tight ${inverted ? "text-white" : "text-usm-green-deep"}`}>
          HealthSync
        </p>
        <p className={`text-xs ${inverted ? "text-green-100" : "text-slate-500"}`}>Kabacan Hospital</p>
      </div>
    </div>
  );
}

function HelpDialog({
  section,
  onStartTour,
  onClose,
}: {
  section: Section;
  onStartTour: () => void;
  onClose: () => void;
}) {
  const [selectedTopic, setSelectedTopic] = useState(0);
  const currentHelp = sectionHelp[section];
  const topic = helpTopics[selectedTopic];

  function startGuidedTour() {
    onClose();
    onStartTour();
  }

  return (
    <ModalFrame onClose={onClose} maxWidth="max-w-3xl">
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[0.95fr_1.05fr]">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-usm-green">Help Center</p>
              <h3 className="mt-1 text-2xl font-bold text-slate-900">What do you need help with?</h3>
            </div>
            <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-50" aria-label="Close help">
              <X size={20} />
            </button>
          </div>
          <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-usm-green-deep">{currentHelp.title}</p>
            <p className="mt-2 text-sm leading-6 text-emerald-900">{currentHelp.answer}</p>
          </div>
          <button
            onClick={startGuidedTour}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-usm-green px-4 py-3 text-sm font-semibold text-white hover:bg-usm-green-deep"
          >
            <HelpCircle size={17} />
            Show step-by-step guide
          </button>
        </div>
        <div>
          <p className="mb-3 text-sm font-semibold text-slate-700">Common questions</p>
          <div className="grid gap-2">
            {helpTopics.map((item, index) => (
              <button
                key={item.question}
                onClick={() => setSelectedTopic(index)}
                className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                  selectedTopic === index
                    ? "border-usm-green bg-usm-green text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-200 hover:bg-emerald-50"
                }`}
              >
                {item.question}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">{topic.question}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{topic.answer}</p>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

function TourOverlay({
  step,
  index,
  total,
  onBack,
  onNext,
  onClose,
}: {
  step: TourStep;
  index: number;
  total: number;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    function updateTarget() {
      const target = document.querySelector(step.selector);
      if (!target) {
        setRect(null);
        return;
      }
      target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      setTimeout(() => setRect(target.getBoundingClientRect()), 180);
    }

    updateTarget();
    window.addEventListener("resize", updateTarget);
    window.addEventListener("scroll", updateTarget, true);
    return () => {
      window.removeEventListener("resize", updateTarget);
      window.removeEventListener("scroll", updateTarget, true);
    };
  }, [step.selector]);

  const cardSide = rect && rect.left + rect.width / 2 > window.innerWidth / 2 ? "left-4" : "right-4";

  return (
    <div className="fixed inset-0 z-50">
      <button className="absolute inset-0 cursor-pointer bg-slate-950/55" onClick={onNext} aria-label="Continue guide" />
      {rect && (
        <button
          onClick={onNext}
          className="absolute cursor-pointer rounded-2xl border-2 border-usm-gold bg-white/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.55),0_0_0_6px_rgba(211,165,42,0.25)]"
          aria-label="Continue guide from highlighted area"
          style={{
            left: Math.max(8, rect.left - 8),
            top: Math.max(8, rect.top - 8),
            width: rect.width + 16,
            height: rect.height + 16,
          }}
        />
      )}
      <div
        className={`absolute bottom-4 ${cardSide} w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-slate-100 bg-white p-5 shadow-2xl`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-usm-green">
              Step {index + 1} of {total}
            </p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{step.title}</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-50" aria-label="Close guide">
            <X size={19} />
          </button>
        </div>
        <p className="text-sm leading-6 text-slate-600">{step.body}</p>
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          Click anywhere outside this box to continue.
        </p>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-500">
            Skip
          </button>
          <div className="flex gap-2">
            <button
              onClick={onBack}
              disabled={index === 0}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-40"
            >
              Back
            </button>
            <button onClick={onNext} className="rounded-xl bg-usm-green px-4 py-2.5 text-sm font-semibold text-white">
              {index === total - 1 ? "Finish" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-usm-cream text-usm-green">
      <p className="text-sm font-semibold">Loading USM HealthSync...</p>
    </div>
  );
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("Admin123!");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    api<{ mode: string }>("/health", {}, false)
      .then((health) => setDemo(health.mode === "demo"))
      .catch(() => setDemo(false));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await login(username, password);
      saveToken(response.access_token);
      onAuthenticated(response.user);
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-usm-cream lg:grid-cols-[1.1fr_0.9fr]">
      <div className="hidden bg-usm-green-deep p-16 text-white lg:flex lg:flex-col lg:justify-between">
        <Brand inverted />
        <div className="max-w-lg">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.25em] text-usm-gold">
            UHC Client Retention
          </p>
          <h1 className="text-5xl font-bold leading-tight">Annual FPA reminders, managed with care.</h1>
          <p className="mt-5 text-lg text-green-100">
            Authorized staff can monitor annual assessment uptake and send compliant SMS reminders.
          </p>
        </div>
        <p className="text-sm text-green-100">University of Southern Mindanao Hospital | Kabacan, Cotabato</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <p className="text-sm font-semibold text-usm-green">Staff Portal</p>
          <h2 className="mt-2 text-3xl font-bold text-slate-900">Sign in</h2>
          <p className="mt-2 text-sm text-slate-500">Use your approved hospital staff account.</p>
          <label className="mt-8 block text-sm font-medium text-slate-700">
            Username
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-usm-green"
              autoComplete="username"
            />
          </label>
          <label className="mt-5 block text-sm font-medium text-slate-700">
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-usm-green"
              autoComplete="current-password"
            />
          </label>
          {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button
            disabled={busy}
            className="mt-7 w-full rounded-xl bg-usm-green px-5 py-3 font-semibold text-white transition hover:bg-usm-green-deep disabled:opacity-60"
          >
            {busy ? "Signing in..." : "Sign in securely"}
          </button>
          {demo && (
            <div className="mt-7 rounded-xl bg-amber-50 p-4 text-xs text-amber-900">
              <p className="font-semibold">Demo access only</p>
              <p className="mt-1">Administrator: admin / Admin123!</p>
              <p>Staff: staff / Staff123!</p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

function DashboardScreen({ dashboard }: { dashboard: Dashboard | null }) {
  if (!dashboard) return <PanelLoader />;
  const cards = [
    { label: "Total Clients", value: dashboard.total_clients, tone: "text-slate-900", icon: Users },
    { label: "FPA Availed", value: dashboard.availed, tone: "text-emerald-700", icon: CheckCircle2 },
    { label: "Not Availed", value: dashboard.not_availed, tone: "text-amber-700", icon: XCircle },
    { label: "Overdue", value: dashboard.overdue, tone: "text-red-700", icon: CalendarClock },
  ];
  const maximum = Math.max(1, ...Object.values(dashboard.reminders_by_phase));
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Retention Overview</h2>
        <p className="mt-1 text-sm text-slate-500">
          Campaign performance for annual First Patient Assessment reminders.
        </p>
      </div>
      <div data-tour="dashboard-overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, tone, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-sm font-medium">{label}</span>
              <Icon size={20} />
            </div>
            <p className={`mt-4 text-4xl font-bold ${tone}`}>{value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.05fr]">
        <div data-tour="dashboard-activity" className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <div className="flex justify-between">
            <div>
              <h3 className="font-semibold text-slate-900">Reminder Activity</h3>
              <p className="text-sm text-slate-500">Messages issued per campaign quarter</p>
            </div>
            <StatusPill label={dashboard.active_phase ? `${dashboard.active_phase} Active` : "Q4 Review"} kind="neutral" />
          </div>
          <div className="mt-8 space-y-5">
            {(["Q1", "Q2", "Q3"] as Phase[]).map((phase) => (
              <div key={phase}>
                <div className="mb-2 flex justify-between text-sm">
                  <span className="font-medium text-slate-700">{phase}</span>
                  <span className="text-slate-500">{dashboard.reminders_by_phase[phase]} reminders</span>
                </div>
                <div className="h-3 rounded-full bg-slate-100">
                  <div
                    className={`h-3 rounded-full ${phase === dashboard.active_phase ? "bg-usm-green" : "bg-usm-gold"}`}
                    style={{ width: `${(dashboard.reminders_by_phase[phase] / maximum) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <h3 className="font-semibold text-slate-900">Recent SMS Activity</h3>
          <p className="mb-5 text-sm text-slate-500">Latest logged reminder events</p>
          {dashboard.recent_logs.length === 0 ? (
            <EmptyText text="No reminders recorded yet." />
          ) : (
            <div className="space-y-4">
              {dashboard.recent_logs.map((log) => (
                <div key={log.id} className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{log.client_name}</p>
                    <p className="text-xs text-slate-400">{formatDateTime(log.timestamp)} | {log.phase}</p>
                  </div>
                  <StatusPill label={log.delivery_status} kind={log.delivery_status === "failed" ? "danger" : "success"} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ClientsScreen({
  clients,
  onUpdated,
  onOpenReminders,
}: {
  clients: Client[];
  onUpdated: () => Promise<void>;
  onOpenReminders: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consentClient, setConsentClient] = useState<Client | null>(null);
  const [smsPreferenceClient, setSmsPreferenceClient] = useState<Client | null>(null);
  const visible = useMemo(
    () =>
      clients.filter((client) => {
        const match = `${client.id} ${client.name}`.toLowerCase().includes(search.toLowerCase());
        if (!match) return false;
        if (filter === "availed") return client.fpa_availed;
        if (filter === "not_availed") return !client.fpa_availed && !client.opt_out;
        if (filter === "opted_out") return client.opt_out;
        return true;
      }),
    [clients, filter, search],
  );
  const availedCount = clients.filter((client) => client.fpa_availed).length;
  const eligibleCount = clients.filter((client) => client.sms_consent && !client.fpa_availed && !client.opt_out).length;
  const optedOutCount = clients.filter((client) => client.opt_out).length;

  async function setOptOut(client: Client) {
    setUpdating(client.id);
    setError("");
    setNotice("");
    try {
      await api<Client>(`/clients/${client.id}/opt-out`, {
        method: "PATCH",
        body: JSON.stringify({ opt_out: !client.opt_out }),
      });
      setNotice(client.opt_out ? "Client restored to reminder eligibility." : "Opt-out recorded. Client is excluded from SMS.");
      setSmsPreferenceClient(null);
      await onUpdated();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setUpdating(null);
    }
  }

  async function recordConsent(client: Client, consentMethod: ConsentMethod) {
    setUpdating(client.id);
    setError("");
    setNotice("");
    try {
      await api<Client>(`/clients/${client.id}/consent`, {
        method: "PATCH",
        body: JSON.stringify({ sms_consent: true, consent_method: consentMethod }),
      });
      setNotice(`SMS consent recorded for ${client.name}.`);
      setConsentClient(null);
      await onUpdated();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setUpdating(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <PageHeading
          title="Client List"
          subtitle="PhilHealth UHC retention roster and communication preferences."
          compact
        />
        <button
          onClick={onOpenReminders}
          data-tour="prepare-reminders"
          className="flex items-center justify-center gap-2 rounded-xl bg-usm-green px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-usm-green-deep"
        >
          <BellRing size={17} />
          Prepare reminders
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Registered Clients", value: clients.length, note: "Current roster", tone: "text-slate-900" },
          { label: "FPA Completed", value: availedCount, note: "Availed this year", tone: "text-emerald-700" },
          { label: "Eligible For SMS", value: eligibleCount, note: `${optedOutCount} opted out`, tone: "text-usm-green" },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-100 bg-white px-5 py-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{card.label}</p>
            <div className="mt-2 flex items-end justify-between gap-2">
              <p className={`text-3xl font-bold ${card.tone}`}>{card.value}</p>
              <p className="pb-1 text-xs text-slate-400">{card.note}</p>
            </div>
          </div>
        ))}
      </div>
      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
      <div data-tour="client-search" className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search client name or ID"
            className="w-full rounded-xl border border-slate-200 py-3 pl-11 pr-4 text-sm outline-none transition focus:border-usm-green focus:ring-2 focus:ring-emerald-100"
          />
        </label>
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-usm-green focus:ring-2 focus:ring-emerald-100"
        >
          <option value="all">All statuses</option>
          <option value="availed">Availed</option>
          <option value="not_availed">Not Availed</option>
          <option value="opted_out">Opted Out</option>
        </select>
        <p className="whitespace-nowrap px-2 text-sm text-slate-400">{visible.length} shown</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[960px] w-full table-fixed text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase tracking-[0.13em] text-slate-500">
              <tr>
                <th className="w-[18%] px-5 py-4 font-semibold">Client</th>
                <th className="w-[14%] px-4 py-4 font-semibold">Mobile Number</th>
                <th className="w-[12%] px-4 py-4 font-semibold">Birthday</th>
                <th className="w-[12%] px-4 py-4 font-semibold">Last Visit</th>
                <th className="w-[10%] px-4 py-4 font-semibold">Language</th>
                <th className="w-[11%] px-4 py-4 font-semibold">FPA Status</th>
                <th className="w-[12%] px-4 py-4 font-semibold">Reminders</th>
                <th className="w-[15%] px-4 py-4 font-semibold">SMS Consent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {visible.map((client) => (
                <tr key={client.id} className="transition hover:bg-emerald-50/35">
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-900">{client.name}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-400">{client.id}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 font-medium text-slate-700">{client.contact_number}</td>
                  <td className="px-4 py-4 text-slate-600">{formatDate(client.birthday)}</td>
                  <td className="px-4 py-4 text-slate-600">{formatDate(client.last_visit_date)}</td>
                  <td className="px-4 py-4 text-slate-600">{client.preferred_language}</td>
                  <td className="px-4 py-4">
                    <StatusPill
                      label={client.fpa_availed ? "Availed" : "Not Availed"}
                      kind={client.fpa_availed ? "success" : "warning"}
                    />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex gap-1.5">
                      {[
                        ["Q1", client.q1_reminders],
                        ["Q2", client.q2_reminders],
                        ["Q3", client.q3_reminders],
                      ].map(([label, count]) => (
                        <span
                          key={label}
                          className="rounded-md bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600"
                        >
                          {label} {count}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    {!client.sms_consent ? (
                      <button
                        disabled={updating === client.id}
                        onClick={() => setConsentClient(client)}
                        data-tour="client-consent"
                        className="whitespace-nowrap rounded-lg bg-usm-green px-3 py-2 text-xs font-semibold text-white transition hover:bg-usm-green-deep disabled:opacity-50"
                      >
                        Record consent
                      </button>
                    ) : (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-medium text-emerald-700">
                          Consented{client.consent_method ? ` - ${client.consent_method}` : ""}
                        </p>
                        <button
                          disabled={updating === client.id}
                          onClick={() => setSmsPreferenceClient(client)}
                          className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition ${
                            client.opt_out
                              ? "border-emerald-200 bg-emerald-50 text-usm-green hover:bg-emerald-100"
                              : "border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          } disabled:opacity-50`}
                        >
                          {updating === client.id ? "Saving..." : client.opt_out ? "Restore SMS" : "Opt out"}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {visible.length === 0 && <EmptyText text="No clients match the selected filters." />}
      </div>
      {consentClient && (
        <ConsentDialog
          client={consentClient}
          busy={updating === consentClient.id}
          onCancel={() => setConsentClient(null)}
          onSave={(method) => void recordConsent(consentClient, method)}
        />
      )}
      {smsPreferenceClient && (
        <SmsPreferenceDialog
          client={smsPreferenceClient}
          busy={updating === smsPreferenceClient.id}
          onCancel={() => setSmsPreferenceClient(null)}
          onConfirm={() => void setOptOut(smsPreferenceClient)}
        />
      )}
    </div>
  );
}

function SmsPreferenceDialog({
  client,
  busy,
  onCancel,
  onConfirm,
}: {
  client: Client;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const restoring = client.opt_out;
  return (
    <ModalFrame onClose={onCancel}>
      <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${restoring ? "bg-emerald-50 text-usm-green" : "bg-red-50 text-red-600"}`}>
        {restoring ? <BellRing size={27} /> : <XCircle size={27} />}
      </div>
      <h3 className="mt-4 text-center text-xl font-bold text-slate-900">
        {restoring ? "Restore SMS reminders?" : "Stop SMS reminders?"}
      </h3>
      <p className="mt-2 text-center text-sm leading-6 text-slate-600">
        {restoring
          ? `${client.name} will become eligible for annual FPA reminder messages again.`
          : `${client.name} will no longer receive annual FPA reminder messages.`}
      </p>
      <div className={`mt-5 rounded-xl p-3 text-sm ${restoring ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
        {restoring
          ? "Only restore messages if the client's consent remains valid."
          : "The opt-out will be applied immediately and the client will be excluded from sends."}
      </div>
      <div className="mt-6 flex gap-3">
        <button onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
          Cancel
        </button>
        <button
          disabled={busy}
          onClick={onConfirm}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-semibold text-white transition disabled:opacity-50 ${restoring ? "bg-usm-green hover:bg-usm-green-deep" : "bg-red-600 hover:bg-red-700"}`}
        >
          {busy ? "Saving..." : restoring ? "Restore SMS" : "Confirm opt-out"}
        </button>
      </div>
    </ModalFrame>
  );
}

function ConsentDialog({
  client,
  busy,
  onCancel,
  onSave,
}: {
  client: Client;
  busy: boolean;
  onCancel: () => void;
  onSave: (method: ConsentMethod) => void;
}) {
  const [method, setMethod] = useState<ConsentMethod>("Written");
  return (
    <ModalFrame onClose={onCancel}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-usm-green">
          <ShieldCheck size={27} />
        </div>
        <h3 className="mt-4 text-center text-xl font-bold text-slate-900">Record SMS consent</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Confirm that <span className="font-semibold">{client.name}</span> agreed to receive annual FPA SMS reminders.
        </p>
        <label className="mt-5 block text-sm font-semibold text-slate-700">
          How was consent obtained?
          <select
            value={method}
            onChange={(event) => setMethod(event.target.value as ConsentMethod)}
            className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-normal outline-none focus:border-usm-green"
          >
            <option value="Written">Written consent</option>
            <option value="Verbal">Verbal consent</option>
            <option value="Digital">Digital consent</option>
            <option value="Imported with approval">Imported with approval</option>
          </select>
        </label>
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
          Record consent only when the hospital has evidence or an approved process for it.
        </p>
        <div className="mt-6 flex gap-3">
          <button onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600">
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={() => onSave(method)}
            className="flex-1 rounded-xl bg-usm-green px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Saving..." : "Confirm consent"}
          </button>
        </div>
    </ModalFrame>
  );
}

function ModalFrame({
  children,
  onClose,
  maxWidth = "max-w-md",
}: {
  children: ReactNode;
  onClose: () => void;
  maxWidth?: string;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]" role="presentation">
      <button className="absolute inset-0" onClick={onClose} aria-label="Close dialog" />
      <div className={`relative z-10 w-full ${maxWidth} rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl`}>
        {children}
      </div>
    </div>
  );
}

function RemindersScreen({
  config,
  clients,
  onCompleted,
}: {
  config: AppConfig;
  clients: Client[];
  onCompleted: () => Promise<void>;
}) {
  const [phase, setPhase] = useState<Phase>(config.active_phase ?? "Q1");
  const [selected, setSelected] = useState<string[]>([]);
  const [template, setTemplate] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRelease, setConfirmRelease] = useState(false);

  useEffect(() => {
    setSelected(clients.filter((client) => client.sms_consent && !client.fpa_availed && !client.opt_out).map((client) => client.id));
  }, [clients]);

  function toggle(clientId: string) {
    setSelected((current) =>
      current.includes(clientId) ? current.filter((id) => id !== clientId) : [...current, clientId],
    );
    setPreview(null);
  }

  async function obtainPreview() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await api<PreviewResponse>("/reminders/preview", {
        method: "POST",
        body: JSON.stringify({ phase, client_ids: selected, message_template: template || null }),
      });
      setPreview(response);
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError("");
    try {
      const response = await api<{ sent_count: number }>("/reminders/send", {
        method: "POST",
        body: JSON.stringify({ phase, client_ids: selected, message_template: template || null }),
      });
      setNotice(`${response.sent_count} reminder${response.sent_count === 1 ? "" : "s"} processed successfully.`);
      setPreview(null);
      setConfirmRelease(false);
      await onCompleted();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeading title="SMS Reminders" subtitle="Preview personalized reminders before any messages enter the sending workflow." />
      <p className="mb-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-800">
        {config.can_send
          ? "Administrator release: review the eligible recipients and message text before sending."
          : "Staff preparation: review eligible recipients and prepare the message preview for administrator release."}
      </p>
      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-5 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <div data-tour="reminder-phase">
            <label className="text-sm font-semibold text-slate-700">Campaign quarter</label>
            <div className="mt-3 flex gap-2">
              {(["Q1", "Q2", "Q3"] as Phase[]).map((value) => (
                <button
                  key={value}
                  onClick={() => {
                    setPhase(value);
                    setPreview(null);
                  }}
                  className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold ${
                    phase === value ? "border-usm-green bg-usm-green text-white" : "border-slate-200 text-slate-600"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
            {config.active_phase !== phase && (
              <p className="mt-2 text-xs text-amber-700">
                Preview only: sends are allowed only during {config.active_phase ?? "Q1-Q3 active"} campaign period.
              </p>
            )}
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700">Optional custom template</label>
            <textarea
              value={template}
              onChange={(event) => {
                setTemplate(event.target.value);
                setPreview(null);
              }}
              rows={4}
              placeholder="Leave blank to use the approved template for each client's language. Use {name} for personalization."
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-usm-green"
            />
            <p className="mt-2 text-xs text-slate-400">The required disclaimer is appended by the server if missing.</p>
          </div>
          <div data-tour="recipient-list">
            <p className="text-sm font-semibold text-slate-700">Recipients ({selected.length} selected)</p>
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-slate-100 p-2">
              {clients.map((client) => (
                <label key={client.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={selected.includes(client.id)}
                    onChange={() => toggle(client.id)}
                    className="accent-usm-green"
                  />
                  <span className="flex-1 text-sm text-slate-700">{client.name}</span>
                  {client.opt_out && <StatusPill label="Opted Out" kind="neutral" />}
                  {client.fpa_availed && <StatusPill label="Availed" kind="success" />}
                </label>
              ))}
            </div>
          </div>
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {notice && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
          <button
            disabled={busy || selected.length === 0}
            onClick={() => void obtainPreview()}
            data-tour="preview-reminders"
            className="w-full rounded-xl bg-usm-green px-5 py-3 font-semibold text-white hover:bg-usm-green-deep disabled:opacity-50"
          >
            {busy ? "Working..." : "Preview reminders"}
          </button>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-900">Message Preview</h3>
              <p className="text-sm text-slate-500">Eligible recipients and final message text</p>
            </div>
            {preview && <StatusPill label={`${preview.eligible_count} eligible`} kind="success" />}
          </div>
          {!preview ? (
            <div className="mt-12 text-center text-sm text-slate-400">
              <MessageSquareText className="mx-auto mb-3" />
              Select clients and preview before sending.
            </div>
          ) : (
            <>
              {preview.quiet_hours_blocked && (
                <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  Sending is currently blocked during quiet hours (9:00 PM to 7:00 AM).
                </p>
              )}
              <div className="mt-5 max-h-[32rem] space-y-3 overflow-y-auto">
                {preview.items.map((item) => (
                  <div key={item.client.id} className="rounded-xl border border-slate-100 p-4">
                    <div className="mb-2 flex justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800">{item.client.name}</p>
                        {item.overdue && <StatusPill label="Overdue" kind="warning" />}
                      </div>
                      <StatusPill label={item.eligible ? "Eligible" : item.reasons.join(", ")} kind={item.eligible ? "success" : "neutral"} />
                    </div>
                    <p className="text-sm leading-6 text-slate-600">{item.personalized_message}</p>
                  </div>
                ))}
              </div>
              {config.can_send ? (
                <button
                  onClick={() => setConfirmRelease(true)}
                  disabled={busy || preview.eligible_count === 0 || preview.quiet_hours_blocked || phase !== config.active_phase}
                  className="mt-5 w-full rounded-xl bg-usm-gold px-5 py-3 font-semibold text-usm-green-deep hover:brightness-95 disabled:opacity-50"
                >
                  Release {preview.eligible_count} approved reminder{preview.eligible_count === 1 ? "" : "s"}
                </button>
              ) : (
                <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  Preview is ready. An administrator must review and release SMS messages.
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {confirmRelease && preview && (
        <ReleaseDialog
          count={preview.eligible_count}
          phase={phase}
          busy={busy}
          simulated={config.sms_dry_run}
          onCancel={() => setConfirmRelease(false)}
          onConfirm={() => void send()}
        />
      )}
    </div>
  );
}

function ReleaseDialog({
  count,
  phase,
  busy,
  simulated,
  onCancel,
  onConfirm,
}: {
  count: number;
  phase: Phase;
  busy: boolean;
  simulated: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalFrame onClose={onCancel}>
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-usm-gold">
        <MessageSquareText size={27} />
      </div>
      <h3 className="mt-4 text-center text-xl font-bold text-slate-900">
        {simulated ? "Confirm reminder simulation" : "Release SMS reminders?"}
      </h3>
      <p className="mt-2 text-center text-sm leading-6 text-slate-600">
        {simulated
          ? `This will simulate ${count} ${phase} reminder${count === 1 ? "" : "s"} and record the result in the log.`
          : `This will send ${count} ${phase} reminder${count === 1 ? "" : "s"} to eligible clients through Semaphore.`}
      </p>
      <div className="mt-5 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        <ShieldCheck className="mt-0.5 shrink-0" size={17} />
        <p>Confirm that the preview, selected recipients, consent status, and timing have been reviewed.</p>
      </div>
      <div className="mt-6 flex gap-3">
        <button onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
          Go back
        </button>
        <button
          disabled={busy}
          onClick={onConfirm}
          className="flex-1 rounded-xl bg-usm-green px-4 py-3 text-sm font-semibold text-white hover:bg-usm-green-deep disabled:opacity-50"
        >
          {busy ? "Processing..." : simulated ? "Simulate reminders" : "Confirm send"}
        </button>
      </div>
    </ModalFrame>
  );
}

function TemplatesScreen({ phase: initialPhase }: { phase: Phase }) {
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const [response, setResponse] = useState<TemplateResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setBusy(true);
    setError("");
    try {
      setResponse(
        await api<TemplateResponse>("/templates/generate", {
          method: "POST",
          body: JSON.stringify({ phase }),
        }),
      );
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeading
        title="AI Message Generator"
        subtitle="Prepare English and Tagalog reminder templates without transmitting client data."
      />
      <div data-tour="template-generator" className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm font-semibold text-slate-700">
            Reminder phase
            <select
              value={phase}
              onChange={(event) => setPhase(event.target.value as Phase)}
              className="mt-2 block rounded-xl border border-slate-200 px-5 py-3 font-normal outline-none"
            >
              <option value="Q1">Q1 - Friendly invitation</option>
              <option value="Q2">Q2 - Follow-up</option>
              <option value="Q3">Q3 - Final urgent reminder</option>
            </select>
          </label>
          <button
            onClick={() => void generate()}
            disabled={busy}
            className="rounded-xl bg-usm-green px-6 py-3 font-semibold text-white disabled:opacity-60"
          >
            <span className="flex items-center gap-2"><Sparkles size={17} />{busy ? "Generating..." : "Generate templates"}</span>
          </button>
        </div>
        {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {response && (
          <>
            <p className="mt-7 text-xs font-medium uppercase tracking-wide text-slate-400">
              Source: {response.generated_by}
            </p>
            <div className="mt-3 grid gap-4 lg:grid-cols-3">
              {(Object.keys(response.templates) as Language[]).map((language) => (
                <div key={language} className="rounded-xl border border-slate-100 bg-slate-50 p-5">
                  <p className="mb-3 text-sm font-semibold text-usm-green">{language}</p>
                  <p className="text-sm leading-6 text-slate-700">{response.templates[language]}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LogsScreen({ logs, isAdmin, onRefresh }: { logs: Log[]; isAdmin: boolean; onRefresh: () => Promise<void> }) {
  const [error, setError] = useState("");
  async function sync() {
    try {
      await api<Log[]>("/logs/sync", { method: "POST" });
      await onRefresh();
      setError("");
    } catch (requestError) {
      setError((requestError as Error).message);
    }
  }
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="SMS Logs" subtitle="Audit trail of processed reminders and reported delivery states." compact />
        {isAdmin && (
          <button onClick={() => void sync()} className="rounded-xl border border-usm-green px-4 py-2.5 text-sm font-semibold text-usm-green">
            Refresh delivery statuses
          </button>
        )}
      </div>
      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div data-tour="sms-logs" className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {["Timestamp", "Client", "Phase", "Message Content", "Delivery Status"].map((header) => (
                  <th key={header} className="px-5 py-4 font-semibold">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDateTime(log.timestamp)}</td>
                  <td className="px-5 py-4 font-medium text-slate-800">{log.client_name}</td>
                  <td className="px-5 py-4 text-slate-600">{log.phase}</td>
                  <td className="max-w-lg px-5 py-4 text-slate-600">{log.message}</td>
                  <td className="px-5 py-4">
                    <StatusPill label={log.delivery_status} kind={log.delivery_status === "failed" ? "danger" : "success"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logs.length === 0 && <EmptyText text="No SMS logs recorded." />}
      </div>
    </div>
  );
}

function ComplianceScreen({ config, readiness }: { config: AppConfig | null; readiness: Readiness | null }) {
  const rules = [
    "Sending is blocked server-side from 9:00 PM until 7:00 AM Philippine time.",
    `Each client is limited to ${config?.max_reminders_per_quarter ?? 2} reminders per quarter.`,
    "Only clients with recorded consent and no opt-out flag can receive an SMS.",
    "Every SMS includes a disclaimer instructing clients to disregard the message after availing.",
    "AI template generation receives campaign instructions only, never names or phone numbers.",
  ];
  return (
    <div>
      <PageHeading
        title="Compliance Controls"
        subtitle="Controls supporting Data Privacy Act duties, NTC messaging restrictions, and responsible UHC outreach."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div data-tour="safety-controls" className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <h3 className="font-semibold text-slate-900">Active safeguards</h3>
          <div className="mt-5 space-y-4">
            {rules.map((rule) => (
              <div key={rule} className="flex gap-3 text-sm leading-6 text-slate-600">
                <CheckCircle2 className="mt-0.5 shrink-0 text-usm-green" size={19} />
                <p>{rule}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl bg-usm-green-deep p-6 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-usm-gold">Go-Live Readiness</p>
            <StatusPill
              label={readiness?.ready_for_live_sms ? "Ready" : "Locked"}
              kind={readiness?.ready_for_live_sms ? "success" : "warning"}
            />
          </div>
          <h3 className="mt-3 text-xl font-bold">Real SMS remains protected</h3>
          <div className="mt-5 space-y-3">
            {readiness?.checks.map((check) => (
              <div key={check.key} className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {check.complete ? <CheckCircle2 size={16} className="text-emerald-300" /> : <XCircle size={16} className="text-usm-gold" />}
                  {check.label}
                </p>
                <p className="mt-1 pl-6 text-xs leading-5 text-green-100">{check.detail}</p>
              </div>
            )) ?? <p className="text-sm text-green-100">Checking configuration...</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function PageHeading({ title, subtitle, compact = false }: { title: string; subtitle: string; compact?: boolean }) {
  return (
    <div className={compact ? "" : "mb-6"}>
      <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

function PanelLoader() {
  return <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-400">Loading records...</div>;
}

function EmptyText({ text }: { text: string }) {
  return <p className="p-8 text-center text-sm text-slate-400">{text}</p>;
}

function StatusPill({ label, kind }: { label: string; kind: "success" | "warning" | "danger" | "neutral" }) {
  const colors = {
    success: "bg-emerald-50 text-emerald-700",
    warning: "bg-amber-50 text-amber-700",
    danger: "bg-red-50 text-red-700",
    neutral: "bg-slate-100 text-slate-600",
  };
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${colors[kind]}`}>{label}</span>;
}

function formatDate(value: string | null): string {
  if (!value) return "No record";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(new Date(value));
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  }).format(new Date(value));
}
