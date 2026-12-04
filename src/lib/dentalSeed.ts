import { fromZonedTime, toZonedTime } from "date-fns-tz";
import bcrypt from "bcryptjs";
import { DEMO_PASSWORD } from "./constants";
import { prismaBase } from "./dbBase";
import { prisma } from "./db";
import { runWithClinic } from "./tenantContext";

// Clinic OS — the DENTAL demo clinic (second isDemo clinic, created by seedDemo alongside the
// ortho one). Shows the Dental vertical: odontogram/tooth charts, dental X-ray + AERB, 6-month
// recalls, and treatment-plan billing. Physio/HEP are OFF in DENTAL mode (see specialties.ts),
// so this data deliberately has none.
//
// BRANDING is env-driven with NEUTRAL defaults, because this repo is PUBLIC: the live demo can
// show a real prospect's clinic on the letterhead (set DEMO_DENTAL_* in Vercel / .env) without
// committing their name here. Change those env vars to re-point the demo at the next prospect.

const TZ = "Asia/Kolkata";
const nowZoned = () => toZonedTime(new Date(), TZ);
// "today in IST" at HH:MM as the correct absolute instant (server runs in UTC on Vercel).
const at = (h: number, m = 0) => {
  const z = nowZoned();
  return fromZonedTime(new Date(z.getFullYear(), z.getMonth(), z.getDate(), h, m, 0, 0), TZ);
};
const daysAgo = (n: number) => {
  const z = nowZoned();
  return fromZonedTime(new Date(z.getFullYear(), z.getMonth(), z.getDate() - n, 12, 0, 0, 0), TZ);
};
const inDays = (n: number, h: number, m = 0) => new Date(at(h, m).getTime() + n * 86400000);

export async function seedDentalDemo() {
  const brand = {
    name: process.env.DEMO_DENTAL_NAME || "BrightSmile Dental Care",
    doctor: process.env.DEMO_DENTAL_DOCTOR || "Dr. Anita Rao",
    address: process.env.DEMO_DENTAL_ADDRESS || "100 Promenade Road, Frazer Town, Bengaluru 560005",
    phone: process.env.DEMO_DENTAL_PHONE || "+91 80 4100 2200",
    initials: process.env.DEMO_DENTAL_INITIALS || "BS",
    consultFee: Number(process.env.DEMO_DENTAL_CONSULT_FEE) || 300,
  };

  // Tenant root — created unscoped. specialty:"DENTAL" flips modules/menus/terminology +
  // turns on the odontogram. Dental X-ray (IOPA/OPG) is AERB-regulated, so AERB fields are set.
  const clinic = await prismaBase.clinic.create({
    data: {
      name: brand.name,
      specialty: "DENTAL",
      tagline: "Dentistry • Oral Care • Digital X-ray",
      address: brand.address,
      phone: brand.phone,
      logoInitials: brand.initials,
      brandColor: "#0ea5e9",
      doctorName: brand.doctor,
      nmcRegNo: "KSDC/2004/7781", // demo dental-council reg (generic, not a real person's)
      gstRegistered: false,
      aerbLicenceNo: "AERB/DEN/2020/BLR/4567",
      aerbRso: brand.doctor,
      aerbRenewal: fromZonedTime(new Date(nowZoned().getFullYear() + 1, 5, 30, 12, 0, 0, 0), TZ),
      kpmeRegNo: "KPME/BBMP/2016/4521",
      pharmacyEnabled: false,
      isDemo: true,
    },
  });

  return runWithClinic(clinic.id, async () => {
    const demoHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    // Login emails are fixed + neutral (not the prospect's) so creds stay stable across rebrands.
    const dentist = await prisma.staff.create({
      data: { name: brand.doctor, role: "OWNER_DOCTOR", nmcRegNo: "KSDC/2004/7781", isProvider: true, phone: "+91 98451 70001", email: "owner@dental.demo", passwordHash: demoHash },
    });
    const frontDesk = await prisma.staff.create({ data: { name: "Shalini R", role: "FRONT_DESK", phone: "+91 98451 70002", email: "frontdesk@dental.demo", passwordHash: demoHash } });
    await prisma.staff.create({ data: { name: "Rekha M", role: "ADMIN", phone: "+91 98451 70003", email: "admin@dental.demo", passwordHash: demoHash } });

    const P: Record<string, any> = {};
    const patients: [string, string, string, string, number, string][] = [
      ["rohan", "Rohan Desai", "+91 98867 30001", "M", 34, "Cox Town, Bengaluru"],
      ["sneha", "Sneha Kulkarni", "+91 98867 30002", "F", 29, "Frazer Town, Bengaluru"],
      ["imran", "Imran Pasha", "+91 98867 30003", "M", 41, "Cooke Town, Bengaluru"],
      ["aarav", "Aarav Rao", "+91 98867 30004", "M", 8, "Benson Town, Bengaluru"],
      ["priyanka", "Priyanka Jain", "+91 98867 30005", "F", 32, "Jayamahal, Bengaluru"],
      ["mohan", "Mohan Prabhu", "+91 98867 30006", "M", 55, "Frazer Town, Bengaluru"],
      ["nadia", "Nadia Rahman", "+91 98867 30007", "F", 38, "Cox Town, Bengaluru"],
      ["sureshB", "Suresh Babu", "+91 98867 30008", "M", 60, "Kammanahalli, Bengaluru"],
      ["ananya", "Ananya Pillai", "+91 98867 30009", "F", 26, "Cooke Town, Bengaluru"],
      ["karthik", "Karthik Iyer", "+91 98867 30010", "M", 45, "Richards Town, Bengaluru"],
      ["divya", "Divya Menon", "+91 98867 30011", "F", 23, "Frazer Town, Bengaluru"],
      ["ramya", "Ramya Gowda", "+91 98867 30012", "F", 37, "Cox Town, Bengaluru"],
    ];
    for (const [key, name, phone, gender, age, address] of patients) {
      P[key] = await prisma.patient.create({
        data: {
          name, phone, gender, age, address,
          whatsappOptIn: true, consentStatus: "GRANTED",
          consentAt: daysAgo(Math.floor(Math.random() * 200) + 5),
          createdAt: daysAgo(Math.floor(Math.random() * 400) + 10),
        },
      });
    }

    const appt = (patient: any, serviceType: string, time: Date, status: string, source: string, tokenNo: number | null, reason?: string) =>
      prisma.appointment.create({ data: { patientId: patient.id, providerId: dentist.id, serviceType, scheduledStart: time, status, source, tokenNo: tokenNo ?? undefined, reason } });

    // Today's chair-side queue for the dentist.
    const aRohan = await appt(P.rohan, "CONSULT", at(9, 30), "COMPLETED", "WALK_IN", 1, "Severe toothache, lower-left");
    const aAnanya = await appt(P.ananya, "CONSULT", at(9, 50), "COMPLETED", "PHONE", 2, "Cavity, upper-right");
    await appt(P.karthik, "CONSULT", at(9, 15), "NO_SHOW", "PHONE", null, "Tooth sensitivity");
    const aRamya = await appt(P.ramya, "FOLLOWUP", at(10, 10), "IN_PROGRESS", "WHATSAPP", 3, "Crown fitting (26)");
    await appt(P.sneha, "CONSULT", at(10, 30), "CHECKED_IN", "WHATSAPP", 4, "6-month cleaning & check-up");
    await appt(P.imran, "CONSULT", at(10, 45), "CHECKED_IN", "WALK_IN", 5, "Lower-left wisdom tooth pain");
    await appt(P.aarav, "CONSULT", at(11, 0), "CHECKED_IN", "WALK_IN", 6, "Milk-tooth cavity");
    await appt(P.priyanka, "CONSULT", at(11, 30), "BOOKED", "PHONE", 7, "Teeth-whitening consult");
    const aMohan = await appt(P.mohan, "CONSULT", at(12, 0), "BOOKED", "WHATSAPP", 8, "Chipped upper front tooth");

    // Mohan confirmed today's slot from the WhatsApp link (shows as patient-confirmed).
    await prisma.appointment.update({
      where: { id: aMohan.id },
      data: { status: "CONFIRMED", patientResponse: "CONFIRMED", respondedAt: at(8, 35), requestHandled: true },
    });
    // Two future appointments the patient reschedul-ed / cancel-led from the link — these surface
    // on the desk as "Reschedule & cancellation requests" (freed/rebook slots).
    const aNadiaResched = await prisma.appointment.create({
      data: {
        patientId: P.nadia.id, providerId: dentist.id, serviceType: "FOLLOWUP", scheduledStart: inDays(2, 11, 0),
        status: "RESCHEDULED", source: "WHATSAPP", reason: "Scaling review",
        patientResponse: "RESCHEDULE", responseNote: "Could we do an early morning next week? Easier before work.",
        respondedAt: daysAgo(0), requestHandled: false,
      },
    });
    await prisma.appointment.create({
      data: {
        patientId: P.sureshB.id, providerId: dentist.id, serviceType: "FOLLOWUP", scheduledStart: inDays(1, 16, 0),
        status: "CANCELLED", source: "WHATSAPP", reason: "Denture adjustment",
        patientResponse: "CANCELLED", responseNote: "Travelling this week — will call to rebook.",
        respondedAt: daysAgo(0), requestHandled: false,
      },
    });

    // Visits + per-tooth odontogram findings (DentalChartEntry) + prescriptions.
    const mkChart = (visitId: string, rows: { toothNumber: string; condition?: string; procedure?: string; surface?: string; note?: string }[]) =>
      Promise.all(rows.map((r) => prisma.dentalChartEntry.create({ data: { visitId, ...r } })));

    // Rohan — the treatment-plan / case-acceptance story (RCT + crown).
    const vRohan = await prisma.visit.create({
      data: {
        patientId: P.rohan.id, appointmentId: aRohan.id, providerId: dentist.id, date: at(9, 40),
        encounterType: "FIRST", complaint: "Severe pain in the lower-left back tooth, worse at night.",
        diagnosis: "Irreversible pulpitis, 36 (deep caries, pulp involved).",
        plan: "Root canal (RCT) on 36 over 2 visits, then a crown. Antibiotics + analgesics meanwhile.", followUpWeeks: 1,
      },
    });
    await mkChart(vRohan.id, [{ toothNumber: "36", condition: "Caries", procedure: "Root canal (RCT)", surface: "O", note: "Deep distal caries, pulp exposed." }]);
    const rxRohan = await prisma.prescription.create({ data: { visitId: vRohan.id, advice: "Soft diet on the left side. Warm salt-water rinses. Complete the antibiotic course." } });
    await prisma.rxLine.createMany({
      data: [
        { prescriptionId: rxRohan.id, genericName: "Amoxicillin", brandName: "Mox", dose: "500 mg", frequency: "1-1-1", duration: "5 days", scheduleFlag: "H" },
        { prescriptionId: rxRohan.id, genericName: "Metronidazole", brandName: "Metrogyl", dose: "400 mg", frequency: "1-1-1", duration: "5 days", scheduleFlag: "H" },
        { prescriptionId: rxRohan.id, genericName: "Ibuprofen", brandName: "Brufen", dose: "400 mg", frequency: "1-0-1", duration: "3 days", scheduleFlag: "NONE" },
        { prescriptionId: rxRohan.id, genericName: "Chlorhexidine mouthwash", brandName: "Hexidine", dose: "0.2%", frequency: "Rinse 2x/day", duration: "7 days", scheduleFlag: "NONE" },
      ],
    });

    // Ananya — quick filling.
    const vAnanya = await prisma.visit.create({
      data: {
        patientId: P.ananya.id, appointmentId: aAnanya.id, providerId: dentist.id, date: at(9, 58),
        encounterType: "FIRST", complaint: "Sensitivity + a visible cavity on an upper-right tooth.",
        diagnosis: "Dental caries, 16 (occlusal).", plan: "Composite (tooth-coloured) filling, 16. Reinforce brushing/flossing.", followUpWeeks: 24,
      },
    });
    await mkChart(vAnanya.id, [{ toothNumber: "16", condition: "Caries", procedure: "Composite filling", surface: "O" }]);

    // Imran — impacted wisdom tooth → OPG → referral to oral surgeon.
    const vImran = await prisma.visit.create({
      data: {
        patientId: P.imran.id, providerId: dentist.id, date: at(10, 55),
        encounterType: "FIRST", complaint: "Recurring pain + swelling around the lower-left wisdom tooth.",
        diagnosis: "Impacted 38 (mesioangular), with pericoronitis.", plan: "OPG taken. Refer to oral & maxillofacial surgeon for surgical extraction. Antibiotics meanwhile.", followUpWeeks: 2,
      },
    });
    await mkChart(vImran.id, [{ toothNumber: "38", condition: "Impacted", note: "Mesioangular impaction; operculum inflamed." }]);
    const rxImran = await prisma.prescription.create({ data: { visitId: vImran.id, advice: "Warm salt-water rinses. Avoid chewing on the left until seen by the surgeon." } });
    await prisma.rxLine.createMany({
      data: [
        { prescriptionId: rxImran.id, genericName: "Amoxicillin + Clavulanate", brandName: "Augmentin", dose: "625 mg", frequency: "1-0-1", duration: "5 days", scheduleFlag: "H" },
        { prescriptionId: rxImran.id, genericName: "Ibuprofen", brandName: "Brufen", dose: "400 mg", frequency: "1-1-1", duration: "3 days", scheduleFlag: "NONE" },
      ],
    });

    // Aarav — child, deciduous tooth.
    const vAarav = await prisma.visit.create({
      data: {
        patientId: P.aarav.id, providerId: dentist.id, date: at(11, 10),
        encounterType: "FIRST", complaint: "Mother reports a cavity in a lower-left milk tooth.",
        diagnosis: "Caries, 75 (deciduous second molar).", plan: "Glass-ionomer (GIC) filling, 75. Topical fluoride application. Diet counselling.", followUpWeeks: 24,
      },
    });
    await mkChart(vAarav.id, [{ toothNumber: "75", condition: "Caries", procedure: "Composite filling", surface: "O", note: "Deciduous tooth; GIC restoration." }]);

    // Mohan — fractured front tooth → crown (pre-op IOPA ordered, waiting in the worklist).
    const vMohan = await prisma.visit.create({
      data: {
        patientId: P.mohan.id, providerId: dentist.id, date: daysAgo(3),
        encounterType: "FIRST", complaint: "Chipped an upper front tooth on a fall; conscious about the smile.",
        diagnosis: "Fractured 11 (enamel-dentine, no pulp exposure).", plan: "Crown on 11. Pre-op IOPA. Shade-matched zirconia crown.", followUpWeeks: 1,
      },
    });
    await mkChart(vMohan.id, [{ toothNumber: "11", condition: "Fractured", procedure: "Crown", note: "Shade A2; zirconia." }]);

    // Dental X-ray (AERB-logged) — OPG for Imran, IOPA for Rohan; one IOPA order still waiting.
    const OPG_UNIT = "Carestream CS 8100";
    const IOPA_UNIT = "Genoray Port-X IOPA";
    await prisma.imagingStudy.create({
      data: {
        patientId: P.imran.id, visitId: vImran.id, bodyPart: "OPG (Panoramic)", view: "Panoramic", side: "NA",
        studyDate: at(10, 50), reportStatus: "SHARED",
        reportText: "Mesioangular impaction of 38 with pericoronal radiolucency. Remaining dentition within normal limits.",
        imagePath: "/samples/sample-xray.svg", sharedAt: at(11, 5),
        machineModel: OPG_UNIT, kvp: 66, mas: 10, operatorId: frontDesk.id,
      },
    });
    await prisma.imagingStudy.create({
      data: {
        patientId: P.rohan.id, visitId: vRohan.id, bodyPart: "IOPA — 36", view: "Periapical", side: "NA",
        studyDate: at(9, 36), reportStatus: "READY",
        reportText: "Deep distal caries on 36 approximating the pulp, with early periapical radiolucency.",
        imagePath: "/samples/sample-xray.svg",
        machineModel: IOPA_UNIT, kvp: 60, mas: 7, operatorId: frontDesk.id,
      },
    });
    await prisma.imagingOrder.create({
      data: { patientId: P.mohan.id, orderedById: dentist.id, region: "IOPA — 11", view: "Periapical", side: "NA", note: "Pre-crown assessment of 11 (fractured)." },
    });

    // Billing — consultation (brand fee), procedures, X-ray. Mix of paid / part-paid / due.
    const makeInvoice = async ({ patient, visitId, lines, payments, status, notes }: any) => {
      const inv = await prisma.invoice.create({ data: { patientId: patient.id, visitId: visitId ?? null, date: new Date(), status, notes } });
      for (const l of lines) {
        await prisma.invoiceLine.create({
          data: { invoiceId: inv.id, itemType: l.itemType, description: l.description, qty: l.qty ?? 1, unitPrice: l.unitPrice, gstExempt: true, gstRate: 0, lineTotal: (l.qty ?? 1) * l.unitPrice },
        });
      }
      for (const p of payments ?? []) {
        await prisma.payment.create({ data: { invoiceId: inv.id, amount: p.amount, mode: p.mode, paidAt: p.paidAt ?? new Date(), collectedById: frontDesk.id } });
      }
      return inv;
    };
    const CONSULT = (p?: string) => ({ itemType: "CONSULT", description: `Consultation — ${brand.doctor}${p ? ` (${p})` : ""}`, unitPrice: brand.consultFee });
    await makeInvoice({ patient: P.rohan, visitId: vRohan.id, lines: [CONSULT(), { itemType: "PROCEDURE", description: "Root canal treatment (RCT) — 36", unitPrice: 6000 }], payments: [{ amount: 3000 + brand.consultFee, mode: "UPI", paidAt: at(9, 48) }], status: "PARTIAL", notes: "RCT advance paid; balance ₹3000 on completion." });
    await makeInvoice({ patient: P.ananya, visitId: vAnanya.id, lines: [CONSULT(), { itemType: "PROCEDURE", description: "Composite filling — 16", unitPrice: 1800 }], payments: [{ amount: brand.consultFee + 1800, mode: "UPI", paidAt: at(10, 5) }], status: "PAID" });
    await makeInvoice({ patient: P.sneha, lines: [{ itemType: "PROCEDURE", description: "Scaling & polishing (full mouth)", unitPrice: 1200 }], payments: [{ amount: 1200, mode: "CASH", paidAt: at(10, 50) }], status: "PAID" });
    await makeInvoice({ patient: P.aarav, lines: [CONSULT(), { itemType: "PROCEDURE", description: "GIC filling — 75 + fluoride application", unitPrice: 900 }], payments: [{ amount: brand.consultFee + 900, mode: "CASH", paidAt: at(11, 20) }], status: "PAID" });
    await makeInvoice({ patient: P.imran, visitId: vImran.id, lines: [CONSULT(), { itemType: "XRAY", description: "OPG (panoramic X-ray)", unitPrice: 600 }], payments: [{ amount: brand.consultFee + 600, mode: "CARD", paidAt: at(11, 8) }], status: "PAID" });
    await makeInvoice({ patient: P.ramya, lines: [{ itemType: "PROCEDURE", description: "Zirconia crown — 26", unitPrice: 8000 }], payments: [{ amount: 4000, mode: "UPI", paidAt: daysAgo(10) }], status: "PARTIAL", notes: "Crown advance paid; balance ₹4000 on fitting (today)." });
    await makeInvoice({ patient: P.mohan, lines: [{ itemType: "PROCEDURE", description: "Zirconia crown — 11 (advance)", unitPrice: 8000 }], payments: [], status: "UNPAID", notes: "Estimate given; to confirm after pre-op IOPA." });

    // WhatsApp (mock) — the recall is the dental growth lever.
    const msg = (patient: any, type: string, body: string, status: string, sentAt: Date) =>
      prisma.message.create({ data: { patientId: patient.id, type, body, status, sentAt, channel: "WHATSAPP" } });
    await msg(P.sneha, "RECALL", `Hello Sneha Kulkarni, it's been 6 months since your last cleaning at ${brand.name}. Time for your check-up & scaling to keep things healthy — reply to book a slot. — ${brand.name}`, "READ", at(8, 0));
    await msg(P.imran, "REPORT_SHARE", `Hello Imran Pasha, your OPG (dental X-ray) from ${brand.name} is ready and attached. We've referred you to an oral surgeon — details in your referral letter. — ${brand.name}`, "DELIVERED", at(11, 6));
    await msg(P.sneha, "CONFIRM", `Hi Sneha Kulkarni, your appointment at ${brand.name} is confirmed for today, 10:30 AM. Token: 4. Reply to reschedule. — ${brand.name}`, "READ", at(7, 50));
    await msg(P.imran, "REMINDER_2H", `See you soon, Imran Pasha! Your appointment at ${brand.name} is at 10:45 AM today. — ${brand.name}`, "READ", at(8, 45));
    await msg(P.mohan, "REMINDER_24H", `Reminder: Mohan Prabhu, you have an appointment at ${brand.name} today at 12:00 PM for your crown. Reply CANCEL or RESCHEDULE if needed. — ${brand.name}`, "READ", daysAgo(0));
    await msg(P.nadia, "REMINDER_24H", `Reminder: Nadia Rahman, your scaling review at ${brand.name} is coming up. Can't make it? Reschedule or cancel here: https://care4you.vercel.app/appt/${aNadiaResched.id} — ${brand.name}`, "READ", daysAgo(0));

    // Referrals — oral surgeon (impacted wisdom) + orthodontist (teen, crowding).
    await prisma.referral.create({
      data: {
        patientId: P.imran.id, providerId: dentist.id, visitId: vImran.id, date: at(11, 2),
        referToName: "Dr. Faisal Ahmed", specialty: "Oral & Maxillofacial Surgery", referToFacility: "Manipal Hospital, Old Airport Road",
        urgency: "ROUTINE",
        reason: "Surgical extraction of an impacted lower-left third molar (38) with recurrent pericoronitis.",
        clinicalSummary:
          "Presenting complaint: Recurrent pain and swelling around the lower-left wisdom tooth.\nFindings: OPG shows mesioangular impaction of 38 with a pericoronal radiolucency; operculum inflamed.\nManagement so far: Antibiotics for the acute episode; advised surgical removal.",
        medications: "Amoxicillin + Clavulanate (Augmentin) 625 mg, 1-0-1\nIbuprofen (Brufen) 400 mg, 1-1-1",
      },
    });
    await prisma.referral.create({
      data: {
        patientId: P.divya.id, providerId: dentist.id, date: daysAgo(2),
        referToName: "Dr. Shreya Kamath", specialty: "Orthodontics", referToFacility: "Smile Align Orthodontic Centre, Indiranagar",
        urgency: "ROUTINE",
        reason: "Orthodontic opinion for anterior crowding and a Class II tendency in a 23-year-old.",
        clinicalSummary:
          "Presenting complaint: Unhappy with crowded upper front teeth.\nFindings: Moderate anterior crowding, good oral hygiene, no active caries.\nFor assessment of fixed appliances vs clear aligners.",
        medications: "",
      },
    });

    const patientCount = await prisma.patient.count();
    const apptCount = await prisma.appointment.count();
    return { patients: patientCount, appointments: apptCount };
  });
}
