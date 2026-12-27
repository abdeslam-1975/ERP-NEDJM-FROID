import { describe, expect, it } from "vitest";
import { companyMailbox, pickBuyerMailbox } from "./buyer-mailbox";

describe("boîte de l'acheteur", () => {
  it("garde seulement une adresse de la société", () => {
    expect(companyMailbox(" Sarra@Nedjm-Froid.com ")).toBe("sarra@nedjm-froid.com");
    expect(companyMailbox("tahrichahinaz56@gmail.com")).toBeNull();
    expect(companyMailbox("")).toBeNull();
  });

  it("prend l'e-mail du compte ERP, sinon celui du journal", () => {
    const users = [
      { fullName: "S.MEDJILI", email: "sarra@nedjm-froid.com", status: "ACTIVE" },
      { fullName: "A.BAKHOUCHE", email: "abdelkrim@nedjm-froid.com", status: "ACTIVE" },
    ];
    const journal = [
      {
        name: "ABDELKRIM BAKHOUCHE",
        email: "abdelkrim@nedjm-froid.com",
        userEmail: "abdelkrim@nedjm-froid.com",
        active: true,
      },
      { name: "Y.YAHIA CHERIF", email: "youcef@nedjm-froid.com", userEmail: null, active: true },
    ];
    expect(pickBuyerMailbox("S.MEDJILI", users, journal)).toBe("sarra@nedjm-froid.com");
    expect(pickBuyerMailbox("ABDELKRIM BAKHOUCHE", users, journal)).toBe("abdelkrim@nedjm-froid.com");
    expect(pickBuyerMailbox("Y.YAHIA CHERIF", users, journal)).toBe("youcef@nedjm-froid.com");
    expect(pickBuyerMailbox("INCONNU", users, journal)).toBeNull();
  });
});
