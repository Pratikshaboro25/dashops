# Evaluation report: <model_id> v<version>

Each report is written as `ml/reports/<model_id>/<version>/evaluation.json` (read by the promotion gate) plus this human-readable page.

## Required JSON fields (checked by `ml/dashops_ml/promotion.py`)

```json
{
  "model_id": "demand-forecast",
  "model_version": "0.1.0",
  "primary_metric": "MASE",
  "lower_is_better": true,
  "baseline_score": null,
  "candidate_score": null,
  "min_relative_improvement": 0.10,
  "preregistration_ref": "docs/ml/PREREGISTRATION.md#1-daily-demand-forecast",
  "test_set_untouched": true,
  "leakage_checks_passed": true,
  "calibration_or_coverage_ok": true
}
```
The `null` scores are placeholders: fill them only from the pipeline's output.

## Human-readable sections
1. Data: dataset, checksum, periods, rows in each split.
2. Baselines and candidate: settings, seed.
3. Results on validation (used for choices) and on test (opened once), in separate tables.
4. Calibration or coverage.
5. Errors: where the model is worst, and what that would cost operationally.
6. Promotion decision: the gate's output, verbatim.
7. Deviations from the pre-registration, if any.
