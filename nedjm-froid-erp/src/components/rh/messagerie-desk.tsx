"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, FileText, MessageCircle, Paperclip, Search, Send, X } from "lucide-react";
import {
  listMessagerieMessages,
  listMessagerieThreads,
  markMessagerieRead,
  openMessagerieThread,
  sendMessagerieMessage,
} from "@/lib/actions/hr-messagerie";
import {
  DM_MAX_BYTES,
  attachmentHref,
  initialsOf,
  messageStatus,
  previewOf,
  statusLabel,
  textDirection,
  type DmMessage,
  type DmPerson,
  type DmThread,
} from "@/lib/hr/messagerie";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function clock(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString("fr-DZ", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("fr-DZ", { day: "2-digit", month: "short" });
}

function fullTime(iso: string) {
  return new Date(iso).toLocaleString("fr-DZ", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Receipt({ message, mine }: { message: DmMessage; mine: boolean }) {
  if (!mine) return null;
  const status = messageStatus(message.delivered_at, message.read_at);
  const label = statusLabel(status);
  if (status === "sent") {
    return (
      <span className="inline-flex items-center gap-0.5" title={label} aria-label={label}>
        <Check className="h-3.5 w-3.5 text-foreground/50" strokeWidth={2.4} aria-hidden />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5" title={label} aria-label={label}>
      <CheckCheck
        className={cn("h-3.5 w-3.5", status === "read" ? "text-sky-700 dark:text-sky-300" : "text-foreground/50")}
        strokeWidth={2.4}
        aria-hidden
      />
    </span>
  );
}

function Avatar({ name, tone = "brand" }: { name: string; tone?: "brand" | "soft" }) {
  return (
    <span
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold tracking-wide",
        tone === "brand" ? "bg-brand text-white shadow-sm" : "bg-brand/10 text-brand",
      )}
      aria-hidden
    >
      {initialsOf(name)}
    </span>
  );
}

export function MessagerieDesk({
  meId,
  initialThreads,
  directory,
  initialThreadId,
  setupError,
}: {
  meId: string;
  initialThreads: DmThread[];
  directory: DmPerson[];
  initialThreadId: string | null;
  setupError: string | null;
}) {
  const [threads, setThreads] = useState(initialThreads);
  const [activeId, setActiveId] = useState<string | null>(
    initialThreadId && initialThreads.some((t) => t.id === initialThreadId) ? initialThreadId : (initialThreads[0]?.id ?? null),
  );
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [older, setOlder] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(setupError);
  const [sending, setSending] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [mobileThread, setMobileThread] = useState(Boolean(initialThreadId));
  const messagesRef = useRef<DmMessage[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const stickBottom = useRef(true);

  const active = threads.find((t) => t.id === activeId) ?? null;

  const visibleThreads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => `${t.peer_name} ${t.peer_role} ${t.last_body ?? ""}`.toLowerCase().includes(q));
  }, [query, threads]);

  const people = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    const rows = directory.filter((p) => !q || `${p.full_name} ${p.role_label}`.toLowerCase().includes(q));
    return rows;
  }, [directory, peopleQuery]);

  const refreshThreads = useCallback(async () => {
    const result = await listMessagerieThreads();
    if (result.ok) {
      setThreads(result.data);
      setError((prev) => (prev === setupError ? prev : prev));
    } else if (!setupError) {
      setError(result.error);
    }
  }, [setupError]);

  const loadMessages = useCallback(async (threadId: string, mode: "replace" | "older" | "refresh") => {
    const current = messagesRef.current;
    const first = mode === "older" ? current[0] : null;
    const result = await listMessagerieMessages(threadId, first ? { at: first.created_at, id: first.id } : null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    let next: DmMessage[];
    if (mode === "older") {
      const seen = new Set(current.map((m) => m.id));
      next = [...result.data.filter((m) => !seen.has(m.id)), ...current];
      setOlder(result.data.length >= 80);
    } else if (mode === "refresh" && current.length && current[0]?.thread_id === threadId) {
      const fresh = new Map(result.data.map((m) => [m.id, m]));
      const oldestFresh = result.data[0];
      const kept = oldestFresh
        ? current.filter((m) => m.thread_id === threadId && (m.created_at < oldestFresh.created_at || (m.created_at === oldestFresh.created_at && m.id < oldestFresh.id)))
        : current.filter((m) => m.thread_id === threadId);
      const byId = new Map<string, DmMessage>();
      for (const m of kept) byId.set(m.id, m);
      for (const m of result.data) byId.set(m.id, fresh.get(m.id) ?? m);
      next = [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    } else {
      next = result.data;
      setOlder(result.data.length >= 80);
    }
    messagesRef.current = next;
    setMessages(next);
    await markMessagerieRead(threadId);
  }, []);

  useEffect(() => {
    try {
      if (activeId) sessionStorage.setItem("nf-dm-open", activeId);
      else sessionStorage.removeItem("nf-dm-open");
    } catch {
      /* private mode */
    }
    return () => {
      try {
        sessionStorage.removeItem("nf-dm-open");
      } catch {
        /* private mode */
      }
    };
  }, [activeId]);

  useEffect(() => {
    if (!activeId) return;
    stickBottom.current = true;
    messagesRef.current = [];
    void loadMessages(activeId, "replace");
    const timer = window.setInterval(() => {
      void loadMessages(activeId, "refresh");
      void refreshThreads();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [activeId, loadMessages, refreshThreads]);

  useEffect(() => {
    if (!stickBottom.current || !scroller.current) return;
    scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [messages, activeId]);

  async function openPeer(peerId: string) {
    const opened = await openMessagerieThread(peerId);
    if (!opened.ok) {
      setError(opened.error);
      return;
    }
    setComposeOpen(false);
    setPeopleQuery("");
    await refreshThreads();
    setActiveId(opened.data.id);
    setMobileThread(true);
    setError(null);
  }

  async function send() {
    if (!activeId || sending) return;
    if (!draft.trim() && !file) return;
    if (file && file.size > DM_MAX_BYTES) {
      setError("Fichier trop volumineux (10 Mo max).");
      return;
    }
    setSending(true);
    const form = new FormData();
    form.set("threadId", activeId);
    form.set("body", draft);
    if (file) form.set("file", file);
    const result = await sendMessagerieMessage(form);
    setSending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setError(null);
    stickBottom.current = true;
    await loadMessages(activeId, "refresh");
    await refreshThreads();
  }

  const unreadTotal = threads.reduce((sum, t) => sum + t.unread, 0);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-gradient-to-r from-brand/[0.08] to-transparent px-4 py-3 sm:px-5">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-brand uppercase">Ressources humaines</p>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">Messagerie interne</h1>
          <p className="text-sm text-foreground/60">Conversations privées entre les comptes de l&apos;application.</p>
        </div>
        <div className="flex items-center gap-2">
          {unreadTotal > 0 ? (
            <span className="rounded-full bg-brand px-2.5 py-1 text-xs font-semibold text-white">
              {unreadTotal} non lu{unreadTotal > 1 ? "s" : ""}
            </span>
          ) : null}
          <Button type="button" onClick={() => setComposeOpen(true)}>
            <MessageCircle className="h-4 w-4" aria-hidden />
            Nouvelle conversation
          </Button>
        </div>
      </header>

      {error ? (
        <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
          {error}
        </p>
      ) : null}

      <div className="grid min-h-[min(72vh,760px)] md:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={cn("flex min-h-0 flex-col border-border/70 md:border-r", mobileThread ? "hidden md:flex" : "flex")}>
          <div className="border-b border-border/60 p-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-foreground/40" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher une conversation"
                className="h-10 w-full rounded-xl border border-border/80 bg-background pr-3 pl-9 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
              />
            </label>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {visibleThreads.length === 0 ? (
              <li className="px-4 py-10 text-center text-sm text-foreground/55">Aucune conversation pour le moment.</li>
            ) : (
              visibleThreads.map((thread) => {
                const selected = thread.id === activeId;
                const mine = thread.last_sender === meId;
                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(thread.id);
                        setMobileThread(true);
                      }}
                      className={cn(
                        "flex w-full items-start gap-3 border-b border-border/40 px-3 py-3 text-left transition-colors",
                        selected ? "bg-brand/[0.08]" : "hover:bg-brand/[0.04]",
                      )}
                    >
                      <Avatar name={thread.peer_name} tone={selected ? "brand" : "soft"} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">{thread.peer_name}</span>
                          <span className="shrink-0 text-[11px] text-foreground/45">{clock(thread.last_at)}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-foreground/50">{thread.peer_role}</span>
                        <span className="mt-1 flex items-center gap-1 text-xs text-foreground/65">
                          {mine && thread.last_at ? (
                            messageStatus(thread.last_delivered_at, thread.last_read_at) === "read" ? (
                              <CheckCheck className="h-3.5 w-3.5 text-sky-500" aria-hidden />
                            ) : messageStatus(thread.last_delivered_at, thread.last_read_at) === "delivered" ? (
                              <CheckCheck className="h-3.5 w-3.5 text-foreground/40" aria-hidden />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-foreground/40" aria-hidden />
                            )
                          ) : null}
                          <span className="truncate" dir={textDirection(previewOf(thread.last_body, thread.last_has_file))}>
                            {previewOf(thread.last_body, thread.last_has_file)}
                          </span>
                        </span>
                      </span>
                      {thread.unread > 0 ? (
                        <span className="mt-1 min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] leading-5 font-bold text-white">
                          {thread.unread > 99 ? "99+" : thread.unread}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </aside>

        <div className={cn("flex min-h-0 flex-col bg-[linear-gradient(180deg,rgba(30,77,183,0.04),transparent_28%)]", mobileThread ? "flex" : "hidden md:flex")}>
          {active ? (
            <>
              <div className="flex items-center gap-3 border-b border-border/70 px-3 py-3 sm:px-4">
                <button
                  type="button"
                  className="rounded-lg p-2 text-foreground/60 hover:bg-brand/10 md:hidden"
                  onClick={() => setMobileThread(false)}
                  aria-label="Retour aux conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <Avatar name={active.peer_name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{active.peer_name}</p>
                  <p className="truncate text-xs text-foreground/55">
                    {active.peer_role}
                    {active.peer_active ? "" : " · compte inactif"}
                  </p>
                </div>
              </div>

              <div
                ref={scroller}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                }}
                className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-5"
              >
                {older && messages[0] ? (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      className="rounded-full border border-border/80 bg-surface px-3 py-1 text-xs font-semibold text-brand hover:bg-brand/5"
                      onClick={() => activeId && void loadMessages(activeId, "older")}
                    >
                      Messages précédents
                    </button>
                  </div>
                ) : null}
                {messages.filter((m) => m.thread_id === activeId).length === 0 ? (
                  <p className="py-16 text-center text-sm text-foreground/50">Écrivez le premier message de cette conversation.</p>
                ) : (
                  messages.filter((m) => m.thread_id === activeId).map((message) => {
                    const mine = message.sender_id === meId;
                    const image = message.attachment_mime?.startsWith("image/");
                    return (
                      <div key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                        <div
                          className={cn(
                            "max-w-[min(100%,34rem)] rounded-2xl px-3 py-2 shadow-sm",
                            mine
                              ? "rounded-br-md border border-brand/15 bg-brand-muted text-foreground"
                              : "rounded-bl-md border border-border/70 bg-surface text-foreground",
                          )}
                        >
                          {message.attachment_name ? (
                            <a
                              href={attachmentHref(message.id)}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(
                                "mb-1.5 block overflow-hidden rounded-xl",
                                mine ? "bg-surface/70" : "bg-brand/[0.04]",
                              )}
                            >
                              {image ? (
                                // Private attachment served by the app route.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={attachmentHref(message.id)} alt={message.attachment_name} className="max-h-56 w-full object-cover" />
                              ) : (
                                <span className="flex items-center gap-2 px-2.5 py-2 text-sm font-medium">
                                  <FileText className="h-4 w-4 shrink-0" aria-hidden />
                                  <span className="truncate">{message.attachment_name}</span>
                                </span>
                              )}
                            </a>
                          ) : null}
                          {message.body ? (
                            <p
                              dir={textDirection(message.body)}
                              lang={textDirection(message.body) === "rtl" ? "ar" : undefined}
                              className={cn(
                                "text-sm whitespace-pre-wrap [unicode-bidi:isolate]",
                                textDirection(message.body) === "rtl"
                                  ? "text-right leading-7 [font-family:var(--font-tajawal),var(--font-cairo),var(--font-ibm-plex-arabic),sans-serif]"
                                  : "leading-relaxed",
                              )}
                            >
                              {message.body}
                            </p>
                          ) : null}
                          <p
                            dir="ltr"
                            className={cn(
                              "mt-1 flex items-center justify-end gap-1 text-[10px]",
                              mine ? "text-foreground/55" : "text-foreground/45",
                            )}
                          >
                            <span>{fullTime(message.created_at)}</span>
                            <Receipt message={message} mine={mine} />
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                className="border-t border-border/70 bg-surface/90 p-3 sm:px-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                {file ? (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border border-border/70 bg-background px-3 py-2 text-sm">
                    <Paperclip className="h-4 w-4 text-brand" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <button type="button" onClick={() => setFile(null)} aria-label="Retirer la pièce jointe">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
                <div className="flex items-end gap-2">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    disabled={!active.peer_active}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border/80 text-foreground/60 hover:bg-brand/10 hover:text-brand disabled:opacity-40"
                    aria-label="Joindre un PDF ou une image"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    rows={1}
                    disabled={!active.peer_active || sending}
                    dir={draft.trim() ? textDirection(draft) : "auto"}
                    placeholder={active.peer_active ? "Écrire un message" : "Ce compte n'est plus actif"}
                    className={cn(
                      "max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-border/80 bg-background px-3 py-2.5 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:opacity-60",
                      draft.trim() && textDirection(draft) === "rtl" && "text-right leading-7",
                    )}
                  />
                  <Button type="submit" disabled={sending || !active.peer_active || (!draft.trim() && !file)} className="h-11 px-4">
                    <Send className="h-4 w-4" aria-hidden />
                    <span className="hidden sm:inline">Envoyer</span>
                  </Button>
                </div>
                <p className="mt-1.5 text-[11px] text-foreground/45">PDF ou image, 10 Mo maximum. Entrée pour envoyer, Maj+Entrée pour une ligne.</p>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <MessageCircle className="h-7 w-7" aria-hidden />
              </span>
              <p className="text-base font-semibold">Choisissez une conversation</p>
              <p className="max-w-sm text-sm text-foreground/55">
                Chaque compte peut écrire à n&apos;importe quel autre compte. Seuls les deux participants voient les messages.
              </p>
              <Button type="button" variant="outline" onClick={() => setComposeOpen(true)}>
                Nouvelle conversation
              </Button>
            </div>
          )}
        </div>
      </div>

      {composeOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="dm-new-title">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <h2 id="dm-new-title" className="text-sm font-semibold">
                Nouvelle conversation
              </h2>
              <button type="button" onClick={() => setComposeOpen(false)} className="rounded-lg p-1.5 hover:bg-brand/10" aria-label="Fermer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-border/60 p-3">
              <input
                value={peopleQuery}
                onChange={(e) => setPeopleQuery(e.target.value)}
                placeholder="Nom ou fonction"
                className="h-10 w-full rounded-xl border border-border/80 bg-background px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
                autoFocus
              />
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {people.length === 0 ? (
                <li className="px-4 py-8 text-center text-sm text-foreground/55">Aucun compte correspondant.</li>
              ) : (
                people.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      onClick={() => void openPeer(person.id)}
                      className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2.5 text-left hover:bg-brand/[0.05]"
                    >
                      <Avatar name={person.full_name} tone="soft" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{person.full_name}</span>
                        <span className="block truncate text-xs text-foreground/55">{person.role_label}</span>
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
