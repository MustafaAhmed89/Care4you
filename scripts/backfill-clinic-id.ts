// One-time data migration for Clinic OS Phase 2 (multi-tenancy).
// The additive `prisma db push` added a nullable `clinicId` to every tenant model, so all
// pre-existing rows have clinicId = NULL. The tenant-scoped client fails closed when a row's
// clinic doesn't match the session — and existing staff would have a NULL clinicId, breaking
// login. This backfills every NULL clinicId to the single existing clinic.
//
// Safe + idempotent: only touches rows where clinicId IS NULL. Run once per database:
//   npx tsx scripts/backfill-clinic-id.ts
// Uses the UNSCOPED base client (no clinic in context yet — that's the whole point).
import { prismaBase as p } from "../src/lib/dbBase";

// camelCase model accessors for the 20 tenant models (same set as TENANT_MODELS in src/lib/db.ts).
const TENANT_MODELS = [
  "staff", "patient", "appointment", "visit", "prescription", "rxLine",
  "imagingStudy", "imagingOrder", "homeExerciseProgram", "hepExercise",
  "physioPackage", "physioSession", "physioAssessment", "physioRomEntry",
  "invoice", "invoiceLine", "payment", "message", "referral", "dentalChartEntry",
] as const;

async function main() {
  const clinics = await p.clinic.findMany({ select: { id: true, name: true } });
  if (clinics.length === 0) {
    console.error("No clinic found — nothing to backfill to. Seed a clinic first.");
    process.exit(1);
  }
  if (clinics.length > 1) {
    console.error(
      `Found ${clinics.length} clinics; this single-clinic backfill is ambiguous. ` +
        "Resolve manually.\n" + clinics.map((c) => `  - ${c.id} (${c.name})`).join("\n"),
    );
    process.exit(1);
  }
  const clinic = clinics[0];
  console.log(`Backfilling NULL clinicId -> ${clinic.id} (${clinic.name})\n`);

  let total = 0;
  for (const model of TENANT_MODELS) {
    const res = await (p as any)[model].updateMany({
      where: { clinicId: null },
      data: { clinicId: clinic.id },
    });
    total += res.count;
    console.log(`  ${model.padEnd(22)} ${res.count} row(s) updated`);
  }
  console.log(`\nDone. ${total} row(s) backfilled.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
