import { describe, expect, it } from "vitest";
import { androidSdkMigrationStorageKey, corepackMigrationStorageKey, enabledManagersStorageKey, fvmMigrationStorageKey, managerOrderStorageKey, normalizeEnabledManagers, normalizeManagerOrder, parseEnabledManagers, readEnabledManagers, readManagerOrder, writeEnabledManagers, writeManagerOrder } from "./managerSettings";
import { managerOrder } from "./constants";

function memoryStorage(values = new Map<string, string>()) {
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("manager settings", () => {
  it("keeps valid managers in the application order", () => {
    expect(normalizeEnabledManagers(["Pip", "Npm", "Pip", "Unknown"])).toEqual(["Npm", "Pip"]);
  });

  it("normalizes a custom manager order and appends missing managers", () => {
    expect(normalizeManagerOrder(["Uv", "Npm", "Uv", "Unknown"])).toEqual([
      "Uv", "Npm", ...managerOrder.filter((managerId) => managerId !== "Uv" && managerId !== "Npm"),
    ]);
    expect(normalizeManagerOrder("invalid")).toEqual(managerOrder);
  });

  it("reads and writes the custom manager order", () => {
    const storage = memoryStorage();

    expect(readManagerOrder(storage)).toEqual(managerOrder);
    writeManagerOrder(["Homebrew", "Npm"], storage);
    expect(JSON.parse(storage.values.get(managerOrderStorageKey)!)).toHaveLength(managerOrder.length);
    expect(readManagerOrder(storage).slice(0, 2)).toEqual(["Homebrew", "Npm"]);
  });

  it("falls back to all managers when the saved value is empty or invalid", () => {
    expect(normalizeEnabledManagers([])).toEqual(managerOrder);
    expect(parseEnabledManagers("not-json")).toEqual(managerOrder);
    expect(parseEnabledManagers(JSON.stringify(["Unknown"]))).toEqual(managerOrder);
  });

  it("reads and writes the enabled manager list", () => {
    const storage = memoryStorage();
    storage.values.set(fvmMigrationStorageKey, "1");
    storage.values.set(androidSdkMigrationStorageKey, "1");
    storage.values.set(corepackMigrationStorageKey, "1");

    writeEnabledManagers(["Uv", "Npm"], storage);

    expect(storage.values.get(enabledManagersStorageKey)).toBe(JSON.stringify(["Npm", "Uv"]));
    expect(readEnabledManagers(storage)).toEqual(["Npm", "Uv"]);
  });

  it("returns enabled managers in the saved custom order", () => {
    const storage = memoryStorage();
    storage.values.set(fvmMigrationStorageKey, "1");
    storage.values.set(androidSdkMigrationStorageKey, "1");
    storage.values.set(corepackMigrationStorageKey, "1");
    storage.values.set(enabledManagersStorageKey, JSON.stringify(["Npm", "Uv"]));
    writeManagerOrder(["Uv", "Npm"], storage);

    expect(readEnabledManagers(storage)).toEqual(["Uv", "Npm"]);
  });

  it("adds managers introduced later once, then preserves explicit choices", () => {
    const storage = memoryStorage();
    storage.values.set(enabledManagersStorageKey, JSON.stringify(["Npm", "Uv"]));

    expect(readEnabledManagers(storage)).toEqual(["Npm", "Uv", "Fvm", "AndroidSdk", "Corepack"]);
    expect(storage.values.get(fvmMigrationStorageKey)).toBe("1");
    expect(storage.values.get(androidSdkMigrationStorageKey)).toBe("1");
    expect(storage.values.get(corepackMigrationStorageKey)).toBe("1");

    // A later explicit disable persists: the migration never runs again.
    storage.values.set(enabledManagersStorageKey, JSON.stringify(["Npm", "Uv"]));
    expect(readEnabledManagers(storage)).toEqual(["Npm", "Uv"]);
  });

  it("leaves fresh installs and migrated prefs alone", () => {
    expect(readEnabledManagers(memoryStorage())).toEqual(managerOrder);

    const storage = memoryStorage();
    storage.values.set(enabledManagersStorageKey, JSON.stringify(["Npm", "Fvm", "AndroidSdk"]));
    storage.values.set(fvmMigrationStorageKey, "1");
    storage.values.set(androidSdkMigrationStorageKey, "1");
    storage.values.set(corepackMigrationStorageKey, "1");
    expect(readEnabledManagers(storage)).toEqual(["Npm", "Fvm", "AndroidSdk"]);
  });
});
