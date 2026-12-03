import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("manifest", () => {
  it("returns the web app manifest metadata", () => {
    const m = manifest();
    expect(m.name).toContain("Plate");
    expect(m.short_name).toBe("Plate");
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.icons?.length).toBeGreaterThan(0);
  });
});