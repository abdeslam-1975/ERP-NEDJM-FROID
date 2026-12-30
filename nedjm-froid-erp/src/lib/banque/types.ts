export type BanqueAccount = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  opening_balance: number;
  opening_date: string;
  bank_name: string | null;
  account_number: string | null;
  rib: string | null;
  /** Solde livre (toutes opérations, DATE OP). */
  balance: number;
  /** Solde rapproché — estimation vs relevé (ops rapprochées, DATE VAL). */
  balance_banque: number;
  /** Non rapproché = livre − rapproché. */
  ecart: number;
  /** Σ frais bancaires (toutes lignes). */
  total_frais: number;
};

export type BanqueActionWindowUnit = "hour" | "day" | "week" | "month" | "year";

export type BanqueActionPolicy = {
  user_id: string;
  can_edit: boolean;
  can_delete: boolean;
  window_value: number;
  window_unit: BanqueActionWindowUnit;
  active: boolean;
  /** Max age of op_date when creating (null = no create-date limit). */
  create_backdate_value: number | null;
  create_backdate_unit: BanqueActionWindowUnit | null;
  /** May work on / view SYNTHÈSE across all banks. */
  all_banks: boolean;
};

export type BanqueLine = {
  id: string;
  account_id: string;
  display_no: number;
  op_date: string;
  value_date: string;
  affectation: string;
  bc_label: string;
  bc_url: string | null;
  mode_label: string;
  mode_url: string | null;
  fac_label: string;
  fac_url: string | null;
  libelle: string;
  debit: number;
  credit: number;
  frais: number;
  solde: number;
  reconciled: boolean;
  line_kind: "MANUAL" | "CAUTION" | "VIREMENT" | "IMPORT";
  transfer_group_id: string | null;
  created_at: string | null;
  approval_status: "pending" | "approved" | "rejected";
  can_edit_action: boolean;
  can_delete_action: boolean;
};

export type BanqueLists = {
  affectations: string[];
  fournisseurs: string[];
  modes: string[];
};

export type BanqueDashboard = {
  accounts: BanqueAccount[];
  lines: BanqueLine[];
  lists: BanqueLists;
  /** Total soldes livre (toutes banques actives). */
  totalSolde: number;
  /** Total soldes rapprochés. */
  totalSoldeBanque: number;
  /** Total non rapproché (livre − rapproché). */
  totalEcart: number;
  /** Total frais bancaires (toutes banques actives). */
  totalFrais: number;
  totalSoum: number;
  totalFin: number;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  /** Soft-deleted lines can be restored (Banque corbeille — not Caisse). */
  canRestore: boolean;
  /** Admin bypasses ACTION time windows. */
  isActionAdmin: boolean;
  /** Only this account may approve a pending bank operation. */
  canApproveBanque: boolean;
  /**
   * May open SYNTHÈSE (global KPI across all banks).
   * True for action-admins or users with policy.all_banks.
   */
  canWorkAllBanks: boolean;
  /** Current user's personal ACTION window (if any). */
  myActionPolicy: BanqueActionPolicy | null;
  today: string;
  selectedAccountId: string | null;
};

export type BanqueDeletedLine = {
  id: string;
  account_id: string;
  account_name: string;
  display_no: number;
  op_date: string;
  value_date: string;
  affectation: string;
  libelle: string;
  debit: number;
  credit: number;
  frais: number;
  line_kind: BanqueLine["line_kind"];
  transfer_group_id: string | null;
  deleted_at: string;
};

export type BanqueStatementRow = {
  dateOp: string;
  dateVal?: string;
  libelle: string;
  debit: number;
  credit: number;
};
