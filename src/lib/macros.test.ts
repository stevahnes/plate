import { describe, expect, it } from "vitest";
import { MACROS, MACRO_BY_KEY } from "./macros";

describe("MACROS", () => {
  it("defines all six tracked macros in canonical order", () => {
    expect(MACROS.map((m) => m.key)).toEqual([
      "calories",
      "protein_g",
      "carbs_g",
      "fats_g",
      "cholesterol_mg",
      "fibre_g",
    ]);
  });

  it("each macro carries a kind, label, short, unit, and color", () => {
    for (const m of MACROS) {
      expect(m.kind).toBeTruthy();
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.short.length).toBeGreaterThan(0);
      expect(m.unit.length).toBeGreaterThan(0);
      expect(m.color).toMatch(/^var\(--/);
    }
  });

  it("MACRO_BY_KEY maps every key to its macro", () => {
    for (const m of MACROS) {
      expect(MACRO_BY_KEY[m.key]).toBe(m);
    }
    expect(Object.keys(MACRO_BY_KEY).length).toBe(MACROS.length);
  });
});