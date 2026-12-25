/**
 * fehb.ts
 *
 * FEHB premium history for the nationwide (fee-for-service) plans, and the
 * growth comparisons drawn from it.
 *
 * Data: src/data/fehb/ffs-premiums.json, built from OPM's own rate files by
 * scripts/fehb-convert.py. Every figure is a biweekly, non-postal rate.
 */

import data from "../data/fehb/ffs-premiums.json" with { type: "json" };

export type Coverage = "self" | "plusOne" | "family";
export type Measure = "employee" | "total";

export interface PremiumPoint {
  year: number;
  total: number;
  employee: number;
  government: number;
}

export interface YearValue {
  year: number;
  value: number;
}

interface RawPlan {
  id: string;
  name: string;
  rates: Partial<Record<Coverage, Record<string, number[]>>>;
}

const RAW = data.plans as unknown as RawPlan[];

export const FIRST_FEHB_YEAR: number = data.firstYear;
export const LAST_FEHB_YEAR: number = data.lastYear;

export const COVERAGES: { value: Coverage; label: string }[] = [
  { value: "self", label: "Self Only" },
  { value: "plusOne", label: "Self Plus One" },
  { value: "family", label: "Self and Family" },
];

const cents = (n: number) => Math.round(n * 100) / 100;

/** A plan's premiums by year, oldest first. Empty if it never offered that coverage. */
export function premiumHistory(planId: string, coverage: Coverage): PremiumPoint[] {
  const rates = RAW.find((p) => p.id === planId)?.rates[coverage] ?? {};
  return Object.entries(rates)
    .map(([year, [total, employee]]) => ({
      year: Number(year),
      total,
      employee,
      government: cents(total - employee),
    }))
    .sort((a, b) => a.year - b.year);
}

export interface PlanInfo {
  id: string;
  name: string;
  firstYear: number;
  lastYear: number;
}

export const PLANS: PlanInfo[] = RAW.map(({ id, name }) => {
  const history = premiumHistory(id, "self");
  return { id, name, firstYear: history[0].year, lastYear: history[history.length - 1].year };
});

/** Compound annual growth rate between two values */
export function cagr(start: number, end: number, years: number): number {
  return years > 0 ? Math.pow(end / start, 1 / years) - 1 : 0;
}

/** Rescales a series so its value in `baseYear` is 100 */
export function indexTo100(points: YearValue[], baseYear: number): YearValue[] {
  const base = points.find((p) => p.year === baseYear)?.value;
  if (!base) return [];
  return points
    .filter((p) => p.year >= baseYear)
    .map((p) => ({ year: p.year, value: (p.value / base) * 100 }));
}

export interface PayComparison {
  firstYear: number;
  /** Last year both series cover: GS pay tables come out later than premiums */
  lastYear: number;
  premiumCagr: number;
  payCagr: number;
}

/** Growth of a premium and of GS pay over the years they have in common, or null if under two */
export function compareToPay(premium: YearValue[], pay: YearValue[]): PayComparison | null {
  const payByYear = new Map(pay.map((p) => [p.year, p.value]));
  const shared = premium.filter((p) => payByYear.has(p.year));
  if (shared.length < 2) return null;
  const first = shared[0];
  const last = shared[shared.length - 1];
  const span = last.year - first.year;
  return {
    firstYear: first.year,
    lastYear: last.year,
    premiumCagr: cagr(first.value, last.value, span),
    payCagr: cagr(payByYear.get(first.year)!, payByYear.get(last.year)!, span),
  };
}

export interface RankedPlan {
  id: string;
  name: string;
  start: number;
  end: number;
  cagr: number;
}

/** First year used for ranking: the start of the data, or 2016 for Self Plus One, its first year */
export function rankingStart(coverage: Coverage): number {
  return coverage === "plusOne" ? 2016 : FIRST_FEHB_YEAR;
}

/** Plans offered in both the first and latest year, fastest-growing first */
export function rankPlans(coverage: Coverage, measure: Measure): RankedPlan[] {
  const from = rankingStart(coverage);
  return PLANS.flatMap(({ id, name }) => {
    const history = premiumHistory(id, coverage);
    const start = history.find((p) => p.year === from)?.[measure];
    const end = history.find((p) => p.year === LAST_FEHB_YEAR)?.[measure];
    if (start == null || end == null) return [];
    return [{ id, name, start, end, cagr: cagr(start, end, LAST_FEHB_YEAR - from) }];
  }).sort((a, b) => b.cagr - a.cagr);
}
