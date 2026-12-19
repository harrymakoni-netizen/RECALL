# Exercise records

Use synthetic data only. The bundled records, names, locations, review decisions and sample issue states are training examples. No real approval or stock release follows from a sample result.

## Reproduce the exercise

Start a fresh sugar lot case and preview each file before committing it. All times below use Harare time on 14 December 2026.

| File | Effect |
| --- | --- |
| [base.json](../fixtures/base.json) | Initial case. The ledger has an 80 kg gap. Runs A and C use the flagged lot. Run B follows A on Tank 1. |
| [late.json](../fixtures/late.json) | Adds D, I4 and S4. Run D starts at noon. The records enter the log at 14:00. The balance closes. |
| [receipts.json](../fixtures/receipts.json) | Adds R1, R2 and R3 with independent sample reviews. R1X claims R1 again for S4. The second claim has no credit. |
| [resolution.json](../fixtures/resolution.json) | Adds an accepted R4 for S4, records the rejection of R1X, retains B in scope and verifies stock and waste. Open or unavailable tasks still block review. |
| [correction.json](../fixtures/correction.json) | Revises I4 to 90 kg. The new allocation exceeds receipt by 10 kg. |

For a separate test, apply [cleaning.json](../fixtures/cleaning.json) to a fresh sugar case. Compare the trace before and after an independently accepted 09:02–09:12 cleaning interval. The two additional cases use [syrup.json](../fixtures/syrup.json) for a verified cleaning boundary and [concentrate.json](../fixtures/concentrate.json) for mixed inputs, split dispatch, excess claims and a shortage. Load these as separate cases.

## Custom imports

Use UTF-8 JSON, up to 100,000 bytes per file and 200 records per merged case. Start with a schema version, plant ID and unused import ID. The following correction can be applied after the late record. Omitted metadata derives from the linked run and import time.

```json
{
  "schema": 1,
  "plantId": "01",
  "importId": "SCALE-READING-2",
  "correction": true,
  "inputs": [
    { "inputId": "I4", "lotId": "SGR-0248", "runId": "D", "massG": 90000 }
  ]
}
```

Each optional array accepts complete rows. Use integer grams and whole bottles. A missing inventory or waste record means unknown. Record a measured zero explicitly. Use ISO 8601 times with Z or a numeric offset. All rows can carry `occurredAt`, `capturedAt` and `source`. The application assigns the current revision. Capture time represents entry into the source system. The case decision time records the import into RECALL.

| Array | Required fields | Relationship or constraint |
| --- | --- | --- |
| lots | lotId, supplierId, receivedG, receivedAt | Received mass is nonnegative. |
| runs | runId, assetId, start, end, outputLot, outputUnits | One unique output per run. Optional product name. |
| inputs | inputId, lotId, runId, massG | Link a raw or earlier output lot to a run. Positive mass only. |
| cleanings | id, assetId, start, end, evidenceId, approved | Must reference an asset and paired evidence. An applicable boundary needs independent acceptance. |
| dispositions | id, lotId, kind, massG, asOf | Use stock or waste. Include location for multiple stock counts. |
| shipments | shipmentId, outputLot, destinationId, units | Total dispatch cannot exceed recorded production. |
| receipts | id, issuerId, reference, shipmentId, units, evidenceId | Pair with evidence for the receipt ID. Issuer and reference identify duplicate claims. |
| evidence | id, sourceId, submittedBy, state, reason | Supply a new ID. Use the current actor and pending state. |

For example, a coordinator or investigator in the default local workspace can submit a claim after loading the late record. Independent review is still required. Use a fresh sugar case for this branch so it does not conflict with the sample R4.

```json
{
  "schema": 1,
  "plantId": "01",
  "importId": "DEPOT-12",
  "receipts": [
    {
      "id": "R12", "issuerId": "LOG-01", "reference": "R12",
      "shipmentId": "S4", "units": 800, "evidenceId": "E12"
    }
  ],
  "evidence": [
    {
      "id": "E12", "sourceId": "R12", "submittedBy": "local-user",
      "state": "pending", "reason": "Gweru dock count"
    }
  ]
}
```

Change the submitter to your account ID when using a different local actor or Forge. Pre-reviewed examples are permitted only for exact bundled records with the applicable original source facts. The shorter late record printed in the specification is also recognized. These are example decisions, without a cryptographic signature.

## Identity, preview and corrections

- Record IDs are unique across all collections. Keep them separate from asset, supplier, destination and output IDs. Use 1–64 alphanumeric characters, periods, underscores or dashes, starting with a letter or digit.
- The importer checks supplied fields, relationships and case limits in memory. It rejects an invalid file as a unit. It preserves equipment overlaps and conflicting receipt claims for investigation.
- A retry with the same ID and schema-normalized content returns the current case unchanged. To revise a row, use a fresh import ID and set `correction` to true. Supply the complete replacement row using the original row ID.
- A correction preserves prior snapshots. A changed receipt, shipment or relevant equipment history can require fresh independent review. An upload cannot replace reviewed evidence with a new decision. Use the reviewer workflow for pending claims.
- Service implementations must call `applyCommand` with a trusted actor and current case for both preview and commit. The lower-level `merge` function only checks structure and relationships. It cannot authorize an actor.
