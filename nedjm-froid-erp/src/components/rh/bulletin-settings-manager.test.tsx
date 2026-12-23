// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/hr-bulletin", () => ({ saveHrBulletinSettings: vi.fn() }));
vi.mock("@/lib/actions/hr-fiche", () => ({ uploadHrFicheLetterhead: vi.fn() }));

import { BulletinSettingsManager } from "@/components/rh/bulletin-settings-manager";
import { DEFAULT_BULLETIN_SETTINGS } from "@/lib/hr/bulletin-settings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("BulletinSettingsManager model switch", () => {
  it("lets the printed payslip switch between the new model and the model from before 17 December", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() =>
      root.render(
        <BulletinSettingsManager
          initial={DEFAULT_BULLETIN_SETTINGS}
          template="<p>nouveau</p>"
          templates={{ nouveau: "<p>nouveau</p>", avant: "<p>ancien</p>" }}
        />,
      ),
    );
    const radios = [...container.querySelectorAll('input[name="bulletin_model"]')] as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(container.textContent).toContain("Nouveau modèle (VERSION 2)");
    expect(container.textContent).toContain("Modèle VERSION 1");
    expect(container.textContent).not.toContain("Modèle avant le 17 décembre");
    expect(radios[0]?.checked).toBe(true);
    act(() => radios[1]?.click());
    expect(radios[1]?.checked).toBe(true);
    act(() => root.unmount());
  });
});
