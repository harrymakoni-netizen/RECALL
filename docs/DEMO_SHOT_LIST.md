# Demo shot list

Each shot names the site, the screen, the exact action and what must be visible. Record at 1920×1080, browser zoom 100%, Jira sidebar collapsed where possible.

| # | Time | Site | Screen | Action | Must be visible |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00 | Live RCL | RECALL Command Centre, RC-014 | Static hold | Closure decision: 100%, 0 kg, 800 bottles, Blocked |
| 2 | 0:20 | Live RCL | Command Centre | Slow scroll | Metrics row, factory, findings |
| 3 | 0:40 | Fresh copy* | Material Balance, Rev 1 | Static | "80 kg" unaccounted, Sankey flow |
| 4 | 0:50 | Fresh copy | Import records dialog | Choose Late production record, preview, confirm | Preview diff, toast "Revision 2" |
| 5 | 1:00 | Fresh copy | Traceability Graph | Click Run D, then Run B | Run D → OD → S4; dashed Shared link on Tank 1 |
| 6 | 1:20 | Fresh copy | Import records | Recovery receipts, confirm | Toast "Revision 3" |
| 7 | 1:30 | Fresh copy | Distribution | Scroll to comparison | 91.8% verified · 800 outstanding across 1 shipment |
| 8 | 1:40 | Fresh copy | Receipt comparison | Static hold, cursor on "identical" | Issuer and reference identical; credit 4,000 vs 0 |
| 9 | 2:05 | Live RCL | Jira Tasks in RECALL | Static | RCL-1 row, status Done |
| 10 | 2:15 | Live RCL | Jira issue RCL-1 | Open issue, show RECALL issue panel | Panel with linked RC-014 |
| 11 | 2:30 | Live RCL | Command Centre | Hover the freshness label | "Jira checked … ago" |
| 12 | 2:40 | Live RCL | ATLAS → Rovo chip | Click "Why is review blocked?" | Rovo sidebar opens with ATLAS answer citing records (**only if verified**) |
| 13 | 3:10 | Live RCL | Command Centre | Click "Open unresolved evidence · R1X" | Finding drawer for R1X |
| 14 | 3:20 | Live RCL | Export PDF | Download, open page 1 | Closure decision box in the PDF |
| 15 | 3:30 | Live RCL | Command Centre | Static hold | Closure decision |

\*Fresh copy: the local build (`npm run dev`, then load the sample) or a second test project on the site. Do not import into the live RC-014.

## Captions to overlay (optional)

- Shot 1: "Every task done. Every kilogram found. 800 bottles unproven."
- Shot 5: "Shared equipment ≠ confirmed exposure"
- Shot 8: "Same reference, two shipments: second claim earns no credit"
- Shot 11: "A Done task is not evidence"
- End card: "RECALL · Industrial Risk Intelligence for Jira · Synthetic data"
