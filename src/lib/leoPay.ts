/**
 * leoPay.ts
 *
 * GS law enforcement pay, for comparing pay growth.
 *
 * Through 2025, law enforcement officers at GS-11 and above were on the same
 * pay tables as everyone else. (GS-3 to GS-10 officers have had their own,
 * higher base rates for much longer; those are not modelled here.) In January
 * 2026 OPM set special rates for covered law enforcement personnel, a raise of
 * about 3.8% against 1% for the General Schedule. The special rate replaces
 * locality pay: GS base salary x (1 + supplement), with one supplement per
 * locality, capped at Executive Schedule level IV.
 *
 * Source: OPM Special Rate Tables L001-L059, effective January 2026,
 * opm.gov/special-rates/2026/tables/L00120260101 and so on.
 *
 * TO ADD A YEAR: OPM expects to publish the 2027 tables around the turn of the
 * year. The announced plan is another 3.8%, with GS base and locality rates
 * frozen. Add the year here once that year's GS pay tables are on the site.
 */

import { lookupSalary } from "./payLookup.ts";

/** Lowest grade where officers share the regular GS base rates */
export const LEO_MIN_GRADE = 11;

/** Supplement over GS base pay, in percent, by locality code ("GS" = no locality, foreign areas) */
export const LEO_SUPPLEMENT: Record<number, Record<string, number>> = {
  2026: {
    AK: 36.03,
    AL: 24.12,
    AQ: 21.61,
    ATL: 27.22,
    AU: 23.68,
    BH: 21.52,
    BN: 22.76,
    BOS: 36.25,
    BU: 25.8,
    CC: 20.89,
    CHI: 34.48,
    CIN: 25.31,
    CLE: 25.62,
    COL: 25.53,
    CS: 23.48,
    CT: 22.98,
    DAY: 24.78,
    DCB: 37.65,
    DEN: 34.14,
    DET: 32.7,
    DFW: 30.79,
    DM: 21.28,
    DV: 22.22,
    FN: 20.91,
    GS: 2.77,
    HAR: 35.74,
    HB: 22.74,
    HI: 25.6,
    HNT: 25.29,
    HOU: 38.74,
    IND: 21.42,
    KC: 22.27,
    LA: 40.25,
    LR: 24.96,
    LV: 22.88,
    MFL: 28.12,
    MIL: 25.81,
    MSP: 31.16,
    NY: 41.77,
    OM: 21.5,
    PB: 21.2,
    PHL: 32.56,
    PIT: 24.38,
    POR: 29.62,
    PX: 25.84,
    RA: 25.63,
    RCH: 25.67,
    RN: 20.78,
    RT: 21.15,
    RUS: 20.3,
    SAC: 33.35,
    SD: 37.42,
    SEA: 35.21,
    SF: 50.39,
    SL: 23.35,
    SN: 20.93,
    SO: 22.07,
    TU: 22.58,
    VB: 22.09,
  },
};

/** Executive Schedule level IV, the cap on special rates */
const SPECIAL_RATE_CAP: Record<number, number> = { 2026: 197_200 };

/** The special rate for a GS base salary, or null if none was set for that year and locality */
export function leoSpecialRate(year: number, locality: string, baseSalary: number): number | null {
  const supplement = LEO_SUPPLEMENT[year]?.[locality];
  if (supplement == null) return null;
  return Math.min(Math.round(baseSalary * (1 + supplement / 100)), SPECIAL_RATE_CAP[year] ?? Infinity);
}

/** Annual pay of an officer covered by the special rates: regular GS pay in years without them */
export async function lookupLeoSalary(
  year: number,
  locality: string,
  grade: number,
  step: number,
): Promise<number | null> {
  if (grade < LEO_MIN_GRADE) return null;
  if (!LEO_SUPPLEMENT[year]) return lookupSalary(year, locality, grade, step);
  const base = await lookupSalary(year, "GS", grade, step);
  return base == null ? null : leoSpecialRate(year, locality, base);
}
