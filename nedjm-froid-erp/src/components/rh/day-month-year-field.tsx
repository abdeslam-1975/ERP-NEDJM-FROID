"use client";

import { useEffect, useRef, useState } from "react";
import { rhInput } from "@/components/rh/rh-ui";
import { composeDayMonthYear, isoToDayFirst, typedDigits } from "@/lib/hr/day-first-date";

type Parts = { day: string; month: string; year: string };

function partsOf(iso: string): Parts {
  const shown = isoToDayFirst(iso);
  if (!shown) return { day: "", month: "", year: "" };
  const [day = "", month = "", year = ""] = shown.split("/");
  return { day, month, year };
}

/** Three boxes, always in this order: day, month, year. The stored value stays AAAA-MM-JJ. */
export function DayMonthYearField({
  value,
  onChange,
  className,
  disabled,
  id,
}: {
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  disabled?: boolean;
  id?: string;
}) {
  const [parts, setParts] = useState<Parts>(() => partsOf(value));
  const partsRef = useRef(parts);
  const editing = useRef(false);
  const emitted = useRef(value);
  const monthRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const inputClass = `${className ? `${rhInput} ${className}` : rhInput} !w-auto min-w-0 px-2 text-center tabular-nums`;

  useEffect(() => {
    if (editing.current || value === emitted.current) return;
    emitted.current = value;
    const next = partsOf(value);
    partsRef.current = next;
    setParts(next);
  }, [value]);

  function commit(next: Parts) {
    partsRef.current = next;
    setParts(next);
    const iso = composeDayMonthYear(next.day, next.month, next.year);
    if (iso) {
      emitted.current = iso;
      onChange(iso);
      return;
    }
    if (!next.day && !next.month && !next.year) {
      emitted.current = "";
      onChange("");
    }
  }

  function changePart(key: "day" | "month" | "year", raw: string, max: number) {
    const digits = typedDigits(raw, 8);
    if (digits.length > max) {
      const next = { day: digits.slice(0, 2), month: digits.slice(2, 4), year: digits.slice(4, 8) };
      commit(next);
      if (next.month.length >= 2) yearRef.current?.focus();
      else monthRef.current?.focus();
      return;
    }
    const current = partsRef.current;
    const previous = current[key];
    const next = { ...current, [key]: digits };
    commit(next);
    if (digits.length === max && previous.length < max) {
      if (key === "day" && !next.month) monthRef.current?.focus();
      if (key === "month" && !next.year) yearRef.current?.focus();
    }
  }

  return (
    <div
      className="flex w-full items-center gap-1"
      onFocus={() => {
        editing.current = true;
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        editing.current = false;
        const current = partsRef.current;
        const iso = composeDayMonthYear(current.day, current.month, current.year);
        if (iso) {
          const shown = partsOf(iso);
          partsRef.current = shown;
          setParts(shown);
          emitted.current = iso;
          onChange(iso);
          return;
        }
        if (value) {
          const shown = partsOf(value);
          partsRef.current = shown;
          setParts(shown);
        }
      }}
    >
      <input
        id={id}
        disabled={disabled}
        className={`${inputClass} flex-1`}
        type="text"
        dir="ltr"
        lang="fr"
        autoComplete="off"
        spellCheck={false}
        aria-label="Jour"
        placeholder="jj"
        value={parts.day}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => changePart("day", event.target.value, 2)}
      />
      <span className="mt-1.5 shrink-0 text-foreground/35" aria-hidden>
        /
      </span>
      <input
        ref={monthRef}
        disabled={disabled}
        className={`${inputClass} flex-1`}
        type="text"
        dir="ltr"
        lang="fr"
        autoComplete="off"
        spellCheck={false}
        aria-label="Mois"
        placeholder="mm"
        value={parts.month}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => changePart("month", event.target.value, 2)}
      />
      <span className="mt-1.5 shrink-0 text-foreground/35" aria-hidden>
        /
      </span>
      <input
        ref={yearRef}
        disabled={disabled}
        className={`${inputClass} flex-[1.35]`}
        type="text"
        dir="ltr"
        lang="fr"
        autoComplete="off"
        spellCheck={false}
        aria-label="Année"
        placeholder="aaaa"
        value={parts.year}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => changePart("year", event.target.value, 4)}
      />
    </div>
  );
}
