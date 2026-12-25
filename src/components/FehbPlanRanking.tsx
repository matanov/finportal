/**
 * FehbPlanRanking.tsx
 *
 * Bar ranking of nationwide FEHB plans by average yearly premium growth.
 * Only plans offered in both the first and the latest year are ranked.
 */

import { useState } from "react";
import { COVERAGES, LAST_FEHB_YEAR, rankPlans, rankingStart, type Coverage, type Measure } from "../lib/fehb";
import ErrorBoundary from "./ErrorBoundary";
import { fmtPct } from "./WageLineChart";

const money = (n: number) => `$${n.toFixed(2)}`;

function Toggle<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{ display: "inline-flex", border: "1px solid #e2e8f0", borderRadius: "0.375rem", overflow: "hidden" }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          style={{
            padding: "0.35rem 0.7rem",
            fontSize: "0.8rem",
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
            background: o.value === value ? "#0F2244" : "#fff",
            color: o.value === value ? "#fff" : "#64748b",
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function FehbPlanRanking() {
  return (
    <ErrorBoundary name="FEHB Plan Ranking">
      <Inner />
    </ErrorBoundary>
  );
}

function Inner() {
  const [coverage, setCoverage] = useState<Coverage>("self");
  const [measure, setMeasure] = useState<Measure>("employee");
  const plans = rankPlans(coverage, measure);
  const max = Math.max(...plans.map((p) => p.cagr));
  const from = rankingStart(coverage);

  return (
    <div style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
      <div style={{ fontWeight: 700, color: "#1e293b", fontSize: "0.95rem", marginBottom: "0.75rem" }}>
        Average premium growth per year, {from}–{LAST_FEHB_YEAR}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1.25rem" }}>
        <Toggle label="Coverage" options={COVERAGES} value={coverage} onChange={setCoverage} />
        <Toggle
          label="Premium"
          options={[
            { value: "employee", label: "What you pay" },
            { value: "total", label: "Total premium" },
          ]}
          value={measure}
          onChange={setMeasure}
        />
      </div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.7rem" }}>
        {plans.map((p) => (
          <li key={p.id} style={{ margin: 0 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                columnGap: "0.75rem",
                fontSize: "0.82rem",
                color: "#1e293b",
              }}
            >
              <span style={{ fontWeight: 600 }}>{p.name}</span>
              <span style={{ color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                {money(p.start)} → {money(p.end)}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    width: `${Math.max((p.cagr / max) * 100, 1)}%`,
                    height: "10px",
                    borderRadius: "0 4px 4px 0",
                    background: "#2A7D9C",
                  }}
                />
              </div>
              <span
                style={{
                  width: "3.2rem",
                  textAlign: "right",
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "#0F2244",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {fmtPct(p.cagr, 1)}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <p style={{ fontSize: "0.8rem", color: "#64748b", margin: "1rem 0 0" }}>
        Biweekly premiums. Plans that started after {from} or have since closed are not ranked.
        {coverage === "plusOne" ? " Self Plus One was first offered in 2016." : ""}
      </p>
    </div>
  );
}
