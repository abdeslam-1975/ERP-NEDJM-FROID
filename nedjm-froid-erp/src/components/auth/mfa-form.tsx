"use client";

import { useEffect, useState } from "react";
import { startMfaAction, verifyMfaAction } from "@/lib/actions/mfa";
import { Button } from "@/components/ui/button";

export function MfaForm({ nextPath }: { nextPath: string }) {
  const [mode, setMode] = useState<"loading" | "enroll" | "challenge">("loading");
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void startMfaAction().then((result) => {
      if (!result.ok) {
        setError(result.error);
        setMode("challenge");
        return;
      }
      setFactorId(result.factorId);
      setQr(result.qr);
      setSecret(result.secret);
      setMode(result.mode);
    });
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await verifyMfaAction(factorId, code);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    window.location.assign(nextPath || "/");
  }

  if (mode === "loading") {
    return <p className="text-sm text-foreground/70">Préparation de la vérification…</p>;
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "enroll" ? (
        <div className="space-y-3 text-sm text-foreground/80">
          <p>Scannez ce QR code avec votre application d&apos;authentification, puis saisissez le code à 6 chiffres.</p>
          {qr ? (
            // The QR is an SVG data URL produced by Supabase Auth.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code TOTP" className="mx-auto h-44 w-44 bg-white p-2" />
          ) : null}
          {secret ? <p className="break-all text-center font-mono text-xs">{secret}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-foreground/80">Saisissez le code à 6 chiffres de votre application.</p>
      )}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className="w-full rounded-md border border-border bg-background px-3 py-2.5 text-center text-lg tracking-[0.4em] outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        aria-label="Code TOTP"
      />
      {error ? (
        <div role="alert" className="rounded-md border border-alert-critical/40 bg-alert-critical/10 px-3 py-2 text-sm text-alert-critical">
          {error}
        </div>
      ) : null}
      <Button type="submit" disabled={pending || !factorId} className="h-11 w-full">
        {pending ? "Vérification…" : "Valider"}
      </Button>
    </form>
  );
}
