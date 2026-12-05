"use server";

import { z } from "zod";
import { renewHrContract } from "@/lib/actions/hr-contracts";
import { createLeaveTitle, upsertHrCorrespondence } from "@/lib/actions/hr-documents";
import { getHrCompanyProfile } from "@/lib/actions/hr-company";
import { lotKindRank, type LotKind } from "@/lib/hr/document-lot";
import { coversWorkPeriod } from "@/lib/hr/work-cycle";
import { showsMissionAffectation, showsMissionPoste, todayIsoAlgiers } from "@/lib/hr/mission-order";
import { createClient } from "@/lib/supabase/server";

export type LotRowResult = { index: number; ok: boolean; message: string };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalDate = z.union([date, z.literal("")]).optional();

const lotSchema = z.object({
  rows: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("contrat"),
          employee_id: z.string().uuid(),
          start_date: date,
          end_date: optionalDate,
          poste_fr: z.string().trim().max(120).optional(),
          salaire_base_monthly: z.number().min(0).max(99_999_999).nullable().optional(),
          salaire_net_ref_monthly: z.number().min(0).max(99_999_999).nullable().optional(),
        }),
        z.object({
          kind: z.literal("mission"),
          employee_id: z.string().uuid(),
          pointageCode: z.enum(["MS", "CH", "HP", "CH-HP"]),
          missionSiteId: z.string().uuid().or(z.literal("")).optional(),
          missionPoste: z.string().trim().max(160).optional(),
          dest1: z.string().trim().min(1, { message: "La destination est obligatoire. · الوجهة مطلوبة." }).max(200),
          dateDepart: date,
          dateRetour: optionalDate,
          motif: z.string().trim().max(500).optional(),
        }),
        z.object({
          kind: z.literal("conge"),
          employee_id: z.string().uuid(),
          leaveKind: z.string().trim().min(1, { message: "La nature du congé est obligatoire. · طبيعة الإجازة مطلوبة." }).max(40),
          start_date: date,
          end_date: date,
          days: z.string().trim().max(8).optional(),
          confirmBalance: z.boolean().optional(),
        }),
      ]),
    )
    .max(40),
});

type LotRow = z.infer<typeof lotSchema>["rows"][number];

function shown(iso: string) {
  return iso.split("-").reverse().join("/");
}

export async function produceDocumentLot(input: unknown): Promise<
  { ok: true; data: { results: LotRowResult[] } } | { ok: false; error: string }
> {
  const parsed = lotSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const rows = parsed.data.rows;
  if (!rows.length) return { ok: false, error: "Ajoutez au moins une ligne. · أضيفوا سطراً واحداً على الأقل." };

  const supabase = await createClient();
  const employeeIds = [...new Set(rows.map((row) => row.employee_id))];
  const [people, contracts, sites, company] = await Promise.all([
    supabase.from("hr_employees").select("id, matricule, last_name, first_name").in("id", employeeIds),
    supabase
      .from("hr_contracts")
      .select("employee_id, site_id, poste_fr, status, start_date, end_date")
      .in("employee_id", employeeIds),
    supabase.from("ref_sites").select("id, name_fr"),
    getHrCompanyProfile(),
  ]);
  if (people.error) return { ok: false, error: people.error.message };
  if (contracts.error) return { ok: false, error: contracts.error.message };
  if (sites.error) return { ok: false, error: sites.error.message };
  if (!company.ok) return company;

  const personById = new Map((people.data ?? []).map((row) => [row.id, row]));
  const siteById = new Map((sites.data ?? []).map((row) => [row.id, row.name_fr ?? ""]));
  const contractRows = (contracts.data ?? []).map((row) => ({
    employee_id: row.employee_id,
    site_id: row.site_id,
    poste_fr: row.poste_fr,
    status: String(row.status),
    start_date: String(row.start_date).slice(0, 10),
    end_date: row.end_date ? String(row.end_date).slice(0, 10) : null,
  }));

  const order = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => lotKindRank(a.row.kind as LotKind) - lotKindRank(b.row.kind as LotKind) || a.index - b.index);

  const results: LotRowResult[] = new Array(rows.length);
  for (const item of order) {
    results[item.index] = await produceOne(item.row, item.index, {
      personById,
      siteById,
      contractRows,
      company: company.data.profile,
    });
  }
  return { ok: true, data: { results } };
}

async function produceOne(
  row: LotRow,
  index: number,
  ctx: {
    personById: Map<string, { id: string; matricule: string | null; last_name: string | null; first_name: string | null }>;
    siteById: Map<string, string>;
    contractRows: {
      employee_id: string;
      site_id: string;
      poste_fr: string | null;
      status: string;
      start_date: string;
      end_date: string | null;
    }[];
    company: { hr_service: string; city_short: string };
  },
): Promise<LotRowResult> {
  const person = ctx.personById.get(row.employee_id);
  if (!person?.matricule || !person.last_name) {
    return { index, ok: false, message: "Employé introuvable. · العامل غير موجود." };
  }
  if (row.kind === "contrat") {
    const saved = await renewHrContract({
      employee_id: row.employee_id,
      start_date: row.start_date,
      end_date: row.end_date || null,
      poste_fr: row.poste_fr,
      salaire_base_monthly: row.salaire_base_monthly,
      salaire_net_ref_monthly: row.salaire_net_ref_monthly,
    });
    if (!saved.ok) return { index, ok: false, message: saved.error };
    const number = saved.data.contract_number ? ` ${saved.data.contract_number}` : "";
    const kept = saved.data.closed_end
      ? saved.data.kept_end
        ? ` العقد السابق محفوظ، نهايته ${shown(saved.data.closed_end)} لم تتغير.`
        : ` العقد السابق محفوظ وأُقفل في ${shown(saved.data.closed_end)}.`
      : " العقد السابق بقي كما هو.";
    const warning = saved.data.warning ? ` ${saved.data.warning}` : "";
    const open = ctx.contractRows
      .filter((contract) => contract.employee_id === row.employee_id && ["ACTIVE", "DRAFT", "SUSPENDED"].includes(contract.status))
      .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
    if (open && saved.data.closed_end) {
      open.status = "ENDED";
      open.end_date = saved.data.closed_end;
    }
    ctx.contractRows.push({
      employee_id: row.employee_id,
      site_id: open?.site_id ?? "",
      poste_fr: row.poste_fr?.trim() || open?.poste_fr || null,
      status: "ACTIVE",
      start_date: row.start_date,
      end_date: row.end_date || null,
    });
    return {
      index,
      ok: true,
      message: `Contrat${number} créé du ${shown(row.start_date)}${row.end_date ? ` au ${shown(row.end_date)}` : ""}.${kept}${warning}`,
    };
  }

  const periodStart = row.kind === "mission" ? row.dateDepart : row.start_date;
  const periodEnd = row.kind === "mission" ? row.dateRetour || row.dateDepart : row.end_date;
  const covered = ctx.contractRows.find(
    (contract) => contract.employee_id === row.employee_id && coversWorkPeriod(contract, periodStart, periodEnd),
  );
  const affectation = covered ? ctx.siteById.get(covered.site_id) || "" : "";
  const poste = covered?.poste_fr || "";
  const identity = {
    matricule: person.matricule,
    nom: person.last_name,
    prenom: person.first_name || null,
    affectation: affectation || null,
    poste: poste || null,
    donneur: ctx.company.hr_service || null,
    faitA: ctx.company.city_short || null,
    dateDoc: todayIsoAlgiers(),
  };

  if (row.kind === "mission") {
    const missionSite = row.missionSiteId ? ctx.siteById.get(row.missionSiteId) : "";
    if (showsMissionAffectation(row.pointageCode) && !missionSite) {
      return { index, ok: false, message: "Choisissez le chantier de la mission. · اختر تعيين المهمة." };
    }
    if (showsMissionPoste(row.pointageCode) && !row.missionPoste?.trim()) {
      return { index, ok: false, message: "Choisissez le poste de la mission. · اختر منصب المهمة." };
    }
    const saved = await upsertHrCorrespondence({
      employee_id: row.employee_id,
      site_id: covered?.site_id ?? null,
      type_code: "OM",
      status_code: "ISSUED",
      start_date: row.dateDepart,
      end_date: row.dateRetour || null,
      payload: {
        ...identity,
        pointageCode: row.pointageCode,
        missionAffectation: showsMissionAffectation(row.pointageCode) ? missionSite : null,
        missionSiteId: showsMissionAffectation(row.pointageCode) ? row.missionSiteId : null,
        missionPoste: showsMissionPoste(row.pointageCode) ? row.missionPoste : null,
        dest1: row.dest1,
        dateDepart: row.dateDepart,
        dateRetour: row.dateRetour || null,
        motif: row.motif || null,
      },
    });
    if (!saved.ok) return { index, ok: false, message: saved.error };
    const archive = saved.data.archive_error ? ` Archive non créée : ${saved.data.archive_error}` : "";
    return { index, ok: true, message: `Ordre ${saved.data.number} enregistré.${archive}` };
  }

  const created = await createLeaveTitle({
    request: {
      employee_id: row.employee_id,
      kind: row.leaveKind,
      start_date: row.start_date,
      end_date: row.end_date,
      days: row.days,
    },
    fields: identity,
    confirmBalance: row.confirmBalance === true,
  });
  if (!created.ok) return { index, ok: false, message: created.error };
  if (created.data.status === "balance") {
    return {
      index,
      ok: false,
      message: `Solde insuffisant (${created.data.balance} j disponibles pour ${created.data.days} j). Cochez « malgré le solde ». · الرصيد غير كافٍ.`,
    };
  }
  if (created.data.status === "submitted") return { index, ok: true, message: created.data.message };
  const archive = created.data.archive_error ? ` Archive non créée : ${created.data.archive_error}` : "";
  return { index, ok: true, message: `Titre de congé ${created.data.row.number} enregistré.${archive}` };
}
