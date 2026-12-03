import { describe, expect, it } from "vitest";
import { geminiModel, structuredAttemptCount, structuredModels } from "@/lib/ai/gemini";

describe("structuredModels", () => {
  it("starts with the configured model and keeps a different model behind it", () => {
    const models = structuredModels();
    expect(models[0]).toBe(geminiModel());
    expect(new Set(models).size).toBe(models.length);
    expect(models.length).toBeGreaterThan(1);
  });
});

describe("structuredAttemptCount", () => {
  it("fits two tries of the first model only when the budget can hold both", () => {
    expect(structuredAttemptCount(0, 18_000, 40_000, 0)).toBe(2);
    expect(structuredAttemptCount(36_000, 18_000, 40_000, 1)).toBe(0);
    expect(structuredAttemptCount(0, 22_000, 30_000, 0)).toBe(1);
  });
});
