"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";

export type DeleteConfirmInput = {
  message: string;
  title?: string;
  confirmLabel?: string;
};

type Ask = (input: string | DeleteConfirmInput) => Promise<boolean>;

const DeleteConfirmContext = createContext<Ask | null>(null);

function normalize(input: string | DeleteConfirmInput): Required<DeleteConfirmInput> {
  if (typeof input === "string") {
    return { message: input, title: "Confirmer la suppression", confirmLabel: "Supprimer" };
  }
  return {
    message: input.message,
    title: input.title ?? "Confirmer la suppression",
    confirmLabel: input.confirmLabel ?? "Supprimer",
  };
}

/** Asks for a yes/no inside a card before an HR delete runs. */
export function useDeleteConfirm(): Ask {
  const ask = useContext(DeleteConfirmContext);
  if (!ask) throw new Error("useDeleteConfirm must be used inside DeleteConfirmProvider");
  return ask;
}

export function DeleteConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [request, setRequest] = useState<Required<DeleteConfirmInput> | null>(null);
  const resolveRef = useRef<((ok: boolean) => void) | null>(null);

  const finish = useCallback((ok: boolean) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setOpen(false);
    resolve?.(ok);
  }, []);

  const ask = useCallback<Ask>((input) => {
    const next = normalize(input);
    return new Promise<boolean>((resolve) => {
      resolveRef.current?.(false);
      resolveRef.current = resolve;
      setRequest(next);
      setOpen(true);
    });
  }, []);

  return (
    <DeleteConfirmContext.Provider value={ask}>
      {children}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) finish(false);
        }}
      >
        <DialogPortal>
          <DialogOverlay className="z-[80]" />
          <DialogPrimitive.Content
            className="fixed top-1/2 left-1/2 z-[80] grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border border-border/70 bg-surface p-5 shadow-[0_24px_80px_-20px_rgba(15,23,42,0.45)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            <DialogTitle>{request?.title ?? "Confirmer la suppression"}</DialogTitle>
            <Alert tone="danger">
              <DialogDescription className="whitespace-pre-line text-inherit">
                {request?.message}
              </DialogDescription>
            </Alert>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" autoFocus onClick={() => finish(false)}>
                Annuler
              </Button>
              <Button type="button" variant="danger" onClick={() => finish(true)}>
                {request?.confirmLabel ?? "Supprimer"}
              </Button>
            </div>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </DeleteConfirmContext.Provider>
  );
}
