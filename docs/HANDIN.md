# StrepLink · Hack for Hearts 2026

**Synthetic data · Research use only**

StrepLink helps a clinic manager follow Strep A testing through to documented treatment, check which results count and prepare a data-quality handover with a research coordinator. [Project repository](../) · [Setup and methodology](../README.md)

## One-minute surveillance demo

1. Start on **Surveillance** with Western Australia, 1 October to 30 November 2025 and all methods. Under **Changes to review**, open **Review evidence**. The latest gap is at Mangrove Station in WA Region C. The preceding eight weeks had 16 tests across seven active weeks, followed by no recorded tests from 17 to 30 November. Check the local log and reporting feed. The data cannot establish the reason.
2. Select **Include gap in report**. The report keeps the dashboard scope and names the community and dates of the gap separately. Select **Clinic manager** and edit **Local context and suggested checks**. Use synthetic context only. Choose **Approve report** and **Copy report**. Changing the note or role requires fresh approval.
3. Return to **Surveillance** and select **WA Region B (R07)** on the map or list. Inspect testing and positivity, select **View all changes** then **Verify test results** to see two differences among ten comparable pairs, then close the drawer. Select **Follow-up** to check six incomplete referrals. **Reports** now uses this selection and has no gap from the earlier region.

On a phone, the bottom navigation gives access to **Surveillance**, **Forecast**, **Review**, **Follow-up** and **Reports**. **Review** contains **Overview**, **Data quality** and **Impact**. **Clear all** restores the full dataset. The chart focus does not change the dates used for reporting.

## Forecast and Story demo

1. Open **Forecast** and choose **Mangrove Station (C028 · R08)**. November had four positive first results. The full December estimate is 5.1 positive tests with a 95% prediction range of 1–10. December’s partial records appear only on the observed side of the app. The forecast cannot explain the November reporting gap.
2. Expand **View data as a table**. The December row has no observed count. Compare the model’s predictions against the baselines across 516 held-out community-months. Expand **Classification scores and what-if forecast** and change the month or population to test a scenario.
3. Open **Story & map**, move the national map between observed months and choose **Boab Hill** from the list. **Open its forecast** goes to that NT community. Return to **Surveillance** to check that the applied WA filters are intact.

## 30-second Bronze demo

Open **Review → Overview** and select **WA Region B (R07)**. Leave all communities and test methods selected. Open **Date range**, choose **Last two complete months**, then **Apply dates**. The bundled source ends on 15 December 2025, so this selects October and November.

> Testing rose from 15 to 29 and positive first results rose from 7 to 14. Positivity moved from 46.7% to 48.3%, so the higher count alone cannot tell us whether community infections increased. The median delay to treatment was zero days in both months, with same-day treatment recorded for 4 of 7 positive visits in October and 12 of 14 in November.

Point to November on any chart or use **Month in focus**. All three measures follow that month. **View series data** shows both months and their denominators. Select **Clear all** to return to 11,509 tests.

## 30-second Gold demo

1. On **Review → Overview**, select **WA Region B (R07)** and apply **Last two complete months**. Choose **Review follow-up**. The handover covers all communities and both methods from 1 October to 30 November 2025.
2. Of 44 tested visits, 21 had a referral, 15 were marked complete and 6 incomplete. Select **Marked incomplete**. All six had treatment recorded and a blank outcome comment. The extract supplies no follow-up due dates.
3. Close the evidence, select **Shift lead** and choose **Prepare handover**. Edit the note, choose **Approve handover**, then **Copy handover**. **Local approval history** records the role, time and approved summary. Editing the note requires fresh approval.

## Two-minute laptop demo

Start the app with `npm ci` and `npm run dev`, then open [the local dashboard](http://127.0.0.1:5173/), select **Clear all** and choose **Review → Overview**.

| Time | Show the judges |
| --- | --- |
| **0:00–0:25** | On **Overview**, point to 11,509 tests and focus a month across all three charts. The full-period median delay was 0 days among 4,285 treated first-positive visits with a known delay. Same-day treatment was recorded for 2,327 of all 4,780 first-positive visits. |
| **0:25–0:55** | Select **Impact**. Five clinics started PoCT in December 2024 and five trial clinics had no rollout date. Documented same-day treatment went from 48/185 to 125/188 at rollout clinics and from 63/211 to 71/216 at controls. The difference between these changes is +37.53 percentage points. This describes the synthetic cohort. Testing uptake and case mix may also have changed. |
| **0:55–1:25** | Return to **Overview → Check the numbers**. Switch PoCT positivity from **All first tests** (2,419/5,922), through **Valid first results** (2,419/5,644), to **Valid final results** (2,524/5,892). Show how 248 of the 278 unresolved first tests recovered after repeat. |
| **1:25–1:45** | In the same evidence drawer, inspect culture reconciliation. Of 1,803 comparable pairs, 57 differed. Expand **Source columns and exclusions**. The 4,089 samples marked **Not sent** do not enter the comparison. A coordinator would check the source records before interpreting a difference. |
| **1:45–2:00** | Select **Handover**, edit the aggregate summary and choose **Approve handover → Copy handover**. Open **Local approval history** to show the recorded time and scope. The coordinator controls when the summary is ready for copying and sharing. |

For questions about reporting reliability, open **Data quality** and inspect a community’s flagged week. The drawer shows the dates, rule, observed count and the baseline or threshold used for that check.

## Evidence behind the demo

The dashboard uses clinic location from the visit, one count per test, grouped analyser runs and documented treatment records. An eligible ARF link requires a recorded preceding visit and onset 14–42 days later. An undocumented register cutoff limits interpretation to observed links. Patient demographics, raw messages and free text are excluded from the analytical extract. No clinical effectiveness or staff time savings have been measured.

Credit **Hack for Hearts synthetic dataset, Interfuze**. All source communities, clinics and records are fictional. The dashboard derives a trial-site extract and aggregate metrics from the original files. [Dataset guide](../data/README.md) · [CC BY-NC 4.0 dataset licence](../data/LICENSE)

## Verification

Run `npm run test:data`, `npm test`, `npm run typecheck` and `npm run build` from the repository root. The supplied dataset matches all 51 reference checks. Tests also cover monthly forecast inputs and intervals, missing and duplicate records, overlapping windows, partial dates, stale approvals and manual copy. For manual review, try both map controls, the mobile navigation, the optional online tiles and clipboard access on the device you plan to use. [Quick start and test commands](../README.md)
