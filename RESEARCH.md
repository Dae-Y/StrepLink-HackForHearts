# Research & Design Rationale

These sources provide context for StrepLink and its design choices.

| Source | Relevant evidence or principle | StrepLink design |
|---|---|---|
| [WHO (2025) and AIHW (2026)](REFERENCES.md#clinical-and-public-health-context) | A Strep A infection can trigger acute rheumatic fever (ARF). One or more episodes can damage heart valves, causing rheumatic heart disease (RHD). Australian registers can record multiple episodes per person. | Impact shows recorded links between visits and ARF episodes. Story & map presents register counts separately from test counts, without inferring an individual’s disease progression. |
| [Barth et al. (2022)](REFERENCES.md#strep-a-testing-and-surveillance) | A molecular throat test can give a result during a consultation. In remote clinics, laboratory culture results may take days to return. | Overview shows swab-to-result time in hours and visit-to-treatment delay in days. The two measures let reviewers examine treatment timing separately from test speed. |
| [CQUniversity](REFERENCES.md#strep-a-testing-and-surveillance) | The SToPPING ARF Skin Trial compares point-of-care testing (PoCT) of skin sores with a laboratory reference to assess diagnostic accuracy. | Data quality compares synthetic samples with valid results from both methods. It flags disagreements for review without deciding which result is correct. |
| [Interfuze (2026)](data/data_dictionary.csv) | The schema distinguishes first results, repeats and laboratory cultures. A blank culture field can mean the sample was never sent. | StrepLink counts each test once. Reviewers can calculate PoCT positivity using all first tests, valid first results or valid final results after repeats. |
| [Pickering et al. (2023)](REFERENCES.md#strep-a-testing-and-surveillance) | A surveillance pilot in Broome accounted for staff time spent on laboratory processing and follow-up separately from screening. | Follow-up shows how many referrals are marked incomplete and how many of those visits have treatment recorded. Both counts appear in the shift handover. |
| [Perth AI (2026)](REFERENCES.md#challenge-data-and-governance) | The challenge asks teams to show gaps and small counts openly and keep people responsible for decisions. | Reviewers can inspect weekly counts, add context to a report and approve the summary before copying it. |
| [Maiam nayri Wingara and AIGI (2018), CARE (2019)](REFERENCES.md#challenge-data-and-governance) | Indigenous Data Sovereignty recognises Indigenous peoples’ authority over their data. CARE emphasises collective benefit, authority to control, responsibility and ethics. | Before any use of real Aboriginal or Torres Strait Islander community data, the communities involved would need to decide who can access, interpret and share them. |

## Limitations

The hackathon data are synthetic and contain no SToPPING ARF trial results. We have not measured time savings or clinical outcomes. Real-world use would require community-led co-design, permission to use the data and evaluation with the people doing the work.

[Full references](REFERENCES.md)
