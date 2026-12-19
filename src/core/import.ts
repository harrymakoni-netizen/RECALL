import { z } from "zod";
import type { Case, ImportFile, Records, Meta, Task } from "../contracts";
import baseData from "../../fixtures/base.json";
import lateData from "../../fixtures/late.json";
import receiptData from "../../fixtures/receipts.json";
import resolutionData from "../../fixtures/resolution.json";
import correctionData from "../../fixtures/correction.json";
import cleaningData from "../../fixtures/cleaning.json";
import syrupData from "../../fixtures/syrup.json";
import concentrateData from "../../fixtures/concentrate.json";

type Kind = keyof Records;
type Row = Records[Kind][number];
const kinds: Kind[] = [
  "lots",
  "runs",
  "inputs",
  "cleanings",
  "dispositions",
  "shipments",
  "receipts",
  "evidence",
];
const keys = {
  lots: "lotId",
  runs: "runId",
  inputs: "inputId",
  cleanings: "id",
  dispositions: "id",
  shipments: "shipmentId",
  receipts: "id",
  evidence: "id",
};
function key(k: Kind, r: Row): string {
  return Reflect.get(r, keys[k]);
}
const maxRecords = 200;
const text = z
  .string()
  .max(100)
  .refine((s) => s.trim().length > 0, "Must not be blank");
const id = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, "Use a short alphanumeric ID")
  .refine((s) => !(s in Object.prototype), "Reserved ID");
const instant = z.iso
  .datetime({ offset: true })
  .refine(
    (x) => Number.isFinite(Date.parse(x)),
    "Use ISO 8601 with an explicit offset",
  );
// The largest sum of any 200 imported quantities must also be exact.
const count = z
  .int()
  .min(0)
  .max(Math.floor(Number.MAX_SAFE_INTEGER / maxRecords));
const amount = count.positive();
const meta = {
  occurredAt: instant.optional(),
  capturedAt: instant.optional(),
  source: text.optional(),
  revision: z.int().min(1).optional(),
};
const interval = { start: instant, end: instant, assetId: id };
function forward(r: { start: string; end: string }) {
  return Date.parse(r.end) > Date.parse(r.start);
}
const endError = { message: "End must follow start", path: ["end"] };
const evidenceSchema = z
  .strictObject({
    ...meta,
    id,
    sourceId: id,
    submittedBy: text,
    verifiedBy: text.optional(),
    state: z.enum(["pending", "accepted", "rejected"]),
    reason: z.string().max(1000),
  })
  .superRefine((e, ctx) => {
    if (e.state === "pending") {
      if (e.verifiedBy)
        ctx.addIssue({
          code: "custom",
          message: "A pending claim cannot have a reviewer",
          path: ["verifiedBy"],
        });
      return;
    }
    if (!e.verifiedBy || e.verifiedBy.trim() === e.submittedBy.trim())
      ctx.addIssue({
        code: "custom",
        message: "An independent reviewer is required",
        path: ["verifiedBy"],
      });
    if (!e.reason.trim())
      ctx.addIssue({
        code: "custom",
        message: "Record a reason for the decision",
        path: ["reason"],
      });
  });
const schema = z.strictObject({
  schema: z.literal(1),
  plantId: id,
  importId: id,
  correction: z.boolean().optional(),
  lots: z
    .array(
      z.strictObject({
        ...meta,
        lotId: id,
        supplierId: id,
        receivedG: count,
        receivedAt: instant,
      }),
    )
    .optional(),
  runs: z
    .array(
      z
        .strictObject({
          ...meta,
          runId: id,
          ...interval,
          outputLot: id,
          outputUnits: count,
          product: text.optional(),
        })
        .refine(forward, endError),
    )
    .optional(),
  inputs: z
    .array(
      z.strictObject({
        ...meta,
        inputId: id,
        lotId: id,
        runId: id,
        massG: amount,
      }),
    )
    .optional(),
  cleanings: z
    .array(
      z
        .strictObject({
          ...meta,
          id,
          ...interval,
          evidenceId: id,
          approved: z.boolean(),
        })
        .refine(forward, endError),
    )
    .optional(),
  dispositions: z
    .array(
      z.strictObject({
        ...meta,
        id,
        lotId: id,
        kind: z.enum(["stock", "waste"]),
        massG: count,
        asOf: instant,
        location: text.optional(),
      }),
    )
    .optional(),
  shipments: z
    .array(
      z.strictObject({
        ...meta,
        shipmentId: id,
        outputLot: id,
        destinationId: text,
        units: amount,
      }),
    )
    .optional(),
  receipts: z
    .array(
      z.strictObject({
        ...meta,
        id,
        issuerId: text,
        reference: text,
        shipmentId: id,
        units: amount,
        evidenceId: id,
      }),
    )
    .optional(),
  evidence: z.array(evidenceSchema).optional(),
});

function invalid(field: string, reason: string): never {
  throw Object.assign(new Error(field + " · " + reason), {
    code: "INVALID_RECORD",
    field,
  });
}

/** Also limit the raw file's byte size before parsing in the UI. */
export function parseImport(raw: unknown): ImportFile {
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 100_000)
    invalid("File", "Exceeds the 100 KB limit");
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const [k, index] = issue.path;
    const rows =
      raw &&
      typeof raw === "object" &&
      typeof k === "string" &&
      kinds.includes(k as Kind)
        ? Reflect.get(raw, k)
        : undefined;
    const r =
      Array.isArray(rows) && typeof index === "number" ? rows[index] : null;
    const label =
      r && typeof r === "object"
        ? String(key(k as Kind, r) ?? "").slice(0, 64)
        : "";
    invalid(
      (issue.path.join(".") || "File") + (label ? " (" + label + ")" : ""),
      issue.message,
    );
  }
  const ids = new Set<string>();
  for (const k of kinds)
    for (const r of result.data[k] ?? []) {
      const name = key(k, r);
      if (ids.has(name)) invalid(k + "." + keys[k], "Duplicate record " + name);
      ids.add(name);
    }
  if (ids.size === 0) invalid("File", "Include at least one record");
  if (ids.size > maxRecords) invalid("File", "Exceeds 200 records");
  return result.data;
}

export const base = parseImport(baseData);
export const late = parseImport(lateData);
export const receipts = parseImport(receiptData);
export const resolution = parseImport(resolutionData);
export const correction = parseImport(correctionData);
export const cleaning = parseImport(cleaningData);
const syrup = parseImport(syrupData);
const concentrate = parseImport(concentrateData);
const examples = [
  base,
  late,
  receipts,
  resolution,
  correction,
  cleaning,
  syrup,
  concentrate,
];
// The printed example omits the optional source metadata of the bundled
// exercise. Only that exact subset is eligible for the same sample identity.
const shortLate = parseImport({
  ...late,
  runs: late.runs!.map(
    ({ runId, assetId, start, end, outputLot, outputUnits }) => ({
      runId,
      assetId,
      start,
      end,
      outputLot,
      outputUnits,
    }),
  ),
  inputs: late.inputs!.map(({ inputId, lotId, runId, massG }) => ({
    inputId,
    lotId,
    runId,
    massG,
  })),
  shipments: late.shipments!.map(
    ({ shipmentId, outputLot, destinationId, units }) => ({
      shipmentId,
      outputLot,
      destinationId,
      units,
    }),
  ),
});

/** Verify original source facts before applying pre-reviewed sample evidence.
 * No submitted JSON can claim a reviewer's identity on a custom record.
 * The service must still check project access, role and revision. */
export function authorizeImport(
  raw: unknown,
  actorId: string,
  c: Case,
): ImportFile {
  const file = parseImport(raw);
  if (JSON.stringify(file) === JSON.stringify(shortLate))
    return parseImport(late);
  if (c.imports[file.importId] === JSON.stringify(file)) return file;
  const template = examples.find((x) => x.importId === file.importId);
  if (template) {
    if (JSON.stringify(template) !== JSON.stringify(file))
      invalid(
        "importId",
        "Reserved sample reference. Use a new ID for edited records.",
      );
    if (template === syrup || template === concentrate)
      invalid("importId", "Load this sample as a separate case.");
    if (
      template === resolution ||
      template === receipts ||
      template === cleaning
    ) {
      const sources =
        template === resolution
          ? [base, late, receipts]
          : template === receipts
            ? [base, late]
            : [base];
      for (const source of sources)
        for (const k of kinds)
          for (const row of source[k] ?? []) {
            const existing = c[k].find((x) => key(k, x) === key(k, row));
            if (
              !existing ||
              existing.source !== (row.source ?? key(k, row)) ||
              Object.entries(row).some(
                ([field, value]) => Reflect.get(existing, field) !== value,
              )
            )
              invalid(
                k + "." + key(k, row),
                "Sample approval requires its original records. Review custom records separately.",
              );
          }
      // Inserting a new run into the gap changes the basis of a scope decision.
      if (
        template === resolution &&
        (c.runs.some(
          (r) => r.assetId === "T1" && !["A", "B"].includes(r.runId),
        ) ||
          c.inputs.some(
            (i) =>
              ["A", "B"].includes(i.runId) && !["I1", "I2"].includes(i.inputId),
          ))
      )
        invalid(
          "T1",
          "Tank history changed. Review the shared equipment finding separately.",
        );
    }
    return file;
  }
  for (const e of file.evidence ?? []) {
    if (
      e.state !== "pending" ||
      e.submittedBy !== actorId ||
      c.evidence.some((x) => x.id === e.id)
    )
      invalid(
        "evidence." + e.id,
        "Submit new evidence as pending under your own account (" +
          actorId +
          "). Use independent review for decisions.",
      );
  }
  return file;
}

function checkRelations(c: Case) {
  const ids = new Map<string, string>();
  function claim(name: string, kind: string, repeat = false) {
    if (ids.has(name) && (!repeat || ids.get(name) !== kind))
      invalid(kind, "Duplicate graph ID " + name);
    ids.set(name, kind);
  }
  for (const k of kinds) for (const row of c[k]) claim(key(k, row), k);
  if (ids.size > maxRecords) invalid("Case", "Exceeds 200 records");
  for (const lot of c.lots) claim(lot.supplierId, "supplierId", true);
  for (const r of c.runs) {
    claim(r.assetId, "assetId", true);
    claim(r.outputLot, "outputLot");
  }
  for (const s of c.shipments) claim(s.destinationId, "destinationId", true);
  for (const i of c.inputs) {
    if (ids.get(i.runId) !== "runs")
      invalid(i.inputId + ".runId", "Unknown run " + i.runId);
    const producer = c.runs.find((r) => r.outputLot === i.lotId);
    if (ids.get(i.lotId) !== "lots" && !producer)
      invalid(i.inputId + ".lotId", "Unknown input lot " + i.lotId);
    const run = c.runs.find((r) => r.runId === i.runId)!;
    if (producer && Date.parse(producer.end) > Date.parse(run.start))
      invalid(
        i.inputId + ".lotId",
        "Intermediate output is unavailable at run start",
      );
    const lot = c.lots.find((l) => l.lotId === i.lotId);
    if (lot && Date.parse(lot.receivedAt) > Date.parse(run.start))
      invalid(i.inputId + ".lotId", "Lot arrives after run start");
    if (
      i.occurredAt &&
      (Date.parse(i.occurredAt) < Date.parse(run.start) ||
        Date.parse(i.occurredAt) > Date.parse(run.end))
    )
      invalid(i.inputId + ".occurredAt", "Consumption must be within the run");
  }
  for (const d of c.dispositions)
    if (ids.get(d.lotId) !== "lots")
      invalid(d.id + ".lotId", "Unknown raw lot " + d.lotId);
  const dispatched = new Map<string, number>();
  for (const s of c.shipments) {
    const run = c.runs.find((x) => x.outputLot === s.outputLot);
    if (!run)
      invalid(s.shipmentId + ".outputLot", "Unknown output " + s.outputLot);
    if (s.occurredAt && Date.parse(s.occurredAt) < Date.parse(run.end))
      invalid(s.shipmentId + ".occurredAt", "Dispatch precedes production");
    const total = (dispatched.get(s.outputLot) ?? 0) + s.units;
    if (total > run.outputUnits)
      invalid(
        s.shipmentId + ".units",
        "Total dispatch exceeds production for " + s.outputLot,
      );
    dispatched.set(s.outputLot, total);
  }
  for (const k of c.cleanings)
    if (ids.get(k.assetId) !== "assetId")
      invalid(k.id + ".assetId", "Unknown asset " + k.assetId);
  for (const r of c.receipts) {
    const shipment = c.shipments.find((s) => s.shipmentId === r.shipmentId);
    if (!shipment)
      invalid(r.id + ".shipmentId", "Unknown shipment " + r.shipmentId);
    if (
      r.occurredAt &&
      shipment.occurredAt &&
      Date.parse(r.occurredAt) < Date.parse(shipment.occurredAt)
    )
      invalid(r.id + ".occurredAt", "Recovery precedes dispatch");
  }
  for (const r of [...c.receipts, ...c.cleanings]) {
    if (!c.evidence.some((e) => e.id === r.evidenceId && e.sourceId === r.id))
      invalid(
        r.id + ".evidenceId",
        "Missing or unrelated evidence " + r.evidenceId,
      );
  }
  for (const e of c.evidence)
    if (!kinds.some((k) => k !== "evidence" && ids.get(e.sourceId) === k))
      invalid(e.id + ".sourceId", "Unknown source " + e.sourceId);
}

function effectiveTime(r: Row, runs: Case["runs"], fallback: string) {
  if ("receivedAt" in r) return r.receivedAt;
  if ("runId" in r && "start" in r) return r.start;
  if ("end" in r) return r.end;
  if ("asOf" in r) return r.asOf;
  if ("inputId" in r)
    return runs.find((run) => run.runId === r.runId)?.start ?? fallback;
  if ("outputLot" in r)
    return runs.find((run) => run.outputLot === r.outputLot)?.end ?? fallback;
  return fallback;
}

/** Pure append/correct operation. No Jira effects, no persistence, no wall clock. */
export function merge(c: Case, raw: unknown, capturedAt: string): Case {
  const file = parseImport(raw);
  if (file.plantId !== c.plantId)
    invalid("plantId", "Expected Plant " + c.plantId);
  if (!instant.safeParse(capturedAt).success)
    invalid("capturedAt", "Expected an ISO timestamp");
  const fingerprint = JSON.stringify(file); // schema order, exact comparison even for corrected records
  if (c.imports[file.importId] === fingerprint) return c;
  if (Object.hasOwn(c.imports, file.importId))
    invalid(
      "importId",
      "Content changed. Submit a correction using a new import ID.",
    );
  const revision = c.revision + 1;
  const next: Case = {
    ...c,
    revision,
    phase: ["Exercise closed", "Reopened"].includes(c.phase)
      ? "Reopened"
      : "Investigating",
    imports: { ...c.imports, [file.importId]: fingerprint },
  };
  const changed = new Set<string>();
  const affectedAssets = new Set<string>();
  function upsert<K extends Kind>(k: K) {
    const rows: Row[] = [...c[k]];
    for (const row of file[k] ?? []) {
      const id = key(k, row);
      const index = rows.findIndex((x) => key(k, x) === id);
      const stamp: Required<Meta> = {
        revision,
        source: row.source ?? id,
        capturedAt: row.capturedAt ?? capturedAt,
        occurredAt:
          row.occurredAt ??
          effectiveTime(row, next.runs, row.capturedAt ?? capturedAt),
      };
      if (Date.parse(stamp.capturedAt) < Date.parse(stamp.occurredAt))
        invalid(id + ".capturedAt", "Capture cannot precede occurrence");
      if (index !== -1) {
        if (!file.correction)
          invalid(
            k + "." + id,
            "Record exists. Use a correction and a new import ID.",
          );
        const previous = rows[index];
        if (
          "sourceId" in previous &&
          "sourceId" in row &&
          (row.sourceId !== previous.sourceId ||
            row.submittedBy !== previous.submittedBy)
        )
          invalid(k + "." + id, "Cannot reassign existing evidence");
        if ("runId" in previous && "assetId" in previous)
          affectedAssets.add(previous.assetId);
        changed.add(id);
      }
      if ("assetId" in row && "runId" in row) affectedAssets.add(row.assetId);
      rows[index < 0 ? rows.length : index] = { ...row, ...stamp };
    }
    // Every incoming row was checked against the schema for this collection.
    next[k] = rows as Case[K];
  }
  kinds.forEach(upsert);
  checkRelations(next);
  // A revised use can change the scope of both runs on a shared asset.
  // Include the old run when a correction moves an input elsewhere.
  for (const i of file.inputs ?? []) {
    const previous = c.inputs.find((x) => x.inputId === i.inputId);
    for (const r of next.runs)
      if (r.runId === i.runId || r.runId === previous?.runId)
        affectedAssets.add(r.assetId);
  }
  for (const r of next.runs)
    if (affectedAssets.has(r.assetId)) changed.add(r.runId);
  for (const r of next.receipts)
    if (changed.has(r.shipmentId)) changed.add(r.id);
  next.evidence = next.evidence.map((e) => {
    if (!changed.has(e.sourceId) || e.revision === revision) return e;
    const { verifiedBy: _, ...unsigned } = e;
    return {
      ...unsigned,
      state: "pending",
      reason: "Source changed. Independent review required.",
      revision,
      occurredAt: capturedAt,
      capturedAt,
    };
  });
  return next;
}

export function sample(index: number): Case {
  const source = [base, syrup, concentrate][index];
  if (!source) invalid("sample", "Unknown sample factory");
  const time =
    index === 0
      ? "2026-12-14T13:05:00+02:00"
      : "2026-12-" + (14 + index) + "T15:30:00+02:00";
  const tasks: Task[] =
    index === 0
      ? [
          {
            findingId: "mass:SGR-0248",
            key: "DEMO-41",
            summary: "Collect sugar intake and usage logs",
            done: true,
            sync: "current",
          },
          {
            findingId: "asset:B",
            key: "DEMO-42",
            summary: "Inspect the Tank 1 production log",
            done: true,
            sync: "current",
          },
          {
            findingId: "receipt:S1",
            key: "DEMO-43",
            summary: "Request dispatch receipts from Harare",
            done: true,
            sync: "current",
          },
        ]
      : [];
  const c = merge(
    {
      id: "RC-0" + (14 + index),
      projectId: "LOCAL",
      plantId: "01",
      rootLotId: source.lots![0].lotId,
      mode: "sample",
      title: [
        "Sugar lot investigation",
        "Syrup cleaning verification",
        "Concentrate recovery audit",
      ][index],
      revision: 0,
      phase: "Investigating",
      toleranceG: 0,
      stale: false,
      lastSync: time,
      imports: {},
      tasks,
      decisions: [],
      lots: [],
      runs: [],
      inputs: [],
      cleanings: [],
      dispositions: [],
      shipments: [],
      receipts: [],
      evidence: [],
    },
    source,
    time,
  );
  return {
    ...c,
    decisions: [
      {
        actor: "Sample coordinator",
        revision: 1,
        previousRevision: 0,
        time,
        action: "Loaded sample factory",
        reason: source.importId,
      },
    ],
  };
}
