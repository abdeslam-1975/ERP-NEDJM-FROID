/** PostgREST messages when the BC trash columns are not migrated yet. */
export function isMissingDeletedAt(message: string | null | undefined): boolean {
  const msg = String(message ?? "");
  return /deleted_at/i.test(msg) && /does not exist|schema cache|could not find/i.test(msg);
}

/** True only when the sales-order table itself is absent. A missing column is not a missing table. */
export function isMissingSalOrdersTable(message: string | null | undefined): boolean {
  if (isMissingDeletedAt(message)) return false;
  const msg = String(message ?? "").toLowerCase();
  return (
    msg.includes("sal_orders") &&
    (msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("could not find the table"))
  );
}
