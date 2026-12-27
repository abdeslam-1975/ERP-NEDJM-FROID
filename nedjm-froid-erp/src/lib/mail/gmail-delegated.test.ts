import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { delegatedRawMessage, readDelegatedServiceAccount } from "./gmail-delegated";

describe("envoi Gmail délégué", () => {
  it("lit le compte de service sans exposer une clé incomplète", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const account = readDelegatedServiceAccount(
      JSON.stringify({ client_email: "erp-mail@example.iam.gserviceaccount.com", private_key: pem }),
    );
    expect(account?.client_email).toBe("erp-mail@example.iam.gserviceaccount.com");
    expect(readDelegatedServiceAccount("{")).toBeNull();
    expect(readDelegatedServiceAccount("")).toBeNull();
  });

  it("place l'acheteur en expéditeur du message", () => {
    const raw = delegatedRawMessage({
      from: "sarra@nedjm-froid.com",
      to: "abdeslam@nedjm-froid.com",
      subject: "Demande d'achat N° 1 — 5500.00 DA",
      text: "Acheteur : S.MEDJILI",
    });
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    expect(decoded).toContain("From: sarra@nedjm-froid.com");
    expect(decoded).toContain("To: abdeslam@nedjm-froid.com");
    expect(decoded).not.toContain("gmail.com");
    expect(decoded).toContain("Subject: =?UTF-8?B?");
  });
});
