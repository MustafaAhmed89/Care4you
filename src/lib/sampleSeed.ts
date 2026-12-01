import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/db";
import type { SpecialtyKey } from "@/lib/specialties";

// Phase 3 — starter sample data for a NEWLY signed-up clinic, so its dashboard looks alive
// for evaluation (a populated Today's Queue + a little billing). Called inside
// runWithClinic(clinicId, …) from the signup action, so the scoped `prisma` auto-stamps
// clinicId on every row. The signed-up owner is the single provider. Deliberately lighter
// than the full demo seed (src/lib/seed.ts) — no extra staff, no deep clinical history.

const TZ = "Asia/Kolkata";
function nowZoned() {
  return toZonedTime(new Date(), TZ);
}
// "today in IST" at HH:MM as the correct absolute instant (server runs in UTC on Vercel).
function at(h: number, m = 0) {
  const z = nowZoned();
  return fromZonedTime(new Date(z.getFullYear(), z.getMonth(), z.getDate(), h, m, 0, 0), TZ);
}
function daysAgo(n: number) {
  const z = nowZoned();
  return fromZonedTime(new Date(z.getFullYear(), z.getMonth(), z.getDate() - n, 12, 0, 0, 0), TZ);
}

// name, phone, gender, age, address
const SAMPLE_PATIENTS: [string, string, string, number, string][] = [
  ["Arjun Nair", "+91 90000 10001", "M", 42, "Indiranagar, Bengaluru"],
  ["Priya Menon", "+91 90000 10002", "F", 35, "Koramangala, Bengaluru"],
  ["Rahul Verma", "+91 90000 10003", "M", 58, "Whitefield, Bengaluru"],
  ["Sneha Rao", "+91 90000 10004", "F", 29, "HSR Layout, Bengaluru"],
  ["Imran Khan", "+91 90000 10005", "M", 47, "Jayanagar, Bengaluru"],
  ["Kavya Reddy", "+91 90000 10006", "F", 51, "Malleshwaram, Bengaluru"],
];

// A specialty-appropriate chief complaint / diagnosis for the two sample visits.
function sampleClinical(specialty: SpecialtyKey) {
  switch (specialty) {
    case "DENTAL":
      return { complaint: "Toothache, upper right molar", diagnosis: "Dental caries (tooth 16)", plan: "Restoration advised; review in 2 weeks." };
    case "DERMA":
      return { complaint: "Itchy rash on the forearm", diagnosis: "Contact dermatitis", plan: "Topical steroid; avoid the irritant." };
    case "GP":
      return { complaint: "Fever and cold for 3 days", diagnosis: "Viral upper-respiratory infection", plan: "Symptomatic care, hydration; review if it persists." };
    default:
      return { complaint: "Right knee pain on stairs", diagnosis: "Early osteoarthritis, right knee", plan: "Physiotherapy + NSAIDs; review in 4 weeks." };
  }
}

export async function seedSampleClinic(_clinicId: string, ownerStaffId: string, specialty: SpecialtyKey) {
  const P: any[] = [];
  for (const [name, phone, gender, age, address] of SAMPLE_PATIENTS) {
    P.push(
      await prisma.patient.create({
        data: {
          name, phone, gender, age, address,
          whatsappOptIn: true, consentStatus: "GRANTED",
          consentAt: daysAgo(10), createdAt: daysAgo(Math.floor(Math.random() * 30) + 5),
        },
      }),
    );
  }

  const appt = (patient: any, time: Date, status: string, source: string, tokenNo: number, reason: string) =>
    prisma.appointment.create({
      data: { patientId: patient.id, providerId: ownerStaffId, serviceType: "CONSULT", scheduledStart: time, status, source, tokenNo, reason },
    });

  // A populated queue: 2 done, 1 in consult, 3 waiting/booked.
  const a0 = await appt(P[0], at(9, 30), "COMPLETED", "WALK_IN", 1, "Follow-up");
  const a1 = await appt(P[1], at(9, 50), "COMPLETED", "PHONE", 2, "New complaint");
  await appt(P[2], at(10, 10), "IN_PROGRESS", "WALK_IN", 3, "Consultation");
  await appt(P[3], at(10, 40), "CHECKED_IN", "WHATSAPP", 4, "Consultation");
  await appt(P[4], at(11, 10), "BOOKED", "PHONE", 5, "Consultation");
  await appt(P[5], at(11, 40), "BOOKED", "WHATSAPP", 6, "Consultation");

  const c = sampleClinical(specialty);
  const injury: Record<string, any> = specialty === "ORTHO" ? { injurySite: "Right knee", injurySide: "RIGHT" } : {};
  const v0 = await prisma.visit.create({
    data: { patientId: P[0].id, appointmentId: a0.id, providerId: ownerStaffId, date: at(9, 40), encounterType: "FOLLOW_UP", complaint: c.complaint, diagnosis: c.diagnosis, plan: c.plan, followUpWeeks: 4, ...injury },
  });
  await prisma.visit.create({
    data: { patientId: P[1].id, appointmentId: a1.id, providerId: ownerStaffId, date: at(10, 0), encounterType: "FIRST", complaint: c.complaint, diagnosis: c.diagnosis, plan: c.plan },
  });

  // Two paid consults so "Done today" / "Collected today" aren't zero.
  const inv0 = await prisma.invoice.create({ data: { patientId: P[0].id, visitId: v0.id, date: new Date(), status: "PAID" } });
  await prisma.invoiceLine.create({ data: { invoiceId: inv0.id, itemType: "CONSULT", description: "Consultation", qty: 1, unitPrice: 500, gstExempt: true, gstRate: 0, lineTotal: 500 } });
  await prisma.payment.create({ data: { invoiceId: inv0.id, amount: 500, mode: "CASH", paidAt: at(9, 45), collectedById: ownerStaffId } });

  const inv1 = await prisma.invoice.create({ data: { patientId: P[1].id, date: new Date(), status: "PAID" } });
  await prisma.invoiceLine.create({ data: { invoiceId: inv1.id, itemType: "CONSULT", description: "Consultation", qty: 1, unitPrice: 500, gstExempt: true, gstRate: 0, lineTotal: 500 } });
  await prisma.payment.create({ data: { invoiceId: inv1.id, amount: 500, mode: "UPI", paidAt: at(10, 5), collectedById: ownerStaffId } });
}
