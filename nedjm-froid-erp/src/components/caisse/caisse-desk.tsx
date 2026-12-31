"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { logoutAction } from "@/lib/actions/auth";
import {
  addCaisseBuyer,
  addCaisseListItem,
  closeCaisseDay,
  confirmCaisseBonMatch,
  deleteCaisseBuyer,
  deleteCaisseOperation,
  getCaisseAdmin,
  getCaisseAudit,
  getCaisseClose,
  getCaisseDashboard,
  getCaisseOpeningForm,
  getCaissePhoto,
  removeCaisseListItem,
  renameCaisseListItem,
  listVoidedCaisseOperations,
  reopenCaisseValidation,
  restoreCaisseOperation,
  saveCaisseFinance,
  saveCaisseOpenings,
  saveCaissePurchase,
  saveCaisseRights,
  setCaisseBuyerActive,
  unlockCaisseDay,
  updateCaisseBuyerProfile,
  validateCaisseAdmin,
  validateCaisseGerant,
} from "@/lib/actions/caisse";
const CaisseBulkBonsPanel = dynamic(
  () => import("@/components/caisse/caisse-bulk-bons").then((mod) => mod.CaisseBulkBonsPanel),
  { ssr: false },
);
import { CaissePurchaseRequests } from "@/components/caisse/caisse-purchase-requests";
import { getCaissePurchaseBoard, type PurchaseRequestRow } from "@/lib/actions/caisse-purchase-requests";
import {
  purchaseRequestRequired,
  purchaseRequestUsable,
  purchaseRuleStarted,
  purchaseRuleStartLabel,
} from "@/lib/caisse/purchase-request";
import { bonExtractNeedsAi, evaluateBonMatch, type BonCheckStatus } from "@/lib/caisse/bon-check";
import { readCaisseBonWithAi } from "@/lib/actions/caisse";
import { principaleView, type PrincipaleLine } from "@/lib/caisse/principale";
import { formatDa, formatDateFr, isCaissePrincipaleName, recomputePeriodFromDates } from "@/lib/caisse/soldes";
import type {
  CaisseAdminUser,
  CaisseAuditRow,
  CaisseDashboard,
  CaisseVoidedOperation,
  CloseStatus,
  JournalLine,
  PurchaseItemInput,
} from "@/lib/caisse/types";
import { CAISSE_TRANSFER_AFFECTATION } from "@/lib/caisse/types";
import { caisseOperationLocked, caisseValidationLabel, caisseValidationState } from "@/lib/caisse/validation";
import "./caisse.css";

const INACTIVITY_MS = 5 * 60 * 1000;

type ItemDraft = {
  desc: string;
  itemVal: string;
  unit: string;
  qte: string;
  price: string;
  photoName: string;
  photoDataUrl: string;
  keepPhoto: boolean;
  bonStatus: BonCheckStatus;
  bonMessage: string;
  bonDetectedDate: string | null;
  bonDetectedAmount: number | null;
  bonCandidateDates: string[];
  bonCandidateAmounts: number[];
  bonRawText: string;
};

type Toast = { title: string; text: string };
type Ask = { title: string; text: string; confirm: string; reason?: boolean; resolve: (value: string | null) => void };

function emptyItem(unit: string): ItemDraft {
  return {
    desc: "",
    itemVal: "",
    unit: unit || "U",
    qte: "",
    price: "",
    photoName: "",
    photoDataUrl: "",
    keepPhoto: false,
    bonStatus: "idle",
    bonMessage: "",
    bonDetectedDate: null,
    bonDetectedAmount: null,
    bonCandidateDates: [],
    bonCandidateAmounts: [],
    bonRawText: "",
  };
}

function moneyClass(value: number): string {
  if (value > 0) return "pos";
  if (value < 0) return "neg";
  return "";
}

export function CaisseDesk({ initial, loadError }: { initial: CaisseDashboard | null; loadError?: string }) {
  const [data, setData] = useState<CaisseDashboard | null>(initial);
  const [error, setError] = useState(loadError || "");
  const [busy, setBusy] = useState(false);
  const bonAttachGen = useRef<Record<number, number>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [journalView, setJournalView] = useState<"buyers" | "principale">("buyers");
  const [validationFilter, setValidationFilter] = useState("TOUS");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datedSummary, setDatedSummary] = useState(false);
  const [opOpen, setOpOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [purchaseRequestId, setPurchaseRequestId] = useState("");
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequestRow[]>([]);
  const [editCreatedAt, setEditCreatedAt] = useState<string | null>(null);
  const [editId, setEditId] = useState("");
  const [editOp, setEditOp] = useState<number | null>(null);
  const [opDate, setOpDate] = useState("");
  const [affectation, setAffectation] = useState("");
  const [matricule, setMatricule] = useState("");
  const [buyer, setBuyer] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [financeEdit, setFinanceEdit] = useState("");
  const [finType, setFinType] = useState<"IN" | "OUT" | "TRANSFER">("IN");
  const [finDate, setFinDate] = useState("");
  const [finAmount, setFinAmount] = useState("");
  const [finMethod, setFinMethod] = useState("Espèces");
  const [finRef, setFinRef] = useState("");
  const [finBuyer, setFinBuyer] = useState("");
  const [finSourceBuyer, setFinSourceBuyer] = useState("");
  const [finPhotoName, setFinPhotoName] = useState("");
  const [finPhotoDataUrl, setFinPhotoDataUrl] = useState("");
  const [finKeepPhoto, setFinKeepPhoto] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeState, setCloseState] = useState<CloseStatus | null>(null);
  const [physical, setPhysical] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [bulkBonsOpen, setBulkBonsOpen] = useState(false);
  const [openingsOnly, setOpeningsOnly] = useState(false);
  const [listsOnly, setListsOnly] = useState(false);
  const [openingDate, setOpeningDate] = useState(initial?.openingDate ?? "");
  const [adminUsers, setAdminUsers] = useState<CaisseAdminUser[]>([]);
  const [openings, setOpenings] = useState<{ name: string; amount: string }[]>([]);
  const [adminLists, setAdminLists] = useState<{ affectations: string[]; units: string[]; matricules: string[] }>({
    affectations: [],
    units: [],
    matricules: [],
  });
  const [listDraft, setListDraft] = useState({ affectation: "", unit: "", matricule: "" });
  const [listSearch, setListSearch] = useState({ affectation: "", unit: "", matricule: "" });
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newAccess, setNewAccess] = useState("");
  const [newRole, setNewRole] = useState("");
  const [newJournal, setNewJournal] = useState("");
  const [newCaisse, setNewCaisse] = useState("");
  const [newEdit, setNewEdit] = useState("");
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditRows, setAuditRows] = useState<CaisseAuditRow[]>([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashRows, setTrashRows] = useState<CaisseVoidedOperation[]>([]);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoArchiveName, setPhotoArchiveName] = useState("");

  const flags = data?.flags;
  const today = data?.today || "";

  function notify(title: string, text = "", ms = 2800) {
    setToast({ title, text });
    window.setTimeout(() => setToast(null), ms);
  }

  function isSessionError(text: string) {
    return /session requise|non authentifié|not authenticated|jwt|auth/i.test(text);
  }

  function goLogin(message?: string) {
    if (message) notify("Session", message, 4000);
    window.setTimeout(() => {
      window.location.assign("/login?next=/caisse");
    }, message ? 600 : 0);
  }

  function confirmBox(title: string, text: string, confirm: string, withReason = false, initialReason = "") {
    return new Promise<string | null>((resolve) => {
      setReason(initialReason);
      setAsk({ title, text, confirm, reason: withReason, resolve });
    });
  }

  async function reload(next?: { month?: string; buyer?: string; type?: string }) {
    setBusy(true);
    const result = await getCaisseDashboard({
      month: next?.month ?? data?.month ?? "CURRENT",
      buyer: next?.buyer ?? data?.buyer ?? "TOUS",
      type: next?.type ?? data?.type ?? "TOUS",
    });
    setBusy(false);
    if (!result.ok) {
      if (isSessionError(result.error)) {
        goLogin("Session expirée — reconnectez-vous.");
        return;
      }
      setError(result.error);
      notify("Chargement", result.error);
      return;
    }
    setError("");
    setData(result.data);
    setDatedSummary(false);
  }

  useEffect(() => {
    let navigating = false;
    const softLogout = () => {
      if (navigating) return;
      navigating = true;
      void (async () => {
        try {
          await logoutAction();
        } catch {
          // redirect() from the server action throws; force navigation below.
        }
        window.location.assign("/login?next=/caisse");
      })();
    };
    let timer = window.setTimeout(softLogout, INACTIVITY_MS);
    const reset = () => {
      if (navigating) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(softLogout, INACTIVITY_MS);
    };
    const events = ["mousemove", "mousedown", "keypress", "scroll", "touchstart"] as const;
    events.forEach((event) => document.addEventListener(event, reset, true));
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => document.removeEventListener(event, reset, true));
    };
  }, []);

  const summary = useMemo(() => {
    if (!data) return null;
    if (datedSummary && dateFrom && dateTo) {
      return recomputePeriodFromDates({
        rows: data.moneyRows,
        openings: data.openings,
        fallbackOuverture: data.periodSummary.ouverture,
        from: dateFrom,
        to: dateTo,
        buyer: data.buyer,
        viewer: data.flags.userName,
        seeAll: data.flags.canSeeAllJournal || data.flags.isAdmin,
      });
    }
    return data.periodSummary;
  }, [data, datedSummary, dateFrom, dateTo]);

  const visibleRows = useMemo(() => {
    const rows = data?.rows ?? [];
    const query = search.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      const text = `${row.op} ${row.date} ${row.type} ${row.affectation} ${row.matricule} ${row.itemVal} ${row.desc} ${row.buyer} ${row.bon}`.toLowerCase();
      if (query && !text.includes(query)) return false;
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (validationFilter !== "TOUS" && data?.flags.validationReady) {
        const state = caisseValidationState({
          validationReady: true,
          gerantValidatedAt: row.gerantValidatedAt,
          adminValidatedAt: row.adminValidatedAt,
          gerantValidatedBy: row.gerantValidatedBy,
          adminValidatedBy: row.adminValidatedBy,
        });
        if (validationFilter === "PENDING_GERANT" && state !== "pending_gerant") return false;
        if (validationFilter === "PENDING_ADMIN" && state !== "pending_admin") return false;
        if (validationFilter === "VALIDATED" && state !== "validated") return false;
      }
      return true;
    });
    // Si la recherche masque la 1ʳᵉ ligne, la tête visible récupère Voir / Modifier / Supprimer.
    const headLineNo = new Map<string, number>();
    for (const row of filtered) {
      const cur = headLineNo.get(row.operationId);
      if (cur == null || row.lineNo < cur) headLineNo.set(row.operationId, row.lineNo);
    }
    const photoByOp = new Map<string, Pick<JournalLine, "hasPhoto" | "bonMatchStatus" | "bon" | "prixBon" | "depenses" | "recettes">>();
    for (const row of rows) {
      if (!row.isFirst && !row.hasPhoto) continue;
      const cur = photoByOp.get(row.operationId) || {
        hasPhoto: false,
        bonMatchStatus: null as JournalLine["bonMatchStatus"],
        bon: "",
        prixBon: null as number | null,
        depenses: null as number | null,
        recettes: null as number | null,
      };
      if (row.hasPhoto) cur.hasPhoto = true;
      if (row.bonMatchStatus) cur.bonMatchStatus = row.bonMatchStatus;
      if (row.bon) cur.bon = row.bon;
      if (row.prixBon != null) cur.prixBon = row.prixBon;
      if (row.depenses != null) cur.depenses = row.depenses;
      if (row.recettes != null) cur.recettes = row.recettes;
      photoByOp.set(row.operationId, cur);
    }
    return filtered.map((row) => {
      const isFirst = headLineNo.get(row.operationId) === row.lineNo;
      if (!isFirst) {
        return row.isFirst
          ? { ...row, isFirst: false, hasPhoto: false, bonMatchStatus: null, bon: "", prixBon: null, depenses: null, recettes: null }
          : row;
      }
      const meta = photoByOp.get(row.operationId);
      if (!meta) return { ...row, isFirst: true };
      return {
        ...row,
        isFirst: true,
        hasPhoto: meta.hasPhoto,
        bonMatchStatus: meta.bonMatchStatus,
        bon: meta.hasPhoto ? "Voir Bon" : meta.bon || "",
        prixBon: meta.prixBon ?? row.prixBon,
        depenses: meta.depenses ?? row.depenses,
        recettes: meta.recettes ?? row.recettes,
      };
    });
  }, [data, search, dateFrom, dateTo, validationFilter]);

  const canSeePrincipale = !!(flags?.canSeeCaisse || flags?.isAdmin);
  const showPrincipale = canSeePrincipale && journalView === "principale";
  const principaleMonth = useMemo(
    () => principaleView(data?.principale ?? [], data?.month || "TOUS"),
    [data],
  );
  const visiblePrincipale = useMemo(() => {
    const query = search.trim().toLowerCase();
    return principaleMonth.rows.filter((row) => {
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (query && !`${row.n} ${row.date} ${row.designation}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [principaleMonth, search, dateFrom, dateTo]);

  function openOperation() {
    if (!data || !flags) return;
    setEditId("");
    setEditOp(null);
    setOpDate(today);
    setAffectation("");
    setMatricule("");
    setBuyer(flags.userName);
    setItems([emptyItem(data.units[0] || "U")]);
    setPurchaseRequestId("");
    setEditCreatedAt(null);
    setOpOpen(true);
    void loadPurchaseRequests();
  }

  async function loadPurchaseRequests() {
    if (!data?.purchaseRuleReady || !purchaseRuleStarted(data.purchaseRuleActiveFrom)) return;
    const result = await getCaissePurchaseBoard();
    if (result.ok) setPurchaseRequests(result.data.requests);
  }

  function openEdit(line: JournalLine) {
    if (!data || !flags?.canManage) {
      notify("Accès", "Droit Modifier/Supprimer requis");
      return;
    }
    if (
      caisseOperationLocked({
        validationReady: flags.validationReady,
        gerantValidatedAt: line.gerantValidatedAt,
        gerantValidatedBy: line.gerantValidatedBy,
        isSuperAdmin: flags.isSuperAdmin,
      })
    ) {
      notify("Validation", "Opération déjà validée par le gérant. Seul le super-admin peut la modifier.");
      return;
    }
    const lines = data.rows.filter((row) => row.operationId === line.operationId).sort((a, b) => a.lineNo - b.lineNo);
    if (!lines.length) {
      notify("Erreur", "Opération introuvable");
      return;
    }
    const isTransfer = line.affectation === CAISSE_TRANSFER_AFFECTATION;
    if (line.type !== "ACHAT" || isTransfer) {
      setFinanceEdit(line.operationId);
      if (isTransfer) {
        const fromRef = String(line.desc || "");
        const excelMatch = fromRef.match(/ALIMENTATION DE CAISSE DE (.+) PAR (.+)/i);
        const deMatch = fromRef.match(/RECEPTION DE \((.+)\)/i);
        const versMatch = fromRef.match(/TRANSFERT VERS \((.+)\)/i);
        const source =
          excelMatch?.[2]?.trim() ||
          (line.type === "AVANCE" ? deMatch?.[1] || "" : line.buyer);
        const dest =
          excelMatch?.[1]?.trim() ||
          (line.type === "ACHAT" ? versMatch?.[1] || "" : line.buyer);
        setFinType("TRANSFER");
        setFinSourceBuyer(source || line.buyer);
        setFinBuyer(dest || "");
        setFinAmount(String(line.recettes ?? line.depenses ?? line.prixBon ?? ""));
      } else {
        setFinType(line.type === "ALIMENTATION" ? "IN" : "OUT");
        setFinBuyer(line.buyer);
        setFinSourceBuyer("");
        setFinAmount(String(line.recettes ?? line.prixBon ?? ""));
      }
      setFinDate(line.date);
      setFinMethod("Espèces");
      setFinRef("");
      setFinPhotoName(line.hasPhoto ? "Justificatif existant" : "");
      setFinPhotoDataUrl("");
      setFinKeepPhoto(!!line.hasPhoto);
      setFinanceOpen(true);
      return;
    }
    setEditId(line.operationId);
    setEditOp(line.op);
    setOpDate(line.date);
    setAffectation(line.affectation);
    setMatricule(line.matricule);
    setBuyer(line.buyer);
    setPurchaseRequestId(line.purchaseRequestId || "");
    setEditCreatedAt(line.createdAt || null);
    void loadPurchaseRequests();
    const opHasPhoto = lines.some((row) => row.hasPhoto);
    const opMatch = lines.find((row) => row.bonMatchStatus)?.bonMatchStatus ?? null;
    setItems(
      lines.map((row, index) => {
        const keep = index === 0 && opHasPhoto;
        return {
          ...emptyItem(row.unit || data.units[0] || "U"),
          desc: row.desc,
          itemVal: row.itemVal,
          unit: row.unit || data.units[0] || "U",
          qte: String(row.qty ?? ""),
          price: row.price == null ? "" : String(row.price),
          photoName: keep ? "Bon actuel" : "",
          photoDataUrl: "",
          keepPhoto: keep,
          bonStatus: keep ? (opMatch || "unknown") : "idle",
          bonMessage: keep
            ? opMatch === "ok"
              ? "Bon existant conforme."
              : opMatch === "bad" || opMatch === "warn"
                ? "Bon existant avec écart — rechargez pour recontrôler."
                : "Bon existant — rechargez le fichier pour contrôler date/montant."
            : "",
        };
      }),
    );
    setOpOpen(true);
  }

  async function saveOperation() {
    if (!data || !flags) return;
    const contrat = affectation.toUpperCase().startsWith("CONTRAT");
    const pending: PurchaseItemInput[] = [];
    for (const item of items) {
      if (!item.desc && !item.qte && !item.price && !item.photoDataUrl && !item.keepPhoto) continue;
      pending.push({
        desc: item.desc.trim(),
        itemVal: item.itemVal.trim(),
        unit: item.unit || "U",
        qte: Number(item.qte),
        price: Number(item.price),
        photoDataUrl: item.photoDataUrl || null,
        keepPhoto: item.keepPhoto,
      });
      if (!item.desc.trim() || !item.qte || !item.price || (contrat && !item.itemVal.trim())) {
        notify("Attention", "Complétez désignation, quantité et prix");
        return;
      }
    }
    if (!opDate) return notify("Attention", "Choisissez une date");
    if (!affectation) return notify("Attention", "Choisissez une Affectation");
    if (affectation === "PARC ROULANT" && !matricule) return notify("Attention", "Sélectionnez le matricule");
    if (!pending.length) return notify("Attention", "Ajoutez au moins un article");
    const purchaseTotal = pending.reduce((sum, item) => sum + item.qte * item.price, 0);
    if (
      purchaseRequestRequired({
        ready: !!data.purchaseRuleReady,
        kind: "ACHAT",
        createdAt: editId ? editCreatedAt : new Date().toISOString(),
        activeFrom: data.purchaseRuleActiveFrom,
        total: purchaseTotal,
        threshold: data.purchaseThreshold,
      }) &&
      !purchaseRequestId
    ) {
      return notify("Demande d'achat", "Ce montant exige une demande d'achat acceptée. Ouvrez DEMANDES, puis choisissez la demande.");
    }
    if (!pending.some((item) => item.photoDataUrl || item.keepPhoto)) {
      if (items.some((item) => item.bonStatus === "checking" && item.photoName)) {
        return notify("Attention", "Lecture du bon en cours — patientez une seconde puis réessayez.");
      }
      return notify("Attention", "Ajoutez au moins un bon (PDF ou image) pour cette opération (un seul suffit)");
    }
    const bonChecks = items.map((item) => resolveBonCheck(item));
    const bonWarn = bonChecks.find((check) => check.status === "bad" || check.status === "warn" || check.status === "unknown");
    const bonMatchStatus =
      bonChecks.find((check) => check.status === "bad" || check.status === "warn" || check.status === "ok" || check.status === "unknown")
        ?.status ?? null;
    setBusy(true);
    let timeoutId = 0;
    try {
      const savePromise = saveCaissePurchase({
        operationId: editId || undefined,
        date: opDate,
        affectation,
        immatriculation: matricule,
        buyer: flags.isMaster || flags.isAdmin ? buyer : null,
        items: pending,
        bonMatchStatus: bonMatchStatus === "checking" || bonMatchStatus === "idle" ? null : bonMatchStatus,
        purchaseRequestId: purchaseRequestId || null,
      });
      const result = await Promise.race([
        savePromise,
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () => reject(new Error("Enregistrement trop long (délai dépassé). Réessayez avec une image plus légère.")),
            55_000,
          );
        }),
      ]);
      if (!result.ok) return notify("Résultat", result.error);
      if (bonWarn?.message) {
        notify("Enregistré avec avertissement", `${result.data.message}\n${bonWarn.message}`);
      } else {
        notify("Résultat", result.data.message);
      }
      setOpOpen(false);
      await reload();
    } catch (error) {
      notify("Résultat", error instanceof Error ? error.message : "Enregistrement interrompu. Vérifiez le journal puis réessayez.");
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
      setBusy(false);
    }
  }

  async function openFinance() {
    if (!data) return;
    const status = await getCaisseClose(today);
    if (status.ok && status.data.closed) {
      notify("Caisse clôturée", `La journée ${status.data.date} est clôturée.`);
      if (flags?.isAdmin) await openClose(status.data.date);
      return;
    }
    setFinanceEdit("");
    setFinType("IN");
    setFinDate(today);
    setFinAmount("");
    setFinMethod("Espèces");
    setFinRef("");
    setFinBuyer(data.userList[0] || "");
    setFinSourceBuyer(data.userList[0] || "");
    setFinPhotoName("");
    setFinPhotoDataUrl("");
    setFinKeepPhoto(false);
    setFinanceOpen(true);
  }

  async function attachFinanceBon(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const { prepareBonDataUrl } = await import("@/lib/caisse/bon-ocr");
      const dataUrl = await prepareBonDataUrl(file);
      setFinPhotoDataUrl(dataUrl);
      setFinPhotoName(file.name);
      setFinKeepPhoto(false);
    } catch (error) {
      notify("Justificatif", error instanceof Error ? error.message : "Lecture du fichier impossible");
      setFinPhotoDataUrl("");
      setFinPhotoName("");
    } finally {
      setBusy(false);
    }
  }

  async function saveFinance() {
    const amount = Number(finAmount);
    if (!Number.isFinite(amount) || amount <= 0) return notify("Erreur", "Montant invalide");
    if (finType === "OUT") {
      if (!finBuyer) return notify("Erreur", "Choisissez l’acheteur qui reçoit");
    }
    if (finType === "TRANSFER") {
      if (!finSourceBuyer) return notify("Erreur", "Choisissez le nom de l’acheteur qui donne");
      if (!finBuyer) return notify("Erreur", "Choisissez l’acheteur qui reçoit");
      if (finSourceBuyer === finBuyer) return notify("Erreur", "Les deux acheteurs doivent être différents");
    }
    setBusy(true);
    try {
      const result = await saveCaisseFinance({
        operationId: financeEdit || undefined,
        type: finType,
        date: finDate,
        amount,
        method: finMethod,
        ref: finRef,
        beneficiary: finBuyer,
        sourceBuyer: finType === "TRANSFER" ? finSourceBuyer : undefined,
        photoDataUrl: finPhotoDataUrl || null,
        keepPhoto: finKeepPhoto,
        bonMatchStatus: finPhotoDataUrl || finKeepPhoto ? "unknown" : null,
      });
      if (!result.ok) return notify("Résultat", result.error);
      notify("Résultat", result.data.message);
      setFinanceOpen(false);
      await reload();
    } catch (error) {
      notify("Résultat", error instanceof Error ? error.message : "Enregistrement interrompu. Vérifiez le journal puis réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function removeOperation(line: JournalLine) {
    if (!flags?.canManage) return notify("Accès", "Droit Modifier/Supprimer requis");
    if (
      caisseOperationLocked({
        validationReady: flags.validationReady,
        gerantValidatedAt: line.gerantValidatedAt,
        gerantValidatedBy: line.gerantValidatedBy,
        isSuperAdmin: flags.isSuperAdmin,
      })
    ) {
      return notify("Validation", "Opération déjà validée par le gérant. Seul le super-admin peut la supprimer.");
    }
    const answer = await confirmBox(
      "Mettre en corbeille ?",
      `L'opération N° ${line.op} sera retirée du journal. L’admin (ou un droit Restaurer) pourra la récupérer.`,
      "Oui, corbeille",
    );
    if (answer === null) return;
    setBusy(true);
    const result = await deleteCaisseOperation(line.operationId);
    setBusy(false);
    notify("Résultat", result.ok ? result.data.message : result.error);
    if (result.ok) await reload();
  }

  async function openClose(date?: string) {
    const result = await getCaisseClose(date || today);
    if (!result.ok) return notify("Clôture", result.error);
    setCloseState(result.data);
    setPhysical(result.data.physicalSolde == null ? "" : String(result.data.physicalSolde));
    setCloseNote(result.data.note);
    setCloseOpen(true);
  }

  async function confirmClose() {
    if (!closeState) return;
    if (physical === "" || Number.isNaN(Number(physical))) return notify("Info", "Saisissez le solde physique compté");
    const answer = await confirmBox(
      "Clôturer cette journée ?",
      "Les opérations caisse (alimentation / avance) seront bloquées pour cette date jusqu’à réouverture admin.",
      "Oui, clôturer",
    );
    if (answer === null) return;
    setBusy(true);
    const result = await closeCaisseDay({ date: closeState.date, physical: Number(physical), note: closeNote.trim() });
    setBusy(false);
    notify("Clôture", result.ok ? result.data.message : result.error);
    if (result.ok) {
      setCloseOpen(false);
      await reload();
    }
  }

  async function reopen() {
    if (!closeState || !flags?.isAdmin) return notify("Accès", "Réservé à l’administrateur");
    const answer = await confirmBox("Rouvrir la caisse ?", "Motif (retard de travail, rattrapage...)", "Rouvrir", true);
    if (answer === null) return;
    const result = await unlockCaisseDay({ date: closeState.date, reason: answer || "Réouverture admin" });
    notify("Réouverture", result.ok ? result.data.message : result.error);
    if (result.ok) {
      await openClose(closeState.date);
      await reload();
    }
  }

  async function openAdmin() {
    const result = await getCaisseAdmin();
    if (!result.ok) return notify("Erreur", result.error);
    setAdminUsers(result.data.users);
    setOpenings(result.data.openings.map((row) => ({ name: row.name, amount: row.amount ? String(row.amount) : "" })));
    setOpeningDate(result.data.openingDate);
    setAdminLists(result.data.lists);
    setListDraft({ affectation: "", unit: "", matricule: "" });
    setListSearch({ affectation: "", unit: "", matricule: "" });
    setOpeningsOnly(false);
    setListsOnly(false);
    setAdminOpen(true);
  }

  async function openOpenings() {
    const result = await getCaisseOpeningForm();
    if (!result.ok) return notify("Erreur", result.error);
    setOpenings(result.data.openings.map((row) => ({ name: row.name, amount: row.amount ? String(row.amount) : "" })));
    setOpeningDate(result.data.openingDate);
    setOpeningsOnly(true);
    setListsOnly(false);
    setAdminOpen(true);
  }

  async function openLists() {
    if (flags?.isAdmin) {
      const result = await getCaisseAdmin();
      if (!result.ok) return notify("Erreur", result.error);
      setAdminLists(result.data.lists);
    } else if (data) {
      setAdminLists({
        affectations: data.affectations,
        units: data.units,
        matricules: data.matricules,
      });
    } else {
      return notify("Erreur", "Listes indisponibles");
    }
    setListDraft({ affectation: "", unit: "", matricule: "" });
    setListSearch({ affectation: "", unit: "", matricule: "" });
    setOpeningsOnly(false);
    setListsOnly(true);
    setAdminOpen(true);
  }

  async function addListValue(listKey: "AFFECTATION" | "UNIT" | "MATRICULE", raw: string) {
    const result = await addCaisseListItem(listKey, raw);
    notify("Listes", result.ok ? result.data.message : result.error);
    if (!result.ok) return null;
    await reload();
    if (listsOnly || flags?.isAdmin) {
      if (flags?.isAdmin && !listsOnly) await openAdmin();
      else await openLists();
    }
    return result.data.label;
  }

  async function removeListValue(listKey: "AFFECTATION" | "UNIT" | "MATRICULE", label: string) {
    const answer = await confirmBox("Retirer de la liste ?", `« ${label} » sera retiré de la liste déroulante.`, "Oui, retirer");
    if (answer === null) return;
    const result = await removeCaisseListItem(listKey, label);
    notify("Listes", result.ok ? result.data.message : result.error);
    if (!result.ok) return;
    await reload();
    if (affectation === label) setAffectation("");
    if (matricule === label) setMatricule("");
    if (listsOnly) await openLists();
    else if (flags?.isAdmin) await openAdmin();
  }

  async function renameListValue(listKey: "AFFECTATION" | "UNIT" | "MATRICULE", label: string) {
    if (listKey === "AFFECTATION" && label.toUpperCase() === "PARC ROULANT") {
      notify("Listes", "PARC ROULANT est une affectation système et ne peut pas être renommée");
      return;
    }
    const title =
      listKey === "AFFECTATION" ? "Modifier l’affectation" : listKey === "MATRICULE" ? "Modifier le matricule" : "Modifier l’unité";
    const next = await confirmBox(
      title,
      `Corrigez le libellé « ${label} ». Les opérations déjà saisies seront mises à jour.`,
      "Enregistrer",
      true,
      label,
    );
    if (next === null) return;
    const result = await renameCaisseListItem(listKey, label, next);
    notify("Listes", result.ok ? result.data.message : result.error);
    if (!result.ok) return;
    const updated = result.data.label;
    if (affectation === label) setAffectation(updated);
    if (matricule === label) setMatricule(updated);
    setItems((current) => current.map((item) => (item.unit === label ? { ...item, unit: updated } : item)));
    await reload();
    if (listsOnly) await openLists();
    else if (flags?.isAdmin) await openAdmin();
  }

  async function pickOrAddList(
    listKey: "AFFECTATION" | "UNIT" | "MATRICULE",
    value: string,
    apply: (label: string) => void,
  ) {
    if (value !== "__ADD__") {
      apply(value);
      return;
    }
    if (!flags?.canManageLists) return;
    const title =
      listKey === "AFFECTATION" ? "Nouvelle affectation" : listKey === "MATRICULE" ? "Nouveau matricule" : "Nouvelle unité";
    const label = await confirmBox(title, "Saisissez le libellé à ajouter à la liste.", "Ajouter", true);
    if (label === null || !label.trim()) return;
    const created = await addListValue(listKey, label);
    if (created) apply(created);
  }

  async function saveRights() {
    const result = await saveCaisseRights(adminUsers);
    notify("Droits", result.ok ? result.data.message : result.error);
  }

  async function saveOpenings() {
    const payload = openings.map((row) => ({ name: row.name, amount: Number(row.amount) || 0 }));
    const kept = payload.filter((row) => row.amount > 0);
    const total = kept.reduce((sum, row) => sum + row.amount, 0);
    const answer = await confirmBox(
      "Modifier les soldes d’ouverture ?",
      `Date : ${formatDateFr(openingDate)}\n${kept.length} acheteur(s) avec solde\nTotal (= caisse ouverture) : ${formatDa(total)} DA\n\nLes montants à 0 ou vides seront retirés de l’ouverture.`,
      "Oui, enregistrer",
    );
    if (answer === null) return;
    const result = await saveCaisseOpenings(payload, openingDate);
    notify("Ouverture", result.ok ? result.data.message : result.error);
    if (result.ok) {
      if (openingsOnly) await openOpenings();
      else await openAdmin();
      await reload();
    }
  }

  async function addBuyer() {
    const result = await addCaisseBuyer({
      name: newName,
      email: newEmail,
      pass: newPass,
      access: newAccess,
      role: newRole,
      journal: newJournal,
      caisse: newCaisse,
      edit: newEdit,
    });
    notify("Utilisateur", result.ok ? result.data.message : result.error);
    if (result.ok) {
      setNewName("");
      setNewEmail("");
      setNewPass("");
      await openAdmin();
    }
  }

  async function editBuyer(user: CaisseAdminUser) {
    const nextName = await confirmBox(
      user.isAdmin ? "Modifier le nom admin" : "Modifier l’acheteur",
      `Nom actuel : ${user.name}\nEmail : ${user.email || "—"}\n\nSaisissez le nouveau nom (exact, tel qu’il doit apparaître dans le journal / listes acheteurs).${
        user.isAdmin ? "\nLes droits Admin restent inchangés." : ""
      }`,
      "Enregistrer",
      true,
      user.name,
    );
    if (nextName === null) return;
    const name = nextName.trim();
    if (!name) return notify("Attention", "Nom obligatoire");
    const nextEmail = await confirmBox(
      "Modifier l’email",
      `Laissez vide pour conserver « ${user.email || "—"} ».`,
      "Continuer",
      true,
      user.email || "",
    );
    if (nextEmail === null) return;
    const result = await updateCaisseBuyerProfile({
      userId: user.userId,
      buyerId: user.buyerId,
      name,
      email: nextEmail.trim() || user.email,
    });
    notify("Acheteur", result.ok ? result.data.message : result.error);
    if (result.ok) {
      await openAdmin();
      await reload();
    }
  }

  async function toggleBuyerActive(user: CaisseAdminUser) {
    if (user.isAdmin) return notify("Accès", "Le compte admin reste toujours actif.");
    const activate = !user.active;
    const answer = await confirmBox(
      activate ? "Réactiver l’acheteur ?" : "Désactiver l’acheteur ?",
      activate
        ? `« ${user.name} » réapparaîtra dans les listes acheteurs.`
        : `« ${user.name} » disparaîtra des listes acheteurs (opérations passées conservées).`,
      activate ? "Oui, réactiver" : "Oui, désactiver",
    );
    if (answer === null) return;
    const result = await setCaisseBuyerActive({
      userId: user.userId,
      buyerId: user.buyerId,
      active: activate,
    });
    notify("Acheteur", result.ok ? result.data.message : result.error);
    if (result.ok) {
      await openAdmin();
      await reload();
    }
  }

  async function removeBuyer(user: CaisseAdminUser) {
    if (user.isAdmin) return notify("Accès", "Impossible de supprimer un admin ici.");
    if (user.userId) {
      return notify(
        "Suppression",
        "Compte ERP lié : utilisez Désactiver. La suppression du compte se fait dans Paramètres → Utilisateurs.",
      );
    }
    const answer = await confirmBox(
      "Supprimer l’acheteur ?",
      `« ${user.name} » sera retiré définitivement s’il n’a aucune opération ni solde d’ouverture.`,
      "Oui, supprimer",
    );
    if (answer === null) return;
    const result = await deleteCaisseBuyer({ buyerId: user.buyerId });
    notify("Acheteur", result.ok ? result.data.message : result.error);
    if (result.ok) {
      await openAdmin();
      await reload();
    }
  }

  async function openAudit() {
    const result = await getCaisseAudit();
    if (!result.ok) return notify("Audit", result.error);
    setAuditRows(result.data);
    setAuditOpen(true);
  }

  async function openTrash() {
    if (!flags?.isAdmin && !flags?.canRestore) {
      return notify("Accès", "Restauration réservée à l’admin (ou droit délégué)");
    }
    setBusy(true);
    const result = await listVoidedCaisseOperations();
    setBusy(false);
    if (!result.ok) {
      if (isSessionError(result.error)) {
        goLogin("Session expirée — reconnectez-vous pour ouvrir la corbeille.");
        return;
      }
      return notify("Corbeille", result.error, 8000);
    }
    setTrashRows(result.data.rows);
    setTrashOpen(true);
    if (!result.data.rows.length) {
      notify(
        "Corbeille",
        "Vide — aucune opération supprimée. Supprimez une opération puis rouvrez la corbeille.",
        6000,
      );
    }
  }

  async function restoreTrashItem(row: CaisseVoidedOperation) {
    if (!flags?.isAdmin && !flags?.canRestore) return;
    const answer = await confirmBox(
      "Restaurer ?",
      `Remettre l’opération (${row.kind} · ${formatDateFr(row.date)} · ${row.buyer || "—"}) dans le journal ?`,
      "Oui, restaurer",
    );
    if (answer === null) return;
    setBusy(true);
    const result = await restoreCaisseOperation(row.id);
    setBusy(false);
    if (!result.ok) {
      if (isSessionError(result.error)) {
        goLogin("Session expirée — reconnectez-vous.");
        return;
      }
      notify("Corbeille", result.error, 8000);
      return;
    }
    notify("Corbeille", result.data.message, 5000);
    // Reload all months/buyers so the restored op is visible in the journal.
    await reload({ month: "TOUS", buyer: "TOUS", type: "TOUS" });
    const refreshed = await listVoidedCaisseOperations();
    if (refreshed.ok) setTrashRows(refreshed.data.rows);
  }

  async function showPhoto(operationId: string) {
    const result = await getCaissePhoto(operationId);
    if (!result.ok) return notify("Bon", result.error);
    setPhotoUrl(result.data.url);
    setPhotoArchiveName(result.data.archiveName || "");
  }

  function downloadPhotoArchive() {
    if (!photoUrl || !photoArchiveName) return;
    const link = document.createElement("a");
    link.href = photoUrl;
    const ext = photoUrl.startsWith("data:application/pdf")
      ? "pdf"
      : photoUrl.startsWith("data:image/png")
        ? "png"
        : "jpg";
    link.download = `${photoArchiveName}.${ext}`;
    link.click();
  }

  async function validateGerant(line: JournalLine) {
    if (!flags?.isGerant) return notify("Accès", "La 1ʳᵉ validation est réservée au gérant");
    const answer = await confirmBox(
      "Validation gérant",
      `Valider l’opération N° ${line.op} ? Première signature pour tous les acheteurs.`,
      "Valider",
    );
    if (!answer) return;
    setBusy(true);
    try {
      const result = await validateCaisseGerant(line.operationId);
      notify("Validation", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function validateAdmin(line: JournalLine) {
    if (!flags?.isSuperAdmin) return notify("Accès", "La 2ᵉ validation est réservée au super-admin");
    const answer = await confirmBox(
      "Validation super-admin",
      `Valider définitivement l’opération N° ${line.op} ?`,
      "Valider",
    );
    if (!answer) return;
    setBusy(true);
    try {
      const result = await validateCaisseAdmin(line.operationId);
      notify("Validation", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function reopenValidation(line: JournalLine) {
    if (!flags?.isSuperAdmin) return notify("Accès", "Réouverture réservée au super-admin");
    const answer = await confirmBox(
      "Rouvrir la validation",
      `Rouvrir l’opération N° ${line.op} ? Les deux signatures seront effacées.`,
      "Rouvrir",
    );
    if (!answer) return;
    setBusy(true);
    try {
      const result = await reopenCaisseValidation(line.operationId);
      notify("Validation", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function confirmBonMatch(operationId: string) {
    if (!flags?.canValidateBons) return notify("Accès", "Réservé à l’administrateur ou au gérant");
    const answer = await confirmBox(
      "Valider le bon",
      "Confirmer que date et montant du bon correspondent à l’opération ? Validation admin / gérant — l’alerte couleur disparaîtra.",
      "Conforme",
    );
    if (!answer) return;
    setBusy(true);
    try {
      const result = await confirmCaisseBonMatch(operationId);
      notify("Bon", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  function moneyCell(value: number | null): string {
    return value == null ? "" : formatDa(value);
  }

  function exportPdf() {
    if (showPrincipale) {
      if (!visiblePrincipale.length) return notify("Info", "Aucune opération");
      const escape = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      const body = visiblePrincipale
        .map((row) => `<tr><td>${escape(row.n)}</td><td>${escape(formatDateFr(row.date))}</td><td>${escape(row.designation)}</td><td>${escape(moneyCell(row.credit))}</td><td>${escape(moneyCell(row.debit))}</td><td>${escape(formatDa(row.solde))}</td></tr>`)
        .join("");
      const popup = window.open("", "_blank");
      if (!popup) return notify("Popup bloquée", "Autorisez les fenêtres");
      popup.document.write(`<!DOCTYPE html><html><head><title>Caisse Principale</title><style>body{font-family:Arial;padding:20px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:6px}th{background:#1a472a;color:#fff}td:nth-child(3){text-align:left}</style></head><body><h1>CAISSE PRINCIPALE</h1><p>${escape(flags?.userName ?? "")} · ${escape(data?.month === "TOUS" ? "Tous les mois" : data?.month)} · Ouverture ${escape(formatDa(principaleMonth.opening))} DA · Crédit ${escape(formatDa(principaleMonth.credit))} DA · Débit ${escape(formatDa(principaleMonth.debit))} DA · Solde ${escape(formatDa(principaleMonth.closing))} DA</p><table><thead><tr><th>N°</th><th>DATE</th><th>DESIGNATION</th><th>CREDIT</th><th>DEBIT</th><th>SOLDE</th></tr></thead><tbody>${body}</tbody></table></body></html>`);
      popup.document.close();
      popup.focus();
      window.setTimeout(() => popup.print(), 250);
      return;
    }
    if (!visibleRows.length) return notify("Info", "Aucune opération");
    const escape = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const body = visibleRows
      .map((row) => {
        const amount = row.type === "ACHAT" ? row.lineTotal : row.recettes;
        return `<tr><td>${escape(row.op)}</td><td>${escape(formatDateFr(row.date))}</td><td>${escape(row.type)}</td><td>${escape(row.affectation)}</td><td>${escape(row.matricule || "")}</td><td>${escape(row.desc)}</td><td>${escape(row.itemVal || "")}</td><td>${escape(row.qty)}</td><td>${escape(row.price ?? "")}</td><td>${escape(amount ?? "")}</td><td>${escape(row.prixBon ?? "")}</td><td>${escape(row.buyer)}</td></tr>`;
      })
      .join("");
    const popup = window.open("", "_blank");
    if (!popup) return notify("Popup bloquée", "Autorisez les fenêtres");
    popup.document.write(`<!DOCTYPE html><html><head><title>Journal caisse</title><style>body{font-family:Arial;padding:20px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #ccc;padding:6px}th{background:#2d5a27;color:#fff}</style></head><body><h1>GESTION CAISSE 2026</h1><p>${flags?.userName ?? ""} · ${data?.month === "TOUS" ? "Tous les mois" : data?.month}</p><table><thead><tr><th>N°</th><th>Date</th><th>Type</th><th>Aff.</th><th>Immatriculation</th><th>Désignation</th><th>Item</th><th>Qté</th><th>Prix unitaire</th><th>Montant</th><th>Prix bon</th><th>Acheteur</th></tr></thead><tbody>${body}</tbody></table></body></html>`);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 250);
  }

  function exportXls() {
    if (showPrincipale) {
      if (!visiblePrincipale.length) return notify("Info", "Aucune opération");
      const header = ["N°", "DATE", "DESIGNATION", "CREDIT", "DEBIT", "SOLDE"];
      const lines = [
        ["", "", "SOLDE D'OUVERTURE", "", "", formatDa(principaleMonth.opening)],
        ...visiblePrincipale.map((row) => [row.n, formatDateFr(row.date), row.designation, moneyCell(row.credit), moneyCell(row.debit), formatDa(row.solde)]),
      ];
      const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Caisse Principale" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Table>${[header, ...lines]
        .map((cells) => `<Row>${cells.map((cell) => `<Cell><Data ss:Type="String">${String(cell).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</Data></Cell>`).join("")}</Row>`)
        .join("")}</Table></Worksheet></Workbook>`;
      const blob = new Blob([xml], { type: "application/vnd.ms-excel" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "Journal_Caisse_Principale.xls";
      link.click();
      URL.revokeObjectURL(link.href);
      return;
    }
    if (!visibleRows.length) return notify("Info", "Aucune opération");
    const header = [
      "N°",
      "DATE",
      "TYPE",
      "AFFECTATION",
      "IMMATRICULATION",
      "DÉSIGNATION",
      "ITEM",
      "QTÉ",
      "UNITÉ",
      "PRIX UNITAIRE",
      "MONTANT",
      "PRIX BON",
      "ACHETEUR",
      "BON",
      "VALIDATION",
    ];
    const lines = visibleRows.map((row) => [
      row.op,
      formatDateFr(row.date),
      row.type,
      row.affectation,
      row.matricule || "",
      row.desc,
      row.itemVal || "",
      row.qty,
      row.unit,
      row.price ?? "",
      row.type === "ACHAT" ? (row.lineTotal ?? "") : (row.recettes ?? ""),
      row.prixBon ?? "",
      row.buyer,
      row.bon,
      row.isFirst
        ? caisseValidationLabel(
            caisseValidationState({
              validationReady: flags?.validationReady,
              gerantValidatedAt: row.gerantValidatedAt,
              adminValidatedAt: row.adminValidatedAt,
              gerantValidatedBy: row.gerantValidatedBy,
              adminValidatedBy: row.adminValidatedBy,
            }),
            { gerant: row.gerantValidatedName, admin: row.adminValidatedName },
          )
        : "",
    ]);
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Caisse" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Table>${[header, ...lines]
      .map((cells) => `<Row>${cells.map((cell) => `<Cell><Data ss:Type="String">${String(cell).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</Data></Cell>`).join("")}</Row>`)
      .join("")}</Table></Worksheet></Workbook>`;
    const blob = new Blob([xml], { type: "application/vnd.ms-excel" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Journal_Caisse.xls";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const totalBon = items.reduce((sum, item) => sum + (Number(item.qte) || 0) * (Number(item.price) || 0), 0);
  const roleLabel = !flags
    ? ""
    : flags.isAdmin
      ? "ADMIN"
      : flags.isGerant
        ? "GÉRANT"
        : flags.canSeeAllJournal
          ? "JOURNAL"
          : flags.isMaster
            ? "MASTER"
            : "USER";
  const openingTotal = openings.reduce((sum, row) => sum + (Number(row.amount) > 0 ? Number(row.amount) : 0), 0);
  const ecart = closeState ? (physical === "" || Number.isNaN(Number(physical)) ? 0 : Number(physical) - closeState.systemSolde) : 0;
  const dateLocked = !!flags && !flags.isAdmin && !flags.isUnlimited && !editId;

  function resolveBonCheck(item: ItemDraft) {
    if (item.bonStatus === "idle" || item.bonStatus === "checking") {
      return { status: item.bonStatus, message: item.bonMessage };
    }
    if (
      item.bonCandidateDates.length ||
      item.bonCandidateAmounts.length ||
      item.bonDetectedDate != null ||
      item.bonDetectedAmount != null ||
      item.bonRawText
    ) {
      const checked = evaluateBonMatch({
        opDate,
        opAmount: totalBon,
        detectedDate: item.bonDetectedDate,
        detectedAmount: item.bonDetectedAmount,
        candidateDates: item.bonCandidateDates,
        candidateAmounts: item.bonCandidateAmounts,
        rawText: item.bonRawText,
      });
      return { status: checked.status, message: checked.message };
    }
    return { status: item.bonStatus, message: item.bonMessage };
  }

  function raceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(label)), ms);
      promise.then(
        (value) => {
          window.clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          window.clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  async function attachBon(index: number, file: File | undefined) {
    if (!file) return;
    const gen = (bonAttachGen.current[index] || 0) + 1;
    bonAttachGen.current[index] = gen;
    const isCurrent = () => bonAttachGen.current[index] === gen;

    updateItem(index, {
      photoName: file.name,
      keepPhoto: false,
      bonStatus: "checking",
      bonMessage: "Préparation du bon…",
      bonDetectedDate: null,
      bonDetectedAmount: null,
      bonCandidateDates: [],
      bonCandidateAmounts: [],
      bonRawText: "",
      photoDataUrl: "",
    });
    try {
      // 1) Attach quickly — save must work immediately, without waiting for OCR/IA.
      const { prepareBonDataUrl } = await import("@/lib/caisse/bon-ocr");
      const dataUrl = await prepareBonDataUrl(file);
      if (!isCurrent()) return;
      updateItem(index, {
        photoDataUrl: dataUrl,
        photoName: file.name,
        keepPhoto: false,
        bonStatus: "unknown",
        bonMessage: "Bon joint — vous pouvez enregistrer. Contrôle date/montant en arrière-plan…",
      });
      notify("Bon", "Bon joint. Vous pouvez enregistrer pendant le contrôle.");

      // 2) Background check (OCR then optional IA) with hard timeouts — never blocks the UI.
      const fileName = file.name;
      void (async () => {
        try {
          let extract = {
            dates: [] as string[],
            amounts: [] as number[],
            preferredDate: null as string | null,
            preferredAmount: null as number | null,
            rawText: "",
          };
          let rawText = "";
          try {
            const { readBonFromDataUrl } = await import("@/lib/caisse/bon-ocr");
            const ocr = await raceTimeout(readBonFromDataUrl(dataUrl), 14_000, "Lecture OCR trop longue");
            if (!isCurrent()) return;
            extract = ocr.extract;
            rawText = ocr.rawText;
          } catch {
            // OCR slow/failed — try IA briefly if admin, else keep unknown.
          }

          if (bonExtractNeedsAi(extract)) {
            try {
              const ai = await raceTimeout(
                readCaisseBonWithAi({ photoDataUrl: dataUrl }),
                12_000,
                "Lecture IA trop longue",
              );
              if (!isCurrent()) return;
              if (ai.ok) {
                extract = {
                  dates: [...new Set([...(ai.data.date ? [ai.data.date] : []), ...extract.dates])],
                  amounts: [
                    ...new Set([
                      ...(ai.data.amounts || []),
                      ...extract.amounts,
                      ...(ai.data.amount != null ? [ai.data.amount] : []),
                    ]),
                  ],
                  preferredDate: ai.data.date || extract.preferredDate,
                  preferredAmount: ai.data.amount ?? extract.preferredAmount,
                  rawText: extract.rawText || rawText,
                };
                rawText = extract.rawText || rawText;
              }
            } catch {
              // IA optional — bon already attached.
            }
          }

          if (!isCurrent()) return;
          const checked = evaluateBonMatch({
            opDate,
            opAmount: items.reduce((sum, item) => sum + (Number(item.qte) || 0) * (Number(item.price) || 0), 0),
            detectedDate: extract.preferredDate,
            detectedAmount: extract.preferredAmount,
            candidateDates: extract.dates,
            candidateAmounts: extract.amounts,
            rawText,
          });
          updateItem(index, {
            photoDataUrl: dataUrl,
            photoName: fileName,
            keepPhoto: false,
            bonStatus: checked.status,
            bonMessage: checked.message,
            bonDetectedDate: checked.detectedDate,
            bonDetectedAmount: checked.detectedAmount,
            bonCandidateDates: extract.dates,
            bonCandidateAmounts: extract.amounts,
            bonRawText: rawText || "",
          });
          if (checked.status === "bad" || checked.status === "warn" || checked.status === "ok" || checked.status === "unknown") {
            notify("Contrôle bon", checked.message);
          }
        } catch {
          if (!isCurrent()) return;
          updateItem(index, {
            photoDataUrl: dataUrl,
            photoName: fileName,
            keepPhoto: false,
            bonStatus: "unknown",
            bonMessage: "Contrôle indisponible — bon conservé, vous pouvez enregistrer.",
          });
        }
      })();
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : "Préparation du bon impossible";
      updateItem(index, {
        photoDataUrl: "",
        photoName: "",
        keepPhoto: false,
        bonStatus: "warn",
        bonMessage: message,
        bonDetectedDate: null,
        bonDetectedAmount: null,
        bonCandidateDates: [],
        bonCandidateAmounts: [],
        bonRawText: "",
      });
      notify("Bon", message);
    }
  }

  if (!data) {
    return (
      <div className="caisse-app">
        <div className="panel">{error || "Chargement de la caisse impossible."}</div>
      </div>
    );
  }

  return (
    <div className="caisse-app">
      <div className="caisse-bar">
        <div className="brand">GESTION CAISSE 2026</div>
        <div className="user-info">
          <span>{flags?.userName}</span>
          <span className="role-badge">{roleLabel}</span>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card solde">
          <div className="kpi-label">Caisse principale</div>
          <div className="kpi-value">{formatDa(data.solde)}</div>
          <small>Cash en caisse (Caisse_Centrale)</small>
        </div>
        <div className="kpi-card dep">
          <div className="kpi-label">Dépenses (achats)</div>
          <div className="kpi-value">{formatDa(data.totalDepenses)}</div>
          <small>Total ACHAT visible</small>
        </div>
        <div className="kpi-card av">
          <div className="kpi-label">Avances / Alimentations</div>
          <div className="kpi-value">{formatDa(data.totalAvances + data.totalAlim)}</div>
          <small>Sorties acheteurs + entrées caisse</small>
        </div>
      </div>

      {summary ? (
        <section className="panel">
          <div className="panel-head">
            <h6>Solde de la période</h6>
            <span className="pill">{summary.label}</span>
          </div>
          <div className="summary-grid">
            {[
              [`Ouverture · ${formatDateFr(data.openingDate)}`, summary.ouverture],
              ["Achats période", summary.achats],
              ["Avances période", summary.avances],
              ["Mouvement", summary.mouvement],
              ["Solde fin période", summary.soldeFin],
            ].map(([label, value]) => (
              <div className="summary-item" key={String(label)}>
                <span className="ps-label">{label}</span>
                <span className={`ps-value ${moneyClass(Number(value))}`}>{formatDa(Number(value))} DA</span>
              </div>
            ))}
          </div>
          <small className="hint">Mouvement = Avances − Achats sur la période · Solde fin = Ouverture {formatDateFr(data.openingDate)} + cumul jusqu’à la fin de la période</small>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h6>{flags?.canSeeAllJournal || flags?.isAdmin ? "Soldes par acheteur" : "Mon solde"}</h6>
          <small className="hint">Solde fin de période = Ouverture + cumul · Achats/Avances = période filtrée</small>
        </div>
        <div className="buyer-grid">
          {data.buyerBalances.filter((row) => !isCaissePrincipaleName(row.name)).map((row) => (
            <article className="buyer-card" key={row.name}>
              <div className="buyer-name">{row.name}</div>
              <div className={`buyer-solde ${moneyClass(row.solde)}`}>{formatDa(row.solde)} DA</div>
              <div className="buyer-meta">
                <span>Solde fin période</span>
                {row.ouverture ? <span>Ouverture : {formatDa(row.ouverture)} DA</span> : null}
                <span>Achats période : {formatDa(row.achats)} DA</span>
                <span>Avances période : {formatDa(row.avances)} DA</span>
                <span>Mouvement : {formatDa(row.mouvement)} DA</span>
              </div>
              <button
                type="button"
                className="btn-buyer"
                onClick={() => {
                  void reload({ buyer: row.name, month: data.month });
                }}
              >
                Voir ses achats
              </button>
            </article>
          ))}
          {!data.buyerBalances.length ? <p className="hint">Aucun acheteur sur cette période.</p> : null}
        </div>
      </section>

      {flags?.isAdmin || flags?.canSeeAllJournal ? (
        <section className="panel">
          <div className="panel-head">
            <h6>Solde par mois</h6>
            <small className="hint">Cumul chronologique depuis l’ouverture {formatDateFr(data.openingDate)}</small>
          </div>
          <table className="month-table">
            <thead>
              <tr><th>Mois</th><th>Achats</th><th>Avances</th><th>Mouvement</th><th>Solde fin</th></tr>
            </thead>
            <tbody>
              {data.monthlySoldes.map((row) => (
                <tr key={row.month} className={row.month === data.month ? "selected" : ""}>
                  <td>{row.month}</td>
                  <td>{formatDa(row.achats)}</td>
                  <td>{formatDa(row.avances)}</td>
                  <td className={moneyClass(row.mouvement)}>{formatDa(row.mouvement)}</td>
                  <td className={moneyClass(row.soldeFin)}>{formatDa(row.soldeFin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {data.closeStatus ? (
        <div className={`banner ${data.closeStatus.closed ? "closed" : "open"}`}>
          <div>
            <strong>{data.closeStatus.closed ? `Caisse clôturée — ${data.closeStatus.date}` : `Caisse ouverte — ${data.closeStatus.date}`}</strong>
            <div className="hint">
              {data.closeStatus.closed
                ? `Système ${formatDa(data.closeStatus.systemSolde)} DA · Physique ${formatDa(data.closeStatus.physicalSolde || 0)} DA · Écart ${formatDa(data.closeStatus.ecart || 0)} DA`
                : `Solde système actuel : ${formatDa(data.closeStatus.systemSolde)} DA — à comparer avec le cash compté en fin de journée.`}
            </div>
          </div>
          <button type="button" className="btn-light" onClick={() => void openClose(data.closeStatus?.date)}>{data.closeStatus.closed ? "Gérer / Rouvrir" : "Clôturer"}</button>
        </div>
      ) : null}

      <div className="panel action-bar">
        <div className="toolbar">
          <button type="button" className="btn-action btn-green" onClick={openOperation}>OPÉRATION</button>
          {!data.purchaseRuleReady || purchaseRuleStarted(data.purchaseRuleActiveFrom) ? (
            <button type="button" className="btn-action btn-teal" onClick={() => setRequestsOpen(true)}>DEMANDES</button>
          ) : null}
          {flags?.canSeeCaisse || flags?.isAdmin ? <button type="button" className="btn-action btn-purple" onClick={() => void openFinance()}>CAISSE</button> : null}
          {flags?.canSeeCaisse || flags?.isAdmin ? <button type="button" className="btn-action btn-teal" onClick={() => void openClose()}>CLÔTURE</button> : null}
          {flags?.isAdmin ? <button type="button" className="btn-action btn-navy" onClick={() => void openAdmin()}>ADMIN</button> : null}
          {flags?.isAdmin || flags?.canRestore ? (
            <button type="button" className="btn-action btn-brown" onClick={() => void openTrash()} disabled={busy}>
              CORBEILLE
            </button>
          ) : null}
          {flags?.isAdmin ? <button type="button" className="btn-action btn-purple" onClick={() => setBulkBonsOpen(true)}>BONS PDF</button> : null}
          {flags?.canManageOpenings && !flags?.isAdmin ? <button type="button" className="btn-action btn-navy" onClick={() => void openOpenings()}>OUVERTURE</button> : null}
          {flags?.canManageLists && !flags?.isAdmin ? <button type="button" className="btn-action btn-navy" onClick={() => void openLists()}>LISTES</button> : null}
          {flags?.isAdmin ? <button type="button" className="btn-action btn-brown" onClick={() => void openAudit()}>AUDIT</button> : null}
        </div>
        <div className="toolbar">
          <button type="button" className="btn-action btn-green" onClick={exportXls}>EXPORT</button>
          <button type="button" className="btn-light" onClick={exportPdf}>PDF</button>
        </div>
      </div>

      <div className="panel filter-bar">
        <div className="field">
          <label>Mois</label>
          <select value={data.month} onChange={(event) => void reload({ month: event.target.value })}>
            <option value="TOUS">Tous les mois</option>
            {data.months.map((month) => <option key={month} value={month}>{month}</option>)}
          </select>
        </div>
        {!showPrincipale && (flags?.canSeeAllJournal || flags?.isAdmin) ? (
          <div className="field">
            <label>Acheteur</label>
            <select value={data.buyer} onChange={(event) => void reload({ buyer: event.target.value })}>
              <option value="TOUS">Tous les acheteurs</option>
              {data.buyers.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
        ) : null}
        {!showPrincipale && (flags?.canSeeCaisse || flags?.isAdmin) ? (
          <div className="field">
            <label>Type</label>
            <select value={data.type} onChange={(event) => void reload({ type: event.target.value })}>
              <option value="TOUS">Tous types</option>
              <option value="ACHAT">ACHAT</option>
              <option value="AVANCE">AVANCE</option>
              <option value="ALIMENTATION">ALIMENTATION</option>
            </select>
          </div>
        ) : null}
        <div className="field">
          <label>Dates</label>
          <div className="toolbar">
            <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            <button type="button" className="btn-light" onClick={() => { if (!dateFrom || !dateTo) return notify("Période", "Choisissez une date de début et de fin"); setDatedSummary(true); }}>Filtrer</button>
            <button type="button" className="btn-light" onClick={() => { setDateFrom(""); setDateTo(""); setSearch(""); setValidationFilter("TOUS"); setDatedSummary(false); }}>Réinitialiser</button>
          </div>
        </div>
        {!showPrincipale && flags?.validationReady ? (
          <div className="field">
            <label>Validation</label>
            <select value={validationFilter} onChange={(event) => setValidationFilter(event.target.value)}>
              <option value="TOUS">Toutes</option>
              <option value="PENDING_GERANT">Attente gérant</option>
              <option value="PENDING_ADMIN">Attente super-admin</option>
              <option value="VALIDATED">Validées</option>
            </select>
          </div>
        ) : null}
        <div className="field">
          <label>Recherche</label>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher..." />
        </div>
        <div className="count">{showPrincipale ? `${visiblePrincipale.length} ligne(s)` : `${new Set(visibleRows.map((row) => row.op)).size} opération(s) · ${visibleRows.length} ligne(s)`}</div>
      </div>

      {canSeePrincipale ? (
        <div className="panel journal-switch">
          <button type="button" className={journalView === "buyers" ? "btn-action btn-green" : "btn-light"} onClick={() => setJournalView("buyers")}>Journal acheteurs</button>
          <button type="button" className={journalView === "principale" ? "btn-action btn-green" : "btn-light"} onClick={() => setJournalView("principale")}>Caisse Principale</button>
        </div>
      ) : null}

      {showPrincipale ? (
        <div className="panel">
          <div className="panel-head">
            <h6>CAISSE PRINCIPALE</h6>
            <span className="pill">{data.month === "TOUS" ? "Tous les mois" : data.month}</span>
          </div>
          <div className="summary-grid">
            <div className="summary-item"><span className="ps-label">Ouverture</span><span className={`ps-value ${moneyClass(principaleMonth.opening)}`}>{formatDa(principaleMonth.opening)} DA</span></div>
            <div className="summary-item"><span className="ps-label">Crédit</span><span className="ps-value pos">{formatDa(principaleMonth.credit)} DA</span></div>
            <div className="summary-item"><span className="ps-label">Débit</span><span className="ps-value neg">{formatDa(principaleMonth.debit)} DA</span></div>
            <div className="summary-item"><span className="ps-label">Solde</span><span className={`ps-value ${moneyClass(principaleMonth.closing)}`}>{formatDa(principaleMonth.closing)} DA</span></div>
          </div>
          <p className="hint">Crédit : alimentation de la caisse principale. Débit : avance versée à un acheteur. Les transferts entre acheteurs n&apos;apparaissent pas. Le solde part de 0 et suit uniquement les mouvements enregistrés.</p>
        </div>
      ) : null}

      {flags && !flags.validationReady ? (
        <p className="hint">Double validation inactive : exécutez le SQL « caisse_double_validation » sur Supabase.</p>
      ) : null}
      {data && !data.purchaseRuleReady ? (
        <p className="hint">Demandes d&apos;achat inactives : exécutez le SQL « caisse_purchase_requests » sur Supabase.</p>
      ) : null}
      {data?.purchaseRuleReady && data.purchaseRuleActiveFrom ? (
        <p className="hint">
          {purchaseRuleStarted(data.purchaseRuleActiveFrom)
            ? `Achats à partir de ${formatDa(data.purchaseThreshold)} DA : demande d'achat acceptée obligatoire.`
            : `Demandes d'achat : démarrage le ${purchaseRuleStartLabel(data.purchaseRuleActiveFrom)} pour les achats à partir de ${formatDa(data.purchaseThreshold)} DA.`}
        </p>
      ) : null}

      <div className="panel ops-wrap">
        {showPrincipale ? (
          <table className="ops principale">
            <thead>
              <tr>
                {["N°", "DATE", "DESIGNATION", "CREDIT", "DEBIT", "SOLDE"].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {error ? <tr><td colSpan={6}>{error}</td></tr> : null}
              {!visiblePrincipale.length && !error ? <tr><td colSpan={6}>Aucune opération</td></tr> : null}
              {visiblePrincipale.map((row: PrincipaleLine) => (
                <tr key={row.operationId} className={row.credit != null ? "row-in" : "row-out"}>
                  <td>{row.n}</td>
                  <td>{formatDateFr(row.date)}</td>
                  <td className="libelle">{row.designation}</td>
                  <td>{moneyCell(row.credit)}</td>
                  <td>{moneyCell(row.debit)}</td>
                  <td className={moneyClass(row.solde)}>{formatDa(row.solde)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="ops">
          <thead>
            <tr>
              {[
                "N°",
                "DATE",
                "TYPE",
                "AFFECTATION",
                "IMMATRICULATION",
                "DÉSIGNATION",
                "ITEM",
                "QTÉ",
                "UNITÉ",
                "PRIX UNITAIRE",
                "MONTANT",
                "PRIX BON",
                "ACHETEUR",
                "BON",
                "VALIDATION",
                "ACTION",
              ].map((title) => (
                <th key={title}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {error ? <tr><td colSpan={16}>{error}</td></tr> : null}
            {!visibleRows.length && !error ? <tr><td colSpan={16}>Aucune opération</td></tr> : null}
            {visibleRows.map((row) => {
              const amount = row.type === "ACHAT" ? row.lineTotal : row.recettes;
              const validationState = caisseValidationState({
                validationReady: flags?.validationReady,
                gerantValidatedAt: row.gerantValidatedAt,
                adminValidatedAt: row.adminValidatedAt,
                gerantValidatedBy: row.gerantValidatedBy,
                adminValidatedBy: row.adminValidatedBy,
              });
              const locked = caisseOperationLocked({
                validationReady: flags?.validationReady,
                gerantValidatedAt: row.gerantValidatedAt,
                gerantValidatedBy: row.gerantValidatedBy,
                isSuperAdmin: flags?.isSuperAdmin,
              });
              return (
                <tr key={`${row.operationId}-${row.lineNo}`} className={row.type === "ACHAT" ? "row-out" : "row-in"}>
                  <td>{row.op}</td>
                  <td>{formatDateFr(row.date)}</td>
                  <td><span className={`ops-type ${row.type === "AVANCE" ? "avance" : row.type === "ALIMENTATION" ? "alim" : ""}`}>{row.type}</span></td>
                  <td>{row.affectation}</td>
                  <td>{row.isFirst ? row.matricule || "—" : ""}</td>
                  <td className="libelle">{row.desc}</td>
                  <td>{row.itemVal || "—"}</td>
                  <td>{row.qty}</td>
                  <td>{row.unit}</td>
                  <td>{row.price == null ? "" : formatDa(row.price)}</td>
                  <td>{amount == null ? "" : formatDa(amount)}</td>
                  <td>{row.prixBon == null ? "" : formatDa(row.prixBon)}</td>
                  <td>{row.buyer}</td>
                  <td className={row.hasPhoto && row.bonMatchStatus ? `bon-journal-cell ${row.bonMatchStatus}` : row.hasPhoto ? "bon-journal-cell ok" : undefined}>
                    {row.hasPhoto ? (
                      <div className="bon-journal-actions">
                        <button
                          type="button"
                          className={`btn-light bon-journal-btn ${row.bonMatchStatus || "ok"}`}
                          title={
                            row.bonMatchStatus === "bad"
                              ? "Écart date et montant du bon"
                              : row.bonMatchStatus === "warn"
                                ? "Écart date ou montant du bon"
                                : row.bonMatchStatus === "unknown"
                                  ? "Bon à vérifier"
                                  : "Bon conforme — Voir"
                          }
                          onClick={() => void showPhoto(row.operationId)}
                        >
                          Voir
                        </button>
                        {flags?.canValidateBons && row.isFirst && row.bonMatchStatus && row.bonMatchStatus !== "ok" ? (
                          <button
                            type="button"
                            className="btn-light bon-confirm-btn"
                            title="Valider manuellement le bon (admin / gérant)"
                            onClick={() => void confirmBonMatch(row.operationId)}
                          >
                            Conforme
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      row.bon || "—"
                    )}
                  </td>
                  <td>
                    {row.isFirst ? (
                      <span className={`ops-validation ${validationState}`}>
                        {caisseValidationLabel(validationState, {
                          gerant: row.gerantValidatedName,
                          admin: row.adminValidatedName,
                        })}
                      </span>
                    ) : (
                      ""
                    )}
                  </td>
                  <td className="ops-actions">
                    {row.isFirst ? (
                      <div className="ops-action-btns">
                        {flags?.isGerant && validationState === "pending_gerant" ? (
                          <button type="button" className="btn-light ops-validate-btn" onClick={() => void validateGerant(row)} disabled={busy}>
                            Valider gérant
                          </button>
                        ) : null}
                        {flags?.isSuperAdmin && validationState === "pending_admin" ? (
                          <button type="button" className="btn-light ops-validate-btn" onClick={() => void validateAdmin(row)} disabled={busy}>
                            Valider admin
                          </button>
                        ) : null}
                        {flags?.isSuperAdmin && (validationState === "pending_admin" || validationState === "validated") ? (
                          <button type="button" className="btn-light ops-reopen-btn" onClick={() => void reopenValidation(row)} disabled={busy}>
                            Rouvrir
                          </button>
                        ) : null}
                        {flags?.canManage && !locked ? (
                          <>
                            <button type="button" className="btn-light ops-edit-btn" onClick={() => openEdit(row)}>
                              Modifier
                            </button>
                            <button type="button" className="btn-light ops-del-btn" onClick={() => void removeOperation(row)}>
                              Supprimer
                            </button>
                          </>
                        ) : null}
                        {!flags?.canManage &&
                        !(flags?.isGerant && validationState === "pending_gerant") &&
                        !(flags?.isSuperAdmin && (validationState === "pending_admin" || validationState === "validated"))
                          ? "—"
                          : null}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
      </div>

      {requestsOpen ? (
        <CaissePurchaseRequests
          onClose={() => {
            setRequestsOpen(false);
            void loadPurchaseRequests();
          }}
          onNotify={(title, text) => notify(title, text, 6000)}
        />
      ) : null}

      {opOpen ? (
        <div className="overlay">
          <div className="modal">
            <div className="modal-head green">
              <strong>{editOp ? `Modifier opération N° ${editOp}` : "Nouvelle opération caisse"}</strong>
              <button type="button" className="close-x" onClick={() => setOpOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="grid-3">
                <div className="field">
                  <label>Date</label>
                  <input type="date" value={opDate} min={dateLocked ? data.today && shift(data.today, -1) : undefined} max={dateLocked ? data.today : undefined} onChange={(event) => setOpDate(event.target.value)} />
                </div>
                <div className="field">
                  <label>Affectation</label>
                  <select value={affectation} onChange={(event) => void pickOrAddList("AFFECTATION", event.target.value, setAffectation)}>
                    <option value="">-- Sélectionner --</option>
                    {data.affectations.map((name) => <option key={name}>{name}</option>)}
                    {flags?.canManageLists ? <option value="__ADD__">+ Ajouter une affectation…</option> : null}
                  </select>
                </div>
                {flags?.isMaster || flags?.isAdmin ? (
                  <div className="field">
                    <label>Au nom de (Acheteur)</label>
                    <select value={buyer} onChange={(event) => setBuyer(event.target.value)}>
                      {data.userList.map((name) => <option key={name}>{name}</option>)}
                    </select>
                  </div>
                ) : null}
                {affectation === "PARC ROULANT" ? (
                  <div className="field">
                    <label>Matricule</label>
                    <select value={matricule} onChange={(event) => void pickOrAddList("MATRICULE", event.target.value, setMatricule)}>
                      <option value="">-- Sélectionner --</option>
                      {data.matricules.map((name) => <option key={name}>{name}</option>)}
                      {flags?.canManageLists ? <option value="__ADD__">+ Ajouter un matricule…</option> : null}
                    </select>
                  </div>
                ) : null}
              </div>
              <p className="hint">Détails des achats — 1 bon (PDF ou image) suffit. Vert = OK · Orange = date ou montant différent · Rouge = les deux différents (sans blocage).</p>
              {(() => {
                const total = items.reduce((sum, item) => sum + (Number(item.qte) || 0) * (Number(item.price) || 0), 0);
                const needed = purchaseRequestRequired({
                  ready: !!data.purchaseRuleReady,
                  kind: "ACHAT",
                  createdAt: editId ? editCreatedAt : new Date().toISOString(),
                  activeFrom: data.purchaseRuleActiveFrom,
                  total,
                  threshold: data.purchaseThreshold,
                });
                if (!needed) return null;
                const buyerName = flags?.isMaster || flags?.isAdmin ? buyer : flags?.userName || "";
                const choices = purchaseRequests.filter(
                  (row) =>
                    row.buyer === buyerName &&
                    purchaseRequestUsable({
                      status: row.status,
                      notifyEmailOk: row.notifyEmailOk,
                      notifyTelegramOk: row.notifyTelegramOk,
                      buyer: row.buyer,
                      estimatedTotal: row.estimatedTotal,
                      purchaseTotal: total,
                      usedOperationId: row.usedOperationId,
                      operationId: editId || null,
                    }),
                );
                return (
                  <div className="purchase-request-box">
                    <label>Demande d&apos;achat acceptée</label>
                    <select value={purchaseRequestId} onChange={(event) => setPurchaseRequestId(event.target.value)}>
                      <option value="">-- Choisir une demande --</option>
                      {choices.map((row) => (
                        <option key={row.id} value={row.id}>
                          N° {row.requestNumber} · {formatDa(row.estimatedTotal)} DA · {row.affectation}
                        </option>
                      ))}
                    </select>
                    <p className="hint">
                      Total {formatDa(total)} DA. Créez la demande dans DEMANDES, puis attendez l&apos;accord du super-admin.
                    </p>
                  </div>
                );
              })()}
              <table>
                <thead><tr><th>Désignation</th><th>Item</th><th>Unité</th><th>Qté</th><th>Prix</th><th>Bon</th><th></th></tr></thead>
                <tbody>
                  {items.map((item, index) => {
                    const bon = resolveBonCheck(item);
                    return (
                    <tr key={index}>
                      <td><input value={item.desc} onChange={(event) => updateItem(index, { desc: event.target.value })} /></td>
                      <td>
                        <input
                          value={item.itemVal}
                          placeholder={affectation.toUpperCase().startsWith("CONTRAT") ? "Item (obligatoire)" : "Item"}
                          onChange={(event) => updateItem(index, { itemVal: event.target.value })}
                        />
                      </td>
                      <td>
                        <select
                          value={item.unit}
                          onChange={(event) => {
                            void pickOrAddList("UNIT", event.target.value, (label) => updateItem(index, { unit: label }));
                          }}
                        >
                          {data.units.map((unit) => <option key={unit}>{unit}</option>)}
                          {flags?.canManageLists ? <option value="__ADD__">+ Ajouter…</option> : null}
                        </select>
                      </td>
                      <td><input type="number" min="0" step="any" value={item.qte} onChange={(event) => updateItem(index, { qte: event.target.value })} /></td>
                      <td><input type="number" min="0" step="any" value={item.price} onChange={(event) => updateItem(index, { price: event.target.value })} /></td>
                      <td>
                        <div className={`bon-cell ${bon.status !== "idle" ? bon.status : ""}`}>
                          <input
                            type="file"
                            accept="image/*,application/pdf,.pdf"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.target.value = "";
                              void attachBon(index, file);
                            }}
                          />
                          <small>{item.photoName}</small>
                          {bon.message ? <span className="bon-check-msg">{bon.message}</span> : null}
                        </div>
                      </td>
                      <td><button type="button" className="btn-light" onClick={() => setItems((current) => current.length > 1 ? current.filter((_, i) => i !== index) : [emptyItem(data.units[0] || "U")])}>X</button></td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              <button type="button" className="btn-light" onClick={() => setItems((current) => [...current, emptyItem(data.units[0] || "U")])}>+ Ajouter une ligne</button>
              <p style={{ textAlign: "right", fontWeight: 800 }}>Total Bon : <span className="neg">{totalBon.toFixed(2)}</span> DA</p>
              <div className="panel">
                <div className="hint">Aperçu immédiat</div>
                <table>
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Date</th>
                      <th>Aff.</th>
                      <th>Immatriculation</th>
                      <th>Désignation</th>
                      <th>Item</th>
                      <th>Qté</th>
                      <th>Prix</th>
                      <th>Total</th>
                      <th>Acheteur</th>
                      <th>Bon</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.filter((item) => item.desc || item.itemVal || item.qte || item.price || item.photoName).map((item, index) => {
                      const bon = resolveBonCheck(item);
                      return (
                      <tr key={index}>
                        <td>{editOp ?? "—"}</td>
                        <td>{formatDateFr(opDate)}</td>
                        <td>{affectation || "—"}</td>
                        <td>{index === 0 ? (matricule || "—") : ""}</td>
                        <td className="libelle">{item.desc || "—"}</td>
                        <td>{item.itemVal || "—"}</td>
                        <td>{item.qte || "—"}</td>
                        <td>{item.price ? formatDa(Number(item.price)) : "—"}</td>
                        <td>{index === 0 ? formatDa(totalBon) : "—"}</td>
                        <td>{buyer || flags?.userName}</td>
                        <td className={bon.status !== "idle" ? `preview-bon ${bon.status}` : undefined}>
                          {item.photoName || "—"}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-light" onClick={() => setOpOpen(false)}>Annuler</button>
              <button type="button" className="btn-action btn-green" onClick={() => void saveOperation()} disabled={busy}>{editId ? "Mettre à jour" : "ENREGISTRER"}</button>
            </div>
          </div>
        </div>
      ) : null}

      {financeOpen ? (
        <div className="overlay">
          <div className="modal">
            <div className="modal-head navy">
              <strong>{financeEdit ? "Modifier caisse" : "Gestion caisse"}</strong>
              <button type="button" className="close-x" onClick={() => setFinanceOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="field"><label>Type de mouvement</label>
                <select
                  value={finType === "IN" ? "IN" : "DONNER"}
                  onChange={(event) => {
                    if (event.target.value === "IN") {
                      setFinType("IN");
                      return;
                    }
                    // Donner à un acheteur — par défaut depuis la caisse centrale
                    setFinType(finType === "TRANSFER" ? "TRANSFER" : "OUT");
                  }}
                >
                  <option value="IN">Alimenter la caisse centrale (banque / espèces)</option>
                  <option value="DONNER">Donner à un acheteur</option>
                </select>
              </div>

              {finType === "IN" ? (
                <p className="hint" style={{ marginTop: 0 }}>
                  Dépôt en caisse centrale depuis la banque ou le cash.
                </p>
              ) : (
                <p className="hint" style={{ marginTop: 0 }}>
                  Choisissez <strong>qui donne</strong> (caisse centrale ou un acheteur) puis <strong>qui reçoit</strong>.
                </p>
              )}

              <div className="field"><label>Date</label><input type="date" value={finDate} onChange={(event) => setFinDate(event.target.value)} /></div>
              <div className="field"><label>Montant (DA)</label><input type="number" min="0" step="0.01" value={finAmount} onChange={(event) => setFinAmount(event.target.value)} /></div>
              {finType === "IN" ? (
                <>
                  <div className="field"><label>Moyen</label>
                    <select value={finMethod} onChange={(event) => setFinMethod(event.target.value)}>
                      <option>Espèces</option>
                      <option>Chèque / Virement</option>
                    </select>
                  </div>
                  <div className="field"><label>Référence</label><input value={finRef} onChange={(event) => setFinRef(event.target.value)} /></div>
                </>
              ) : null}
              {finType === "OUT" || finType === "TRANSFER" ? (
                <>
                  <div className="field">
                    <label>Qui donne l’argent (nom)</label>
                    <select
                      value={finType === "OUT" ? "__CAISSE__" : finSourceBuyer}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "__CAISSE__") {
                          setFinType("OUT");
                          setFinSourceBuyer("");
                          return;
                        }
                        setFinType("TRANSFER");
                        setFinSourceBuyer(value);
                        if (finBuyer === value) setFinBuyer("");
                      }}
                    >
                      <option value="">-- Choisir qui donne --</option>
                      <option value="__CAISSE__">Caisse centrale</option>
                      {data.userList
                        .filter((name) => !isCaissePrincipaleName(name))
                        .map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Qui reçoit (acheteur bénéficiaire)</label>
                    <select value={finBuyer} onChange={(event) => setFinBuyer(event.target.value)}>
                      <option value="">-- Choisir qui reçoit --</option>
                      {data.userList
                        .filter((name) => !isCaissePrincipaleName(name) && (finType !== "TRANSFER" || name !== finSourceBuyer))
                        .map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                    </select>
                  </div>
                  {finType === "OUT" && finBuyer ? (
                    <p className="finance-transfer-preview">
                      {`AVANCE CAISSE → ${finBuyer} (depuis la caisse centrale)`}
                    </p>
                  ) : null}
                  {finType === "TRANSFER" && finSourceBuyer && finBuyer ? (
                    <p className="finance-transfer-preview">
                      {`ALIMENTATION DE CAISSE DE ${finBuyer} PAR ${finSourceBuyer}`}
                    </p>
                  ) : null}
                  {finType === "TRANSFER" && (!finSourceBuyer || !finBuyer) ? (
                    <p className="hint">Sélectionnez le nom de l’acheteur qui donne, puis celui qui reçoit.</p>
                  ) : null}
                </>
              ) : null}
              <div className="field finance-bon-field">
                <label>Photo / PDF du bon</label>
                <p className="hint" style={{ margin: 0 }}>
                  Même principe que les achats : après enregistrement, la pièce apparaît dans la colonne BON
                  (bouton Voir) et se télécharge sous <strong>Bon_N…_MOIS_ANNÉE</strong> avec le N° de l’opération.
                </p>
                <div className={`finance-bon-box${finPhotoName || finKeepPhoto ? " has-file" : ""}`}>
                  <label className={`btn-action btn-navy finance-bon-pick${busy ? " disabled" : ""}`}>
                    {finPhotoName || finKeepPhoto ? "Remplacer la photo…" : "Choisir une photo / PDF…"}
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      disabled={busy}
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        void attachFinanceBon(file);
                      }}
                    />
                  </label>
                  <div className="finance-bon-meta">
                    {finPhotoName ? (
                      <span className="finance-bon-name">{finPhotoName}</span>
                    ) : finKeepPhoto ? (
                      <span className="finance-bon-name">Photo déjà enregistrée (conservée)</span>
                    ) : (
                      <span className="hint">Aucune photo — cliquez pour ajouter le justificatif</span>
                    )}
                    {finPhotoName || finKeepPhoto ? (
                      <button
                        type="button"
                        className="btn-light"
                        disabled={busy}
                        onClick={() => {
                          setFinPhotoName("");
                          setFinPhotoDataUrl("");
                          setFinKeepPhoto(false);
                        }}
                      >
                        Retirer
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-light" onClick={() => setFinanceOpen(false)}>Annuler</button>
              <button type="button" className="btn-action btn-navy" onClick={() => void saveFinance()} disabled={busy}>Confirmer</button>
            </div>
          </div>
        </div>
      ) : null}

      {closeOpen && closeState ? (
        <div className="overlay">
          <div className="modal narrow">
            <div className="modal-head teal">
              <strong>Clôture journalière de caisse</strong>
              <button type="button" className="close-x" onClick={() => setCloseOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <p className="hint">Comparez le solde système avec le cash compté. Une fois clôturée, aucune opération caisse (alimentation / avance) ne peut être saisie pour cette date — l’admin peut rouvrir à tout moment.</p>
              <div className="field"><label>Date</label><input type="date" value={closeState.date} onChange={(event) => void openClose(event.target.value)} /></div>
              <p>Solde système <strong>{formatDa(closeState.systemSolde)} DA</strong></p>
              <div className="field"><label>Solde physique</label><input type="number" min="0" step="0.01" value={physical} disabled={closeState.closed} onChange={(event) => setPhysical(event.target.value)} placeholder="Cash compté" /></div>
              <p>Écart <strong className={ecart === 0 ? "pos" : "neg"}>{formatDa(ecart)} DA</strong></p>
              <div className="field"><label>Note (optionnel)</label><input value={closeNote} disabled={closeState.closed} onChange={(event) => setCloseNote(event.target.value)} placeholder="Ex. billet manquant, retard de saisie..." /></div>
              {closeState.closed ? <p className="hint">Journée clôturée par {closeState.closedBy || "—"} le {closeState.closedAt || "—"}</p> : null}
              {closeState.unlockedBy && !closeState.closed ? <p className="hint">Journée rouverte par {closeState.unlockedBy} · {closeState.unlockedAt} {closeState.unlockReason}</p> : null}
            </div>
            <div className="modal-foot">
              {closeState.canUnlock ? <button type="button" className="btn-light" onClick={() => void reopen()}>Rouvrir (admin)</button> : null}
              <button type="button" className="btn-light" onClick={() => setCloseOpen(false)}>Fermer</button>
              {closeState.canClose ? <button type="button" className="btn-action btn-green" onClick={() => void confirmClose()}>Clôturer la journée</button> : null}
            </div>
          </div>
        </div>
      ) : null}

      {bulkBonsOpen ? (
        <div className="overlay">
          <div className="modal modal-admin">
            <div className="modal-head slate">
              <strong>Import massif des bons</strong>
              <button type="button" className="close-x" onClick={() => setBulkBonsOpen(false)}>×</button>
            </div>
            <div className="modal-body admin-body">
              <CaisseBulkBonsPanel
                months={data.months}
                initialMonth={data.month}
                onNotify={notify}
                onDone={async (importedMonth) => {
                  // Afficher le mois des bons liés (sinon le journal reste sur un autre mois).
                  await reload({ month: importedMonth || data.month });
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {adminOpen ? (
        <div className="overlay">
          <div className="modal modal-admin">
            <div className="modal-head slate">
              <strong>{listsOnly ? "Listes déroulantes" : openingsOnly ? "Soldes d’ouverture" : "Contrôle des droits · Listes"}</strong>
              <button type="button" className="close-x" onClick={() => setAdminOpen(false)}>×</button>
            </div>
            <div className="modal-body admin-body">
              {openingsOnly || listsOnly ? null : (
                <section className="admin-section">
                  <p className="hint admin-intro">
                    L’administrateur voit toujours tout. Pour chaque employé, cochez ce qu’il a le droit de faire.
                    « Ouverture » / « Listes » / « Restaurer » (corbeille) sont déléguables ; déjà inclus pour
                    SUPER_ADMIN / ADMIN_FINANCE.
                  </p>
                  <div className="admin-table-wrap">
                    <table className="admin-table rights-table">
                      <thead>
                        <tr>
                          <th>Nom</th>
                          <th>Email</th>
                          <th>Statut</th>
                          <th>Dates libres</th>
                          <th>Acheter pour autrui</th>
                          <th>Voir achats des autres</th>
                          <th>Opérations caisse</th>
                          <th>Modifier / Supprimer</th>
                          <th>Ouverture</th>
                          <th>Listes</th>
                          <th>Restaurer</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminUsers.map((user, index) => (
                          <tr key={`${user.userId || user.buyerId}-${user.name}`} className={user.active ? undefined : "admin-row-inactive"}>
                            <td className="admin-name">{user.name}</td>
                            <td>
                              <input
                                className="admin-email"
                                type="email"
                                value={user.email}
                                disabled={user.isAdmin}
                                onChange={(event) => setAdminUsers((current) => current.map((row, i) => (i === index ? { ...row, email: event.target.value } : row)))}
                              />
                            </td>
                            <td>
                              <span className={`admin-status ${user.active ? "on" : "off"}`}>
                                {user.isAdmin ? "Admin" : user.active ? "Actif" : "Inactif"}
                              </span>
                            </td>
                            {user.isAdmin ? (
                              <td colSpan={8}>
                                <span className="admin-badge">Admin — voit tout (droits non modifiables)</span>
                              </td>
                            ) : (
                              (["datesLibres", "buyForOthers", "seeAll", "caisseOps", "canEdit", "manageOpenings", "manageLists", "manageRestore"] as const).map((key) => (
                                <td key={key} className="admin-check">
                                  <input
                                    type="checkbox"
                                    checked={user[key]}
                                    disabled={(key === "manageOpenings" || key === "manageLists" || key === "manageRestore") && !user.userId}
                                    onChange={(event) => setAdminUsers((current) => current.map((row, i) => (i === index ? { ...row, [key]: event.target.checked } : row)))}
                                  />
                                </td>
                              ))
                            )}
                            <td className="admin-row-actions">
                              <button type="button" className="btn-light" onClick={() => void editBuyer(user)}>Modifier</button>
                              {user.isAdmin ? (
                                <span className="hint">Droits admin</span>
                              ) : (
                                <>
                                  <button type="button" className="btn-light" onClick={() => void toggleBuyerActive(user)}>
                                    {user.active ? "Désactiver" : "Activer"}
                                  </button>
                                  <button type="button" className="btn-light btn-danger-text" onClick={() => void removeBuyer(user)}>Supprimer</button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="admin-actions">
                    <button type="button" className="btn-action btn-green" onClick={() => void saveRights()}>Enregistrer les droits</button>
                    <button type="button" className="btn-outline-blue" onClick={() => notify("Trier caisse", "Les mouvements sont déjà dans le journal du mois. Rien à copier.")}>Trier caisse → mois</button>
                  </div>
                </section>
              )}

              {flags?.canManageOpenings && !listsOnly ? (
                <section className="admin-section">
                  <h6 className="admin-section-title">Soldes d’ouverture — {formatDateFr(openingDate)}</h6>
                  <p className="hint">
                    Saisie manuelle du reste chez chaque acheteur. Le total doit égaler le solde d’ouverture de la caisse.
                    Un montant à 0 ou vide retire cet acheteur de l’ouverture après confirmation.
                  </p>
                  <label className="admin-date-field">
                    Date d’ouverture
                    <input type="date" value={openingDate} onChange={(event) => setOpeningDate(event.target.value)} />
                  </label>
                  <div className="admin-table-wrap openings-wrap">
                    <table className="admin-table openings-table">
                      <thead>
                        <tr>
                          <th>Acheteur</th>
                          <th>Solde (DA)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {openings.map((row, index) => (
                          <tr key={row.name}>
                            <td className="admin-name">{row.name}</td>
                            <td>
                              <input
                                className="opening-amount"
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.amount}
                                onChange={(event) => setOpenings((current) => current.map((item, i) => (i === index ? { ...item, amount: event.target.value } : item)))}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="openings-foot">
                    <span className="pill openings-total">Total (= caisse ouverture) : {formatDa(openingTotal)} DA</span>
                    <button type="button" className="btn-action btn-green" onClick={() => void saveOpenings()}>Modifier les soldes d’ouverture</button>
                  </div>
                </section>
              ) : null}

              {flags?.canManageLists ? (
                <section className="admin-section">
                  <h6 className="admin-section-title">Listes déroulantes</h6>
                  <p className="hint">Affectation, matricules Parc roulant et unités. Les personnes cochées « Listes » peuvent aussi les gérer.</p>
                  {(
                    [
                      { key: "AFFECTATION" as const, title: "Affectation", items: adminLists.affectations, draftKey: "affectation" as const },
                      { key: "MATRICULE" as const, title: "Matricules (Parc roulant)", items: adminLists.matricules, draftKey: "matricule" as const },
                      { key: "UNIT" as const, title: "Unités", items: adminLists.units, draftKey: "unit" as const },
                    ]
                  ).map((block) => {
                    const query = listSearch[block.draftKey].trim().toLowerCase();
                    const visible = query
                      ? block.items.filter((item) => item.toLowerCase().includes(query))
                      : block.items;
                    return (
                    <div key={block.key} className="list-editor">
                      <div className="list-editor-head">
                        <span>{block.title}</span>
                        <span className="list-editor-count">{visible.length}/{block.items.length}</span>
                      </div>
                      <div className="list-editor-add">
                        <input
                          placeholder="Nouveau libellé"
                          value={listDraft[block.draftKey]}
                          onChange={(event) => setListDraft((current) => ({ ...current, [block.draftKey]: event.target.value }))}
                        />
                        <button
                          type="button"
                          className="btn-action btn-green"
                          onClick={() => {
                            const value = listDraft[block.draftKey];
                            void addListValue(block.key, value).then((created) => {
                              if (created) setListDraft((current) => ({ ...current, [block.draftKey]: "" }));
                            });
                          }}
                        >
                          Ajouter
                        </button>
                      </div>
                      <input
                        className="list-editor-search"
                        placeholder="Rechercher pour modifier / retirer…"
                        value={listSearch[block.draftKey]}
                        onChange={(event) => setListSearch((current) => ({ ...current, [block.draftKey]: event.target.value }))}
                      />
                      <ul className="list-editor-items">
                        {visible.length === 0 ? (
                          <li className="list-editor-empty">
                            <span>{block.items.length === 0 ? "Aucun élément" : "Aucun résultat"}</span>
                          </li>
                        ) : (
                          visible.map((item) => (
                            <li key={item}>
                              <span>{item}</span>
                              <div className="list-editor-row-actions">
                                <button type="button" className="btn-light" onClick={() => void renameListValue(block.key, item)}>Modifier</button>
                                <button type="button" className="btn-light" onClick={() => void removeListValue(block.key, item)}>Retirer</button>
                              </div>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                    );
                  })}
                </section>
              ) : null}

              {openingsOnly || listsOnly ? null : (
                <section className="admin-section">
                  <h6 className="admin-section-title">Ajouter un utilisateur</h6>
                  <div className="add-user-identity">
                    <input placeholder="Nom" value={newName} onChange={(event) => setNewName(event.target.value)} />
                    <input placeholder="Email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
                    <input placeholder="Mot de passe 6 car." maxLength={6} value={newPass} onChange={(event) => setNewPass(event.target.value)} />
                  </div>
                  <div className="add-user-rights">
                    <select value={newAccess} onChange={(event) => setNewAccess(event.target.value)}><option value="">Date limitée</option><option value="OPEN">Dates libres</option></select>
                    <select value={newRole} onChange={(event) => setNewRole(event.target.value)}><option value="">Employé</option><option value="MASTER">Acheter pour autrui</option></select>
                    <select value={newJournal} onChange={(event) => setNewJournal(event.target.value)}><option value="">Ses achats seulement</option><option value="ALL">Voir achats des autres</option></select>
                    <select value={newCaisse} onChange={(event) => setNewCaisse(event.target.value)}><option value="">Sans caisse</option><option value="CAISSE">Opérations caisse</option></select>
                    <select value={newEdit} onChange={(event) => setNewEdit(event.target.value)}><option value="">Sans modification</option><option value="EDIT">Modifier / Supprimer</option></select>
                  </div>
                  <button type="button" className="btn-action btn-add-user" onClick={() => void addBuyer()}>Ajouter</button>
                </section>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {auditOpen ? (
        <div className="overlay">
          <div className="modal">
            <div className="modal-head brown">
              <strong>Journal d’audit</strong>
              <button type="button" className="close-x" onClick={() => setAuditOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <p className="hint">Qui a créé, modifié ou supprimé une opération — avec date/heure.</p>
              <table>
                <thead><tr><th>Date/Heure</th><th>Utilisateur</th><th>Action</th><th>Type</th><th>N°</th><th>Feuille</th><th>Détail</th><th>Montant</th></tr></thead>
                <tbody>
                  {!auditRows.length ? <tr><td colSpan={8}>Aucune entrée d’audit pour le moment.</td></tr> : null}
                  {auditRows.map((row, index) => (
                    <tr key={index}>
                      <td>{row.when}</td><td>{row.user}</td><td>{row.action}</td><td>{row.type}</td><td>{row.op}</td><td>{row.sheet}</td><td className="libelle">{row.detail}</td><td>{row.amount == null ? "" : `${formatDa(row.amount)} DA`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {trashOpen ? (
        <div className="overlay">
          <div className="modal">
            <div className="modal-head brown">
              <strong>Corbeille — opérations supprimées</strong>
              <button type="button" className="close-x" onClick={() => setTrashOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <p className="hint">
                Les suppressions ne sont pas définitives : restaurez une opération pour la remettre dans le journal
                (les N° sont recalculés). Droit réservé à l’admin, ou délégué via la case « Restaurer ».
              </p>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Supprimée le</th>
                      <th>Date op.</th>
                      <th>Type</th>
                      <th>Acheteur</th>
                      <th>Désignation</th>
                      <th>Montant</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!trashRows.length ? (
                      <tr><td colSpan={7}>Corbeille vide.</td></tr>
                    ) : null}
                    {trashRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.voidedAt ? new Date(row.voidedAt).toLocaleString("fr-FR", { timeZone: "Africa/Algiers" }) : "—"}</td>
                        <td>{formatDateFr(row.date)}</td>
                        <td>{row.kind}</td>
                        <td>{row.buyer || "—"}</td>
                        <td className="libelle">{row.designation || row.affectation || "—"}</td>
                        <td>{formatDa(row.amount)} DA</td>
                        <td>
                          <button type="button" className="btn-action btn-green" disabled={busy} onClick={() => void restoreTrashItem(row)}>
                            Restaurer
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-light" onClick={() => setTrashOpen(false)}>Fermer</button>
            </div>
          </div>
        </div>
      ) : null}

      {photoUrl ? (
        <div className="overlay" onClick={() => { setPhotoUrl(""); setPhotoArchiveName(""); }}>
          <div className="modal narrow" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head green">
              <strong>Bon / pièce jointe</strong>
              <button type="button" className="close-x" onClick={() => { setPhotoUrl(""); setPhotoArchiveName(""); }}>×</button>
            </div>
            <div className="modal-body" style={{ textAlign: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl} alt="Bon" style={{ maxWidth: "100%", maxHeight: "70vh" }} />
              {photoArchiveName ? (
                <p className="hint" style={{ marginTop: 12 }}>
                  Archive : <strong>{photoArchiveName}</strong>{" "}
                  <button type="button" className="btn-light" onClick={downloadPhotoArchive}>Télécharger</button>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {ask ? (
        <div className="overlay">
          <div className="modal narrow">
            <div className="modal-body">
              <h6>{ask.title}</h6>
              <p>{ask.text}</p>
              {ask.reason ? <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Saisir…" /> : null}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-light" onClick={() => { ask.resolve(null); setAsk(null); }}>Annuler</button>
              <button type="button" className="btn-action btn-green" onClick={() => { ask.resolve(ask.reason ? reason : "ok"); setAsk(null); }}>{ask.confirm}</button>
            </div>
          </div>
        </div>
      ) : null}
      {toast ? <div className="toast"><strong>{toast.title}</strong><div>{toast.text}</div></div> : null}
      {busy ? <div className="overlay"><div className="panel">Enregistrement en cours…</div></div> : null}
    </div>
  );

  function updateItem(index: number, patch: Partial<ItemDraft>) {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }
}

function shift(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
