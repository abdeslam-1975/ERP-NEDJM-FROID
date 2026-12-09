"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { consultStatuteUpdate, ratifyStatuteUpdate, setAsideStatuteUpdate } from "@/lib/actions/hr-statutes";
import { Button } from "@/components/ui/button";
import { RhAlert } from "@/components/rh/rh-ui";
import type { StatuteArticle, StatuteUpdate } from "@/lib/rules/statute-texts";

export function StatuteInbox({ updates, canReview }: { updates: StatuteUpdate[]; canReview: boolean }) {
  const pending = updates.filter((item) => item.status === "PENDING");
  if (!canReview || !pending.length) return null;
  return (
    <ul className="space-y-3">
      {pending.map((item) => (
        <StatuteUpdateRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

function StatuteUpdateRow({ item }: { item: StatuteUpdate }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const consulted = Boolean(item.consulted_at);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    start(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error ?? "Opération impossible.");
      router.refresh();
    });
  }

  return (
    <li className="rounded-xl border border-border/60 bg-surface px-3.5 py-3">
      <p className="text-sm font-semibold text-foreground">{item.title}</p>
      <a className="mt-1 block truncate text-sm text-brand underline" href={item.url} target="_blank" rel="noreferrer">
        {item.url}
      </a>
      {item.keywords.length ? <p className="mt-1 text-xs text-foreground/55">{item.keywords.join(" · ")}</p> : null}
      {error ? <div className="mt-2"><RhAlert tone="danger">{error}</RhAlert></div> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {consulted ? (
          <Button disabled={pending} onClick={() => run(() => ratifyStatuteUpdate(item.id))}>
            Ratifier
          </Button>
        ) : (
          <Button disabled={pending} onClick={() => run(() => consultStatuteUpdate(item.id))}>
            Consulter
          </Button>
        )}
        <input
          className="h-10 min-w-48 flex-1 rounded-lg border border-border/70 bg-surface px-3 text-sm"
          placeholder="Motif si le texte est écarté"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
        <Button variant="secondary" disabled={pending} onClick={() => run(() => setAsideStatuteUpdate(item.id, reason))}>
          Écarter
        </Button>
      </div>
    </li>
  );
}

export function StatuteArticles({ articles }: { articles: StatuteArticle[] }) {
  if (!articles.length) return null;
  const groups = new Map<string, StatuteArticle[]>();
  for (const article of articles) {
    groups.set(article.instrument, [...(groups.get(article.instrument) ?? []), article]);
  }
  return (
    <div className="space-y-4">
      {[...groups.entries()].map(([instrument, rows]) => (
        <section key={instrument} dir="rtl" lang="ar">
          <h4 className="text-sm font-semibold text-foreground">{instrument}</h4>
          <ul className="mt-2 space-y-2">
            {rows.map((article) => (
              <li key={article.id} className="rounded-xl border border-border/60 px-3.5 py-3">
                <p className="text-xs font-medium text-foreground/50">
                  {article.reference} · المادة {article.article}
                  {article.wording === "OFFICIAL" ? " · نص رسمي" : " · التزام منشور من الهيئة"}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-foreground/80">{article.body}</p>
                {article.source_url ? (
                  <a className="mt-1 block truncate text-xs text-brand underline" href={article.source_url} target="_blank" rel="noreferrer">
                    {article.source_url}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
