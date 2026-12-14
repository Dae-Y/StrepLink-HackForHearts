# StrepLink methods

These definitions apply to the [Interfuze synthetic release](../data/README.md) used in the [demonstration](HANDIN.md). The separate training workspace uses its own specimen records.

## From visits to tests

[Data preparation](../scripts/prepare.py) checks the [dictionary](../data/data_dictionary.csv) and builds one row per test. Of 12,567 clinic visits, 11,509 were eligible and each had one test. These counts cover 43 trial communities from 1 January 2023 to 15 December 2025. A person can have several visits.

- Join `gas_tests` to `gas_visits` on `visit_id`. Use the clinic’s `community_id` and its region, irrespective of residence. Keep trial sites only. Duplicate test IDs, multiple tests for one visit or a test on an ineligible visit stop preparation.
- Join `gas_treatment` and `gas_outcomes` separately by visit. Set aside ambiguous rows with duplicate visit or record keys. Keep the test and flag the conflicting referral or completion status. Missing records stay unknown.
- Group `gas_poct_runs` by `test_id` and check the visit, run sequence and results. There were 5,922 point-of-care tests (PoCT) and 278 repeat runs, giving 6,200 runs in total. The [HL7 messages](../data/README_POCT_HL7.md) describe the same runs. The remaining 5,587 tests used laboratory culture.
- Group acute rheumatic fever (ARF) episodes by `preceding_gas_visit_id` before joining. Count a link when onset falls 14–42 days after that visit, inclusive.

The browser extract omits individual and instrument identifiers, raw messages and free text. For outcome comments it carries only a flag indicating whether any text remains after trimming whitespace.

## Results and timing

Use the clinic-local sample collection date, including both endpoints of the selected period. Weeks start on Monday. Charts mark partial periods. The clinic briefing compares two complete calendar months when those are the entire selection. Otherwise it summarises the selected dates.

| Measure | Calculation |
|---|---|
| Surveillance and default Overview positivity | Count `Strep A detected` in `result_1` and divide by all selected tests. Invalid, indeterminate and aborted results stay in the denominator without counting as negatives. |
| Valid first or final PoCT positivity | Divide detections by valid results (detected or not detected) at that stage. Final uses `result_2_if_repeat` when present, otherwise `result_1`. These options change PoCT positivity in Overview. Laboratory-only tests, treatment measures and the briefing keep their first-result rules. |
| Culture agreement | Compare a valid final PoCT result with a valid `lab_culture_result` only when `sample_sent_to_lab` is Yes. Count samples never sent and expected cultures absent from the file separately. Culture never replaces an unresolved PoCT result. |
| Swab to result | Median of known, non-negative `result_turnaround_hours` across selected tests. |
| Visit to treatment | Median `days_to_treatment` for first-positive visits with `treated_for_gas_skin_infection` marked Yes and a known delay. A recorded zero means same day. Missing times contribute no value. |
| Same-day treatment | Divide documented day-zero treatments among first-positive visits by **all** first-positive visits, including untreated visits and those with missing information. The treatment date gives no time of day. |

In the full extract, 4,285 of 4,780 first-positive visits have documented treatment and a known delay. Their median is zero days. The other 495 are recorded as untreated. This explains how the median can be zero when only 2,327 of all 4,780 first-positive visits (48.7%) have same-day treatment recorded.

## Weekly checks

[Weekly flags](../src/official/silver.ts) use complete Monday–Sunday weeks by **clinic visit date**. Both the visit and the collection must fall on or before the selected end date. A later visit is unnecessary.

**Reporting gaps** require both methods in scope and two consecutive weeks in the selection with zero recorded tests. The preceding eight complete weeks must contain at least eight tests across at least four active weeks. This baseline can precede the selection but must start on or after the clinic’s first visit with a recorded test. Each continuous gap appears once at its latest qualifying pair, newest first, with ties ordered by site code.

**Review evidence** shows the ten weekly counts, baseline total, active weeks and weekly mean, plus counts for the community, region and jurisdiction during the gap. Check service activity and the reporting feed. The gap alone cannot establish infection levels or clinic performance.

**Data quality** flags invalid, indeterminate and aborted runs together as a share of PoCT runs. It checks collection deviations separately as a share of tests. By default each check requires at least 10 runs or tests and a share of at least 10%. Both thresholds are adjustable independently of the gap rule. **Inspect** shows dates, counts, the rule and source fields. Totals include exceptions below the thresholds.

## Rollout comparison

Impact uses both methods and fixed cohorts regardless of filters. Five clinics started PoCT on 1 December 2024. Five comparison clinics have no rollout date. Compare December 2023–November 2024 with December 2024–November 2025. Subtract the comparison group’s change in same-day treatment from the rollout group’s change, using pooled first-positive visits in each period. The seasonal sensitivity check weights each month equally when every month has a denominator.

Seasonality, uptake and case mix can influence the difference. The comparison cannot establish a causal effect. Impact counts only ARF links from first-positive visits. The register has no documented date through which follow-up is complete, so these links cannot support an incidence estimate.

## Follow-up and approval

[Follow-up](../src/official/followUpRecords.ts) starts with all tested visits. Of 8,810 visits with `follow_up_completed` marked No, 7,624 had no referral. Only the 1,186 with `referred_for_follow_up` marked Yes count as incomplete. Completion is 2,699 of 3,885 known referrals. An unknown or conflicting outcome stays in the referral denominator. The source supplies no due dates, so the app cannot determine whether follow-up is overdue.

Reports and shift handovers keep figures read-only. A clinic manager or shift lead role, a non-empty note and approval are required to copy the draft. Changing the source, filters, figures, role or note requires fresh approval. Selecting another gap starts a new report. Each workflow shows its own local history with the scope, role, time and approved text.

The coordinator handover under **Check the numbers** allows editing the whole summary. It records the scope, rule, positivity mode, source and time without a role selector. Browser storage must be available to save approvals. If clipboard access fails, the approved text is available for manual copying. Local history provides no identity verification or tamper protection. Approval neither updates records nor sends referrals.

## Forecast and Story

The [forecast model](../forecast/model.py) counts positive first results by community and collection month across both methods. The history covers January 2023 to November 2025. Surveillance and the [Story](../forecast/story.py) trial totals include another 188 tests with 67 positive first results from 1–15 December. The **December 2025 forecast covers the whole month** and excludes those partial observations.

The negative-binomial regression uses a log population offset, annual and half-yearly seasonal terms and an indicator for whether PoCT has started. It applies `log1p` to the previous month’s count and to the mean of up to three preceding months. Each community enters the fit the month after its first visit. Months without recorded positives contribute zero, so changes in testing or reporting can influence the forecast.

### Backtest and prediction intervals

The backtest fits the model through November 2024 and holds the coefficients and dispersion fixed. Each prediction from December 2024 to November 2025 looks one month ahead using observed counts from preceding months.

Mean absolute errors cover the same 516 community-months for the model and three baselines — last month’s count, the same month a year earlier and population multiplied by the calendar month’s pooled training rate. The separate classification scores test whether counts exceed each community’s pre-backtest median.

The final fit uses all eligible complete months through November 2025. The diamond marks December’s expected count. The 80% and 95% intervals describe count variation under the fitted model and omit coefficient uncertainty. A November count outside its 95% backtest interval prompts a check of local records and testing volume. It cannot establish an outbreak.

### Filters and reference data

Forecast and Story use the bundled national release. A selected Surveillance community can initialise Forecast when the source fingerprint matches. If it differs, the app shows a warning and ignores that selection. Exploring another community leaves dashboard filters and approvals unchanged. What-if controls evaluate one hypothetical month without adding observations or feeding predictions into later months.

The Story map covers complete months only. It divides positives by valid first results for positivity and by the synthetic population served for positives per 1,000. Neither measures infection prevalence. The map starts with online tiles and falls back to a local grid if the initial tiles fail to load.

Story compares the fitted seasonal pattern with register onset counts relative to their monthly mean. Its program comparisons divide doses given by doses scheduled before and after the start year, excluding that year, without a control group.

### Optional model reproduction

Normal builds import [forecastData.json](../src/official/forecastData.json) and [storyData.json](../src/official/storyData.json). Only refitting needs NumPy. To regenerate both files from the bundled CSVs, run these commands from the repository root in a POSIX shell. They overwrite the two tracked summaries.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy
.venv/bin/python forecast/model.py
.venv/bin/python forecast/story.py
git diff -- src/official/forecastData.json src/official/storyData.json
```

Run [the data checks](HANDIN.md#verification) to compare the summaries with the observed release.
