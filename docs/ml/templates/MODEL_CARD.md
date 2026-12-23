# Model card: <model_id> v<MAJOR.MINOR.PATCH>

| Field | Value |
| --- | --- |
| Method type | ml / statistical-simulation / optimisation / generative-ai |
| Status | candidate / promoted / rejected |
| Owner | |
| Code commit | |
| Artifact | `public/models/<model_id>/<version>/artifact.json` |
| Evaluation report | `ml/reports/<model_id>/<version>/evaluation.json` |
| Pre-registration | `docs/ml/PREREGISTRATION.md#...` |

## What it predicts and for whom
One paragraph: target, unit, horizon, which DashOps decision or page uses it.

## What it may not decide
List the decisions it can't change. Every model: it can't remove a failed rule check, skip the evidence gate or turn Hold into Launch.

## Training data
| Dataset | Data label | Licence | Checksum | Rows | Period |
| --- | --- | --- | --- | --- | --- |

## Features
| Feature | Known at prediction time? | Source |
| --- | --- | --- |

## Results on the untouched test set
| Model | Primary metric | Secondary metrics |
| --- | --- | --- |
| Baseline | | |
| Candidate | | |
Pre-registered minimum improvement: … Met? yes / no.

## Calibration or uncertainty

## Known failure cases and limitations
Including domain transfer: what this result does and doesn't say about Indian fashion quick commerce.

## Monitoring
Feature ranges recorded in the artifact; what happens on missing, invalid or out-of-range inputs.
