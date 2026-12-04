"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

function internalHref(target: EventTarget | null): string | null {
  const el = target instanceof Element ? target.closest("a[href]") : null;
  if (!(el instanceof HTMLAnchorElement)) return null;
  if (el.target && el.target !== "_self") return null;
  if (el.hasAttribute("download")) return null;
  const url = new URL(el.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const next = `${url.pathname}${url.search}`;
  const current = `${window.location.pathname}${window.location.search}`;
  return next === current ? null : next;
}

/** Open the pressed link at once. Nothing else is loaded in the background. */
export function InstantNavigation() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    function onPress(event: PointerEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = internalHref(event.target);
      if (!href) return;
      router.push(href);
    }

    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  }, [router, pathname]);

  return null;
}
