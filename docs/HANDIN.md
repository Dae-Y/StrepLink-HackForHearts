# StrepLink demo and verification

Follow the [local setup](../README.md#run-locally) first. The examples use the [Hack for Hearts synthetic dataset, Interfuze](../data/README.md), licensed under [CC BY-NC 4.0](../data/LICENSE). Use fictional information in all notes.

## One-minute surveillance demo

1. Start on [Surveillance with the WA filters](http://127.0.0.1:5173/?jurisdiction=WA&from=2025-10-01&to=2025-11-30&method=all). The 117 tests cover ten communities in October and November 2025. Under **Changes to review**, open **Review evidence**. Mangrove Station recorded 16 tests across seven of the preceding eight weeks, then none from 17 to 30 November.
2. Select **Include gap in report**. The report keeps the WA totals and names the community and gap dates separately. Select **Clinic manager** and edit **Local context and suggested checks**. Try “Check the clinic log against the reporting feed for both weeks.” Choose **Approve report** and **Copy report**. Changing the note or role requires fresh approval.
3. Return to **Surveillance** and select **WA Region B (R07)** on the map or list. Choose **View all changes → Verify test results**. Two of ten comparable pairs differed. Close the drawer and select **Follow-up** to check six referrals marked incomplete. **Reports** now uses the new region and drops the Mangrove Station gap.

## Using the filters

On a phone, use the bottom navigation and open **Filters** on Surveillance. Choose **Apply filters** to confirm field edits. Selecting a region on the WA map or via **View as list** discards pending edits and keeps the applied dates and method. The map retains the other WA regions for context. **All trial sites** clears geography only. **Clear all** restores the full national extract.

Surveillance, Overview, Data quality, Follow-up and Reports share the applied area, dates and method. Changing chart focus leaves these filters alone. Impact uses fixed cohorts. [Forecast and Story](METHODS.md#forecast-and-story) use separate national summaries.

The same tab remembers applied filters for this extract when session storage is available. Valid URL parameters take priority. Try [WA Region B](http://127.0.0.1:5173/?region=R07&from=2025-10-01&to=2025-11-30&method=all), or replace `region=R07` with `jurisdiction=all` for national coverage or `site=C028` for Mangrove Station.

## Forecast and Story demo

1. Open **Forecast** and choose **Mangrove Station (C028 · R08)**. November 2025 had four positive first results. The full December estimate is 5.1 positive tests with a 95% prediction interval of 1–10. The model excludes December’s partial records and cannot explain the November reporting gap.
2. Expand **View data as a table**. The December row has no observed count. Compare the model’s predictions against the baselines across 516 held-out community-months. Expand **Classification scores and what-if forecast** and change the month or population to test a scenario.
3. Open **Story & map**, move the national map between observed months and choose **Boab Hill** from the list. **Open its forecast** goes to that NT community. Return to **Surveillance** to check that the applied WA filters are intact.

## 30-second Bronze demo

Open **Review → Overview** and select **WA Region B (R07)**. Leave all communities and test methods selected. Open **Date range**, choose **Last two complete months**, then **Apply dates**. The bundled source ends on 15 December 2025, so this selects October and November.

> Positive first results doubled from 7 to 14 as testing rose from 15 to 29 tests. Positivity moved from 46.7% to 48.3%. These records alone cannot tell us whether community infections increased. Among treated first-positive visits with a known delay, the median was zero days in both months. Same-day treatment was recorded for 4 of 7 first-positive visits in October and 12 of 14 in November.

Point to November on any chart or use **Month in focus**. All three measures follow that month. **View series data** shows both months and their denominators. Select **Clear all** to return to 11,509 tests.

## 30-second Gold demo

1. On **Review → Overview**, select **WA Region B (R07)** and apply **Last two complete months**. Choose **Review follow-up**. The handover covers all communities and both methods from 1 October to 30 November 2025.
2. Of 44 tested visits, 21 had a referral, 15 were marked complete and 6 incomplete. Select **Marked incomplete**. All six had treatment recorded and a blank outcome comment. The extract supplies no follow-up due dates.
3. Close the evidence, select **Shift lead** and choose **Prepare handover**. Edit the note, choose **Approve handover**, then **Copy handover**. **Local approval history** records the role, time and approved summary. Editing the note requires fresh approval.

## Two-minute laptop demo

Open **Review → Overview** and select **Clear all** to restore all dates, both methods and the default positivity rule.

| Time | Walkthrough |
| --- | --- |
| **0:00–0:25** | On **Overview**, point to 11,509 tests and focus a month across all three charts. The full-period median delay was 0 days among 4,285 treated first-positive visits with a known delay. Same-day treatment was recorded for 2,327 of all 4,780 first-positive visits. |
| **0:25–0:55** | Select **Impact**. Five clinics started PoCT in December 2024 and five trial clinics had no rollout date. Documented same-day treatment went from 48/185 to 125/188 at rollout clinics and from 63/211 to 71/216 at controls. The difference between these changes is +37.53 percentage points. This describes the synthetic cohort. Testing uptake and case mix may also have changed. |
| **0:55–1:25** | Return to **Overview → Check the numbers**. Switch PoCT positivity from **All first tests** (2,419/5,922), through **Valid first results** (2,419/5,644), to **Valid final results** (2,524/5,892). Show how 248 of the 278 unresolved first tests recovered after repeat. |
| **1:25–1:45** | In the same evidence drawer, inspect culture reconciliation. Of 1,803 comparable pairs, 57 differed. Expand **Source columns and exclusions**. The 4,089 samples marked **Not sent** do not enter the comparison. A coordinator would check the source records before interpreting a difference. |
| **1:45–2:00** | Select **Handover**, edit the aggregate summary and choose **Approve handover → Copy handover**. Open **Local approval history** to show the recorded time and scope. This coordinator handover has no reviewer role selector. |

For questions about reporting reliability, open **Data quality** and inspect a community’s flagged week. The drawer shows the dates, rule, observed count and the baseline or threshold used for that check.

## Verification

Run these commands from the repository root after installing dependencies.

```sh
npm run test:data
npm test
npm run typecheck
npm run build
```

The Python checks cover source schemas, joins and the bundled monthly observations. Vitest covers calculations, overlapping reporting windows, approvals, training scenarios and forecast diagnostics. The production build runs the type check again before Vite bundles the app. Use `npm run preview` to serve that build locally.

Both `npm run dev` and `npm run build` invoke [data preparation](../scripts/prepare.py). To repeat just that step, use `npm run data:prepare`. In `public/generated/`, inspect `analytics.json` for the browser extract, `manifest.json` for input hashes, summary hashes and forecast dates, and `validation.json` for join counts and differences from reference values. See [methods and model reproduction](METHODS.md) for the calculations.

For manual review, try the WA map and list, phone navigation, **Hide online basemap** in Story & map and copying an approved report on the intended device.
