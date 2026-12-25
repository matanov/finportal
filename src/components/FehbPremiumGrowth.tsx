/**
 * FehbPremiumGrowth.tsx
 *
 * Pick a nationwide FEHB plan and see its premium by year.
 *   Growth view:  premium vs. GS pay in a locality, both indexed to the same
 *                 starting year, on a log scale (parallel lines = same growth).
 *                 Pay can be regular GS or law enforcement special rates.
 *                 A checkbox adds inflation (January CPI-U).
 *   Dollars view: what the employee and the government each pay, biweekly.
 */

import { useEffect, useState } from "react";
import localityData from "../data/localitycode-localityarea.json";
import { CPI_SERIES } from "../lib/cpi";
import {
  COVERAGES,
  LAST_FEHB_YEAR,
  PLANS,
  compareToPay,
  indexTo100,
  premiumHistory,
  type Coverage,
  type Measure,
  type YearValue,
} from "../lib/fehb";
import { FIRST_PAY_YEAR, LAST_PAY_YEAR, lookupSalary } from "../lib/payLookup";
import { lookupLeoSalary } from "../lib/leoPay";
import ErrorBoundary from "./ErrorBoundary";
import { ScaleToggle, WageLineChart, fmtPct, type Scale } from "./WageLineChart";

const LOCALITIES = Object.entries(localityData as Record<string, string>).sort((a, b) =>
  a[1].localeCompare(b[1]),
);
const PREMIUM_COLOR = "#C9A035";
const COMPARE_COLOR = "#2A7D9C";
const INFLATION_COLOR = "#64748b";
/** One grade and step stands in for "GS pay": raises within a locality are nearly the same for all */
const PAY_GRADE = 12;
const PAY_STEP = 1;

type PayType = "gs" | "leo";
const PAY_TYPES = {
  gs: { option: "General Schedule", name: "GS pay", lookup: lookupSalary },
  leo: { option: "GS law enforcement", name: "LEO pay", lookup: lookupLeoSalary },
};
/** Largest gap in annual growth still called "keeping pace" (0.1 pt) */
const PACE_TOLERANCE = 0.001;

/** Growth-view ticks (100 = starting year), finer when a short history barely moves */
const indexTicks = (max: number) =>
  max < 135
    ? [90, 100, 110, 120, 130, 140]
    : max < 220
      ? [75, 100, 125, 150, 175, 200, 225]
      : [50, 75, 100, 150, 200, 300, 400, 600];

const fmtBiweekly = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const fmtChange = (index: number) => {
  const change = Math.round(index - 100);
  return change === 0 ? "0%" : `${change > 0 ? "+" : "−"}${Math.abs(change)}%`;
};

function dollarTicks(max: number): number[] {
  const step = [25, 50, 100, 200, 250].find((s) => max / s <= 5) ?? 500;
  return Array.from({ length: Math.floor((max * 1.08) / step) + 1 }, (_, i) => i * step);
}

function Picker({
  id,
  label,
  value,
  onChange,
  basis,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  basis: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ flex: `1 1 ${basis}`, minWidth: 0 }}>
      <label
        htmlFor={id}
        style={{
          display: "block",
          fontSize: "0.75rem",
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: "#64748b",
          marginBottom: "0.25rem",
        }}
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: "100%",
          padding: "0.5rem 0.6rem",
          border: "1px solid #e2e8f0",
          borderRadius: "0.375rem",
          fontSize: "0.9rem",
          background: "#fff",
          color: "#1e293b",
          cursor: "pointer",
        }}
      >
        {children}
      </select>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div
        style={{
          fontSize: "0.7rem",
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: "#64748b",
        }}
      >
        {label}
      </div>
      <div
        style={{ fontSize: "1.15rem", fontWeight: 700, color: "#0F2244", fontVariantNumeric: "tabular-nums" }}
      >
        {value}
      </div>
    </div>
  );
}

export default function FehbPremiumGrowth() {
  return (
    <ErrorBoundary name="FEHB Premium Growth">
      <Inner />
    </ErrorBoundary>
  );
}

function Inner() {
  const [planId, setPlanId] = useState("10");
  const [coverage, setCoverage] = useState<Coverage>("self");
  const [measure, setMeasure] = useState<Measure>("employee");
  const [payType, setPayType] = useState<PayType>("gs");
  const [locality, setLocality] = useState("DCB");
  const [scale, setScale] = useState<Scale>("log");
  const [showInflation, setShowInflation] = useState(false);
  const [pay, setPay] = useState<YearValue[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const years = Array.from({ length: LAST_PAY_YEAR - FIRST_PAY_YEAR + 1 }, (_, i) => FIRST_PAY_YEAR + i);
    Promise.all(
      years.map((year) =>
        PAY_TYPES[payType]
          .lookup(year, locality, PAY_GRADE, PAY_STEP)
          .then((value) => (value == null ? null : { year, value }))
          .catch(() => null),
      ),
    ).then((found) => {
      if (!cancelled) setPay(found.filter((p): p is YearValue => p !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [locality, payType]);

  const plan = PLANS.find((p) => p.id === planId)!;
  const history = premiumHistory(planId, coverage);
  const first = history[0];
  const last = history[history.length - 1];
  const premium = history.map((p) => ({ year: p.year, value: p[measure] }));
  const comparison = pay && compareToPay(premium, pay);

  // Some localities were created after 2012: start both lines at the first shared year.
  const baseYear = comparison?.firstYear ?? first.year;
  const payIndexed = comparison
    ? indexTo100(pay!, baseYear).filter((p) => p.year <= last.year)
    : [];
  const premiumIndexed = indexTo100(premium, baseYear);
  const inflation = showInflation
    ? compareToPay(premium.filter((p) => p.year >= baseYear), CPI_SERIES)
    : null;
  const inflationIndexed = inflation
    ? indexTo100(CPI_SERIES, baseYear).filter((p) => p.year <= last.year)
    : [];

  const payName = PAY_TYPES[payType].name;
  const coverageLabel = COVERAGES.find((c) => c.value === coverage)!.label;
  const measureLabel = measure === "employee" ? "You pay" : "Total premium";
  const gap = comparison ? comparison.premiumCagr - comparison.payCagr : 0;
  const verdict =
    Math.abs(gap) <= PACE_TOLERANCE
      ? { text: `Keeping pace with ${payName}`, color: "#0F2244", bg: "#f1f5f9" }
      : gap > 0
        ? { text: `Rising faster than ${payName}`, color: "#991b1b", bg: "#fef2f2" }
        : { text: `Rising slower than ${payName}`, color: "#166534", bg: "#f0fdf4" };

  return (
    <div style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
        <Picker id="fehb-plan" label="Plan" value={planId} onChange={setPlanId} basis="240px">
          {PLANS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.lastYear < LAST_FEHB_YEAR ? ` (through ${p.lastYear})` : ""}
            </option>
          ))}
        </Picker>
        <Picker
          id="fehb-coverage"
          label="Coverage"
          value={coverage}
          onChange={(v) => setCoverage(v as Coverage)}
          basis="140px"
        >
          {COVERAGES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Picker>
        <Picker
          id="fehb-measure"
          label="Premium"
          value={measure}
          onChange={(v) => setMeasure(v as Measure)}
          basis="140px"
        >
          <option value="employee">What you pay</option>
          <option value="total">Total premium</option>
        </Picker>
        <Picker
          id="fehb-pay-type"
          label="Compare with pay"
          value={payType}
          onChange={(v) => setPayType(v as PayType)}
          basis="170px"
        >
          {Object.entries(PAY_TYPES).map(([value, t]) => (
            <option key={value} value={value}>
              {t.option}
            </option>
          ))}
        </Picker>
        <Picker id="fehb-locality" label="Pay locality" value={locality} onChange={setLocality} basis="240px">
          {LOCALITIES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Picker>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          marginBottom: "0.5rem",
        }}
      >
        <div style={{ fontWeight: 700, color: "#1e293b", fontSize: "0.95rem" }}>
          {plan.name}, {coverageLabel}
          {scale === "log" ? ` vs. ${payName}, growth since ${baseYear}` : ", biweekly premium"}
        </div>
        <ScaleToggle scale={scale} onChange={setScale} />
      </div>

      {scale === "log" ? (
        <WageLineChart
          scale="log"
          ariaLabel={`${plan.name} premium growth compared with ${payName} growth since ${baseYear}`}
          ticks={indexTicks(Math.max(...[...premiumIndexed, ...payIndexed, ...inflationIndexed].map((p) => p.value)))}
          formatTick={fmtChange}
          formatValue={fmtChange}
          series={[
            {
              label: measureLabel,
              color: PREMIUM_COLOR,
              points: premiumIndexed.map((p) => ({
                ...p,
                note: `${fmtBiweekly(premium.find((q) => q.year === p.year)!.value)} biweekly`,
              })),
            },
            ...(payIndexed.length ? [{ label: payName, color: COMPARE_COLOR, points: payIndexed }] : []),
            ...(inflationIndexed.length
              ? [{ label: "Inflation", color: INFLATION_COLOR, dashed: true, points: inflationIndexed }]
              : []),
          ]}
        />
      ) : (
        <WageLineChart
          scale="linear"
          ariaLabel={`${plan.name} biweekly premium by year, employee and government shares`}
          ticks={dollarTicks(Math.max(...history.map((p) => Math.max(p.government, p.employee))))}
          formatTick={(n) => `$${n}`}
          formatValue={fmtBiweekly}
          series={[
            {
              label: "Gov't pays",
              color: COMPARE_COLOR,
              points: history.map((p) => ({ year: p.year, value: p.government })),
            },
            {
              label: "You pay",
              color: PREMIUM_COLOR,
              points: history.map((p) => ({
                year: p.year,
                value: p.employee,
                note: `${fmtPct(p.employee / p.total, 0)} of the total`,
              })),
            },
          ]}
        />
      )}

      {scale === "log" && (
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            margin: "0.25rem 0 0.5rem",
            fontSize: "0.85rem",
            fontWeight: 600,
            color: "#1e293b",
            cursor: "pointer",
          }}
        >
          <input type="checkbox" checked={showInflation} onChange={(e) => setShowInflation(e.target.checked)} />
          Show inflation
        </label>
      )}

      <p style={{ fontSize: "0.8rem", color: "#64748b", margin: "0.25rem 0 0" }}>
        {scale === "log"
          ? `${showInflation ? "All" : "Both"} lines start at 0% in ${baseYear}. Log scale: equal percentage growth draws parallel lines, so a widening gap means premiums are outrunning pay. ${payName} is a GS-${PAY_GRADE} Step ${PAY_STEP} salary.${payType === "leo" ? " Law enforcement pay matches regular GS pay through 2025, then uses OPM's 2026 special rates for covered law enforcement personnel." : ""}${showInflation ? " Inflation is the CPI-U, January to January." : ""}`
          : "Dollar scale: the two shares add up to the total premium."}
      </p>

      <div style={{ marginTop: "1rem" }}>
        {comparison && (
          <div
            style={{
              display: "inline-block",
              background: verdict.bg,
              color: verdict.color,
              fontWeight: 700,
              fontSize: "0.85rem",
              padding: "0.3rem 0.75rem",
              borderRadius: "999px",
              marginBottom: "0.75rem",
            }}
          >
            {verdict.text}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "1rem" }}>
          <Stat label={`${measureLabel}, ${first.year}`} value={fmtBiweekly(first[measure])} />
          <Stat label={`${measureLabel}, ${last.year}`} value={fmtBiweekly(last[measure])} />
          {comparison && (
            <>
              <Stat
                label={`Premium growth / yr, ${comparison.firstYear}–${comparison.lastYear}`}
                value={fmtPct(comparison.premiumCagr, 1)}
              />
              <Stat
                label={`${payName} growth / yr, ${comparison.firstYear}–${comparison.lastYear}`}
                value={fmtPct(comparison.payCagr, 1)}
              />
            </>
          )}
          {scale === "log" && inflation && (
            <Stat
              label={`Inflation / yr, ${inflation.firstYear}–${inflation.lastYear}`}
              value={fmtPct(inflation.payCagr, 1)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
