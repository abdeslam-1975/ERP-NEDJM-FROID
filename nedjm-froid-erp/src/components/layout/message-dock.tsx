"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { pulseMessagerie } from "@/lib/actions/hr-messagerie";

export function MessageDock() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const seen = useRef<string | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    let stopped = false;

    async function tick() {
      const result = await pulseMessagerie();
      if (stopped || !result.ok) return;
      setUnread(result.data.unread);
      const latest = result.data.latest;
      if (!ready.current) {
        ready.current = true;
        seen.current = latest?.id ?? null;
        return;
      }
      if (!latest || latest.id === seen.current) return;
      seen.current = latest.id;
      let open: string | null = null;
      try {
        open = sessionStorage.getItem("nf-dm-open");
      } catch {
        open = null;
      }
      if (open === latest.thread_id && document.visibilityState === "visible") return;
      toast.message(latest.sender_name, {
        description: latest.preview,
        descriptionClassName: "whitespace-pre-wrap",
        action: {
          label: "Ouvrir",
            onClick: () => {
              router.push(`/rh/messagerie?fil=${encodeURIComponent(latest.thread_id)}`);
            },
        },
      });
    }

    void tick();
    const timer = window.setInterval(() => void tick(), 4000);
    const onFocus = () => void tick();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [router]);

  return (
    <Link
      href="/rh/messagerie"
      aria-label={unread ? `Messagerie (${unread} non lus)` : "Messagerie"}
      className="relative flex h-10 w-10 items-center justify-center rounded-xl text-foreground/60 transition hover:bg-brand/[0.08] hover:text-brand"
    >
      <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
      {unread > 0 ? (
        <span className="absolute top-1 right-1 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] leading-4 font-bold text-white ring-2 ring-surface">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
