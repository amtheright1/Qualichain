import { describe, expect, it } from "vitest";
import { formatNumber, messages, translate, translateError } from "./messages";

describe("i18n FR/EN des écrans terrain", () => {
  it("conserve exactement le même jeu de clés dans les deux langues", () => {
    const frKeys = Object.keys(messages.fr).sort();
    const enKeys = Object.keys(messages.en).sort();
    expect(enKeys).toEqual(frKeys);
    expect(frKeys).toContain("demo.badge");
    expect(frKeys).toContain("outbox.simulate");
  });

  it("interpole les compteurs et les limites", () => {
    expect(translate("fr", "measure.pendingCount", { count: 2 })).toBe("2 mesure(s) en attente");
    expect(translate("en", "measure.pendingCount", { count: 2 })).toBe("2 pending measurement(s)");
    expect(translate("fr", "measure.limits", { lower: "9,5", upper: "10,5", unit: "mm" })).toBe(
      "Limites du paquet : 9,5 – 10,5 mm",
    );
    expect(translate("fr", "measure.saved")).toContain("en attente");
    expect(translate("en", "measure.saved")).toContain("waiting");
  });

  it("traduit les codes d'erreur connus et conserve les codes inconnus", () => {
    expect(translateError("fr", "mobile_payload_mismatch")).toContain("conflit");
    expect(translateError("en", "mobile_payload_mismatch")).toContain("conflict");
    expect(translateError("fr", "unexpected_code")).toBe("Erreur inconnue : unexpected_code");
    expect(translateError("fr", null)).toBe("");
  });

  it("présente les nombres avec le séparateur local", () => {
    expect(formatNumber("fr", 10.5)).toBe("10,5");
    expect(formatNumber("en", 10.5)).toBe("10.5");
  });
});
