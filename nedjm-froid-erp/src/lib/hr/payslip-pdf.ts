function filePart(value: string, fallback: string) {
  const ascii = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const cleaned = ascii
    .replace(/\//g, "-")
    .replace(/[^\w-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return cleaned || fallback;
}

/** Download name of one payslip, or of a month's batch when several slips share one file. */
export function payslipPdfFilename(input: {
  matricule: string;
  employeeName: string;
  year: number;
  month: number;
  count?: number;
}) {
  const period = `${input.year}-${String(input.month).padStart(2, "0")}`;
  const count = input.count ?? 1;
  if (count > 1) return `Bulletins_${period}_${count}.pdf`;
  return `Bulletin_${filePart(input.matricule, "NA")}_${period}_${filePart(input.employeeName, "SALARIE")}.pdf`;
}
