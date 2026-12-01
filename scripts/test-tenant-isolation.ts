// Clinic OS Phase 2 — tenant isolation test (CLINIC-OS-PLAN.md §3.2 mandates this).
// Proves the tenant-scoped Prisma client (src/lib/db.ts) cannot cross clinic boundaries.
// Creates a throwaway "Clinic B", runs assertions, then deletes it (try/finally).
//   npx tsx scripts/test-tenant-isolation.ts
//
// NOTE: runs against the real (shared) Neon DB. Self-cleaning; Clinic B lives for ~1s.
import { prismaBase as base } from "../src/lib/dbBase";
import { prisma } from "../src/lib/db";
import { runWithClinic } from "../src/lib/tenantContext";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("ASSERT FAILED: " + msg);
  console.log("  ✓ " + msg);
}

async function main() {
  // Capture Clinic A (the only clinic) BEFORE creating B.
  const clinicA = await base.clinic.findFirst();
  if (!clinicA) throw new Error("No existing clinic to test against.");
  const patientA = await base.patient.findFirst({ where: { clinicId: clinicA.id } });
  if (!patientA) throw new Error("Clinic A has no patients to test against.");

  const clinicB = await base.clinic.create({ data: { name: "ISOLATION-TEST Clinic B", specialty: "ORTHO" } });
  try {
    console.log(`Clinic A = ${clinicA.id} (${clinicA.name})`);
    console.log(`Clinic B = ${clinicB.id} (${clinicB.name})\n`);

    // 1. Scoped create stamps the active clinic.
    const pB = await runWithClinic(clinicB.id, () =>
      prisma.patient.create({ data: { name: "ZZ Isolation Test Patient B", phone: "+91 00000 00000" } }),
    );
    assert(pB.clinicId === clinicB.id, "scoped create stamps clinicId = B (not A)");

    // 2. Counts are scoped per clinic.
    const countA = await runWithClinic(clinicA.id, () => prisma.patient.count());
    const countB = await runWithClinic(clinicB.id, () => prisma.patient.count());
    assert(countB === 1, `clinic B sees exactly its 1 patient (saw ${countB})`);
    assert(countA >= 14, `clinic A sees its own ${countA} patients`);
    assert(countA !== countB, "A and B see different patient sets");

    // 3. findMany in B's context never returns A's rows.
    const listB = await runWithClinic(clinicB.id, () => prisma.patient.findMany());
    assert(listB.length === 1 && listB[0].id === pB.id, "clinic B findMany returns only B's patient");

    // 4. Cross-tenant findUnique by id is blocked (extendedWhereUnique adds clinicId).
    const leak = await runWithClinic(clinicB.id, () => prisma.patient.findUnique({ where: { id: patientA.id } }));
    assert(leak === null, "clinic B CANNOT read clinic A's patient by id");
    const own = await runWithClinic(clinicA.id, () => prisma.patient.findUnique({ where: { id: patientA.id } }));
    assert(own?.id === patientA.id, "clinic A CAN read its own patient by id");

    // 5. Cross-tenant write is blocked (0 rows touched; A's data untouched).
    const upd = await runWithClinic(clinicB.id, () =>
      prisma.patient.updateMany({ where: { id: patientA.id }, data: { address: "HACKED-BY-B" } }),
    );
    assert(upd.count === 0, "clinic B updateMany on A's patient affects 0 rows");
    const stillA = await base.patient.findUnique({ where: { id: patientA.id } });
    assert(stillA?.address !== "HACKED-BY-B", "clinic A's patient row is unchanged");

    // 6. Fail-closed: a scoped query with NO clinic in context throws.
    let threw = false;
    try {
      await prisma.patient.count();
    } catch {
      threw = true;
    }
    assert(threw, "scoped query with NO clinic context throws (fail-closed)");

    console.log("\n✅ ALL TENANT-ISOLATION CHECKS PASSED");
  } finally {
    await base.patient.deleteMany({ where: { clinicId: clinicB.id } });
    await base.clinic.delete({ where: { id: clinicB.id } });
    console.log("🧹 Cleaned up ISOLATION-TEST Clinic B");
  }
}

main()
  .catch((e) => {
    console.error("\n❌ ISOLATION TEST FAILED\n", e);
    process.exit(1);
  })
  .finally(() => base.$disconnect());
