import { prismaBase as p } from "../src/lib/dbBase";
import { prisma } from "../src/lib/db";
import { runWithClinic } from "../src/lib/tenantContext";
import { signUp } from "../src/app/signup/actions";
import { createOtpForPhone, verifyOtpForPhone } from "../src/lib/otp";

function assert(c: boolean, m: string) { if (!c) throw new Error("FAIL: " + m); console.log("  ✓ " + m); }
function fd(o: Record<string, string>) { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.append(k, v)); return f; }

async function cleanup(clinicId: string) {
  await runWithClinic(clinicId, async () => {
    await prisma.dentalChartEntry.deleteMany(); await prisma.referral.deleteMany();
    await prisma.homeExerciseProgram.deleteMany(); await prisma.physioRomEntry.deleteMany();
    await prisma.physioAssessment.deleteMany(); await prisma.message.deleteMany();
    await prisma.payment.deleteMany(); await prisma.invoiceLine.deleteMany(); await prisma.invoice.deleteMany();
    await prisma.physioSession.deleteMany(); await prisma.physioPackage.deleteMany();
    await prisma.imagingStudy.deleteMany(); await prisma.imagingOrder.deleteMany();
    await prisma.rxLine.deleteMany(); await prisma.prescription.deleteMany();
    await prisma.visit.deleteMany(); await prisma.appointment.deleteMany();
    await prisma.patient.deleteMany(); await prisma.staff.deleteMany();
  });
  await p.clinic.delete({ where: { id: clinicId } });
}

async function main() {
  const OWNER_PHONE = "90000 00011";
  const STAFF_PHONE = "90000 00022";
  const leftover = await p.clinic.findFirst({ where: { name: "OTP Test Clinic" }, select: { id: true } });
  if (leftover) await cleanup(leftover.id);

  const res = await signUp(fd({ clinicName: "OTP Test Clinic", specialty: "ORTHO", ownerName: "Dr. OTP Test", phone: OWNER_PHONE, email: "otptest@signuptest.local", password: "testpass1234" }));
  assert(res.ok, "signUp with a phone succeeds");
  const clinic = await p.clinic.findFirst({ where: { name: "OTP Test Clinic" }, select: { id: true } });
  if (!clinic) throw new Error("clinic not created");

  try {
    const owner = await p.staff.findFirst({ where: { clinicId: clinic.id, role: "OWNER_DOCTOR" }, select: { phone: true } });
    assert(owner?.phone === OWNER_PHONE, "owner was saved with the phone number");

    const o = await createOtpForPhone(OWNER_PHONE);
    const ou = o.devCode ? await verifyOtpForPhone(OWNER_PHONE, o.devCode) : null;
    assert(!!ou && ou.role === "OWNER_DOCTOR", "owner can sign in via phone-OTP");

    // phone-only staff (what createStaff produces when email/password are left blank)
    await runWithClinic(clinic.id, () => prisma.staff.create({ data: { name: "Reema PhoneOnly", role: "FRONT_DESK", phone: STAFF_PHONE, active: true } }));
    const s = await createOtpForPhone(STAFF_PHONE);
    const su = s.devCode ? await verifyOtpForPhone(STAFF_PHONE, s.devCode) : null;
    assert(!!su && su.role === "FRONT_DESK", "a phone-only staffer (no email/password) can sign in via phone-OTP");

    const dup = await signUp(fd({ clinicName: "Dup Clinic", specialty: "ORTHO", ownerName: "Dup", phone: OWNER_PHONE, email: "dup@signuptest.local", password: "testpass1234" }));
    assert(!dup.ok, "a second signup with the same phone is rejected (uniqueness)");
  } finally {
    await cleanup(clinic.id);
    console.log("🧹 cleaned up the test clinic");
  }
  console.log("\n✅ M3 CHECKS PASSED");
}

main().catch((e) => { console.error("\n❌", e); process.exit(1); }).finally(() => p.$disconnect());
