#!/usr/bin/env python3
"""
fehb-convert.py — OPM FEHB nationwide (fee-for-service) premiums -> one JSON.

Reads the original OPM files in src/data/raw/fehb/ and writes
src/data/fehb/ffs-premiums.json. Run it by hand once a year, after adding the
new year's file:

    uv run --with pdfplumber --with openpyxl --with xlrd scripts/fehb-convert.py

Sources (biweekly, non-postal rates):
  2013-2020  PDF rate charts            YYYY-fehb-ffs-premium-rates.pdf
  2021-2023  Public Use Files (rates)   YYYY-fehb-rates-puf.xls[x]
             (OPM's web rate tables for these years are empty)
  2024-      Excel rate charts          YYYY-fehb-ffs-premium-rates.xlsx

Plans are followed by enrollment code, which outlives name changes.

2012 comes from the 2013 chart: the total is its "2012 total" column, and the
employee share is the 2013 share minus its "change in employee payment".

Checks (any failure stops the script without writing):
  - government share + employee share = total premium
  - each chart's "previous year total" = the total in the previous year's file
"""
import json
import os
import re
import sys

import openpyxl
import pdfplumber
import xlrd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "src/data/raw/fehb")
OUT = os.path.join(ROOT, "src/data/fehb/ffs-premiums.json")

FIRST_CHART_YEAR, PUF_YEARS = 2013, (2021, 2022, 2023)
NUM = r"-?[\d,]*\.\d\d"
CELL = rf"(?:{NUM}|New Plan|-)"
PDF_ROW = re.compile(rf"^(.*?)\s*\b([0-9A-Z]{{2}}\d)\s+({CELL})\s+({NUM})\s+({NUM})\s+({NUM})\s+({CELL})\s")
PUF_RATE_TYPES = ("Non-Postal", "All Active Federal Employees (including Postal)")


# Enrollment-code prefix -> display name. A new nationwide plan needs a line here.
PLANS = {
    "10": "Blue Cross Blue Shield Standard",
    "11": "Blue Cross Blue Shield Basic",
    "13": "Blue Cross Blue Shield FEP Blue Focus",
    "31a": "GEHA High",
    "31b": "GEHA Standard",
    "34": "GEHA HDHP",
    "25b": "GEHA Elevate",
    "25a": "GEHA Elevate Plus",
    "45b": "MHBP Standard",
    "41b": "MHBP Value",
    "48a": "MHBP Consumer Option (HDHP)",
    "47a": "APWU High",
    "47b": "APWU Consumer Driven",
    "32a": "NALC High",
    "32b": "NALC Consumer Driven",
    "KMa": "NALC Value",
    "38a": "Rural Carrier High",
    "44a": "SAMBA High",
    "44b": "SAMBA Standard",
    "42a": "Compass Rose High",
    "42b": "Compass Rose Standard",
    "40a": "Foreign Service High",
    "43a": "Panama Canal Area High",
}


def plan_id(code):
    """104/105/106 are one plan option, 101/102/103 another: a = codes 1-3, b = 4-6."""
    pid = code[:2] + ("a" if code[2] in "123" else "b")
    return pid if pid in PLANS else code[:2]


def num(v):
    if isinstance(v, (int, float)):
        return round(float(v), 2)
    v = str(v or "").replace(",", "").replace("$", "").strip()
    return round(float(v), 2) if re.fullmatch(r"-?\d*\.?\d+", v) else None


def coverage(text):
    t = text.lower()
    return "plusOne" if "plus one" in t else "family" if "family" in t else "self"


def chart_pdf(path):
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for line in (page.extract_text() or "").split("\n"):
                m = PDF_ROW.match(line)
                if m:
                    label, code, *v = m.groups()
                    yield code, label, coverage(label), *map(num, v)


def chart_xlsx(path):
    for ws in openpyxl.load_workbook(path, data_only=True):
        for r in ws.iter_rows(values_only=True):
            code = str(r[2] or "").strip()
            if re.fullmatch(r"[0-9A-Z]{2}\d", code) and num(r[6]) is not None:
                yield code, f"{r[0]} | {r[1]}", coverage(str(r[4])), *map(num, r[5:10])


def puf(path):
    if path.endswith(".xls"):
        ws = xlrd.open_workbook(path).sheet_by_name("Rates")
        rows = [ws.row_values(i) for i in range(ws.nrows)]
    else:
        rows = openpyxl.load_workbook(path, data_only=True)["Rates"].iter_rows(values_only=True)
    for r in rows:
        if r[2] in PUF_RATE_TYPES and r[5] == "Biweekly":
            emp, gov = num(r[6]), num(r[7])
            code = f"{str(r[0]).strip()}{str(r[1]).strip()}"
            yield code, str(r[8]), coverage(str(r[4])), None, round(emp + gov, 2), gov, emp, None


def load():
    years, errors = {}, []
    year = FIRST_CHART_YEAR
    while True:
        found = [f for f in sorted(os.listdir(RAW)) if f.startswith(f"{year}-") and "plan-key" not in f]
        if not found:
            break
        path = os.path.join(RAW, found[0])
        reader = puf if year in PUF_YEARS else chart_pdf if path.endswith(".pdf") else chart_xlsx
        rows = {}
        for code, label, cov, prev, total, gov, emp, change in reader(path):
            rec = dict(label=label, cov=cov, prev=prev, total=total, gov=gov, emp=emp, change=change)
            if code in rows and rows[code] != rec:
                errors.append(f"{year} {code}: conflicting rows {rows[code]} / {rec}")
            rows[code] = rec
            if abs(gov + emp - total) > 0.011:
                errors.append(f"{year} {code}: {gov} + {emp} != {total}")
        years[year] = rows
        year += 1
    # Public Use Files also hold the HMOs: keep only codes seen in a nationwide chart
    ffs = {c for y, rows in years.items() if y not in PUF_YEARS for c in rows}
    checked = 0
    for y in years:
        years[y] = {c: r for c, r in years[y].items() if c in ffs}
        for c, r in years[y].items():
            before = years.get(y - 1, {}).get(c)
            if r["prev"] is not None and before:
                checked += 1
                if abs(r["prev"] - before["total"]) > 0.011:
                    errors.append(f"{y} {c} {r['label']}: previous total {r['prev']} but {y-1} file says {before['total']}")
    return years, errors, checked


if __name__ == "__main__":
    years, errors, checked = load()
    print({y: len(r) for y, r in years.items()}, f"{checked} year-to-year totals checked")
    if "--debug" in sys.argv:
        for c in sorted({c for r in years.values() for c in r}):
            print(c, {y: re.sub(r"\s+", " ", r[c]["label"])[:48] for y, r in years.items() if c in r})
        bad = [(y, c, r["change"], round(r["emp"] - years[y-1][c]["emp"], 2)) for y, rows in years.items()
               for c, r in rows.items() if r["change"] is not None and c in years.get(y-1, {})
               and abs(r["change"] - (r["emp"] - years[y-1][c]["emp"])) > 0.011]
        print("change-column mismatches", len(bad), bad[:40])
    if errors:
        sys.exit("\n".join(["CHECKS FAILED"] + errors))

    # 2012, from the 2013 chart
    years[2012] = {
        c: dict(r, total=r["prev"], emp=round(r["emp"] - r["change"], 2))
        for c, r in years[2013].items()
        if r["prev"] is not None
    }

    plans = {}
    for y in sorted(years):
        for c, r in years[y].items():
            pid = plan_id(c)
            if pid not in PLANS:
                sys.exit(f"{y} {c} {r['label']}: no display name, add it to PLANS")
            cov = plans.setdefault(pid, {}).setdefault(r["cov"], {})
            if y in cov:
                sys.exit(f"{y} {c}: two codes for {PLANS[pid]} {r['cov']}")
            cov[y] = [r["total"], r["emp"]]
    out = {
        "source": "OPM, FEHB premium rates for nationwide (fee-for-service) plans, biweekly, non-postal",
        "columns": ["total premium", "employee pays"],
        "firstYear": min(years),
        "lastYear": max(years),
        "plans": [{"id": pid, "name": name, "rates": plans[pid]} for pid, name in PLANS.items() if pid in plans],
    }
    text = json.dumps(out, indent=1)
    text = re.sub(r"\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]", r"[\1, \2]", text)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        f.write(text + "\n")
    print(f"Wrote {len(out['plans'])} plans to {os.path.relpath(OUT, ROOT)}")
