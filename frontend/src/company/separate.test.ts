import { expect, test } from "vitest";

const customer = import.meta.glob(["../**/*.{ts,tsx}", "!./**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

test("the customer app uses nothing from the company folder, only the door to it", () => {
  const using = Object.entries(customer).flatMap(([file, text]) => [...text.matchAll(/["'](?:@|\.\.?)\/company\/[^"']+["']/g)].map((m) => `${file} ${m[0]}`));
  expect(Object.keys(customer).length).toBeGreaterThan(50);
  expect(using).toEqual(['../App.tsx "@/company/CompanyApp"']);
});

test("the customer app shows no link to the company pages", () => {
  const links = Object.entries(customer).filter(([file, text]) => file !== "../App.tsx" && /["'`]\/(admin|support\/join)\b/.test(text));
  expect(links.map(([file]) => file)).toEqual([]);
});
