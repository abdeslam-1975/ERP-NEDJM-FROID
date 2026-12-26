"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { stopImpersonation } from "@/lib/actions/impersonation";
import type { ImpersonationView } from "@/lib/auth/impersonation-cookie";

export function ImpersonationBanner({ preview }: { preview: ImpersonationView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function leave() {
    startTransition(async () => {
      const res = await stopImpersonation();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      router.push(res.data.redirectTo);
      router.refresh();
    });
  }

  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[59] ring-4 ring-sky-500/80 ring-inset print:hidden" />
      <div aria-hidden className="h-[4.5rem] print:hidden" />
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] flex flex-wrap items-center gap-3 border-b border-sky-700/30 bg-sky-700 px-4 py-2.5 text-sm text-white shadow-md print:hidden"
    >
      <Eye className="size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          Mode aperçu : vous êtes connecté en tant que {preview.targetName}
          <span className="font-normal text-white/85"> ({preview.targetEmail})</span>
        </p>
        <p className="text-xs text-white/80">
          Interface et droits de ce compte · compte d&apos;origine : {preview.adminName} · les identifiants ne sont pas modifiés.
        </p>
      </div>
      <button
        type="button"
        onClick={leave}
        disabled={pending}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-50 disabled:opacity-60"
      >
        <Undo2 className="size-3.5" aria-hidden />
        {pending ? "Retour…" : "Revenir à mon compte"}
      </button>
    </div>
    </>
  );
}
