import { describe, expect, it } from "vitest";
import {
  enabledBuildEnvironmentsStorageKey,
  normalizeEnabledBuildEnvironments,
  parseEnabledBuildEnvironments,
  readEnabledBuildEnvironments,
  writeEnabledBuildEnvironments,
} from "./buildEnvironmentSettings";

function storage(initial: Record<string, string> = {}) {
  const values = { ...initial };
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => {
      values[key] = value;
    },
    values,
  };
}

describe("build environment settings", () => {
  it("defaults to both environments and permits disabling all of them", () => {
    expect(normalizeEnabledBuildEnvironments(undefined)).toEqual(["Xcode", "Gradle"]);
    expect(normalizeEnabledBuildEnvironments([])).toEqual([]);
    expect(normalizeEnabledBuildEnvironments(["Gradle", "unknown"])).toEqual(["Gradle"]);
  });

  it("reads and writes the explicit preference", () => {
    const fake = storage();
    writeEnabledBuildEnvironments(["Gradle"], fake);
    expect(fake.values[enabledBuildEnvironmentsStorageKey]).toBe(JSON.stringify(["Gradle"]));
    expect(readEnabledBuildEnvironments(fake)).toEqual(["Gradle"]);
  });

  it("falls back to both environments for unreadable preferences", () => {
    expect(parseEnabledBuildEnvironments("not json")).toEqual(["Xcode", "Gradle"]);
    expect(readEnabledBuildEnvironments(storage({
      [enabledBuildEnvironmentsStorageKey]: "[1,2]",
    }))).toEqual([]);
  });
});
