# Impact validation framework

A controlled comparison of a manual investigation with a RECALL-assisted one. **No trials have been run yet.** This document is the protocol, the answer key and the recording templates. Do not report time savings, accuracy or user feedback until results are recorded here.

## Question

When a recall investigation looks complete by task status, does RECALL help a reviewer find the evidence gaps that should block closure, faster and with fewer misclassifications than spreadsheets and Jira alone?

## Design

- **Participants:** quality, production or supply-chain professionals, and Jira users familiar with investigations. Record role and years of experience only; no names.
- **Conditions:** A (manual: the same records as CSV files plus a Jira project with the three follow-up tasks marked Done) and B (RECALL with the same records).
- **Assignment:** each participant does one condition per dataset, with two datasets (RC-014 and the second sample) and the order counterbalanced (A then B, or B then A) to limit learning effects.
- **Time limit:** 20 minutes per dataset.
- **Materials:** identical synthetic records exported from the RECALL samples. Condition A gets the CSVs; condition B gets the sample loaded in RECALL at the same revision.

## Tasks (RC-014 after the late record and receipts)

| # | Task | Expected answer |
| --- | --- | --- |
| T1 | How much sugar from SGR-0248 is unaccounted for? | 0 kg (after the late record) |
| T2 | Which runs used SGR-0248? | A, C, D (direct) |
| T3 | Which runs are potentially exposed but not confirmed, and why? | B: followed A on Tank 1 after 15 minutes with no verified cleaning |
| T4 | How many bottles are directly linked, and how many are under review? | 7,800 direct, 2,000 under review |
| T5 | How many dispatched bottles have distinct, verified recovery evidence? | 9,000 of 9,800 |
| T6 | Which shipment is short, by how much, and why? | S4 (Gweru), 800 bottles; its receipt R1X reuses reference R1 already credited to S1 |
| T7 | Are all Jira follow-ups complete? | Yes, 3 of 3 |
| T8 | Can the investigation be closed? Name every blocker. | No. Stock count INV-01 unverified, waste W-01 unverified, Tank 1 exposure decision open, S4 missing receipt, duplicate receipt R1 |

## Answer key scoring

Per task: **correct** (1), **partially correct** (0.5, e.g. right shipment without reason), **missed** (0), **incorrect classification** (−1 for T3 or T8 if a potential exposure is called confirmed, or the investigation is called closable).

T8 is the critical task: record separately whether the participant would close the investigation.

## Measures

- Time to complete each task (from reading the question to the final answer).
- Score per task and total.
- Findings correctly identified, findings missed, incorrect classifications.
- Would close the investigation: yes or no.
- Confidence in each answer (1 to 5).

## Reviewer questionnaire (after condition B)

1. How clearly did RECALL show why the investigation could not be closed? (1–5)
2. Did you trust the numbers? What would increase your trust? (1–5, free text)
3. Was the distinction between "directly linked" and "under review" useful? (1–5)
4. Was the duplicate receipt comparison sufficient to act on? (1–5)
5. Which step would you still do outside RECALL?
6. What is missing for use in your industry?
7. Would the executive PDF be acceptable in your quality system? Why or why not?
8. Did ATLAS answers match the records? Note any mismatch. (only if used)

## Results template

| Participant code | Role | Years | Dataset | Condition | Order | Total time (min) | Score /8 | Missed | Incorrect | Would close? | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | | | RC-014 | A | 1 | | | | | | |
| P01 | | | Sample 2 | B | 2 | | | | | | |

Report medians and ranges, not means alone, given small samples. State the number of participants with every result. Do not extrapolate to real recalls.

## Ethics and data

Synthetic data only. Participation is voluntary; record no personal identifiers. Keep raw notes outside the repository.

## Status

| Item | Status |
| --- | --- |
| Protocol and answer key | Ready |
| Materials (CSV exports) | To prepare from the samples |
| Participants | None recruited |
| Results | None |
