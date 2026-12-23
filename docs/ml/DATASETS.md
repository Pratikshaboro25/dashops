# Dataset verification

Checked on 2026-12-21. The machine-readable version is `ml/datasets/registry.json`.
"Verified" means the licence was read on the original publisher's page. A secondary source (blog, aggregator, course page) never counts.

| Dataset | Licence found | Verified at source? | Status | Download script | What's needed to unblock |
| --- | --- | --- | --- | --- | --- |
| Online Retail II (UCI) | CC BY 4.0, read on the UCI dataset page | Yes | Approved, acquired and validated (2026-12-23) | Yes, HTTPS + SHA-256, or `--from-file` | Nothing |
| LaDe (Cainiao) | Apache-2.0, in the publisher's Hugging Face dataset card | Yes | Approved | Not yet (Phase 2, only if needed) | Nothing |
| Olist Brazilian e-commerce | CC BY-NC-SA 4.0 according to a course page | No | Blocked | No | Read the licence field on the Kaggle page while signed in |
| RentTheRunway / ModCloth fit data | CC BY 4.0 according to a data aggregator | No | Blocked | No | Read the licence on the authors' Kaggle page |
| Meituan INFORMS TSL data | None found | No | Blocked | No | Read the GitHub repository's LICENSE/README; ask maintainers if absent |
| Amazon Last Mile 2021 | CC BY-NC 4.0 reported | No | Not planned | No | Out of scope (route sequencing) |
| H&M Personalized Fashion (Kaggle) | Non-commercial/academic reported | No | Not planned | No | No return or delivery labels |
| DashOps simulated data | This repository | Yes | Approved | Generated (`npm run export:synthetic`) | Nothing |

## Online Retail II: acquisition status

- Source: https://archive.ics.uci.edu/dataset/502/online+retail+ii
- Citation: Chen, D. (2012). Online Retail II [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5CG6D
- File: `online_retail_ii.zip` (about 43.5 MB) from `https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip`
- Checksum: **recorded** `572e36277c2390fbfde10664750731e0a86f55e33470d91919085f0408e67bfb`, 45,622,418 bytes. The build environment couldn't reach archive.ics.uci.edu, so the official zip was supplied by the project owner on 2026-12-23 and registered with `--from-file` (recorded as manual in `checksums.lock.json`). Intake validation passed: two sheets, eight columns, 1,067,371 rows (matches the publisher), dates 2009-12-01 to 2011-12-09. A download from the source on another machine should produce the same checksum; the Data acquisition workflow can confirm it.
- Derived files committed under `public/models/demand-forecast/` (daily and hourly order counts, forecasts) are aggregates of this CC BY 4.0 dataset, attributed in the model card and README. Raw files are not committed.
- After recording, every download is compared against the lock; a mismatch deletes the file and fails. Manually supplied files are recorded with `"source": "manual"`, the official URL, acquisition time and size.

### How to supply it

Download only from the official page: https://archive.ics.uci.edu/dataset/502/online+retail+ii (button "Download", about 43.5 MB). The direct link the button uses is `https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip`. Keep the zip unmodified.

Any one of these works:
1. **Allow the host** for this project's sessions (claude.ai → Settings → Capabilities → allowed domains: `archive.ics.uci.edu`), then ask for the acquisition to be rerun. Best option: the file comes straight from the source.
2. **Attach the zip** to the chat unmodified. It is then registered with `--from-file` and recorded as manually supplied.
3. **On your own machine**, from the repository root:
   ```bash
   curl -L -o online_retail_ii.zip "https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip"
   cd ml
   python -m dashops_ml acquire online-retail-ii --from-file ../online_retail_ii.zip --record
   python -m dashops_ml validate-online-retail
   ```
   The file lands at `data/raw/online-retail-ii/online_retail_ii.zip` (git-ignored). Commit only `ml/datasets/checksums.lock.json`.

`validate-online-retail` must pass before any EDA or training. It checks the recorded checksum, the two sheets ("Year 2009-2010", "Year 2010-2011"), the eight columns, 1,067,371 rows in total, dates from 2009-12-01 to 2011-12-09, numeric quantity and price, and no missing invoice or stock code.

## Rules for derived artifacts

- Online Retail II (CC BY 4.0): derived data and model artifacts may be published with attribution and a note of changes.
- LaDe (Apache-2.0): include the licence notice with anything derived.
- Blocked datasets: nothing is downloaded, derived or published until they are verified.
