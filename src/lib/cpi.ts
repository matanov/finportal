/**
 * cpi.ts
 *
 * Consumer Price Index (CPI-U, all items, U.S. city average, not seasonally
 * adjusted) for each January, the month FEHB premiums and GS pay change.
 *
 * Source: BLS series CUUR0000SA0. Add the new January figure when BLS
 * publishes it in mid-February:
 *   https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0
 */

export const JANUARY_CPI: Record<number, number> = {
  2012: 226.665,
  2013: 230.28,
  2014: 233.916,
  2015: 233.707,
  2016: 236.916,
  2017: 242.839,
  2018: 247.867,
  2019: 251.712,
  2020: 257.971,
  2021: 261.582,
  2022: 281.148,
  2023: 299.17,
  2024: 308.417,
  2025: 317.671,
  2026: 325.252,
};

export const CPI_SERIES = Object.entries(JANUARY_CPI).map(([year, value]) => ({
  year: Number(year),
  value,
}));
