"use client";

import { useEffect, useRef, useState } from "react";
import { dayFirstToIso, isoToDayFirst, maskDayFirst } from "@/lib/hr/day-first-date";

/** One box for a calendar day: JJ/MM/AAAA. The stored value stays AAAA-MM-JJ. */
export function DayFirstDateField({
  value,
  onChange,
  className,
  disabled,
  id,
  fieldCode,
}: {
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  disabled?: boolean;
  id?: string;
  fieldCode?: string;
}) {
  const [text, setText] = useState(() => isoToDayFirst(value));
  const editing = useRef(false);
  const emitted = useRef(value);

  useEffect(() => {
    if (editing.current || value === emitted.current) return;
    emitted.current = value;
    setText(isoToDayFirst(value));
  }, [value]);

  function publish(masked: string) {
    setText(masked);
    if (!masked) {
      emitted.current = "";
      onChange("");
      return;
    }
    const iso = dayFirstToIso(masked);
    if (!iso) return;
    emitted.current = iso;
    onChange(iso);
  }

  return (
    <input
      id={id}
      data-fiche-field={fieldCode}
      disabled={disabled}
      className={className}
      type="text"
      dir="ltr"
      lang="fr"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      placeholder="jj/mm/aaaa"
      aria-label="Date"
      value={text}
      onFocus={(event) => {
        editing.current = true;
        event.currentTarget.select();
      }}
      onBlur={() => {
        editing.current = false;
        const iso = dayFirstToIso(text);
        if (iso) {
          emitted.current = iso;
          setText(isoToDayFirst(iso));
          onChange(iso);
          return;
        }
        if (!text.trim()) {
          emitted.current = "";
          onChange("");
          return;
        }
        setText(isoToDayFirst(emitted.current));
      }}
      onChange={(event) => publish(maskDayFirst(event.target.value))}
    />
  );
}

/** A form field that posts the ISO date under `name`. */
export function NamedDayField({
  name,
  defaultValue,
  className,
  disabled,
  required,
}: {
  name: string;
  defaultValue?: string | null;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <>
      <input type="hidden" name={name} value={value} required={required} />
      <DayFirstDateField className={className} value={value} disabled={disabled} onChange={setValue} />
    </>
  );
}
