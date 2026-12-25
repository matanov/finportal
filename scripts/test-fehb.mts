/**
 * Checks the FEHB premium data and growth math. Run: npm run test:fehb
 * Spot values were read by eye from OPM's published rate charts.
 */
import {
  COVERAGES, FIRST_FEHB_YEAR, LAST_FEHB_YEAR, PLANS,
  cagr, compareToPay, indexTo100, premiumHistory, rankPlans,
} from "../src/lib/fehb.ts";

import { readFileSync } from "node:fs";
import { LEO_SUPPLEMENT, leoSpecialRate } from "../src/lib/leoPay.ts";
import { CPI_SERIES } from "../src/lib/cpi.ts";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean) => { ok ? passed++ : failures.push(name); };
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
const at = (id: string, cov: "self" | "plusOne" | "family", year: number) =>
  premiumHistory(id, cov).find((p) => p.year === year);

// Spot values from the OPM charts: [plan, coverage, year, total, employee]
for (const [id, cov, year, total, employee] of [
  ["10", "self", 2013, 276.75, 85.91],
  ["10", "self", 2012, 271.33, 85.58],
  ["10", "family", 2013, 625.09, 200.14],
  ["10", "self", 2021, 365.03, 123.45],
  ["10", "self", 2023, 402.12, 142.4],
  ["10", "self", 2027, 556.69, 204.65],
  ["31a", "self", 2027, 520.05, 168.01],
  ["45b", "family", 2027, 1244.6, 400.78],
  ["47a", "plusOne", 2016, 616.09, 155.07],
] as const) {
  const p = at(id, cov, year);
  check(`${id} ${cov} ${year}`, !!p && near(p.total, total) && near(p.employee, employee));
}

// Every series is complete and sane
for (const plan of PLANS) for (const { value: cov } of COVERAGES) {
  const h = premiumHistory(plan.id, cov);
  check(`${plan.name} ${cov}: has data`, h.length >= 2);
  h.forEach((p, i) => {
    check(`${plan.name} ${cov} ${p.year}: no gap`, i === 0 || p.year === h[i - 1].year + 1);
    // Law caps the government share at 75% of the premium
    check(`${plan.name} ${cov} ${p.year}: employee pays 25-100%`, p.employee >= p.total * 0.25 - 0.02 && p.employee < p.total);
  });
  check(`${plan.name} ${cov}: in range`, h[0].year >= FIRST_FEHB_YEAR && h[h.length - 1].year <= LAST_FEHB_YEAR);
}

// Math
check("cagr doubles in one year", near(cagr(1, 2, 1), 1));
check("cagr over two years", near(cagr(100, 121, 2), 0.1));
check("cagr of zero span", cagr(1, 2, 0) === 0);
check("index", near(indexTo100([{ year: 1, value: 50 }, { year: 2, value: 75 }], 1)[1].value, 150));
const cmp = compareToPay(
  [{ year: 1, value: 100 }, { year: 2, value: 110 }, { year: 3, value: 200 }],
  [{ year: 0, value: 1 }, { year: 1, value: 100 }, { year: 2, value: 102 }],
)!;
check("compare uses shared years only", cmp.firstYear === 1 && cmp.lastYear === 2 && near(cmp.premiumCagr, 0.1) && near(cmp.payCagr, 0.02));
check("compare needs two shared years", compareToPay([{ year: 1, value: 1 }], [{ year: 1, value: 1 }]) === null);

// Law enforcement special rates: OPM's published figures, coverage and size of the raise
const payTable = (y: number) => JSON.parse(readFileSync(new URL(`../public/pay-scales/${y}.json`, import.meta.url), "utf8"));
const [pay25, pay26] = [payTable(2025), payTable(2026)];
for (const [loc, grade, step, rate] of [
  ["DCB", 12, 1, 105251], ["DCB", 12, 10, 136830], ["RUS", 12, 1, 91985], ["SF", 12, 1, 114993],
  ["AK", 11, 1, 86780], ["AK", 13, 5, 140178], ["AK", 15, 10, 197200], ["GS", 12, 10, 102157],
] as const) check(`LEO ${loc} GS-${grade}/${step}`, leoSpecialRate(2026, loc, pay26[`GS:${grade}:${step}`]) === rate);
for (const loc of new Set(Object.keys(pay26).map((k) => k.split(":")[0]))) {
  const rate = leoSpecialRate(2026, loc, pay26["GS:12:1"]);
  check(`LEO ${loc}: about 3.8% over 2025`, rate != null && near(rate / pay25[`${loc}:12:1`], 1.038, 0.0005));
}
check("LEO 2026 covers 59 areas", Object.keys(LEO_SUPPLEMENT[2026]).length === 59);
check("CPI starts with the premiums, no gaps", CPI_SERIES[0].year === FIRST_FEHB_YEAR && CPI_SERIES.every((p, i) => i === 0 || p.year === CPI_SERIES[i - 1].year + 1));
check("CPI growth 2012-2026 is 43.5%", near(indexTo100(CPI_SERIES, 2012).find((p) => p.year === 2026)!.value, 143.494, 0.001));
for (const { value: cov } of COVERAGES) {
  const r = rankPlans(cov, "employee");
  check(`ranking ${cov} sorted`, r.length > 5 && r.every((p, i) => i === 0 || r[i - 1].cagr >= p.cagr));
}

if (failures.length) { console.error(`${failures.length} FEHB checks failed:\n` + failures.join("\n")); process.exit(1); }
console.log(`All ${passed} FEHB checks passed.`);
