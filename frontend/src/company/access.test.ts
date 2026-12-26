import { describe, expect, it } from "vitest";
import { flip } from "@/company/access/Matrix";
import { changes } from "@/company/access/PersonAccess";
import { insert, missing, move } from "@/company/pages/ApprovalSteps";
import { days, dueText, moveMonth, worked, type Day, type Step } from "@/company/work";
import { dayWord, kindText } from "@/company/projects";
import { allowed, PAGES, pagesFor } from "@/company/nav";

const ids = (permissions: string[], role?: string) => pagesFor(permissions, role).map((p) => p.id);

describe("the menu", () => {
  it("shows everyone their own work, and nothing else without permissions", () => {
    expect(ids([], "employee")).toEqual(["home", "attendance", "leave", "tasks", "projects", "approvals"]);
  });
  it("follows the permissions, not the role name", () => {
    expect(ids(["customers:view", "support:view"], "whatever")).toEqual(["home", "attendance", "leave", "tasks", "projects", "approvals", "customers", "help", "reports", "stars"]);
  });
  it("gives access management to the CEO only", () => {
    const everything = PAGES.map((p) => p.needs).filter((n): n is string => !!n && n !== "ceo");
    expect(ids(everything, "cofounder")).not.toContain("access");
    expect(ids(everything, "owner")).toContain("access");
    expect(allowed("ceo", ["ceo"], "admin")).toBe(false);
  });
});

describe("task days", () => {
  it("uses easy words, and the year only for another year far away", () => {
    expect(dayWord("2026-12-26", "2026-12-26")).toBe("Today");
    expect(dayWord("2026-12-27", "2026-12-26")).toBe("Tomorrow");
    expect(dayWord("2027-01-05", "2026-12-26")).toBe("5 Jan");
    expect(dayWord("2028-01-05", "2026-12-26")).toBe("5 Jan 2028");
  });
  it("says the priority only when it is not the usual one", () => {
    expect(kindText({ kind: "bug", priority: "high" })).toBe("Bug, high");
    expect(kindText({ kind: "feature", priority: "normal" })).toBe("Feature");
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

describe("approval steps", () => {
  const step = (days: number, more: Partial<Step> = {}): Step => ({ approvers: [{ who: "manager", id: null }], need: "all", days, late: "manager", reject: "stop", when: null, ...more });
  const order = (s: Step[]) => s.map((x) => x.days).join("");
  const list = [step(1), step(2), step(3)];
  it("moves a step up and down", () => {
    expect(order(move(list, 0, 2))).toBe("213");
    expect(order(move(list, 2, 0))).toBe("312");
    expect(order(move(list, 1, 2))).toBe("123");
    expect(order(move(list, 0, 3))).toBe("231");
  });
  it("puts a new step in the chosen gap", () => expect(order(insert(list, 1, step(9)))).toBe("1923"));
  it("says what is missing", () => {
    expect(missing([])).toMatch(/at least one/);
    expect(missing([step(1, { approvers: [{ who: "person", id: null }] })])).toMatch(/person/);
    expect(missing([step(1, { when: { fact: "days", least: 0 } })])).toMatch(/number/);
    expect(missing(list)).toBeNull();
  });
});

describe("dates and time worked", () => {
  it("moves over the new year", () => expect([moveMonth("2026-12", 1), moveMonth("2027-01", -1)]).toEqual(["2027-01", "2026-12"]));
  it("adds the running part", () => expect(worked({ minutes: 60, since: "2027-01-04T04:00:00Z" } as Day, Date.parse("2027-01-04T04:30:00Z"))).toBe(90));
  it("says days and deadlines", () => {
    expect([days(1), days(0.5), days(2)]).toEqual(["1 day", "half a day", "2 days"]);
    const now = Date.parse("2027-01-04T00:00:00Z");
    expect(dueText("2027-01-05T23:00:00Z", now)).toEqual({ text: "2 days left", late: false });
    expect(dueText("2027-01-04T05:00:00Z", now)).toEqual({ text: "Less than a day left", late: true });
    expect(dueText("2027-01-03T00:00:00Z", now).text).toBe("Late");
  });
});
