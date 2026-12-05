"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Table2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function DocumentLotLink() {
  const pathname = usePathname();
  const active = pathname === "/rh/documents/lot";
  return (
    <Link
      href="/rh/documents/lot"
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition",
        active ? "bg-brand text-white" : "border border-border/70 bg-surface text-foreground/80 hover:border-brand/40 hover:text-brand",
      )}
    >
      <Table2 className="size-4" aria-hidden />
      Préparation groupée
    </Link>
  );
}
