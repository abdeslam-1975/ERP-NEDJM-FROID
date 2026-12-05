const warmed = new Set<string>();

/** One full prefetch per address. Repeating it is what made the first click wait. */
export function warmRoute(prefetch: (href: string) => void, href: string) {
  if (!href || warmed.has(href)) return;
  warmed.add(href);
  prefetch(href);
}

/** Prepare the visible targets one after another, so they are ready before the click. */
export function warmInTurn(prefetch: (href: string) => void, hrefs: readonly string[]) {
  let index = 0;
  let timer = 0;
  const step = () => {
    while (index < hrefs.length && warmed.has(hrefs[index]!)) index += 1;
    const href = hrefs[index];
    index += 1;
    if (!href) return;
    warmRoute(prefetch, href);
    timer = window.setTimeout(step, 700);
  };
  timer = window.setTimeout(step, 0);
  return () => window.clearTimeout(timer);
}
