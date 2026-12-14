/**
 * Active-work chronometer.
 *
 * Counts only time while the employee is actually using the application:
 * the tab is visible, the window is focused, and there was a real interaction
 * (pointer, keyboard, scroll, touch, input) within the idle window.
 * Time with the application merely left open is not counted.
 */

export const WORK_CLOCK_IDLE_MS = 90_000;
export const WORK_CLOCK_MAX_TICK_MS = 2_000;
export const WORK_CLOCK_FLUSH_MS = 15_000;

export const WORK_CLOCK_MODULES = [
  "accueil",
  "rh",
  "finance",
  "caisse",
  "ventes",
  "achats",
  "referentiels",
  "decisions",
  "parametres",
  "administration",
  "app",
] as const;

export type WorkClockModule = (typeof WORK_CLOCK_MODULES)[number];

export const WORK_CLOCK_MODULE_LABELS: Record<WorkClockModule, { fr: string; ar: string }> = {
  accueil: { fr: "Accueil", ar: "الاستقبال" },
  rh: { fr: "Ressources humaines", ar: "الموارد البشرية" },
  finance: { fr: "Banque", ar: "البنك" },
  caisse: { fr: "Caisse", ar: "الصندوق" },
  ventes: { fr: "Ventes", ar: "المبيعات" },
  achats: { fr: "Achats", ar: "المشتريات" },
  referentiels: { fr: "Référentiels", ar: "المراجع" },
  decisions: { fr: "Décisions", ar: "القرارات" },
  parametres: { fr: "Paramètres", ar: "الإعدادات" },
  administration: { fr: "Administration", ar: "الإدارة" },
  app: { fr: "Application", ar: "التطبيق" },
};

export type WorkClockEnv = {
  visible: boolean;
  focused: boolean;
};

export type WorkClockState = {
  lastInteractionAt: number | null;
  lastTickAt: number | null;
  activeMs: number;
  pendingByModule: Partial<Record<WorkClockModule, number>>;
  module: WorkClockModule;
  running: boolean;
};

export function isWorkClockModule(value: string): value is WorkClockModule {
  return (WORK_CLOCK_MODULES as readonly string[]).includes(value);
}

export function moduleFromPath(pathname: string): WorkClockModule {
  if (pathname === "/" || pathname === "") return "accueil";
  if (pathname.startsWith("/rh") || pathname.startsWith("/simulateur")) return "rh";
  if (pathname.startsWith("/finance")) return "finance";
  if (pathname.startsWith("/caisse")) return "caisse";
  if (pathname.startsWith("/ventes")) return "ventes";
  if (pathname.startsWith("/achats")) return "achats";
  if (pathname.startsWith("/referentiels") || pathname.startsWith("/commercial")) return "referentiels";
  if (pathname.startsWith("/decisions")) return "decisions";
  if (pathname.startsWith("/parametres")) return "parametres";
  if (pathname.startsWith("/administration")) return "administration";
  return "app";
}

export function createWorkClock(module: WorkClockModule = "app"): WorkClockState {
  return {
    lastInteractionAt: null,
    lastTickAt: null,
    activeMs: 0,
    pendingByModule: {},
    module,
    running: false,
  };
}

export function isWorkClockActive(state: WorkClockState, now: number, env: WorkClockEnv): boolean {
  if (!env.visible || !env.focused) return false;
  if (state.lastInteractionAt == null) return false;
  return now - state.lastInteractionAt < WORK_CLOCK_IDLE_MS;
}

export function noteWorkInteraction(state: WorkClockState, now: number): WorkClockState {
  return { ...state, lastInteractionAt: now };
}

export function setWorkClockModule(state: WorkClockState, module: WorkClockModule): WorkClockState {
  if (state.module === module) return state;
  return { ...state, module };
}

/** Credit elapsed active time since the previous tick. Large gaps (sleep, freeze) are ignored. */
export function tickWorkClock(state: WorkClockState, now: number, env: WorkClockEnv): WorkClockState {
  const running = isWorkClockActive(state, now, env);
  if (state.lastTickAt == null) {
    return { ...state, lastTickAt: now, running };
  }
  const delta = now - state.lastTickAt;
  let activeMs = state.activeMs;
  const pendingByModule = { ...state.pendingByModule };
  if (running && delta > 0 && delta <= WORK_CLOCK_MAX_TICK_MS) {
    activeMs += delta;
    pendingByModule[state.module] = (pendingByModule[state.module] ?? 0) + delta;
  }
  return { ...state, lastTickAt: now, activeMs, pendingByModule, running };
}

/** Whole seconds ready to persist, keeping the sub-second remainder. */
export function takePendingSeconds(state: WorkClockState): {
  state: WorkClockState;
  slices: { module: WorkClockModule; seconds: number }[];
} {
  const pendingByModule: Partial<Record<WorkClockModule, number>> = {};
  const slices: { module: WorkClockModule; seconds: number }[] = [];
  for (const moduleName of WORK_CLOCK_MODULES) {
    const ms = state.pendingByModule[moduleName] ?? 0;
    const seconds = Math.floor(ms / 1000);
    const rest = ms - seconds * 1000;
    if (rest > 0) pendingByModule[moduleName] = rest;
    if (seconds > 0) slices.push({ module: moduleName, seconds });
  }
  return { state: { ...state, pendingByModule }, slices };
}

export function formatChronometer(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatWorkDuration(totalSeconds: number): string {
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

export type WorkClockModuleStat = {
  module: string;
  seconds: number;
  first_active_at: string | null;
  last_active_at: string | null;
};

export type WorkClockUserRow = {
  user_id: string;
  name: string;
  email: string;
  active_seconds: number;
  first_active_at: string | null;
  last_active_at: string | null;
  working_now: boolean;
  modules: WorkClockModuleStat[];
};

export type WorkClockReport = {
  work_date: string;
  timezone: string;
  generated_at: string;
  scope: "all" | "self";
  users: WorkClockUserRow[];
};

export function parseWorkClockReport(raw: unknown): WorkClockReport | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const work_date = typeof obj.work_date === "string" ? obj.work_date : null;
  if (!work_date) return null;
  const usersRaw = Array.isArray(obj.users) ? obj.users : [];
  const users: WorkClockUserRow[] = usersRaw.map((row) => {
    const u = (row ?? {}) as Record<string, unknown>;
    const modulesRaw = Array.isArray(u.modules) ? u.modules : [];
    return {
      user_id: String(u.user_id ?? ""),
      name: String(u.name ?? u.email ?? "—"),
      email: String(u.email ?? ""),
      active_seconds: Number(u.active_seconds) || 0,
      first_active_at: typeof u.first_active_at === "string" ? u.first_active_at : null,
      last_active_at: typeof u.last_active_at === "string" ? u.last_active_at : null,
      working_now: Boolean(u.working_now),
      modules: modulesRaw.map((item) => {
        const m = (item ?? {}) as Record<string, unknown>;
        return {
          module: String(m.module ?? "app"),
          seconds: Number(m.seconds) || 0,
          first_active_at: typeof m.first_active_at === "string" ? m.first_active_at : null,
          last_active_at: typeof m.last_active_at === "string" ? m.last_active_at : null,
        };
      }),
    };
  });
  return {
    work_date,
    timezone: typeof obj.timezone === "string" ? obj.timezone : "Africa/Algiers",
    generated_at: typeof obj.generated_at === "string" ? obj.generated_at : new Date().toISOString(),
    scope: obj.scope === "all" ? "all" : "self",
    users,
  };
}
