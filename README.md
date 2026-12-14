# StrepLink

Heart Hackers built StrepLink for [Hack for Hearts 2026](https://hackathon.perthai.org/challenge) at the Perth AI Disrupt Summit on 12 December 2026. The prototype uses the event’s synthetic dataset to bring Strep A testing, result quality, recorded treatment and follow-up together in one dashboard.

At Mangrove Station, a fictional community in Western Australia (WA), the records show 16 tests in eight weeks, then none for the next two. Did testing stop, or did the reports stop coming in? A reviewer can inspect the weekly counts, compare activity across the region and include the gap in a surveillance report with a note about what to check.

## Research background

Group A Streptococcus (Strep A) infections can lead to acute rheumatic fever (ARF) and rheumatic heart disease (RHD), which disproportionately affect Aboriginal and Torres Strait Islander communities in Australia.

While point-of-care testing (PoCT) can reduce the time needed to obtain a result, reliable data are also important for understanding testing activity, treatment timing and follow-up.

StrepLink explores these challenges through:

- **Epidemiological surveillance**: testing activity, positivity, regional trends and reporting gaps.
- **Program evaluation**: descriptive comparisons of PoCT rollout and treatment timing.
- **Data quality**: diagnostic discrepancies, missing records and repeat testing.
- **Statistical modelling**: negative-binomial forecasting with prediction intervals.
- **Indigenous Data Sovereignty**: community authority over the use, interpretation and sharing of real community data.

### Research and technical documentation

- [Research & Design Rationale](RESEARCH.md)
- [References and Literature](REFERENCES.md)
- [Analytical Methods](docs/METHODS.md)
- [Clinical Workflow Diagrams](docs/STREPLINK_WORKFLOWS.md)

All analyses use the synthetic hackathon dataset and do not represent clinically validated findings.

## Screenshots

### Surveillance

<img width="1638" height="936" alt="111" src="https://github.com/user-attachments/assets/2300b4fc-71ad-4150-8a9d-9da85d6dcf44" />

### Point-of-care testing and program evaluation

<img width="1765" height="933" alt="222" src="https://github.com/user-attachments/assets/733c941f-67fc-47e1-9b1c-0be40aff9293" />

### Community-level forecasting

<img width="1550" height="931" alt="333" src="https://github.com/user-attachments/assets/7eb0b868-ddda-41d5-a147-062695e26700" />

### Data quality

<img width="1469" height="891" alt="4444" src="https://github.com/user-attachments/assets/bb7e94d0-7eb0-4321-876d-26496b7b6761" />

## What you can explore

| View | What you can do |
|---|---|
| **Surveillance** | Choose an area, date range and test method. Explore weekly or monthly trends, open a reporting gap and check the counts behind it. |
| **Review → Overview** | Compare point-of-care testing (PoCT) with laboratory culture. See test volume and positivity alongside hours from swab to result and days from visit to recorded treatment. |
| **Review → Data quality** | Inspect counts of invalid, indeterminate and aborted analyser runs. See how many repeats produced a valid result and how often final PoCT results differed from paired cultures. |
| **Review → Impact** | Compare changes in same-day treatment at clinics that introduced PoCT in December 2024 with changes at clinics with no recorded rollout. |
| **Follow-up and Reports** | Check referral and completion records alongside treatment. Select a reviewer role, edit the note and approve a shift handover or surveillance report for copying. |
| **Forecast** | Compare monthly counts of positive first results with model estimates and try a what-if scenario. Open **Story & map** to explore national testing patterns and synthetic register summaries independently of dashboard filters. |

Bronze, Silver and Gold are [challenge levels](docs/hack_for_hearts_2026_challenge_brief.md#5-challenge-levels) covering descriptive analysis, program evaluation and an open-ended extension. The separate [training workspace](http://127.0.0.1:5173/training) lets you reconcile eight fictional specimen pairs, import a synthetic CSV and simulate follow-up.

## Run locally

Use Node.js 22.12 or later with npm and Python 3.7 or later available as `python3`. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [StrepLink locally](http://127.0.0.1:5173/). On a fresh visit, Surveillance shows Western Australia for October and November 2025 across both methods. Choose **Review evidence** to inspect Mangrove Station or **Clear all** to see the national extract.

Both `npm run dev` and `npm run build` prepare the bundled data automatically using Python’s standard library. The [demo and verification guide](docs/HANDIN.md) covers filters, tests and build commands.

## Reading the data

The release contains **11,509 tests across 43 synthetic trial communities** from 1 January 2023 to 15 December 2025. Each test counts once, even if the analyser repeats a run. Positivity describes recorded tests and cannot establish population prevalence. Surveillance includes unresolved first results in its denominator. The Story map uses only valid first results.

The rollout comparison is descriptive. The exploratory negative-binomial model uses complete months through November 2025 to forecast positive first results for all of December. It excludes the partial December observations.

StrepLink has not been clinically validated or evaluated for time savings. An incomplete referral is a prompt to check the record. The dataset supplies no follow-up due dates. Any use of real community data would require community-led design and permission.

The [research rationale](RESEARCH.md) and [references](REFERENCES.md) explain the links between Strep A, acute rheumatic fever and rheumatic heart disease. The [workflow diagrams](docs/STREPLINK_WORKFLOWS.md) trace a test through follow-up. The [methods guide](docs/METHODS.md) explains the calculations, exclusions and forecast reproduction.

## Team - Heart Hackers

- Daehwan Yeo
- Manjeet Puntambekar
- Martin Dang
- MD Rakibul Islam Rakib
- Juzer Muhammad
- Kaushal S Suvarna

## Credits and licences

**Hack for Hearts synthetic dataset, Interfuze**, licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). As the [dataset guide](data/README.md) explains, Interfuze used fields from the SToPPING ARF data collection form with invented values. StrepLink joins and summarises the records using the [data dictionary](data/data_dictionary.csv). The [dataset licence](data/LICENSE) covers the Interfuze materials. This repository specifies no separate software licence for the original StrepLink application.

The WA map uses a simplified mainland outline from [Natural Earth 1:10m Admin 1, version 5.1.1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) ([public domain](https://www.naturalearthdata.com/about/terms-of-use/)). Markers are illustrative. Story & map requests OpenStreetMap tiles by default ([© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)). **Hide online basemap** switches to a local grid. See the [third-party notices](public/THIRD-PARTY-NOTICES.txt).

Codex assisted development and verification. Briefings and handovers use deterministic local rules and require no AI API key. Approvals stay in the browser and send no messages.
