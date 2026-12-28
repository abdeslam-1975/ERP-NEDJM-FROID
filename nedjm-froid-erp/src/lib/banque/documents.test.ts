import { describe, expect, it } from "vitest";
import {
  allowedBanqueExternalUrl,
  buildBanqueStoragePath,
  extractDriveFileId,
  parseBanqueStorageRef,
  resolveBanqueDocumentHref,
  toBanqueStorageRef,
} from "./documents";

describe("banque documents helpers", () => {
  it("extracts Drive file id from archive hyperlinks", () => {
    expect(
      extractDriveFileId(
        "https://drive.google.com/file/d/1j8WCY1hcMgUyCq0V1cm1h9x66TwzDzuk/view?usp=drivesdk",
      ),
    ).toBe("1j8WCY1hcMgUyCq0V1cm1h9x66TwzDzuk");
    expect(extractDriveFileId("https://drive.google.com/open?id=abcXYZ12345")).toBe("abcXYZ12345");
    expect(extractDriveFileId("https://example.com/x")).toBeNull();
  });

  it("round-trips storage refs", () => {
    const path = buildBanqueStoragePath({
      accountId: "acc",
      lineId: "line",
      kind: "mode",
      driveFileId: "drv1",
      ext: "pdf",
    });
    expect(path).toBe("acc/line/mode__drv1.pdf");
    const ref = toBanqueStorageRef(path);
    expect(ref).toBe("storage://banque-docs/acc/line/mode__drv1.pdf");
    expect(parseBanqueStorageRef(ref)).toBe(path);
  });

  it("resolves href to API for imported files", () => {
    const href = resolveBanqueDocumentHref(
      "11111111-1111-1111-1111-111111111111",
      "fac",
      "storage://banque-docs/a/b/fac__x.pdf",
    );
    expect(href).toBe("/api/banque/documents/11111111-1111-1111-1111-111111111111/fac");
  });

  it("allows only Google Drive files as external documents", () => {
    const canonical = "https://drive.google.com/file/d/abcXYZ12345/view";
    expect(allowedBanqueExternalUrl("https://drive.google.com/file/d/abcXYZ12345/view?usp=drivesdk")).toBe(canonical);
    expect(allowedBanqueExternalUrl("https://drive.google.com/open?id=abcXYZ12345")).toBe(canonical);
    expect(allowedBanqueExternalUrl("https://docs.google.com/uc?id=abcXYZ12345")).toBe(canonical);
    for (const url of [
      "https://example.com/file/d/abcXYZ12345/view",
      "https://example.com/?next=drive.google.com/file/d/abcXYZ12345",
      "https://drive.google.com.example.com/file/d/abcXYZ12345/view",
      "https://drive.google.com@example.com/file/d/abcXYZ12345/view",
      "http://drive.google.com/file/d/abcXYZ12345/view",
      "https://drive.google.com/other?id=abcXYZ12345",
      "javascript:alert(1)",
    ]) {
      expect(allowedBanqueExternalUrl(url)).toBeNull();
    }
  });

  it("routes Drive links through the API and hides other external links", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    expect(resolveBanqueDocumentHref(id, "bc", "https://drive.google.com/file/d/abcXYZ12345/view")).toBe(
      `/api/banque/documents/${id}/bc`,
    );
    expect(resolveBanqueDocumentHref(id, "bc", "https://example.com/bc.pdf")).toBeNull();
    expect(resolveBanqueDocumentHref(id, "bc", "data:image/jpeg;base64,AAAA")).toBe("data:image/jpeg;base64,AAAA");
    expect(resolveBanqueDocumentHref(id, "bc", "data:text/html;base64,AAAA")).toBeNull();
  });
});
