import { describe, expect, it } from "vitest";
import { correspondenceIdOfSignedType, signedDocumentType } from "./signed-document";

describe("signed document type", () => {
  it("keeps a stable type short enough for the file catalog", () => {
    const id = "108f5e5f-8737-4388-8331-3c4dc683572f";
    const code = signedDocumentType(id);
    expect(code.length).toBeLessThanOrEqual(40);
    expect(correspondenceIdOfSignedType(code)).toBe(id);
  });
});
