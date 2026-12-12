# StrepLink

**Hack for Hearts 2026 · Perth · Synthetic data for research demonstration**

StrepLink helps clinic managers understand changes in Strep A testing, positivity and time to treatment. Shift leads can check recorded referral statuses and approve a handover for the next shift. Research coordinators can trace test discrepancies to the underlying counts. [Demonstration guide](docs/HANDIN.md) · [Workflow diagrams](docs/STREPLINK_WORKFLOWS.md)

## Quick start

Use Node.js 22.12+, npm and Python 3 (`python3`). The checkout includes the official synthetic source files in `data/`.

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://127.0.0.1:5173/). Startup prepares the data locally. After installation, the dashboard works offline. To preview a production build, run `npm run build`, then `npm run preview`.

## What to explore

| Challenge level | Workflow |
| --- | --- |
| **Bronze · Overview** | Explore 11,509 tests across 43 synthetic trial communities by place, date and method. Focus one month or week across test counts, first-result positivity and median days to treatment. Compare PoCT and laboratory culture on the charts or in the table. The clinic briefing compares two complete months or summarises the selected dates. |
| **Silver · Impact and reliability** | Compare five December 2024 rollout clinics with five trial clinics with no rollout. Inspect treatment trends, acute rheumatic fever (ARF) links, analyser exceptions and reporting gaps relative to each community’s own history. |
| **Gold · Follow-up and handover** | Select **Review follow-up** from Overview to reconcile referrals in the same scope. Inspect completion flags, blank outcome comments and recorded treatment. Assign a reviewer, edit the handover note and approve the summary for copying. **Check the numbers** retains the PoCT repeat and culture review. |

The separate [training workspace](http://127.0.0.1:5173/training) offers an eight-episode exercise in specimen reconciliation, CSV import and simulated follow-up.

## Methods and limits

- **Test grain and dates.** Count each test once by clinic location and collection date. Group repeats and ARF links before joining. Coverage runs from 1 January 2023 to 15 December 2025. The last month is partial, and gaps can reflect service or reporting changes.
- **Follow-up.** All 11,509 tested visits enter the review. Of 3,885 known referrals, 2,699 were marked complete and 1,186 incomplete. Completion uses all known referrals, including those with unknown outcomes. Treatment requires an explicit “Yes”. The extract contains only a flag for the presence of an outcome comment. No follow-up due dates are supplied.
- **Positivity.** Divide exact first detections by all selected tests, including unresolved results. Valid-final PoCT uses the repeat result when available. Culture is assessed separately.
- **Treatment.** Of 4,780 first-positive visits, 4,285 had documented treatment and a known delay from the visit. Their median delay was 0 days. The other 495 were recorded as untreated. The same-day proportion uses all first positives, giving 2,327/4,780 (48.7%). Swab to result measures a separate interval in hours.
- **Comparison.** Compare matched December–November periods before and after rollout. The rollout group’s increase in same-day treatment exceeded the controls’ increase by 37.53 percentage points. Seasonality, uptake and case mix limit causal interpretation. ARF counts include recorded links with onset 14–42 days after a visit. The undocumented follow-up cutoff precludes an incidence rate.

## Human approval and data governance

A coordinator checks test evidence before approving a data-quality handover. For a shift handover, a clinic manager or shift lead reviews locked figures and edits the administrative note. Changes to the source, scope, figures, role or note require fresh approval. The official workspace records the approved summary, role and time on the device. Approval covers the summary only. Clinic staff feedback is needed to validate the proposed workflow and any time savings.

**Indigenous Data Sovereignty.** Communities and outcomes in this dataset are fictional. For real Aboriginal or Torres Strait Islander community data, the relevant communities must determine who can access it, how it is interpreted and whether findings can be shared. Synthetic comparisons cannot support clinical decisions or rankings of real communities.

## Data, licensing and AI use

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

Tests cover source schemas and joins, denominators, dates, cohorts, missing values, approvals and training workflows. Data preparation writes a source manifest and 51 reference checks to `public/generated/`. These include the original 43 checks, seven follow-up scopes and the completion-only denominator check. [Demonstration and verification notes](docs/HANDIN.md)
