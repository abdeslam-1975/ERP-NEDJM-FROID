import {
  RH_SECTIONS,
  RH_SECTIONS_TABSET,
  UI_NAV_GROUPS,
  UI_TABSETS,
  findItem,
  findTabset,
  isGroupKey,
  isRhCustomSection,
  itemKey,
  rhSectionFromGroup,
  type UiIcon,
  type UiItemDef,
} from "@/lib/ui/registry";
import {
  EMPTY_USER_PREFS,
  scopeSelectors,
  type DesignSettings,
  type UserDisplayPrefs,
} from "@/lib/ui/design";

export type UiOverride = {
  sort_order: number | null;
  label_fr: string | null;
  label_ar: string | null;
  group_key: string | null;
};

/**
 * Position chosen by the user for themselves (sys_ui_user_order), over the super admin's order. `label_fr`: name
 * of a HR bar section (one the user created, or renamed for themselves).
 */
export type UiPersonalOrder = { sort_order: number; group_key: string | null; label_fr?: string | null };

export type UiTheme = {
  brand_color: string | null;
  sidebar_color: string | null;
  app_name: string | null;
  app_subtitle: string | null;
};

export type UiLayoutData = {
  /** Super admin: nothing is ever hidden. */
  unrestricted: boolean;
  hidden: string[];
  overrides: Record<string, UiOverride>;
  personal: Record<string, UiPersonalOrder>;
  theme: UiTheme;
  /** null: no look chosen yet, the original appearance stays. */
  design: DesignSettings | null;
  prefs: UserDisplayPrefs;
  /** Pages added from Paramètres → Interface by the super admin. */
  screens: CustomScreen[];
};

export type CustomScreen = {
  code: string;
  label_fr: string;
  label_ar: string;
  group_key: string;
  icon: string;
};

export const EMPTY_THEME: UiTheme = { brand_color: null, sidebar_color: null, app_name: null, app_subtitle: null };

export const DEFAULT_LAYOUT: UiLayoutData = {
  unrestricted: true,
  hidden: [],
  overrides: {},
  personal: {},
  theme: EMPTY_THEME,
  design: null,
  prefs: EMPTY_USER_PREFS,
  screens: [],
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

/** An item is hidden for a user only when every one of the user's roles hides it. */
export function hiddenKeysForRoles(rows: { role_id: string; item_key: string }[], roleIds: string[]): string[] {
  const roles = [...new Set(roleIds)];
  if (!roles.length) return [];
  const byKey = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!roles.includes(row.role_id)) continue;
    if (!byKey.has(row.item_key)) byKey.set(row.item_key, new Set());
    byKey.get(row.item_key)!.add(row.role_id);
  }
  return [...byKey.entries()].filter(([, set]) => set.size === roles.length).map(([key]) => key);
}

export function isKeyHidden(data: UiLayoutData, key: string): boolean {
  if (data.unrestricted) return false;
  if (findItem(key)?.item.locked) return false;
  return data.hidden.includes(key);
}

function sortValue(data: UiLayoutData, key: string, fallbackIndex: number): number {
  const order = data.personal[key]?.sort_order ?? data.overrides[key]?.sort_order;
  return typeof order === "number" ? order : (fallbackIndex + 1) * 10;
}

function cleanLabel(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Keeps a dynamic suffix such as a counter: "Lots (3)" renamed "Séries" → "Séries (3)". */
export function relabel(runtime: string, base: string, override: string | null): string {
  if (!override) return runtime;
  const suffix = runtime.startsWith(base) ? runtime.slice(base.length) : "";
  return `${override}${suffix}`;
}

export type ResolvedItem = UiItemDef & {
  key: string;
  label: string;
  labelArShown: string | null;
};

/** `includeHidden`: every item, also those hidden for the user and those living in the settings center. */
export function resolveTabset(data: UiLayoutData, tabsetKey: string, opts: { includeHidden?: boolean } = {}): ResolvedItem[] {
  const tabset = findTabset(tabsetKey);
  if (!tabset) return [];
  return tabset.items
    .map((item, index) => {
      const key = itemKey(tabset.key, item.id);
      const o = data.overrides[key];
      return {
        ...item,
        key,
        label: cleanLabel(o?.label_fr) ?? item.labelFr,
        labelArShown: cleanLabel(o?.label_ar) ?? item.labelAr ?? null,
        sort: sortValue(data, key, index),
      };
    })
    .filter((item) => opts.includeHidden || (!item.inSettings && !isKeyHidden(data, item.key)))
    .sort((a, b) => a.sort - b.sort)
    .map(({ sort, ...item }) => {
      void sort;
      return item;
    });
}

/** Filters, orders and renames the tabs a component is about to render (ids unknown to the catalogue stay last). */
export function applyTabs<T extends { id: string; label: string }>(data: UiLayoutData, tabsetKey: string, items: T[]): T[] {
  const tabset = findTabset(tabsetKey);
  if (!tabset) return items;
  return items
    .map((item, runtimeIndex) => {
      const key = itemKey(tabsetKey, item.id);
      const def = findItem(key);
      const o = data.overrides[key];
      const label = def ? relabel(item.label, def.item.labelFr, cleanLabel(o?.label_fr)) : item.label;
      return {
        item: label === item.label ? item : { ...item, label },
        key,
        sort: def ? sortValue(data, key, def.index) : 1_000_000 + runtimeIndex,
      };
    })
    .filter((entry) => !isKeyHidden(data, entry.key))
    .sort((a, b) => a.sort - b.sort)
    .map((entry) => entry.item);
}

/** Length of the item route matching the path (its link or one of its `routes`), -1 when none does. */
function matchLength(item: UiItemDef, pathname: string): number {
  let best = -1;
  if (item.href) {
    const exact = item.exact || item.href === "/";
    if (exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      best = item.href.length;
    }
  }
  for (const route of item.routes ?? []) {
    if ((pathname === route || pathname.startsWith(`${route}/`)) && route.length > best) best = route.length;
  }
  return best;
}

/** Side menu: only the longest matching module stays current, so /finance/courrier marks Correspondance and not Banque. */
export function navItemIsActive(
  items: { activeHref: string }[],
  item: { activeHref: string },
  pathname: string,
): boolean {
  const matches = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  if (!matches(item.activeHref)) return false;
  let best = -1;
  for (const candidate of items) {
    if (matches(candidate.activeHref) && candidate.activeHref.length > best) {
      best = candidate.activeHref.length;
    }
  }
  return item.activeHref.length === best;
}

/** The item owning the route: the longest matching link, so /rh/paie/avances marks "Avances", not "Paie". */
export function activeItemKey(items: ResolvedItem[], pathname: string): string | null {
  let best: ResolvedItem | null = null;
  let bestLength = -1;
  for (const item of items) {
    const length = matchLength(item, pathname);
    if (length > bestLength) {
      best = item;
      bestLength = length;
    }
  }
  return best?.key ?? null;
}

export type RhSectionDef = {
  key: string;
  titleFr: string;
  titleAr: string;
  /** Created by a user (not in the catalogue). */
  custom: boolean;
  /** Defined by the super admin for everyone (a catalogue section, or one created with « Pour tout le monde »). */
  shared: boolean;
};

export type ResolvedSection = RhSectionDef & { items: ResolvedItem[] };

const sectionLabel = (data: UiLayoutData, key: string) =>
  cleanLabel(data.personal[key]?.label_fr) ?? cleanLabel(data.overrides[key]?.label_fr);

/** Sections of the HR bar: the catalogue ones (renamed when chosen), then those created by the super admin or the user. */
export function rhSectionDefs(data: UiLayoutData): RhSectionDef[] {
  const defs: RhSectionDef[] = RH_SECTIONS.map((s) => {
    const label = sectionLabel(data, itemKey(RH_SECTIONS_TABSET, s.key));
    return { key: s.key, titleFr: label ?? s.titleFr, titleAr: label ?? s.titleAr, custom: false, shared: true };
  });
  const prefix = `${RH_SECTIONS_TABSET}.`;
  const created = new Set(
    [...Object.keys(data.overrides), ...Object.keys(data.personal)].filter(
      (key) => key.startsWith(prefix) && isRhCustomSection(key.slice(prefix.length)),
    ),
  );
  for (const key of [...created].sort()) {
    const label = sectionLabel(data, key);
    if (!label) continue;
    const shared = Boolean(cleanLabel(data.overrides[key]?.label_fr));
    defs.push({ key: key.slice(prefix.length), titleFr: label, titleAr: label, custom: true, shared });
  }
  return defs;
}

/** Section of a HR tab: the user's choice, then the super admin's, then the catalogue (last section otherwise). */
export function rhSectionOf(
  data: UiLayoutData,
  item: UiItemDef & { key: string },
  known: Set<string> = new Set(rhSectionDefs(data).map((s) => s.key)),
): string {
  const candidates = [data.personal[item.key]?.group_key, data.overrides[item.key]?.group_key, item.section];
  for (const candidate of candidates) {
    const section = rhSectionFromGroup(candidate);
    if (section && known.has(section)) return section;
  }
  return RH_SECTIONS[RH_SECTIONS.length - 1].key;
}

/**
 * HR module bar: visible tabs grouped by section (sections in the chosen order, tab order kept inside).
 * `includeEmpty`: also the sections left without a tab (to drop one into them while rearranging).
 */
export function resolveRhSections(data: UiLayoutData, opts: { includeEmpty?: boolean } = {}): ResolvedSection[] {
  const items = resolveTabset(data, "rh");
  const defs = rhSectionDefs(data);
  const known = new Set(defs.map((s) => s.key));
  return defs
    .map((section, index) => ({
      section: { ...section, items: items.filter((item) => rhSectionOf(data, item, known) === section.key) },
      sort: sortValue(data, itemKey(RH_SECTIONS_TABSET, section.key), index),
    }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ section }) => section)
    .filter((section) => opts.includeEmpty || section.items.length > 0);
}

const ALWAYS_OPEN = new Set(["/", "/parametres", "/parametres/interface", "/rh/messagerie"]);

/**
 * A route is blocked when, in any tabset, the most specific item that owns it is hidden
 * (aliases only link to a route and never block it).
 */
export function isPathBlocked(data: UiLayoutData, pathname: string): boolean {
  if (data.unrestricted || ALWAYS_OPEN.has(pathname)) return false;
  const custom = /^\/e\/([a-z][a-z0-9_]{1,30})$/.exec(pathname);
  if (custom) return isKeyHidden(data, `nav.s_${custom[1]}`);
  for (const tabset of UI_TABSETS) {
    let best: UiItemDef | null = null;
    let bestLength = -1;
    for (const item of tabset.items) {
      if (item.alias) continue;
      const length = matchLength(item, pathname);
      if (length > bestLength) {
        best = item;
        bestLength = length;
      }
    }
    if (best && isKeyHidden(data, itemKey(tabset.key, best.id))) return true;
  }
  return false;
}

/** Side menu group of a module: the user's choice, then the super admin's (default group when neither). */
export function navGroupOf(data: UiLayoutData, key: string): string | null {
  const mine = data.personal[key]?.group_key;
  if (mine && isGroupKey(mine)) return mine;
  return data.overrides[key]?.group_key ?? null;
}

export type ResolvedNavItem = {
  key: string;
  href: string;
  /** Prefix that marks the item active (its own route, even when the link goes to a sub-page). */
  activeHref: string;
  label: string;
  labelAr: string;
  icon: UiIcon;
};

export type ResolvedNavGroup = { key: string; titleFr: string; titleAr: string; items: ResolvedNavItem[] };

/** `includeEmpty`: also the groups left without a module (to drop one into them while rearranging). */
export function resolveNav(data: UiLayoutData, opts: { includeEmpty?: boolean } = {}): ResolvedNavGroup[] {
  const items = resolveTabset(data, "nav");
  const groups = UI_NAV_GROUPS.map((g, index) => {
    const o = data.overrides[g.key];
    return {
      key: g.key,
      titleFr: cleanLabel(o?.label_fr) ?? g.titleFr,
      titleAr: cleanLabel(o?.label_ar) ?? g.titleAr,
      sort: sortValue(data, g.key, index),
      items: [] as ResolvedNavItem[],
    };
  }).sort((a, b) => a.sort - b.sort);

  for (const item of items) {
    const wanted = navGroupOf(data, item.key) ?? item.group;
    const group = groups.find((g) => g.key === wanted) ?? groups.find((g) => g.key === item.group) ?? groups[0];
    let href = item.href ?? "/";
    if (item.childTabset && isPathBlocked(data, href)) {
      const first = resolveTabset(data, item.childTabset).find((child) => child.href && !isPathBlocked(data, child.href));
      if (!first?.href) continue;
      href = first.href;
    }
    group.items.push({
      key: item.key,
      href,
      activeHref: item.href ?? href,
      label: item.label,
      labelAr: item.labelArShown ?? "",
      icon: item.icon ?? "docs",
    });
  }
  for (const screen of data.screens ?? []) {
    const key = `nav.s_${screen.code}`;
    if (isKeyHidden(data, key)) continue;
    const group = groups.find((entry) => entry.key === screen.group_key) ?? groups[0];
    if (!group) continue;
    group.items.push({
      key,
      href: `/e/${screen.code}`,
      activeHref: `/e/${screen.code}`,
      label: screen.label_fr,
      labelAr: screen.label_ar,
      icon: "docs",
    });
  }
  return groups.filter((g) => opts.includeEmpty || g.items.length).map(({ sort, ...g }) => {
    void sort;
    return g;
  });
}

/** CSS variables for the chosen colours (values are validated hex codes, so the text is safe to inline). */
export function themeCss(theme: UiTheme, scope = ":root"): string {
  const sel = scopeSelectors(scope);
  const both = `${sel.light},${sel.dark}`;
  const rules: string[] = [];
  if (isHexColor(theme.brand_color)) {
    const c = theme.brand_color;
    rules.push(
      `${both}{--color-brand:${c};--color-brand-hover:color-mix(in srgb,${c} 85%,black);}`,
      `${sel.light}{--color-brand-muted:color-mix(in srgb,${c} 12%,white);}`,
      `${sel.dark}{--color-brand-muted:color-mix(in srgb,${c} 22%,#0b1224);}`,
    );
  }
  if (isHexColor(theme.sidebar_color)) {
    rules.push(`${both}{--sidebar:${theme.sidebar_color};}`);
  }
  return rules.join("");
}
