import type { BuyerBalance, CaisseKind, MoneyRow, MonthlySolde, PeriodSummary } from "@/lib/caisse/soldes";

export type CaisseFlags = {
  isAdmin: boolean;
  /** SUPER_ADMIN uniquement — 2ᵉ validation des opérations. */
  isSuperAdmin: boolean;
  /** Rôle GERANT (ex. S.TOUZARI) — 1ʳᵉ validation + bons Conforme. */
  isGerant: boolean;
  /** Colonnes de double validation présentes en base. */
  validationReady: boolean;
  isMaster: boolean;
  isUnlimited: boolean;
  canSeeAllJournal: boolean;
  canSeeCaisse: boolean;
  canManage: boolean;
  /** Caisse admin (SUPER_ADMIN / ADMIN_FINANCE), or a user with delegated « Ouverture ». */
  canManageOpenings: boolean;
  /** Caisse admin, or a user with delegated « Listes » (affectation / matricule / unité). */
  canManageLists: boolean;
  /** Admin finance / super-admin, ou droit délégué « Restaurer » (corbeille). */
  canRestore: boolean;
  /** Admin finance / super-admin, ou gérant — bouton Conforme sur les bons. */
  canValidateBons: boolean;
  userName: string;
};

export type JournalLine = {
  operationId: string;
  lineNo: number;
  sheetName: string;
  type: CaisseKind;
  isFirst: boolean;
  op: number;
  date: string;
  affectation: string;
  itemVal: string;
  matricule: string;
  desc: string;
  qty: number;
  unit: string;
  price: number | null;
  lineTotal: number | null;
  prixBon: number | null;
  depenses: number | null;
  recettes: number | null;
  buyer: string;
  bon: string;
  hasPhoto: boolean;
  /** ok | warn | bad | unknown — null si pas de contrôle */
  bonMatchStatus?: "ok" | "warn" | "bad" | "unknown" | null;
  gerantValidatedAt?: string | null;
  adminValidatedAt?: string | null;
  gerantValidatedBy?: string | null;
  adminValidatedBy?: string | null;
  gerantValidatedName?: string | null;
  adminValidatedName?: string | null;
  purchaseRequestId?: string | null;
  createdAt?: string | null;
};

export type CloseStatus = {
  date: string;
  closed: boolean;
  systemSolde: number;
  physicalSolde: number | null;
  ecart: number | null;
  note: string;
  closedBy: string;
  closedAt: string;
  unlockedBy: string;
  unlockedAt: string;
  unlockReason: string;
  canClose: boolean;
  canUnlock: boolean;
};

export type CaisseDashboard = {
  flags: CaisseFlags;
  today: string;
  solde: number;
  totalDepenses: number;
  totalAvances: number;
  totalAlim: number;
  months: string[];
  buyers: string[];
  userList: string[];
  affectations: string[];
  units: string[];
  matricules: string[];
  periodSummary: PeriodSummary;
  monthlySoldes: MonthlySolde[];
  buyerBalances: BuyerBalance[];
  moneyRows: MoneyRow[];
  openings: Record<string, number>;
  openingDate: string;
  rows: JournalLine[];
  closeStatus: CloseStatus | null;
  month: string;
  buyer: string;
  type: string;
  purchaseRuleReady: boolean;
  purchaseThreshold: number;
  purchaseRuleActiveFrom: string | null;
  /** Journal de la caisse centrale. Vide si l'utilisateur ne voit pas les opérations de caisse. */
  principale: import("@/lib/caisse/principale").PrincipaleLine[];
};

export type CaisseAdminUser = {
  userId: string | null;
  buyerId: string | null;
  name: string;
  email: string;
  isAdmin: boolean;
  active: boolean;
  datesLibres: boolean;
  buyForOthers: boolean;
  seeAll: boolean;
  caisseOps: boolean;
  canEdit: boolean;
  manageOpenings: boolean;
  manageLists: boolean;
  /** Corbeille : restaurer les opérations supprimées. */
  manageRestore: boolean;
};

export type CaisseVoidedOperation = {
  id: string;
  opNumber: number;
  kind: string;
  date: string;
  affectation: string;
  buyer: string;
  reference: string;
  designation: string;
  amount: number;
  voidedAt: string;
  hasPhoto: boolean;
};

export type CaisseAuditRow = {
  when: string;
  user: string;
  action: string;
  type: string;
  op: string;
  sheet: string;
  detail: string;
  amount: number | null;
};

export type PurchaseItemInput = {
  desc: string;
  itemVal: string;
  unit: string;
  qte: number;
  price: number;
  photoDataUrl?: string | null;
  keepPhoto?: boolean;
};

export type PurchaseInput = {
  operationId?: string;
  date: string;
  affectation: string;
  immatriculation: string;
  buyer: string | null;
  items: PurchaseItemInput[];
  /** Résultat contrôle OCR du bon (côté client) */
  bonMatchStatus?: "ok" | "warn" | "bad" | "unknown" | null;
  purchaseRequestId?: string | null;
};

export type FinanceInput = {
  operationId?: string;
  /** IN = banque/espèces → caisse ; OUT = caisse → acheteur ; TRANSFER = acheteur → acheteur */
  type: "IN" | "OUT" | "TRANSFER";
  date: string;
  amount: number;
  method?: string;
  ref?: string;
  beneficiary?: string;
  /** Acheteur source pour TRANSFER (celui qui finance). */
  sourceBuyer?: string;
  /** Justificatif (image/PDF) — archivé sous Bon_N{op}_… comme les achats */
  photoDataUrl?: string | null;
  keepPhoto?: boolean;
  bonMatchStatus?: "ok" | "warn" | "bad" | "unknown" | null;
};

/** Affectation réservée aux virements entre acheteurs (hors solde caisse centrale). */
export const CAISSE_TRANSFER_AFFECTATION = "TRANSFERT ACHETEUR";
