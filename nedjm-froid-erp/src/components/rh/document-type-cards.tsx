import Link from "next/link";
import { type LucideIcon } from "lucide-react";

export type DocumentTypeCard = {
  key: string;
  title: string;
  icon: LucideIcon;
  color: string;
  summary: string;
  /** A positive count is drawn large, in the card colour, beside its unit. */
  count?: number | null;
  unit?: string;
  /** Cards with a register select it in place; the others link to their own page. */
  href?: string;
  /** Dynamic registers stay unloaded until the card is chosen. */
  prefetch?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onPointerDown?: () => void;
  onPointerEnter?: () => void;
};

/** The HR documents, one compact card each: selecting a card shows its register below. */
export function DocumentTypeCards({ cards, className }: { cards: DocumentTypeCard[]; className?: string }) {
  return (
    <div className={className ?? "rh-doc-cards"}>
      {cards.map(({ key, title, icon: Icon, color, summary, count, unit, href, prefetch = true, selected, onSelect, onPointerDown, onPointerEnter }) => {
        const body = (
          <>
            <span
              className="flex size-11 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: `${color}22`, color }}
            >
              <Icon className="size-5" strokeWidth={2.25} aria-hidden />
            </span>
            <span className="min-w-0 flex-1 overflow-hidden">
              <span
                className="block text-[15px] font-bold leading-tight tracking-tight break-words text-foreground"
                style={selected ? { color } : undefined}
              >
                {title}
              </span>
              {typeof count === "number" && count > 0 ? (
                <span className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-1.5 text-[15px] font-semibold leading-tight">
                  <span className="tabular-nums" style={{ color }}>
                    {count.toLocaleString("fr-FR")}
                  </span>
                  <span className="min-w-0 break-words text-foreground">{unit}</span>
                </span>
              ) : summary ? (
                <span className="mt-0.5 block break-words text-[15px] font-semibold leading-tight text-foreground">{summary}</span>
              ) : null}
            </span>
          </>
        );
        const className =
          "rh-doc-card group flex min-w-0 items-center gap-3.5 overflow-hidden rounded-2xl border-4 bg-[var(--card-bg,var(--surface))] p-4 text-left shadow-[var(--card-shadow)] transition hover:-translate-y-0.5";
        const style = {
          borderColor: color,
          background: selected ? `${color}14` : undefined,
        };
        return href ? (
          <Link
            key={key}
            href={href}
            prefetch={prefetch}
            className={className}
            style={style}
            onPointerDown={onPointerDown}
            onPointerEnter={onPointerEnter}
          >
            {body}
          </Link>
        ) : (
          <button key={key} type="button" className={className} style={style} aria-pressed={selected} onClick={onSelect} onPointerDown={onPointerDown}>
            {body}
          </button>
        );
      })}
    </div>
  );
}
