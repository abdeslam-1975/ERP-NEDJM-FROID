export const FINANCE_WORK_MODULES = [
  "banque",
  "caisse",
  "ventes",
  "achats",
  "finance_settings",
  "app",
] as const;

export type FinanceWorkModule = (typeof FINANCE_WORK_MODULES)[number];

export const FINANCE_WORK_MODULE_LABELS: Record<FinanceWorkModule, { fr: string; ar: string }> = {
  banque: { fr: "Banque", ar: "البنك" },
  caisse: { fr: "Caisse", ar: "الصندوق" },
  ventes: { fr: "Ventes", ar: "المبيعات" },
  achats: { fr: "Achats", ar: "المشتريات" },
  finance_settings: { fr: "Paramètres finance", ar: "إعدادات المالية" },
  app: { fr: "Connexion ERP", ar: "تسجيل الدخول" },
};

export type FinanceWorkModuleStat = {
  module: FinanceWorkModule;
  seconds: number;
  first_start: string | null;
  last_activity: string | null;
};

export type FinanceWorkUserRow = {
  user_id: string;
  name: string;
  email: string;
  last_login_at: string | null;
  first_activity_at: string | null;
  last_activity_at: string | null;
  total_seconds: number;
  modules: FinanceWorkModuleStat[];
};

export type FinanceWorkDailyReport = {
  work_date: string;
  timezone: string;
  generated_at: string;
  users: FinanceWorkUserRow[];
};

export function isFinanceWorkModule(value: string): value is FinanceWorkModule {
  return (FINANCE_WORK_MODULES as readonly string[]).includes(value);
}

export function formatDurationSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, "0")} s`;
  return `${s} s`;
}

export function algiersDateIso(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatAlgiersDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Algiers",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function parseFinanceWorkDailyReport(raw: unknown): FinanceWorkDailyReport | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const work_date = typeof obj.work_date === "string" ? obj.work_date : null;
  if (!work_date) return null;
  const usersRaw = Array.isArray(obj.users) ? obj.users : [];
  const users: FinanceWorkUserRow[] = usersRaw.map((row) => {
    const u = (row ?? {}) as Record<string, unknown>;
    const modulesRaw = Array.isArray(u.modules) ? u.modules : [];
    const modules: FinanceWorkModuleStat[] = modulesRaw
      .map((row) => {
        const item = (row ?? {}) as Record<string, unknown>;
        const code =
          typeof item.module === "string" && isFinanceWorkModule(item.module) ? item.module : null;
        if (!code) return null;
        return {
          module: code,
          seconds: Number(item.seconds) || 0,
          first_start: typeof item.first_start === "string" ? item.first_start : null,
          last_activity: typeof item.last_activity === "string" ? item.last_activity : null,
        };
      })
      .filter((x): x is FinanceWorkModuleStat => x != null);
    return {
      user_id: String(u.user_id ?? ""),
      name: String(u.name ?? u.email ?? "—"),
      email: String(u.email ?? ""),
      last_login_at: typeof u.last_login_at === "string" ? u.last_login_at : null,
      first_activity_at: typeof u.first_activity_at === "string" ? u.first_activity_at : null,
      last_activity_at: typeof u.last_activity_at === "string" ? u.last_activity_at : null,
      total_seconds: Number(u.total_seconds) || 0,
      modules,
    };
  });
  return {
    work_date,
    timezone: typeof obj.timezone === "string" ? obj.timezone : "Africa/Algiers",
    generated_at: typeof obj.generated_at === "string" ? obj.generated_at : new Date().toISOString(),
    users,
  };
}
