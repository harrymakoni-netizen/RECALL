# Demo script · 3 minutes 45 seconds

Record on the live development site (`recall-industrial.atlassian.net`, project RCL) for the RC-014 opening, and on a fresh local or second-site copy of the sample for the import steps. **Never import into or edit the live RC-014.** Show only what works; omit the Rovo segment if it has not been verified live.

Times are cumulative. Narration is written to be read at a calm pace (about 140 words a minute).

## 0:00 – 0:20 · Hook (RCL project, RC-014, Command Centre)

**Screen:** RECALL open in Jira on RC-014. Hold on the Closure decision panel.

> Every Jira task is complete. Every kilogram has been accounted for. Yet eight hundred bottles remain unverified.
> Would you close the investigation?

**Action:** pause two seconds on the three facts: 100%, 0 kg, 800 bottles.

## 0:20 – 0:40 · What RECALL is

**Screen:** zoom out to the whole Command Centre.

> This is RECALL, a Forge app that runs an evidence-based recall investigation inside Jira. It traces a supplier lot through production and distribution, and it keeps two things apart that dashboards usually merge: work being done, and proof that product came back.

## 0:40 – 1:20 · How we got here (fresh copy of the sample)

**Screen:** fresh RC-014 at revision 1. Material Balance.

> The investigation starts with sugar lot SGR-0248. Eighty kilograms are unaccounted for.

**Action:** Import records → Late production record → Confirm.

> A late production record arrives. The gap closes, and the traceability graph shows why: Run D on Tank 3 used the missing sugar and shipped eight hundred bottles to Gweru as S4.

**Action:** Traceability Graph. Point at Run D → OD → S4, then the dashed Tank 1 link.

> Run B never touched the lot. It shared Tank 1 with Run A, fifteen minutes later, with no verified cleaning. RECALL holds those two thousand bottles under review instead of guessing.

## 1:20 – 2:05 · The duplicate receipt

**Action:** Import records → Recovery receipts → Confirm. Open Distribution.

> Recovery receipts come in. Nine thousand of nine thousand eight hundred bottles are verified. But look at S4.

**Action:** scroll to the receipt comparison table.

> The receipt for S4 reuses reference R1, which already proved the Harare shipment. Same issuer, same reference, different shipment. RECALL gives the second claim zero credit and tells the logistics coordinator exactly what to supply.

## 2:05 – 2:40 · Jira follow-ups (live RCL)

**Screen:** live site, Jira Tasks in RECALL, then RCL-1 in Jira.

> Follow-ups are real Jira issues. RECALL previews each one, creates it once even if the network drops, and links it back. RCL-1 asked the team to investigate the duplicate receipt, and it's Done.

**Action:** back to the Command Centre. The freshness label reads "Jira checked … ago".

> RECALL re-reads Jira while you work. A Done task completes the work. It does not create evidence. Closure stays blocked.

## 2:40 – 3:10 · ATLAS (only if verified live)

**Action:** ATLAS page → ATLAS in Rovo → "Why is review blocked?" Show the answer with record IDs.

> ATLAS is a Rovo agent. It answers from the investigation's own calculations through read-only actions, with the user's Jira permissions, and cites the records it used. It cannot approve evidence or close anything.

*If Rovo is not verified:* show the in-app ATLAS answer instead and say: "ATLAS explains every finding from the same calculations, and cites its sources."

## 3:10 – 3:30 · Evidence and report

**Action:** Command Centre → Open unresolved evidence · R1X. Then Export PDF and show page 1.

> One click opens the evidence that would unblock closure. And the executive report carries the same decision, with every source record and when it was captured.

## 3:30 – 3:45 · Close

**Screen:** Closure decision panel.

> RECALL. Every number traced to a record. Every closure blocker named. Because finishing the tasks is not the same as finishing the recall.

---

All data shown is synthetic. RECALL does not certify safety or initiate real recalls.
