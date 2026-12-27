/** Company mailboxes that Google Workspace can send as. */
export const COMPANY_MAIL_DOMAIN = "nedjm-froid.com";

export type BuyerUserMail = {
  fullName: string;
  email: string;
  status: string;
};

export type BuyerJournalMail = {
  name: string;
  email: string;
  userEmail?: string | null;
  active: boolean;
};

export function companyMailbox(email: string | null | undefined): string | null {
  const value = (email || "").trim().toLowerCase();
  if (!value.endsWith(`@${COMPANY_MAIL_DOMAIN}`)) return null;
  const local = value.slice(0, -(COMPANY_MAIL_DOMAIN.length + 1));
  if (!local || local.includes("@") || /\s/.test(value)) return null;
  return value;
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLocaleLowerCase("fr") === right.trim().toLocaleLowerCase("fr");
}

/** Prefer the ERP user mailbox, then the journal buyer mailbox. */
export function pickBuyerMailbox(
  buyer: string,
  users: BuyerUserMail[],
  journal: BuyerJournalMail[],
): string | null {
  const name = buyer.trim();
  if (!name) return null;

  const user = users.find((row) => row.status === "ACTIVE" && sameName(row.fullName, name));
  const userMail = companyMailbox(user?.email);
  if (userMail) return userMail;

  const entry = journal.find((row) => row.active && sameName(row.name, name));
  return companyMailbox(entry?.email) || companyMailbox(entry?.userEmail);
}
