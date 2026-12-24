"""Command line: python -m dashops_ml <command>."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .acquire import AcquisitionError, acquire
from .promotion import decide_file
from .registry import load_registry
from .sql import build_warehouse, run_query


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="dashops_ml")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("registry", help="list datasets and whether they may be downloaded")
    a = sub.add_parser("acquire", help="download and checksum-verify an approved dataset")
    a.add_argument("dataset_id")
    a.add_argument("--record", action="store_true", help="record the checksum when none exists yet")
    a.add_argument("--from-file", type=Path, default=None, help="use a file you downloaded from the official source")
    sub.add_parser("validate-online-retail", help="check the acquired Online Retail II file against its published description")
    sub.add_parser("build-warehouse", help="rebuild data/warehouse/dashops.duckdb")
    t = sub.add_parser("train-demand", help="pre-registered demand forecasting: validation, one test pass, artifacts")
    t.add_argument("--no-ets", action="store_true")
    q = sub.add_parser("query", help="run a saved query from sql/queries")
    q.add_argument("name")
    pc = sub.add_parser("promote-check", help="apply the model-promotion gate to an evaluation report (JSON)")
    pc.add_argument("report", type=Path)
    args = p.parse_args(argv)

    if args.cmd == "registry":
        for d in load_registry().values():
            print(f"{d.id:30} {d.raw['status']:30} licence={d.raw['licence']!r} downloadable={d.downloadable}")
    elif args.cmd == "acquire":
        try:
            for path in acquire(args.dataset_id, record=args.record, from_file=args.from_file):
                print(f"ok {path}")
        except AcquisitionError as e:
            print(f"refused: {e}", file=sys.stderr)
            return 2
    elif args.cmd == "validate-online-retail":
        from .intake import validate_online_retail

        report = validate_online_retail()
        for line in report.lines():
            print(line)
        return 0 if report.ok else 1
    elif args.cmd == "build-warehouse":
        for table, n in build_warehouse().items():
            print(f"{table}: {n} rows")
    elif args.cmd == "train-demand":
        from .forecast import train_demand

        ev = train_demand(with_ets=not args.no_ets)
        for m in ("seasonal_naive", "moving_average", "ets", "lgbm"):
            if m in ev["test"]:
                o = ev["test"][m]["overall"]
                print(f"test {m:15} MAE {o['MAE']:.2f} RMSE {o['RMSE']:.2f} WAPE {o['WAPE']:.3f} MASE {o['MASE']:.3f}")
        print("baseline:", ev["baseline"], "| selected:", ev["selected_model"])
        for c, d in ev["promotion"].items():
            print(c, "PROMOTE" if d["promote"] else "DO NOT PROMOTE", "-", "; ".join(d["reasons"]))
    elif args.cmd == "query":
        print(run_query(args.name).to_string(index=False))
    elif args.cmd == "promote-check":
        d = decide_file(args.report)
        print(("PROMOTE" if d.promote else "DO NOT PROMOTE") + ": " + "; ".join(d.reasons))
        return 0 if d.promote else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
