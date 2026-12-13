/**
 * Catalogue of the interface items the super admin can show / hide per role, reorder and rename
 * (Paramètres → Interface). The database only stores the choices (sys_ui_role_hidden,
 * sys_ui_item_overrides, sys_ui_theme), keyed by `itemKey(tabset, id)`.
 *
 * Levels: A = side menu, B = HR module tabs, C = tabs of the other modules, D = tabs inside a record,
 * E = action buttons at the top of a page (order and visibility only: a button keeps its own text).
 */

export type UiLevel = "A" | "B" | "C" | "D" | "E";

export type UiIcon =
  | "home"
  | "users"
  | "contract"
  | "calendar"
  | "pay"
  | "docs"
  | "settings"
  | "site"
  | "finance"
  | "cart"
  | "shield";

export type UiItemDef = {
  id: string;
  labelFr: string;
  labelAr?: string;
  /** Route opened by the item. Hiding the item also blocks this route (and its sub-routes unless `exact`). */
  href?: string;
  exact?: boolean;
  /** Other routes the item owns without a tab of their own (marked active, blocked with it). */
  routes?: string[];
  /** Link to a route owned by another item: hiding it only removes the link. */
  alias?: boolean;
  /** Never hidden (home page, settings hub, interface screen). */
  locked?: boolean;
  /**
   * Lives in the settings center (Paramètres): left out of its menu or module bar, while its key still decides
   * who sees it there and blocks its route.
   */
  inSettings?: boolean;
  icon?: UiIcon;
  /** Side menu only: default group. */
  group?: string;
  /** Side menu only: tabset whose first visible item replaces `href` when `href` itself is hidden. */
  childTabset?: string;
  /** Side menu only: tabsets listed under the module in the per-account access screen (childTabset first). */
  tabsets?: string[];
  /** HR module bar only: section (RH_SECTIONS) the tab is listed under. */
  section?: string;
  superAdminOnly?: boolean;
};

export type UiTabsetDef = {
  key: string;
  level: UiLevel;
  titleFr: string;
  titleAr: string;
  /** Where the tabs appear, shown in the settings screen. */
  whereFr: string;
  /** Buttons of a page header (level E): no renaming. */
  kind?: "toolbar";
  items: UiItemDef[];
};

export type UiGroupDef = { key: string; titleFr: string; titleAr: string };

export const UI_LEVELS: { level: UiLevel; titleFr: string; titleAr: string }[] = [
  { level: "A", titleFr: "Menu latéral", titleAr: "القائمة الجانبية" },
  { level: "B", titleFr: "Onglets Ressources humaines", titleAr: "تبويبات الموارد البشرية" },
  { level: "C", titleFr: "Onglets des autres modules", titleAr: "تبويبات الوحدات الأخرى" },
  { level: "D", titleFr: "Onglets internes des fiches", titleAr: "التبويبات الداخلية" },
  { level: "E", titleFr: "Boutons d'action des pages", titleAr: "أزرار الصفحات" },
];

export const UI_NAV_GROUPS: UiGroupDef[] = [
  { key: "group.pilotage", titleFr: "Pilotage", titleAr: "القيادة" },
  { key: "group.rh", titleFr: "Ressources Humaines", titleAr: "الموارد البشرية" },
  { key: "group.sites", titleFr: "Sites & activités", titleAr: "الورشات" },
  { key: "group.commercial", titleFr: "Commercial", titleAr: "التجاري" },
  { key: "group.finance", titleFr: "Finance & Achats", titleAr: "المالية والمشتريات" },
  { key: "group.admin", titleFr: "Administration", titleAr: "الإدارة" },
];

/** Sections of the HR module bar; a section shows only when one of its tabs is visible. */
export const RH_SECTIONS: UiGroupDef[] = [
  { key: "overview", titleFr: "Vue d'ensemble", titleAr: "نظرة عامة" },
  { key: "people", titleFr: "Personnel", titleAr: "العمال" },
  { key: "time", titleFr: "Temps & présence", titleAr: "الوقت والحضور" },
  { key: "payroll", titleFr: "Paie", titleAr: "الأجور" },
  { key: "documents", titleFr: "Documents", titleAr: "الوثائق" },
  { key: "courrier", titleFr: "Courrier", titleAr: "البريد الإداري" },
  { key: "messagerie", titleFr: "Messagerie", titleAr: "المراسلة الداخلية" },
  { key: "legal", titleFr: "Juridique", titleAr: "القانوني" },
  { key: "others", titleFr: "Autres", titleAr: "أخرى" },
  { key: "settings", titleFr: "Paramètres", titleAr: "الإعدادات" },
];

/** Section of the HR bar where tabs that are rarely used can be put away. */
export const RH_OTHERS_SECTION = "others";

/**
 * Sections created by the users ("x" + 6 characters): defined by a row "rh_sections.<key>" carrying a label, in
 * sys_ui_item_overrides (everyone) or sys_ui_user_order (one user).
 */
const RH_CUSTOM_SECTION = /^x[a-z0-9]{6}$/;
export const RH_CUSTOM_SECTIONS_MAX = 12;

export function isRhCustomSection(key: string): boolean {
  return RH_CUSTOM_SECTION.test(key);
}

export function newRhSectionKey(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let key = "x";
  for (let i = 0; i < 6; i++) key += chars[Math.floor(Math.random() * chars.length)];
  return key;
}

/** Section a HR tab is moved to, stored in group_key as "group.rh_<section>" (plain section keys still read). */
export function rhSectionGroupKey(section: string): string {
  return `group.rh_${section}`;
}

/** Section named by a group key: a catalogue section or the key of a section created by a user. */
export function rhSectionFromGroup(groupKey: string | null | undefined): string | null {
  if (!groupKey) return null;
  const key = groupKey.startsWith("group.rh_") ? groupKey.slice("group.rh_".length) : groupKey;
  return RH_SECTIONS.some((s) => s.key === key) || isRhCustomSection(key) ? key : null;
}

/** "rh_sections.<key>" for a catalogue section or a section created by a user. */
export function isRhSectionKey(key: string): boolean {
  if (!key.startsWith(`${RH_SECTIONS_TABSET}.`)) return false;
  const section = key.slice(RH_SECTIONS_TABSET.length + 1);
  return RH_SECTIONS.some((s) => s.key === section) || isRhCustomSection(section);
}

export const UI_TABSETS: UiTabsetDef[] = [
  {
    key: "nav",
    level: "A",
    titleFr: "Menu latéral",
    titleAr: "القائمة الجانبية",
    whereFr: "Barre de gauche, toutes les pages",
    items: [
      { id: "home", labelFr: "Tableau de Bord", labelAr: "لوحة القيادة", href: "/", exact: true, icon: "home", group: "group.pilotage", locked: true },
      { id: "simulateur", labelFr: "Simulateur", labelAr: "المحاكي", href: "/simulateur", icon: "docs", group: "group.pilotage" },
      { id: "decisions", labelFr: "Centre de décisions", labelAr: "مركز القرارات", href: "/decisions", icon: "shield", group: "group.pilotage", tabsets: ["decisions"] },
      { id: "rh", labelFr: "Ressources Humaines", labelAr: "الموارد البشرية", href: "/rh", routes: ["/parametres/rh"], icon: "users", group: "group.rh", childTabset: "rh", tabsets: ["rh_settings", "rh_legal", "att_imports", "hr_attendance"] },
      { id: "chantiers", labelFr: "Chantiers", labelAr: "الورشات", href: "/referentiels/chantiers", icon: "site", group: "group.sites" },
      { id: "activites", labelFr: "Codes d'activité", labelAr: "رموز النشاط", href: "/referentiels/activites", icon: "site", group: "group.sites" },
      { id: "clients", labelFr: "Clients", labelAr: "العملاء", href: "/referentiels/clients", icon: "users", group: "group.commercial", tabsets: ["client_fiche"] },
      { id: "contrats", labelFr: "Contrats clients", labelAr: "عقود العملاء", href: "/referentiels/contrats", icon: "contract", group: "group.commercial", tabsets: ["client_contract"] },
      { id: "finance", labelFr: "Banque", labelAr: "البنك", href: "/finance", routes: ["/parametres/finance"], icon: "finance", group: "group.finance", tabsets: ["finance", "finance_settings"] },
      { id: "caisse", labelFr: "Caisse", labelAr: "الصندوق", href: "/caisse", icon: "pay", group: "group.finance" },
      { id: "ventes", labelFr: "Ventes", labelAr: "المبيعات", href: "/ventes", exact: true, icon: "cart", group: "group.finance" },
      { id: "bon_commande", labelFr: "Bon de commande", labelAr: "أمر الطلب", href: "/ventes/bons-de-commande", icon: "docs", group: "group.finance" },
      { id: "finance_courrier", labelFr: "Correspondance", labelAr: "صادر ووارد", href: "/finance/courrier", icon: "docs", group: "group.finance" },
      { id: "achats", labelFr: "Achats", labelAr: "المشتريات", href: "/achats", routes: ["/parametres/achats"], icon: "cart", group: "group.finance", tabsets: ["purchases", "purchase_settings"] },
      { id: "utilisateurs", labelFr: "Utilisateurs", labelAr: "المستخدمون", href: "/parametres/utilisateurs", icon: "users", group: "group.admin", inSettings: true },
      { id: "roles", labelFr: "Rôles & droits", labelAr: "الأدوار", href: "/administration/roles", icon: "shield", group: "group.admin", inSettings: true },
      { id: "parametres", labelFr: "Paramètres", labelAr: "إعدادات عامة", href: "/parametres", exact: true, icon: "settings", group: "group.admin", locked: true, tabsets: ["settings"] },
    ],
  },
  {
    key: "rh",
    level: "B",
    titleFr: "Module Ressources humaines",
    titleAr: "وحدة الموارد البشرية",
    whereFr: "Barre d'onglets en haut des pages RH",
    items: [
      { id: "dashboard", labelFr: "Tableau de bord", href: "/rh", exact: true, section: "overview" },
      { id: "employes", labelFr: "Employés", href: "/rh/employes", section: "people" },
      { id: "candidats", labelFr: "Candidats", labelAr: "المترشحون", href: "/rh/candidats", section: "people" },
      { id: "sorties", labelFr: "Sorties", href: "/rh/sorties", section: "people" },
      { id: "postes", labelFr: "Postes & grille", href: "/rh/postes", section: "people" },
      { id: "presence", labelFr: "Présence", href: "/rh/presence", exact: true, section: "time" },
      { id: "conges", labelFr: "Congés", href: "/rh/conges", section: "time" },
      { id: "presence_imports", labelFr: "Imports de présences", href: "/rh/presence/imports", section: "time" },
      { id: "paie", labelFr: "Calcul de la paie", href: "/rh/paie", section: "payroll" },
      { id: "couts", labelFr: "Coûts", href: "/rh/couts", section: "payroll" },
      { id: "preparation", labelFr: "Préparation du mois", href: "/rh/paie/preparation", section: "payroll" },
      { id: "avances", labelFr: "Avances", href: "/rh/paie/avances", section: "payroll" },
      { id: "exceptions", labelFr: "Exceptions", href: "/rh/paie/exceptions", section: "payroll" },
      { id: "virements", labelFr: "Virements", href: "/rh/paie/virements", section: "payroll" },
      { id: "declarations", labelFr: "Déclarations", href: "/rh/paie/declarations", section: "payroll" },
      { id: "operations_externes", labelFr: "Opérations externes", href: "/rh/paie/operations-externes", section: "payroll" },
      {
        id: "documents",
        labelFr: "Registre",
        href: "/rh/documents",
        routes: ["/rh/contrats", "/rh/paie/bulletins"],
        section: "documents",
      },
      { id: "courrier", labelFr: "Courrier", labelAr: "البريد الإداري", href: "/rh/courrier", section: "courrier" },
      { id: "messagerie", labelFr: "Messagerie", labelAr: "المراسلة الداخلية", href: "/rh/messagerie", section: "messagerie", locked: true },
      { id: "legal_cadre", labelFr: "Statuts & cadre", labelAr: "دستور المؤسسة", href: "/rh/legal/cadre", section: "legal" },
      { id: "legal_documents", labelFr: "Documents juridiques", href: "/rh/legal/documents", section: "legal" },
      { id: "legal_veille", labelFr: "Veille juridique", href: "/rh/legal/veille", section: "legal" },
      { id: "legal_extraction", labelFr: "Extraction IA", href: "/rh/legal/extraction-ia", section: "legal" },
      { id: "legal_propositions", labelFr: "Propositions légales", href: "/rh/legal/propositions", section: "legal" },
      { id: "legal", labelFr: "Cotisations & impôts", href: "/parametres/rh/cotisations", section: "legal", inSettings: true },
      { id: "parametres", labelFr: "Paramètres", href: "/parametres/rh", section: "settings" },
      { id: "qualite", labelFr: "Qualité des données", href: "/rh/qualite-donnees", section: "settings" },
    ],
  },
  {
    key: "settings",
    level: "C",
    titleFr: "Page Paramètres",
    titleAr: "صفحة الإعدادات",
    whereFr: "Centre des paramètres",
    items: [
      { id: "interface", labelFr: "Interface", labelAr: "الواجهة", href: "/parametres/interface", locked: true, superAdminOnly: true },
      { id: "acces", labelFr: "Accès par compte", labelAr: "صلاحيات الحسابات", href: "/parametres/acces", locked: true, superAdminOnly: true },
      { id: "permissions", labelFr: "Droits par rôle", labelAr: "صلاحيات الأدوار", href: "/administration/permissions" },
      { id: "periodes", labelFr: "Clôture des périodes", labelAr: "إقفال الفترات", href: "/administration/periodes" },
      { id: "audit", labelFr: "Journal d'audit", labelAr: "سجل التدقيق", href: "/administration/audit" },
      { id: "chronometre", labelFr: "Chronomètre de travail", labelAr: "كرونومتر العمل", href: "/administration/chronometre" },
      { id: "finance_parametres", labelFr: "Paramètres finance", labelAr: "إعدادات المالية", href: "/parametres/finance" },
      { id: "achats_parametres", labelFr: "Paramètres achats", labelAr: "إعدادات المشتريات", href: "/parametres/achats" },
    ],
  },
  {
    key: "rh_settings",
    level: "C",
    titleFr: "Paramètres RH",
    titleAr: "إعدادات الموارد البشرية",
    whereFr: "Paramètres → Ressources humaines",
    items: [
      { id: "salary", labelFr: "Rubriques de salaire", href: "/parametres/rh/rubriques" },
      { id: "legal", labelFr: "Cotisations & impôts", href: "/parametres/rh/cotisations" },
      { id: "fiche", labelFr: "Modèle de fiche", href: "/parametres/rh/fiche" },
      { id: "catalogs", labelFr: "Listes et codes", href: "/parametres/rh/listes" },
      { id: "bulletin", labelFr: "Modèle de bulletin", href: "/parametres/rh/bulletin" },
      { id: "attendance", labelFr: "Feuille de présence", href: "/parametres/rh/presence" },
    ],
  },
  {
    key: "rh_legal",
    level: "C",
    titleFr: "Cotisations & impôts",
    titleAr: "الاشتراكات والضرائب",
    whereFr: "Paramètres → Cotisations & impôts",
    items: [
      { id: "cnas", labelFr: "CNAS" },
      { id: "cacobatph", labelFr: "CACOBATPH" },
      { id: "irg", labelFr: "Impôts (IRG)" },
      { id: "other", labelFr: "Autres (SNMG…)" },
    ],
  },
  {
    key: "salary_rubrics",
    level: "C",
    titleFr: "Rubriques de salaire",
    titleAr: "بنود الأجر",
    whereFr: "Paramètres → Rubriques de salaire",
    items: [
      { id: "dict", labelFr: "Dictionnaire" },
      { id: "values", labelFr: "Valeurs" },
      { id: "import", labelFr: "Import" },
    ],
  },
  {
    key: "att_imports",
    level: "C",
    titleFr: "Imports de présences",
    titleAr: "استيراد الحضور",
    whereFr: "RH → Imports de présences",
    items: [
      { id: "lots", labelFr: "Lots" },
      { id: "validation", labelFr: "À valider" },
      { id: "codes", labelFr: "Correspondances de codes" },
      { id: "politique", labelFr: "Politique de validation" },
    ],
  },
  {
    key: "rule_proposals",
    level: "C",
    titleFr: "Propositions légales",
    titleAr: "المقترحات القانونية",
    whereFr: "RH → Propositions légales",
    items: [
      { id: "open", labelFr: "En cours" },
      { id: "submitted", labelFr: "À approuver" },
      { id: "approved", labelFr: "Approuvées, date à décider" },
      { id: "all", labelFr: "Toutes" },
    ],
  },
  {
    key: "legal_watch",
    level: "C",
    titleFr: "Veille juridique",
    titleAr: "المراقبة القانونية",
    whereFr: "RH → Veille juridique",
    items: [
      { id: "textes", labelFr: "Textes détectés" },
      { id: "sources", labelFr: "Sources surveillées" },
      { id: "domaines", labelFr: "Domaines autorisés" },
      { id: "mots-cles", labelFr: "Mots-clés" },
      { id: "historique", labelFr: "Historique" },
    ],
  },
  {
    key: "finance",
    level: "C",
    titleFr: "Banque",
    titleAr: "البنك",
    whereFr: "Banque · GESTION BANQUES 2026",
    items: [
      { id: "journal", labelFr: "Journal banque" },
    ],
  },
  {
    key: "finance_settings",
    level: "C",
    titleFr: "Paramètres finance",
    titleAr: "إعدادات المالية",
    whereFr: "Banque → Paramètres",
    items: [
      { id: "accounts", labelFr: "Comptes" },
      { id: "tax", labelFr: "TVA" },
      { id: "methods", labelFr: "Modes de paiement" },
      { id: "categories", labelFr: "Catégories" },
      { id: "periods", labelFr: "Clôtures" },
    ],
  },
  {
    key: "purchases",
    level: "C",
    titleFr: "Achats",
    titleAr: "المشتريات",
    whereFr: "Achats",
    items: [
      { id: "dashboard", labelFr: "Pilotage" },
      { id: "proformas", labelFr: "Proformas" },
      { id: "orders", labelFr: "Bons de commande" },
      { id: "receipts", labelFr: "Réceptions" },
      { id: "invoices", labelFr: "Factures & paiements" },
      { id: "suppliers", labelFr: "Fournisseurs" },
    ],
  },
  {
    key: "purchase_settings",
    level: "C",
    titleFr: "Paramètres achats",
    titleAr: "إعدادات المشتريات",
    whereFr: "Achats → Paramètres",
    items: [
      { id: "profiles", labelFr: "Profils d’impression" },
      { id: "situations", labelFr: "Types de situation" },
      { id: "stamp", labelFr: "Timbre légal" },
      { id: "sequences", labelFr: "Numérotation" },
    ],
  },
  {
    key: "decisions",
    level: "C",
    titleFr: "Centre de décisions",
    titleAr: "مركز القرارات",
    whereFr: "Centre de décisions",
    items: [
      { id: "open", labelFr: "À traiter" },
      { id: "closed", labelFr: "Décisions confirmées et closes" },
    ],
  },
  {
    key: "client_contract",
    level: "D",
    titleFr: "Fiche contrat client",
    titleAr: "بطاقة عقد الزبون",
    whereFr: "Contrats clients → un contrat",
    items: [
      { id: "header", labelFr: "En-tête & financier" },
      { id: "contre", labelFr: "Contre-facturation" },
      { id: "labor", labelFr: "Main-d'œuvre" },
      { id: "spares", labelFr: "Pièces" },
      { id: "consumption", labelFr: "Consommation" },
      { id: "invoicing", labelFr: "Facturation" },
      { id: "balance", labelFr: "Solde" },
      { id: "pilotage", labelFr: "Pilotage" },
      { id: "penalties", labelFr: "Pénalités" },
      { id: "clauses", labelFr: "Clauses & résiliation" },
      { id: "documents", labelFr: "Documents" },
      { id: "margin", labelFr: "Gardes de marge" },
      { id: "rh", labelFr: "RH / AN" },
      { id: "canva", labelFr: "Canva Excel" },
    ],
  },
  {
    key: "client_fiche",
    level: "D",
    titleFr: "Fiche client",
    titleAr: "بطاقة الزبون",
    whereFr: "Clients → un client",
    items: [
      { id: "identite", labelFr: "Identité" },
      { id: "contrats", labelFr: "Contrats" },
      { id: "penalites", labelFr: "Pénalités" },
      { id: "correspondances", labelFr: "Correspondances" },
    ],
  },
  {
    key: "hr_attendance",
    level: "D",
    titleFr: "Pointage",
    titleAr: "الحضور",
    whereFr: "RH → Présence",
    items: [
      { id: "site", labelFr: "Par chantier" },
      { id: "employee", labelFr: "Par employé" },
    ],
  },
  {
    key: "hr_employees",
    level: "D",
    titleFr: "Personnel",
    titleAr: "الموظفون",
    whereFr: "RH → Employés",
    items: [
      { id: "fiches", labelFr: "Fiches" },
      { id: "base", labelFr: "Base de données" },
    ],
  },
  {
    key: "hr_documents",
    level: "D",
    titleFr: "Registre des documents",
    titleAr: "سجل الوثائق",
    whereFr: "RH → Registre",
    items: [
      { id: "fiches", labelFr: "Fiche de renseignements", labelAr: "بطاقة المعلومات", href: "/rh/documents/fiches" },
      { id: "contrats", labelFr: "Contrat de travail", labelAr: "عقد العمل", href: "/rh/documents/contrats" },
      { id: "missions", labelFr: "Ordre de mission", labelAr: "أمر المهمة", href: "/rh/documents/missions" },
      { id: "conges", labelFr: "Titre de congé", labelAr: "شهادة العطلة", href: "/rh/documents/conges" },
      { id: "bulletins", labelFr: "Bulletin de paie", labelAr: "كشف الأجر", href: "/rh/documents/bulletins" },
      { id: "autres", labelFr: "Autres documents", labelAr: "وثائق أخرى", href: "/rh/documents/autres" },
    ],
  },
  toolbar("btn_rh_employees", "Employés", "الموظفون", "RH → Employés", [
    ["columns", "Colonnes"],
    ["new", "Nouvel employé"],
  ]),
  toolbar("btn_rh_attendance_imports", "Imports de présence", "استيراد الحضور", "RH → Présence → Imports", [
    ["template", "Modèle"],
    ["deposit", "Déposer un fichier"],
  ]),
  toolbar("btn_rh_exceptions", "Exceptions de paie", "استثناءات الأجور", "RH → Paie → Exceptions", [
    ["payroll", "Paie"],
    ["new", "Nouvelle exception"],
  ]),
  toolbar("btn_rh_contracts", "Contrats de travail", "عقود العمل", "RH → Contrats", [
    ["exceptions", "Exceptions"],
    ["import", "Importer des contrats"],
    ["import_pdf", "Contrat PDF"],
    ["new", "Nouveau contrat"],
  ]),
  toolbar("btn_rh_contract_row", "Actions d'un contrat", "إجراءات العقد", "RH → Registre → Contrat", [
    ["view", "Afficher"],
    ["edit", "Modifier"],
    ["print", "Imprimer"],
    ["archive", "PDF archivé"],
    ["delete", "Supprimer"],
  ]),
  toolbar("btn_rh_payroll_links", "Raccourcis de la paie", "اختصارات الأجور", "RH → Paie (en-tête)", [
    ["fiches", "Fiches"],
    ["social", "Social"],
    ["fiscal", "Fiscal"],
    ["legal", "Cotisations & impôts"],
    ["simulator", "Simulateur"],
    ["exceptions", "Exceptions"],
    ["advances", "Avances & prêts"],
    ["transfers", "Virements"],
    ["rubrics", "Rubriques"],
  ]),
  toolbar("btn_rh_payroll_run", "Actions du mois de paie", "إجراءات شهر الأجور", "RH → Paie (barre d'état)", [
    ["history", "Historique"],
    ["request_d6", "Demander la décision D6"],
    ["validate", "Valider la paie"],
    ["request_reopen", "Demander la réouverture"],
    ["close", "Clôturer le mois"],
  ]),
  toolbar("btn_rh_payroll_declarations", "Déclarations de la paie", "تصريحات الأجور", "RH → Paie (déclarations)", [
    ["export_monthly", "Export mensuel (Excel)"],
    ["export_site", "Ce chantier seulement"],
    ["das", "DAS annuelle"],
    ["cnas_file", "Fichier CNAS"],
    ["das_file", "Fichier DAS"],
    ["g50", "État G50"],
    ["declarations_register", "Registre des déclarations"],
    ["transfers", "Virements CCP / banque"],
  ]),
  toolbar("btn_rh_payroll_period", "Période de paie", "فترة الأجور", "RH → Paie (période)", [
    ["view_month", "Voir ce mois"],
    ["generate", "Générer / recalculer"],
    ["show_bulletin", "Afficher Bulletin de Paie"],
    ["print", "Imprimer les bulletins"],
  ]),
  toolbar("btn_rh_postes", "Postes", "المناصب", "RH → Postes", [
    ["import", "Importer depuis les contrats"],
    ["new", "Nouveau poste"],
  ]),
  toolbar("btn_rh_costs", "Coûts", "التكاليف", "RH → Coûts", [
    ["export_allocation", "Répartition (CSV)"],
    ["export_journal", "Écritures comptables (CSV)"],
    ["accounts", "Plan de comptes"],
  ]),
  toolbar("btn_sim_workspace", "Simulateur", "المحاكي", "Simulateur", [
    ["edit_layout", "Éditer la mise en page"],
    ["freeze_reference", "Figer comme référence"],
    ["reset_all", "Tout rétablir"],
  ]),
];

/** Action buttons at the top of a page: they can be reordered and hidden per role (Droits par rôle), never renamed. */
function toolbar(key: string, titleFr: string, titleAr: string, whereFr: string, items: [string, string][]): UiTabsetDef {
  return {
    key,
    level: "E",
    titleFr,
    titleAr,
    whereFr,
    kind: "toolbar",
    items: items.map(([id, labelFr]) => ({ id, labelFr })),
  };
}

/** Pseudo tabset of the settings screen: the side menu groups (order and titles). */
export const NAV_GROUPS_TABSET = "nav_groups";

/** Pseudo tabset: the sections of the HR module bar (order only). */
export const RH_SECTIONS_TABSET = "rh_sections";

export function itemKey(tabset: string, id: string): string {
  return `${tabset}.${id.replace(/-/g, "_")}`;
}

export function findTabset(key: string): UiTabsetDef | undefined {
  return UI_TABSETS.find((t) => t.key === key);
}

const ITEM_INDEX = new Map<string, { tabset: UiTabsetDef; item: UiItemDef; index: number }>();
for (const tabset of UI_TABSETS) {
  tabset.items.forEach((item, index) => ITEM_INDEX.set(itemKey(tabset.key, item.id), { tabset, item, index }));
}

export function findItem(key: string) {
  return ITEM_INDEX.get(key);
}

export function isGroupKey(key: string): boolean {
  return UI_NAV_GROUPS.some((g) => g.key === key);
}

/** Keys a list is made of (the side menu groups for NAV_GROUPS_TABSET); null for an unknown list. */
export function keysOfTabset(tabset: string): string[] | null {
  if (tabset === NAV_GROUPS_TABSET) return UI_NAV_GROUPS.map((g) => g.key);
  if (tabset === RH_SECTIONS_TABSET) return RH_SECTIONS.map((s) => itemKey(RH_SECTIONS_TABSET, s.key));
  const def = findTabset(tabset);
  return def ? def.items.map((i) => itemKey(def.key, i.id)) : null;
}

export function isLockedKey(key: string): boolean {
  return Boolean(ITEM_INDEX.get(key)?.item.locked);
}

export type AccessTab = { key: string; labelFr: string; labelAr: string | null };
export type AccessTabGroup = { tabset: string; titleFr: string; tabs: AccessTab[] };
export type AccessModule = {
  key: string;
  labelFr: string;
  labelAr: string | null;
  /** Always open (home, settings hub): only its tabs are chosen. */
  locked: boolean;
  groups: AccessTabGroup[];
};

/** Modules of the side menu with their choosable tabs (locked, alias and super-admin-only tabs left out). */
export const ACCESS_MODULES: AccessModule[] = (findTabset("nav")?.items ?? []).map((item) => {
  const sets = [...new Set([item.childTabset, ...(item.tabsets ?? [])].filter((k): k is string => Boolean(k)))];
  const groups = sets
    .map((key) => findTabset(key))
    .filter((t): t is UiTabsetDef => Boolean(t))
    .map((t) => ({
      tabset: t.key,
      titleFr: t.titleFr,
      tabs: t.items
        .filter((i) => !i.locked && !i.alias && !i.superAdminOnly)
        .map((i) => ({ key: itemKey(t.key, i.id), labelFr: i.labelFr, labelAr: i.labelAr ?? null })),
    }))
    .filter((g) => g.tabs.length > 0);
  return {
    key: itemKey("nav", item.id),
    labelFr: item.labelFr,
    labelAr: item.labelAr ?? null,
    locked: Boolean(item.locked),
    groups,
  };
});

/** Every key the per-account access decides on. */
export const ACCESS_KEYS: ReadonlySet<string> = new Set(
  ACCESS_MODULES.flatMap((m) => [...(m.locked ? [] : [m.key]), ...m.groups.flatMap((g) => g.tabs.map((t) => t.key))]),
);

/** Keys hidden for an account with a custom access: everything in the scope it was not given, and the tabs of closed modules. */
export function hiddenKeysForAccess(allowed: readonly string[]): string[] {
  const open = new Set(allowed);
  const hidden: string[] = [];
  for (const m of ACCESS_MODULES) {
    const moduleOpen = m.locked || open.has(m.key);
    if (!moduleOpen) hidden.push(m.key);
    for (const g of m.groups) for (const t of g.tabs) if (!moduleOpen || !open.has(t.key)) hidden.push(t.key);
  }
  return hidden;
}
