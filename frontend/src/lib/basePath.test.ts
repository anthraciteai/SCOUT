import { describe, expect, it } from "vitest";
import { apiBaseUrl, routerBasename, SCOUT_PUBLIC_PREFIX } from "./basePath";

describe("basePath", () => {
  it("always mounts under /Scout (refresh-safe asset + API prefix)", () => {
    expect(routerBasename()).toBe(SCOUT_PUBLIC_PREFIX);
    expect(apiBaseUrl()).toBe("/Scout/api");
  });
});
