"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { useSetShellTitle } from "@/components/layout/shell-title";

/**
 * The chrome stays mounted in the workspace layout. A page only names itself,
 * so the first click does not rebuild the sidebar and wait on the session again.
 */
export function AppShell({
  title,
  children,
}: {
  title: string;
  nav?: ReactNode;
  subnav?: ReactNode;
  tools?: ReactNode;
  fit?: boolean;
  children: ReactNode;
}) {
  const setTitle = useSetShellTitle();
  useLayoutEffect(() => {
    setTitle(title);
  }, [setTitle, title]);
  return children;
}
