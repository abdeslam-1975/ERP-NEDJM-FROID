"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

const SetShellTitle = createContext<(title: string) => void>(() => {});
const ShellTitleValue = createContext<string | null>(null);

export function ShellTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  return (
    <SetShellTitle.Provider value={setTitle}>
      <ShellTitleValue.Provider value={title}>{children}</ShellTitleValue.Provider>
    </SetShellTitle.Provider>
  );
}

export function useSetShellTitle() {
  return useContext(SetShellTitle);
}

export function useShellTitle() {
  return useContext(ShellTitleValue);
}
