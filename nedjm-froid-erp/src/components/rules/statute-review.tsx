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

function wordingLabel(wording: StatuteArticle["wording"]) {
  return wording === "OFFICIAL" ? "نص رسمي" : "التزام منشور من الهيئة";
}

function articleMark(article: string) {
  const value = article.trim();
  return /^[\d\sو]+$/.test(value) ? { kicker: "المادة", value } : { kicker: "", value };
}

function sharedValue<T>(values: T[]) {
  const first = values[0];
  return values.every((value) => value === first) ? first ?? null : null;
}

function commonText(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = "";
  let count = 0;
  for (const [value, seen] of counts) {
    if (seen > count) {
      best = value;
      count = seen;
    }
  }
  return count > 1 ? best : null;
}

function extraReference(reference: string, shared: string | null) {
  if (!shared || reference === shared) return "";
  if (reference.startsWith(shared)) return reference.slice(shared.length).replace(/^[\s.،:]+/, "");
  return reference;
}

function sourceHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "المصدر";
  }
}

function SourceLink({ url }: { url: string }) {
  return (
    <a
      className="inline-flex max-w-full items-center rounded-full border border-border/70 bg-surface px-3 py-1 text-sm font-semibold text-brand"
      href={url}
      target="_blank"
      rel="noreferrer"
    >
      المصدر · {sourceHost(url)}
    </a>
  );
}

export function StatuteArticles({ articles }: { articles: StatuteArticle[] }) {
  if (!articles.length) return null;
  const groups = new Map<string, StatuteArticle[]>();
  for (const article of articles) {
    groups.set(article.instrument, [...(groups.get(article.instrument) ?? []), article]);
  }
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([instrument, rows]) => {
        const reference = commonText(rows.map((row) => row.reference));
        const source = sharedValue(rows.map((row) => row.source_url));
        const wording = sharedValue(rows.map((row) => row.wording));
        return (
          <section key={instrument} dir="rtl" lang="ar" className="overflow-hidden rounded-2xl border border-border/70 bg-surface">
            <header className="border-b border-border/60 bg-surface-muted/50 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h4 className="min-w-0 text-base font-bold leading-snug text-foreground">{instrument}</h4>
                {wording ? (
                  <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-foreground">
                    {wordingLabel(wording)}
                  </span>
                ) : null}
              </div>
              {reference ? <p className="mt-2 text-sm font-medium leading-6 text-foreground">{reference}</p> : null}
              {source ? <div className="mt-3"><SourceLink url={source} /></div> : null}
            </header>
            <ol>
              {rows.map((article) => {
                const mark = articleMark(article.article);
                const extra = extraReference(article.reference, reference);
                return (
                  <li key={article.id} className="flex items-start gap-4 border-t border-border/50 px-5 py-4 first:border-t-0">
                    <span className="flex w-24 shrink-0 flex-col items-center rounded-xl bg-surface-muted px-2 py-2 text-center">
                      {mark.kicker ? <span className="text-[11px] font-semibold text-foreground/70">{mark.kicker}</span> : null}
                      <span className="text-sm font-bold leading-snug text-foreground">{mark.value}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      {!wording ? (
                        <p className="mb-1 text-xs font-bold text-foreground">{wordingLabel(article.wording)}</p>
                      ) : null}
                      {extra ? <p className="mb-2 text-sm font-medium leading-6 text-foreground">{extra}</p> : null}
                      <p className="text-[15px] font-medium leading-8 text-foreground">{article.body}</p>
                      {!source && article.source_url ? <div className="mt-3"><SourceLink url={article.source_url} /></div> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
