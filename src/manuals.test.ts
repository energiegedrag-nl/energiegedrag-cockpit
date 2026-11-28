// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from "vitest";
import { setLanguagePreference } from "./preferences";
import { describeVersion } from "./manuals";

// The texts below are the Dutch ones; Node reports an English browser language.
setLanguagePreference("nl");

describe("describeVersion", () => {
  it("shows branch and short commit", () => {
    expect(describeVersion({ source: "x", branch: "prd", commit: "0fa27de2d10fd0eb", loaded_at: "" })).toBe("prd @ 0fa27de");
  });
  it("names the default branch", () => {
    expect(describeVersion({ source: "x", commit: "0fa27de2d10fd0eb", loaded_at: "" })).toBe("standaardbranch @ 0fa27de");
  });
  it("recognises a local directory", () => {
    expect(describeVersion({ source: "./source", loaded_at: "" })).toBe("lokale map");
  });
});
