export const MAIL_DIRECTIONS = ["IN", "OUT"] as const;
export const MAIL_PARTIES = ["tax", "cnas", "cacobatph", "inspection", "medicine", "employees", "other"] as const;
export const MAIL_KINDS = ["REQUEST", "NOTICE", "SUMMONS", "REPLY", "COMPLAINT", "OTHER"] as const;
export const MAIL_STATUSES = ["REGISTERED", "WAITING", "REPLIED", "ARCHIVED"] as const;

export type MailDirection = (typeof MAIL_DIRECTIONS)[number];
export type MailParty = (typeof MAIL_PARTIES)[number];
export type MailKind = (typeof MAIL_KINDS)[number];
export type MailStatus = (typeof MAIL_STATUSES)[number];

export type MailRow = {
  id: string;
  direction: MailDirection;
  number: string;
  registered_on: string;
  document_on: string;
  party: string;
  party_key: MailParty;
  their_ref: string | null;
  subject: string;
  kind: MailKind;
  employee_id: string | null;
  employee_label: string | null;
  client_id: string | null;
  client_label: string | null;
  confidential: boolean;
  reply_to: string | null;
  reply_number: string | null;
  status: MailStatus;
  file_href: string | null;
  file_name: string | null;
  notes: string | null;
  created_by_name: string | null;
};

export type MailClient = { id: string; label: string };
