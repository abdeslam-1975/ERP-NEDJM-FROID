"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { warmInTurn, warmRoute } from "@/components/layout/warm-route";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  CalendarClock,
  FileText,
  FolderOpen,
  Mail,
  MessageCircle,
  LayoutDashboard,
  Scale,
  Settings2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { RhArrange } from "@/components/layout/arrange";
import { useArrange, useArrangeableList, useUiLayout } from "@/components/layout/ui-layout-context";
import { RH_SECTIONS_TABSET } from "@/lib/ui/registry";
import { activeItemKey, resolveRhSections, resolveTabset } from "@/lib/ui/resolve";
import { cn } from "@/lib/utils";

export const RH_SECTION_ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  people: Users,
  time: CalendarClock,
  payroll: Wallet,
  documents: FileText,
  courrier: Mail,
  messagerie: MessageCircle,
  legal: Scale,
  settings: Settings2,
};

const SPRING = { type: "spring", stiffness: 520, damping: 42 } as const;

function useRhNav() {
  const pathname = usePathname();
  const layout = useUiLayout();
  // Empty sections stay out of the bar.
  const sections = useMemo(() => resolveRhSections(layout), [layout]);
  const tabs = useMemo(() => resolveTabset(layout, "rh"), [layout]);
  const activeKey = useMemo(() => activeItemKey(tabs, pathname), [tabs, pathname]);
  const current = sections.find((s) => s.items.some((i) => i.key === activeKey)) ?? null;
  return { sections, tabs, activeKey, current, pathname };
}

/** Sections of the HR module, shown in the top bar. */
function useWarmLink() {
  const router = useRouter();
  return (href: string) => warmRoute((target) => router.prefetch(target, { kind: "full" as never }), href);
}

export function RhSectionTabs() {
  const { sections, tabs, current, pathname } = useRhNav();
  const router = useRouter();
  const warm = useWarmLink();
  const targetKey = sections.map((section) => section.items[0]?.href ?? "").filter(Boolean).join("|");
  useEffect(() => {
    const prefetch = (href: string) => router.prefetch(href, { kind: "full" as never });
    const hrefs = targetKey.split("|").filter((href) => href.split("?")[0] !== pathname);
    return warmInTurn(prefetch, hrefs);
  }, [pathname, router, targetKey]);
  const [pressed, setPressed] = useState<string | null>(null);
  const pending = pressed && pressed.split("?")[0] !== pathname ? pressed : null;
  const { start } = useArrange();
  useArrangeableList(
    "rh",
    useMemo(() => tabs.map((t) => ({ id: t.id, label: t.label })), [tabs]),
  );
  useArrangeableList(
    RH_SECTIONS_TABSET,
    useMemo(() => sections.map((s) => ({ id: s.key, label: s.titleFr })), [sections]),
  );
  const marker = useId();

  return (
    <nav aria-label="Ressources humaines" className="min-w-0 flex-1">
      <ul className="flex w-full items-center gap-1 overflow-x-auto [scrollbar-width:none]">
        {sections.map((section) => {
          const Icon = RH_SECTION_ICONS[section.key] ?? (section.custom ? FolderOpen : LayoutDashboard);
          const first = section.items[0];
          const active = pending ? first?.href === pending : section.key === current?.key;
          if (!first) {
            return (
              <li key={section.key} className="flex min-w-max flex-1">
                <button
                  type="button"
                  onClick={start}
                  title="Vide : cliquez pour y ranger des onglets (Réorganiser) · فارغ، اضغط لنقل تبويبات إليه"
                  className="inline-flex h-10 w-full min-w-max items-center justify-center gap-2 rounded-xl px-3 text-[15px] font-semibold whitespace-nowrap text-foreground transition-colors outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-brand/50"
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden />
                  {section.titleFr}
                </button>
              </li>
            );
          }
          return (
            <li key={section.key} className="flex min-w-max flex-1">
              <Link
                href={first.href ?? "/rh"}
                prefetch={false}
                onPointerEnter={() => warm(first.href ?? "/rh")}
                onPointerDown={() => setPressed(first.href ?? "/rh")}
                title={section.titleAr}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative inline-flex h-10 w-full min-w-max items-center justify-center gap-2 rounded-xl px-3 text-[15px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
                  active ? "text-white" : "text-foreground hover:bg-surface",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId={marker}
                    className="absolute inset-0 rounded-xl"
                    style={{ background: "var(--color-brand)", boxShadow: "0 8px 20px -8px var(--color-brand), inset 0 1px 0 rgba(255,255,255,0.25)" }}
                    transition={SPRING}
                  />
                ) : null}
                <Icon
                  className="relative h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110"
                  strokeWidth={2}
                  aria-hidden
                />
                <span className="relative">{section.titleFr}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Pages of the current section, as a second row under the top bar (or the arrange editor while arranging). */
export function RhSubTabs() {
  const { activeKey, current, pathname } = useRhNav();
  const router = useRouter();
  const warm = useWarmLink();
  const targetKey = current?.items.map((item) => item.href ?? "").filter(Boolean).join("|") ?? "";
  useEffect(() => {
    const prefetch = (href: string) => router.prefetch(href, { kind: "full" as never });
    const hrefs = targetKey.split("|").filter((href) => href && href.split("?")[0] !== pathname);
    return warmInTurn(prefetch, hrefs);
  }, [pathname, router, targetKey]);
  const [pressed, setPressed] = useState<string | null>(null);
  const pending = pressed && pressed.split("?")[0] !== pathname ? pressed : null;
  const { active: arranging } = useArrange();
  const marker = useId();

  if (arranging) {
    return (
      <div className="border-t border-border/60">
        <RhArrange />
      </div>
    );
  }
  const subTabs = current?.items.filter((item) => item.key !== "rh.presence" && item.key !== "rh.presence_imports" && item.key !== "rh.conges") ?? [];
  if (!current || subTabs.length === 0) return null;

  return (
    <ul className="flex items-center gap-0.5 overflow-x-auto border-t border-border/60 px-2 [scrollbar-width:none]">
      {subTabs.map((item) => {
        const active = pending ? item.href === pending : item.key === activeKey;
        return (
          <li key={item.key}>
            <Link
              href={item.href ?? "/rh"}
              prefetch={false}
              onPointerEnter={() => warm(item.href ?? "/rh")}
              onPointerDown={() => setPressed(item.href ?? "/rh")}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative inline-flex h-10 items-center gap-1 px-3 text-[13px] whitespace-nowrap transition-colors outline-none focus-visible:text-brand",
                active ? "font-semibold text-brand" : "font-medium text-foreground/55 hover:text-foreground",
              )}
            >
              {item.label}
              {item.alias ? <ArrowUpRight className="h-3 w-3 opacity-60" aria-hidden /> : null}
              {active ? (
                <motion.span
                  layoutId={marker}
                  className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand"
                  transition={SPRING}
                />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
