# StrepLink

**Hack for Hearts 2026 · Perth · Synthetic data for research demonstration**

StrepLink helps clinic managers understand changes in Strep A testing, positivity and time to treatment. Shift leads can check recorded referral statuses and approve a handover for the next shift. Research coordinators can trace test discrepancies to the underlying counts. [Demonstration guide](docs/HANDIN.md) · [Workflow diagrams](docs/STREPLINK_WORKFLOWS.md)

## Quick start

Use Node.js 22.12+, npm and Python 3 (`python3`). The checkout includes the official synthetic source files in `data/`.

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://127.0.0.1:5173/). Startup prepares the data locally. After installation, all analytics work offline. **Show online basemap** optionally requests street tiles from OpenStreetMap. To preview a production build, run `npm run build`, then `npm run preview`.

## Start with Surveillance

On a fresh visit, Surveillance opens on Western Australia, the last two complete calendar months and all test methods. Choose a region on the map or use **View as list**. The map keeps the WA regions in view while the summary, trends and reporting checks follow your selection. **All trial sites** keeps the dates and method. **Clear all** restores the full national extract.

Use **Apply filters** to confirm field edits. Selecting a region directly discards pending edits and uses the applied dates and method. Applied choices are restored in the same tab for this extract. Explicit URL parameters take priority, for example `/?region=R07&from=2025-10-01&to=2025-11-30&method=all`. Use `jurisdiction=all` for national coverage or `site=C028` for a community.

Under **Changes to review**, select **Review evidence** to inspect the weekly counts. Choose **Include gap in report**, select a reviewer and add local context. **Approve report** unlocks copying. This local template uses aggregate figures only. A gap can reflect service or reporting changes. It cannot establish infection levels.

**Review** opens Overview, Data quality and Impact. Surveillance, Overview, Data quality, Follow-up and Reports share the area, dates and test method. Moving chart focus leaves those filters alone. Impact uses fixed comparison cohorts.

## Forecast and Story

**Forecast** opens the community chart. An applied Surveillance community seeds the selection on the official release. You can choose any of the 43 national trial sites. Changing communities or what-if inputs here leaves observed filters, reporting checks and approvals unchanged.

- **Observed values** are monthly counts of positive first results by sample collection date, combining PoCT and laboratory culture. History covers complete months from January 2023 to November 2025. Surveillance also includes 188 tests with 67 first positives through 15 December when you select the full extract.
- **December 2025** is a full-month prediction. The model excludes the partial December observations. The diamond shows the expected count. Shading shows the model’s 80% and 95% prediction intervals, which omit uncertainty in fitted coefficients. The table separates observations from model estimates.
- **Backtest** uses a negative-binomial count model with a population offset, two seasonal harmonics, lagged counts and PoCT rollout status. Coefficients fitted before December 2024 stay fixed for 12 one-month-ahead evaluations with observed lags. The final forecast refits on all complete months. The what-if controls evaluate one hypothetical month at a time using the entered lags. They never add records to the extract.
- **Forecast → Story & map** shows the national trial, register, seasonality and scheduled-dose summaries. Choose an observed month, a measure and a community to inspect a trend or open its forecast. Map positivity uses valid first results. Surveillance’s default uses all first tests. The list is alphabetical and the coordinates are synthetic. Out-of-range counts call for checking records and cannot establish prevalence or risk.

The normal build uses the checked-in `forecastData.json` and `storyData.json` as separate modules in the application bundle. The generated manifest records their digests and the forecast cutoff. When a different observed source is detected, Forecast and Story keep the labelled reference release and ignore its Surveillance selection.

### Optional model reproduction

Only refitting needs NumPy. To regenerate both tracked JSON summaries from the bundled `data/` CSVs and inspect any differences, run the following from the repository root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy
.venv/bin/python forecast/model.py
.venv/bin/python forecast/story.py
git diff -- src/official/forecastData.json src/official/storyData.json
```

## What to explore

| Challenge level | Workflow |
| --- | --- |
| **Bronze · Overview** | Explore 11,509 tests across 43 synthetic trial communities by place, date and method. Focus one month or week across test counts, first-result positivity and median days to treatment. Compare PoCT and laboratory culture on the charts or in the table. The clinic briefing compares two complete months or summarises the selected dates. |
| **Silver · Impact and reliability** | Compare five December 2024 rollout clinics with five trial clinics with no rollout. Inspect treatment trends, acute rheumatic fever (ARF) links, analyser exceptions and reporting gaps relative to each community’s own history. |
| **Gold · Follow-up and handover** | Select **Review follow-up** from Overview to reconcile referrals in the same scope. Inspect completion flags, blank outcome comments and recorded treatment. Assign a reviewer, edit the handover note and approve the summary for copying. **Check the numbers** retains the PoCT repeat and culture review. |

The separate [training workspace](http://127.0.0.1:5173/training) offers an eight-episode exercise in specimen reconciliation, CSV import and simulated follow-up.

## Methods and limits

- **Test grain and dates.** Count each test once by clinic location and collection date. Group repeats and ARF links before joining. Coverage runs from 1 January 2023 to 15 December 2025. The last month is partial, and gaps can reflect service or reporting changes.
- **Reporting gaps.** Check two consecutive complete Monday–Sunday weeks without recorded tests across both methods. The preceding eight weeks must have at least eight tests across at least four active weeks. This baseline can precede the selected dates but must start on or after the first observed clinic visit. Only visits and samples recorded through the selected end date count. A subsequent visit is unnecessary. Each continuous gap appears once at its latest qualifying pair of weeks, with ties ordered by site code. These checks use visit dates. Other surveillance measures use sample collection dates.
- **Follow-up.** All 11,509 tested visits enter the review. Of 3,885 known referrals, 2,699 were marked complete and 1,186 incomplete. Completion uses all known referrals, including those with unknown outcomes. Treatment requires an explicit “Yes”. The extract contains only a flag for the presence of an outcome comment. No follow-up due dates are supplied.
- **Positivity.** Divide exact first detections by all selected tests, including unresolved results. Valid-final PoCT uses the repeat result when available. Culture is assessed separately.
- **Treatment.** Of 4,780 first-positive visits, 4,285 had documented treatment and a known delay from the visit. Their median delay was 0 days. The other 495 were recorded as untreated. The same-day proportion uses all first positives, giving 2,327/4,780 (48.7%). Swab to result measures a separate interval in hours.
- **Comparison.** Compare matched December–November periods before and after rollout. The rollout group’s increase in same-day treatment exceeded the controls’ increase by 37.53 percentage points. Seasonality, uptake and case mix limit causal interpretation. ARF counts include recorded links with onset 14–42 days after a visit. The undocumented follow-up cutoff precludes an incidence rate.

## Human approval and data governance

A coordinator checks test evidence before approving a data-quality handover. For a shift handover, a clinic manager or shift lead reviews locked figures and edits the administrative note. Changes to the source, scope, figures, role or note require fresh approval. Surveillance reports and shift handovers have separate local approval histories with the approved summary, role and time. Selecting another gap starts a new report draft. Approval covers the summary only. Clinic staff feedback is needed to validate the proposed workflow and any time savings.

**Indigenous Data Sovereignty.** Communities and outcomes in this dataset are fictional. For real Aboriginal or Torres Strait Islander community data, the relevant communities must determine who can access it, how it is interpreted and whether findings can be shared. Synthetic comparisons cannot support clinical decisions or rankings of real communities.

The CARE principles guide this work through collective benefit, authority to control, responsibility and ethics. Use synthetic data only. Keep decisions about interpretation and sharing under human review. The app provides no patient diagnosis or triage.

## Data, licensing and AI use

The [Natural Earth 1:10m Admin 1 outline](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) is a simplified WA mainland vector, version 5.1.1, [public domain](https://www.naturalearthdata.com/about/terms-of-use/). Markers are illustrative navigation controls for synthetic regions. They do not locate clinics or delineate administrative boundaries.

**Hack for Hearts synthetic dataset, Interfuze**, licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The original files are supplied intact. Preparation selects trial sites, joins records, normalises results and omits individual and instrument identifiers from the browser extract. [Dataset guide](data/README.md) · [Data dictionary](data/data_dictionary.csv) · [Dataset licence](data/LICENSE)

The dataset licence applies to the Interfuze materials. This release specifies no separate software licence for the original StrepLink application. Bundled dependencies have their own terms. [Third-party notices](public/THIRD-PARTY-NOTICES.txt)

Codex assisted development and verification. Calculations, briefings and handover templates use deterministic local rules and require no AI model key.

## Testing and verification

```sh
npm run test:data
npm test
npm run typecheck
npm run build
```

Tests cover source schemas and joins, denominators, dates, cohorts, missing values, reporting gaps, surveillance reports, approvals and training workflows. Forecast tests reconcile complete site-month observations, predictions, interval coverage and backtest errors. Data preparation writes a source manifest and 51 reference checks to `public/generated/`. These include the original 43 checks, seven follow-up scopes and the completion-only denominator check. [Demonstration and verification notes](docs/HANDIN.md)
