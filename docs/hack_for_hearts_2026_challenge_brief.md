# Hack for Hearts 2026 — Strep A Challenge Brief

> Development reference for the Perth AI Hackathon. Based on the supplied challenge description. The implementation checklist at the end is a derived engineering aid, not an additional official requirement.

## 1. Background and clinical context

Strep A (group A streptococcus) causes sore throats and skin sores. Left untreated, repeated infections can lead to acute rheumatic fever (ARF) and then rheumatic heart disease (RHD), a lifelong heart condition.

In Australia, RHD disproportionately affects Aboriginal and Torres Strait Islander people, especially in remote communities.

New point-of-care (POC) tests can return Strep A results in minutes instead of days. This creates an opportunity to understand:

- Who is being tested.
- Where testing is taking place.
- How frequently people are being tested.
- What the tests are finding.

Used well, these data may provide an early warning before ARF cases appear in notifications.

## 2. Challenge objective

Use a synthetic dataset from a fictional Strep A trial, linked to an ARF and RHD register, to make it easier for a health service to **see, trust and act on** its data.

The challenge is to transform testing, treatment and register data into understandable, trustworthy and actionable information for health services.

## 3. Dataset overview

All teams work with the same synthetic dataset.

| Data source | Period | Contents described in the brief |
| --- | --- | --- |
| Fictional Strep A trial | 2023–2025 | Clinic visits, tests, treatment and point-of-care analyser result messages |
| Linked ARF and RHD register | 2010–2025 | ARF and RHD register records |

Point-of-care testing was rolled out community by community in the fictional trial. The staggered rollout provides an opportunity to compare communities that received testing with those that had not yet received it.

The supplied brief does not specify file names, column names, identifiers, data types or exact metric definitions. Inspect the actual dataset and its documentation before implementing data joins, calculations or comparisons.

## 4. Partners and stakeholders

The challenge was built with:

- Heart Foundation.
- The University of Queensland, through the Poche Centre for Indigenous Health, which hosts the SToPPING ARF trial.
- CSIRO.

The problem space belongs to researchers, clinicians and Aboriginal Community Controlled Health Organisations (ACCHOs). Hackathon participants are developing ideas that these stakeholders may choose to use.

## 5. Challenge levels

Teams must begin at Bronze, then progress to Silver and finally Gold. Gold is open-ended and must build on the earlier levels.

**Official guiding principle:** A great Bronze beats a broken Gold.

### 5.1 Bronze — Descriptive analytics

**Official task:**

> A clear chart or one-page dashboard of Strep A tests, positivity and time to treatment over time, by community or region, with a plain-English read-out a clinic manager could use.

Required outputs:

- Strep A testing activity over time.
- Test positivity over time.
- Time to treatment over time.
- Community-level or regional breakdowns.
- A plain-English interpretation suitable for a clinic manager.
- A clear chart or one-page dashboard.

**Progression:** Everyone starts here. Move to Silver once Bronze works.

### 5.2 Silver — Program evaluation and data trust

**Official task:**

> Show whether point-of-care testing (or one of the modelled programs) made a difference, from time to treatment through to ARF, against communities that did not have it yet. Flag communities going quiet and data that cannot be trusted.

Required outputs:

- Evaluate point-of-care testing or one of the modelled programs.
- Compare communities receiving the intervention against communities that have not yet received it.
- Examine outcomes from time to treatment through to ARF.
- Flag communities going quiet.
- Flag data that cannot be trusted.

**Progression:** Begin only once Bronze works. Move to Gold once Silver works.

### 5.3 Gold — Open innovation

**Official task:**

> Open. Your own idea, built on what you made at Bronze and Silver. There is no set task.

Teams define their own innovation using the foundations developed at Bronze and Silver. No additional Gold feature is prescribed in the supplied brief.

## 6. Public GitHub repository requirements

Every team works in its own **public GitHub repository**. Judges review the repository. During the event, the projector displays the number of commits made by each team, but not the repository address.

### Repository setup

1. One team member signs in to GitHub and opens the official data repository using the link in the event's Resources section.
2. Select **Use this template → Create a new repository**.
3. Name the repository after the team and set visibility to **Public**. The template copy starts with all the data.
4. Open **Settings → Collaborators** and add each teammate's GitHub username.
5. Each team member clones the repository:

   ```bash
   git clone https://github.com/you/your-team-repo.git
   ```

   GitHub Desktop and browser-based editing are also supported alternatives.
6. Paste the repository address into the event platform's **Team** tab.
7. Commit and push early and often to demonstrate progress throughout the day.

Participants without a GitHub account can sign up at [github.com/signup](https://github.com/signup). Mentors can assist with Git, and files can also be uploaded using the GitHub browser interface.

## 7. Derived implementation checklist

> The following checklist translates the official tasks into suggested engineering work and verification steps. These are recommendations, not additional judging criteria or confirmed dataset specifications.

### Data preparation

- [ ] Inspect the dataset, data dictionary, result messages and documentation.
- [ ] Identify record identifiers, community identifiers, event dates and intervention rollout dates.
- [ ] Verify joins between visit, testing, treatment, analyser and register records where supported by the schema.
- [ ] Document inclusion rules, missing values and metric denominators.
- [ ] Use the supplied synthetic data; do not introduce real patient information into the public repository.

### Bronze

- [ ] Calculate testing activity using a documented definition.
- [ ] Calculate positivity with an explicit numerator and denominator; distinguish missing or invalid results from negative results.
- [ ] Define and calculate time to treatment using available, appropriately linked timestamps; distinguish missing treatment records from zero delay.
- [ ] Provide time trends and community or regional breakdowns.
- [ ] Include a plain-English read-out based on the displayed data.
- [ ] Verify dashboard calculations against the source records.

### Silver

- [ ] Identify intervention rollout dates and define treated and not-yet-treated comparison groups by time period.
- [ ] Evaluate changes in time to treatment and ARF outcomes where the data support them.
- [ ] Document comparison assumptions, denominators, limitations and uncertainty; do not present an observational comparison as proof of causality.
- [ ] Define a transparent rule for flagging communities going quiet; distinguish missing reporting from confirmed zero activity where possible.
- [ ] Define transparent data-quality rules (e.g. missing fields, conflicting results or invalid chronology, if supported by the data).
- [ ] Make flags reviewable, with their reasons and relevant evidence.

### Gold

- [ ] Confirm Bronze and Silver are working end to end.
- [ ] Define a specific health-service problem that the Gold feature addresses.
- [ ] Reuse the validated analytics and data-quality foundations.
- [ ] Demonstrate how the innovation helps a health service see, trust or act on information.
- [ ] Present prototype limitations and retain human review of consequential decisions.

### Repository and delivery

- [ ] Keep the team repository public as required by the challenge.
- [ ] Ensure no credentials, API keys or real patient information are committed.
- [ ] Add a README with setup instructions and a description of the implemented challenge levels.
- [ ] Commit and push working increments throughout the event.
- [ ] Submit the repository address through the Team tab.

## 8. Reference links

- [The challenge explained — video (1:45)](https://www.youtube.com/watch?v=iBrKc7bHzg0)
- [Challenge poster](https://hackathon.perthai.org/brand/challenge-poster.webp)
- Official dataset repository: available in the event platform's Resources section. The direct URL was not included in the supplied text.
- [GitHub signup](https://github.com/signup)

## 9. Scope and limitations

- This brief describes a fictional trial and synthetic data, not real clinical trial findings.
- The exact dataset schema, scoring rubric, metric thresholds and Gold implementation are not specified in the supplied challenge text.
- The implementation checklist is an engineering interpretation; it should be adapted to the actual dataset and event guidance.
- The challenge seeks tools that support health-service decision-making. A hackathon prototype does not establish clinical validity or imply endorsement, deployment approval or stakeholder co-design.
