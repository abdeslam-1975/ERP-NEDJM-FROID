"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, UserRound } from "lucide-react";
import { startImpersonation, type ImpersonationAccount } from "@/lib/actions/impersonation";
import { Button } from "@/components/ui/button";
import { RhAlert, rhInput } from "@/components/rh/rh-ui";

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Actif",
  INACTIVE: "Inactif",
  SUSPENDED: "Suspendu",
  DISABLED: "Désactivé",
};

export function ImpersonationManager({ accounts }: { accounts: ImpersonationAccount[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((account) =>
      [account.fullName, account.email, account.status, account.roles.join(" ")].join(" ").toLowerCase().includes(q),
    );
  }, [accounts, query]);

  function enter(account: ImpersonationAccount) {
    if (account.isSelf || account.status !== "ACTIVE") return;
    const ok = window.confirm(
      `Ouvrir l'application en tant que ${account.fullName} (${account.email}) ?\n\nVous verrez l'interface et les droits de ce compte. Le mot de passe et les identifiants ne sont pas modifiés. Un bandeau vous permettra de revenir à votre compte Super Admin.`,
    );
    if (!ok) return;
    setError(null);
    setPendingId(account.id);
    start(async () => {
      const res = await startImpersonation(account.id);
      setPendingId(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      <label className="relative block max-w-xl">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/40" aria-hidden />
        <input
          className={`${rhInput} pl-9`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher un compte, un e-mail ou un rôle"
          aria-label="Rechercher un compte"
        />
      </label>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-muted text-xs font-semibold tracking-wide text-foreground/60 uppercase">
            <tr>
              <th className="px-4 py-3">Compte</th>
              <th className="px-4 py-3">Rôles</th>
              <th className="px-4 py-3">Statut</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((account) => {
              const canEnter = !account.isSelf && account.status === "ACTIVE";
              return (
                <tr key={account.id} className="border-t border-border/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                        <UserRound className="size-4" aria-hidden />
                      </span>
                      <span>
                        <span className="block font-semibold text-foreground">{account.fullName || "Sans nom"}</span>
                        <span className="block text-xs text-foreground/55">{account.email}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-foreground/75">{account.roles.join(", ") || "Aucun rôle"}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-foreground/70">
                      {STATUS_LABEL[account.status] ?? account.status}
                      {account.isSelf ? " · votre compte" : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="secondary"
                      disabled={!canEnter || pending}
                      onClick={() => enter(account)}
                    >
                      {pending && pendingId === account.id ? "Ouverture…" : "Se connecter en tant que"}
                    </Button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-foreground/55">
                  Aucun compte ne correspond à cette recherche.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
