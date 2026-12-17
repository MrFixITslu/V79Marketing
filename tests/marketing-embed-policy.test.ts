import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Hub-only Marketing embedding policy", () => {
  it("allows only the production Hub as an external frame ancestor and removes contradictory X-Frame-Options DENY", () => {
    const source = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
    expect(source).toContain("frameAncestors: [\"'self'\", \"https://hub.v79sl.com\"]");
    expect(source).toContain("frameguard: false");
    expect(source).not.toContain("frameAncestors: [\"'none'\"]");
  });
});
