import { describe, expect, it } from "vitest";
import { flip } from "@/company/access/Matrix";
import { changes } from "@/company/access/PersonAccess";
import { allowed, PAGES, pagesFor } from "@/company/nav";

const ids = (permissions: string[], role?: string) => pagesFor(permissions, role).map((p) => p.id);

describe("the menu", () => {
  it("shows only the dashboard to someone without permissions", () => {
    expect(ids([], "employee")).toEqual(["home"]);
  });
  it("follows the permissions, not the role name", () => {
    expect(ids(["customers:view", "support:view"], "whatever")).toEqual(["home", "customers", "help", "reports"]);
  });
  it("gives access management to the CEO only", () => {
    const everything = PAGES.map((p) => p.needs).filter((n): n is string => !!n && n !== "ceo");
    expect(ids(everything, "cofounder")).not.toContain("access");
    expect(ids(everything, "owner")).toContain("access");
    expect(allowed("ceo", ["ceo"], "admin")).toBe(false);
  });
});

describe("the permission table", () => {
  it("turns on view when something else is turned on", () => {
    expect([...flip(new Set(), "customers", "manage", true)].sort()).toEqual(["customers:manage", "customers:view"]);
  });
  it("turns the whole module off with view, and touches no other module", () => {
    expect([...flip(new Set(["customers:view", "customers:manage", "rides:view"]), "customers", "view", false)]).toEqual(["rides:view"]);
  });
  it("does not change the set it was given", () => {
    const before = new Set(["rides:view"]);
    flip(before, "rides", "view", false);
    expect(before.has("rides:view")).toBe(true);
  });
});

describe("access chosen for one person", () => {
  it("counts what was added and what was blocked", () => {
    const usual = new Set(["customers:view", "customers:manage"]);
    expect(changes(usual, new Set(usual))).toBe(0);
    expect(changes(usual, new Set(["customers:view", "rides:view"]))).toBe(2);
  });
});
