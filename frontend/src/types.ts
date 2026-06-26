export type Phase = "Q1" | "Q2" | "Q3";
export type Language = "English" | "Tagalog";
export type ConsentMethod = "Written" | "Verbal" | "Digital" | "Imported with approval";

export interface User {
  username: string;
  role: "admin" | "staff";
  display_name: string;
}

export interface LoginResponse {
  access_token: string;
  user: User;
}

export interface AppConfig {
  demo_mode: boolean;
  sms_dry_run: boolean;
  scheduler_enabled: boolean;
  active_phase: Phase | null;
  user_role: User["role"];
  can_send: boolean;
  max_reminders_per_quarter: number;
}

export interface Client {
  id: string;
  name: string;
  contact_number: string;
  birthday: string | null;
  last_visit_date: string | null;
  fpa_year: number | null;
  fpa_availed: boolean;
  status: string;
  sms_consent: boolean;
  consent_recorded_at: string | null;
  consent_method: ConsentMethod | null;
  opt_out: boolean;
  preferred_language: Language;
  q1_reminders: number;
  q2_reminders: number;
  q3_reminders: number;
  last_reminder_at: string | null;
}

export interface Log {
  id: string;
  timestamp: string;
  client_id: string;
  client_name: string;
  phase: Phase;
  message: string;
  delivery_status: string;
  message_id: string | null;
}

export interface Dashboard {
  total_clients: number;
  availed: number;
  not_availed: number;
  opted_out: number;
  consented: number;
  overdue: number;
  reminders_by_phase: Record<Phase, number>;
  active_phase: Phase | null;
  recent_logs: Log[];
}

export interface PreviewItem {
  client: Client;
  eligible: boolean;
  reasons: string[];
  overdue: boolean;
  personalized_message: string;
}

export interface PreviewResponse {
  phase: Phase;
  active_phase: Phase | null;
  quiet_hours_blocked: boolean;
  items: PreviewItem[];
  eligible_count: number;
}

export interface TemplateResponse {
  phase: Phase;
  templates: Record<Language, string>;
  generated_by: string;
}

export interface ReadinessCheck {
  key: string;
  label: string;
  complete: boolean;
  detail: string;
}

export interface Readiness {
  mode: string;
  live_sms_enabled: boolean;
  ready_for_live_sms: boolean;
  checks: ReadinessCheck[];
}
