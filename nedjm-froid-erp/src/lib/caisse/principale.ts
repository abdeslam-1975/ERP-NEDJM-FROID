import { monthBoundsFromSheet, sheetNameFromIso } from "@/lib/caisse/soldes";

export type PrincipaleMovement = {
  id: string;
  op: number;
  date: string;
  kind: "ALIMENTATION" | "AVANCE";
  buyer: string;
  affectation: string;
  amount: number;
};

export type PrincipaleLine = {
  n: number;
  operationId: string;
  op: number;
  date: string;
  sheetName: string;
  designation: string;
  credit: number | null;
  debit: number | null;
  solde: number;
};

export type PrincipaleView = {
  opening: number;
  credit: number;
  debit: number;
  closing: number;
  rows: PrincipaleLine[];
};

/** Cash entering or leaving the central cash box. Buyer-to-buyer transfers stay out. */
export function isPrincipaleMovement(kind: string, affectation: string): boolean {
  if (kind === "ALIMENTATION") return true;
  return kind === "AVANCE" && affectation !== "TRANSFERT ACHETEUR";
}

function designation(row: PrincipaleMovement): string {
  if (row.kind === "ALIMENTATION") return "ALIMENTATION DE LA CAISSE PRINCIPALE";
  return `ALIMENTATION DE CAISSE DE ${row.buyer} PAR CAISSE PRINCIPALE`;
}

export function buildPrincipaleLedger(rows: PrincipaleMovement[]): PrincipaleLine[] {
  const ordered = rows
    .filter((row) => isPrincipaleMovement(row.kind, row.affectation) && row.amount !== 0)
    .sort((a, b) => (a.date === b.date ? a.op - b.op : a.date < b.date ? -1 : 1));
  let solde = 0;
  return ordered.map((row, index) => {
    const credit = row.kind === "ALIMENTATION" ? row.amount : null;
    const debit = row.kind === "AVANCE" ? row.amount : null;
    solde += (credit || 0) - (debit || 0);
    return {
      n: index + 1,
      operationId: row.id,
      op: row.op,
      date: row.date,
      sheetName: sheetNameFromIso(row.date),
      designation: designation(row),
      credit,
      debit,
      solde,
    };
  });
}

export function principaleView(lines: PrincipaleLine[], month: string): PrincipaleView {
  const bounds = month && month !== "TOUS" ? monthBoundsFromSheet(month) : null;
  const rows = bounds ? lines.filter((line) => line.date >= bounds.start && line.date < bounds.endExclusive) : lines;
  const before = bounds ? lines.filter((line) => line.date < bounds.start) : [];
  const opening = before.length ? before[before.length - 1].solde : 0;
  const credit = rows.reduce((sum, line) => sum + (line.credit || 0), 0);
  const debit = rows.reduce((sum, line) => sum + (line.debit || 0), 0);
  return { opening, credit, debit, closing: opening + credit - debit, rows };
}
