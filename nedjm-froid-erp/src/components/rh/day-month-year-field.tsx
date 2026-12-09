"use client";

import { DayFirstDateField } from "@/components/rh/day-first-date-field";
import { rhInput } from "@/components/rh/rh-ui";
import { cn } from "@/lib/utils";

/** One box: JJ/MM/AAAA. The stored value stays AAAA-MM-JJ. */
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
  return (
    <DayFirstDateField
      id={id}
      value={value}
      disabled={disabled}
      onChange={onChange}
      className={cn(rhInput, className)}
    />
  );
}
