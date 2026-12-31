import { describe, expect, it } from "vitest";
import { isMissingDeletedAt, isMissingSalOrdersTable } from "@/lib/ventes/order-schema";

describe("BC schema errors", () => {
  it("treats a missing deleted_at column as a column gap, not a missing table", () => {
    const messages = [
      'column sal_orders.deleted_at does not exist',
      'column "deleted_at" does not exist',
      "Could not find the 'deleted_at' column of 'sal_orders' in the schema cache",
    ];
    for (const message of messages) {
      expect(isMissingDeletedAt(message)).toBe(true);
      expect(isMissingSalOrdersTable(message)).toBe(false);
    }
  });

  it("still detects a missing sal_orders table", () => {
    expect(isMissingSalOrdersTable('relation "public.sal_orders" does not exist')).toBe(true);
    expect(isMissingSalOrdersTable("Could not find the table 'public.sal_orders' in the schema cache")).toBe(
      true,
    );
    expect(isMissingDeletedAt('relation "public.sal_orders" does not exist')).toBe(false);
  });
});
