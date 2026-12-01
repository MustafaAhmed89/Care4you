"use server";

import { prisma } from "@/lib/db";
import { prismaBase } from "@/lib/dbBase";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { CLINIC_TZ } from "@/lib/day";
import { buildMessage, getProvider, type MessageType } from "@/lib/messaging";
import bcrypt from "bcryptjs";
import { requireRole } from "@/lib/session";
import { ACTION_ROLES, ALL_ROLES, ROLES } from "@/lib/constants";
import { specialtyProfile } from "@/lib/specialties";
import { getCurrentClinic } from "@/lib/clinicConfig";
import { phoneLast10, phoneTaken } from "@/lib/otp";

function todayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

async function getClinic() {
  // The signed-in clinic (not an arbitrary one). Safe for multi-clinic.
  return getCurrentClinic();
}

// Public base URL for patient-facing links (F-03 reschedule/cancel). Override with
// APP_BASE_URL in the environment; defaults to the production demo domain.
function appBaseUrl(): string {
  return (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://care4you.vercel.app").replace(/\/+$/, "");
}

// (F-23) The demo role switcher (setRole) was removed — roles now come from the
// authenticated session. See src/lib/auth.ts and src/lib/session.ts.

// ---- queue ----
export async function registerWalkIn(formData: FormData) {
  await requireRole(...ACTION_ROLES.registerWalkIn);
  const name = String(formData.get("name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const providerId = String(formData.get("providerId") || "");
  const serviceType = String(formData.get("serviceType") || "CONSULT");
  const reason = String(formData.get("reason") || "").trim() || null;
  const source = String(formData.get("source") || "WALK_IN");
  if (!name || !phone || !providerId) return;

  // find existing patient by phone, else create
  let patient = await prisma.patient.findFirst({ where: { phone, softDeleted: false } });
  if (!patient) {
    patient = await prisma.patient.create({
      data: { name, phone, whatsappOptIn: true, consentStatus: "GRANTED", consentAt: new Date() },
    });
  }

  const { start, end } = todayRange();
  const count = await prisma.appointment.count({
    where: { providerId, tokenNo: { not: null }, scheduledStart: { gte: start, lte: end } },
  });

  await prisma.appointment.create({
    data: {
      patientId: patient.id,
      providerId,
      serviceType,
      scheduledStart: new Date(),
      status: "CHECKED_IN",
      source,
      tokenNo: count + 1,
      reason,
    },
  });
  revalidatePath("/");
}

export async function updateApptStatus(formData: FormData) {
  await requireRole(...ACTION_ROLES.updateApptStatus);
  const id = String(formData.get("id"));
  const status = String(formData.get("status"));
  if (!id || !status) return;
  await prisma.appointment.update({ where: { id }, data: { status } });
  revalidatePath("/");
}

// ---- visit + prescription ----
export async function createVisit(formData: FormData) {
  await requireRole(...ACTION_ROLES.createVisit);
  const patientId = String(formData.get("patientId"));
  const providerId = String(formData.get("providerId"));
  const appointmentId = String(formData.get("appointmentId") || "") || null;
  const encounterType = String(formData.get("encounterType") || "FIRST");
  const complaint = String(formData.get("complaint") || "") || null;
  const injurySite = String(formData.get("injurySite") || "") || null;
  const injurySide = String(formData.get("injurySide") || "NA") || null;
  const diagnosis = String(formData.get("diagnosis") || "") || null;
  const plan = String(formData.get("plan") || "") || null;
  const followUpWeeksRaw = String(formData.get("followUpWeeks") || "");
  const followUpWeeks = followUpWeeksRaw ? parseInt(followUpWeeksRaw, 10) : null;
  const advice = String(formData.get("advice") || "") || null;
  let lines: any[] = [];
  try {
    lines = JSON.parse(String(formData.get("lines") || "[]"));
  } catch {}

  const visit = await prisma.visit.create({
    data: {
      patientId,
      providerId,
      appointmentId: appointmentId || undefined,
      encounterType,
      complaint,
      injurySite,
      injurySide,
      diagnosis,
      plan,
      followUpWeeks,
    },
  });

  const validLines = lines.filter((l) => l && l.genericName && l.genericName.trim());
  if (validLines.length || advice) {
    const rx = await prisma.prescription.create({ data: { visitId: visit.id, advice } });
    if (validLines.length) {
      await prisma.rxLine.createMany({
        data: validLines.map((l) => ({
          prescriptionId: rx.id,
          genericName: l.genericName,
          brandName: l.brandName || null,
          dose: l.dose || null,
          frequency: l.frequency || null,
          duration: l.duration || null,
          scheduleFlag: l.scheduleFlag || "NONE",
        })),
      });
    }
  }

  // Clinic OS — Dental: persist the odontogram entries captured on the visit form.
  let dental: any[] = [];
  try {
    dental = JSON.parse(String(formData.get("dentalChart") || "[]"));
  } catch {}
  const validDental = dental.filter((d) => d && d.toothNumber);
  if (validDental.length) {
    await prisma.dentalChartEntry.createMany({
      data: validDental.map((d) => ({
        visitId: visit.id,
        toothNumber: String(d.toothNumber),
        condition: d.condition || null,
        procedure: d.procedure || null,
        surface: d.surface || null,
        note: d.note || null,
      })),
    });
  }

  if (appointmentId) {
    await prisma.appointment.update({ where: { id: appointmentId }, data: { status: "COMPLETED" } });
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/");
  redirect(`/patients/${patientId}?saved=visit`);
}

// ---- billing ----
export async function createInvoice(formData: FormData) {
  await requireRole(...ACTION_ROLES.createInvoice);
  const patientId = String(formData.get("patientId"));
  const visitId = String(formData.get("visitId") || "") || null;
  let lines: any[] = [];
  try {
    lines = JSON.parse(String(formData.get("lines") || "[]"));
  } catch {}
  const payAmount = parseInt(String(formData.get("payAmount") || "0"), 10) || 0;
  const payMode = String(formData.get("payMode") || "CASH");
  if (!patientId || !lines.length) return;

  const clinic = await getClinic();
  const gstOn = !!clinic?.gstRegistered;

  const inv = await prisma.invoice.create({ data: { patientId, visitId: visitId || undefined, status: "UNPAID" } });
  let total = 0;
  for (const l of lines) {
    const qty = parseInt(l.qty || "1", 10) || 1;
    const unitPrice = parseInt(l.unitPrice || "0", 10) || 0;
    const taxable = gstOn && (l.itemType === "PHARMACY" || l.itemType === "OTHER");
    const lineTotal = qty * unitPrice;
    total += lineTotal;
    await prisma.invoiceLine.create({
      data: {
        invoiceId: inv.id,
        itemType: l.itemType || "OTHER",
        description: l.description || l.itemType || "Item",
        qty,
        unitPrice,
        gstExempt: !taxable,
        gstRate: taxable ? Number(l.gstRate || 5) : 0,
        hsnCode: taxable ? l.hsnCode || null : null,
        lineTotal,
      },
    });
  }

  if (payAmount > 0) {
    await prisma.payment.create({ data: { invoiceId: inv.id, amount: payAmount, mode: payMode } });
  }
  const status = payAmount >= total ? "PAID" : payAmount > 0 ? "PARTIAL" : "UNPAID";
  await prisma.invoice.update({ where: { id: inv.id }, data: { status } });

  revalidatePath("/billing");
  revalidatePath(`/patients/${patientId}`);
  redirect(`/billing?saved=invoice`);
}

export async function addPayment(formData: FormData) {
  await requireRole(...ACTION_ROLES.addPayment);
  const invoiceId = String(formData.get("invoiceId"));
  const amount = parseInt(String(formData.get("amount") || "0"), 10) || 0;
  const mode = String(formData.get("mode") || "CASH");
  if (!invoiceId || amount <= 0) return;

  await prisma.payment.create({ data: { invoiceId, amount, mode } });
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: { lines: true, payments: true } });
  if (inv) {
    const total = inv.lines.reduce((s, l) => s + l.lineTotal, 0);
    const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
    const status = paid >= total ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";
    await prisma.invoice.update({ where: { id: invoiceId }, data: { status } });
  }
  revalidatePath("/billing");
}

// ---- physio ----
export async function recordPhysioSession(formData: FormData) {
  await requireRole(...ACTION_ROLES.recordPhysioSession);
  const packageId = String(formData.get("packageId"));
  const therapistId = String(formData.get("therapistId") || "") || null;
  const painScore = parseInt(String(formData.get("painScore") || ""), 10);
  const note = String(formData.get("note") || "") || null;
  if (!packageId) return;

  const pkg = await prisma.physioPackage.findUnique({ where: { id: packageId } });
  if (!pkg || pkg.sessionsUsed >= pkg.totalSessions) return;

  await prisma.physioSession.create({
    data: {
      packageId,
      therapistId: therapistId || undefined,
      attended: true,
      painScore: Number.isNaN(painScore) ? null : painScore,
      note,
    },
  });
  const used = pkg.sessionsUsed + 1;
  await prisma.physioPackage.update({
    where: { id: packageId },
    data: { sessionsUsed: used, status: used >= pkg.totalSessions ? "COMPLETED" : "ACTIVE" },
  });
  revalidatePath("/physio");
}

export async function createPhysioPackage(formData: FormData) {
  await requireRole(...ACTION_ROLES.createPhysioPackage);
  const patientId = String(formData.get("patientId"));
  const name = String(formData.get("name") || "Physiotherapy package");
  const totalSessions = parseInt(String(formData.get("totalSessions") || "10"), 10) || 10;
  const price = parseInt(String(formData.get("price") || "0"), 10) || 0;
  if (!patientId) return;
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + 60);
  await prisma.physioPackage.create({
    data: { patientId, name, totalSessions, price, expiryDate: expiry, status: "ACTIVE" },
  });
  revalidatePath("/physio");
  revalidatePath(`/patients/${patientId}`);
}

export async function createAssessment(formData: FormData) {
  await requireRole(...ACTION_ROLES.createAssessment);
  const patientId = String(formData.get("patientId"));
  if (!patientId) return;
  const packageId = String(formData.get("packageId") || "") || null;
  const therapistId = String(formData.get("therapistId") || "") || null;
  const painRaw = String(formData.get("painScore") || "");
  const painScore = painRaw === "" ? null : Math.max(0, Math.min(10, parseInt(painRaw, 10) || 0));
  const scaleType = String(formData.get("scaleType") || "NONE");
  const scaleScoreRaw = String(formData.get("scaleScore") || "");
  const scaleScore = scaleScoreRaw === "" ? null : parseInt(scaleScoreRaw, 10);
  const scaleMaxRaw = String(formData.get("scaleMax") || "");
  const scaleMax = scaleMaxRaw === "" ? null : parseInt(scaleMaxRaw, 10);
  const note = String(formData.get("note") || "") || null;

  let rom: any[] = [];
  try {
    rom = JSON.parse(String(formData.get("rom") || "[]"));
  } catch {}
  const validRom = rom.filter((r) => r && r.joint && String(r.joint).trim() && r.degrees !== "" && r.degrees != null);

  const a = await prisma.physioAssessment.create({
    data: {
      patientId,
      packageId: packageId || undefined,
      therapistId: therapistId || undefined,
      painScore: painScore ?? undefined,
      scaleType,
      scaleScore: scaleScore ?? undefined,
      scaleMax: scaleMax ?? undefined,
      note,
    },
  });
  if (validRom.length) {
    await prisma.physioRomEntry.createMany({
      data: validRom.map((r) => ({ assessmentId: a.id, joint: String(r.joint), degrees: parseInt(String(r.degrees), 10) || 0 })),
    });
  }
  revalidatePath(`/patients/${patientId}/physio`);
  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/physio");
  redirect(`/patients/${patientId}/physio?saved=assessment`);
}

// ---- home exercise program (F-17) ----
export async function createHep(formData: FormData) {
  await requireRole(...ACTION_ROLES.createHep);
  const patientId = String(formData.get("patientId"));
  if (!patientId) return;
  const title = String(formData.get("title") || "").trim() || "Home exercise program";
  const note = String(formData.get("note") || "").trim() || null;
  const therapistId = String(formData.get("therapistId") || "") || null;

  let exercises: any[] = [];
  try {
    exercises = JSON.parse(String(formData.get("exercises") || "[]"));
  } catch {}
  const valid = exercises.filter((e) => e && e.name && String(e.name).trim());
  if (valid.length === 0) return;

  // Create the program (scoped → clinicId stamped), then its exercises via a scoped createMany
  // so each child row is stamped too. A nested `exercises.create` would bypass the tenant
  // extension and leave HepExercise.clinicId null.
  const hep = await prisma.homeExerciseProgram.create({
    data: {
      patientId,
      createdById: therapistId || undefined,
      title,
      note,
    },
  });
  await prisma.hepExercise.createMany({
    data: valid.map((e, i) => ({
      hepId: hep.id,
      name: String(e.name).trim(),
      instructions: String(e.instructions || "").trim() || null,
      sets: String(e.sets || "").trim() || null,
      reps: String(e.reps || "").trim() || null,
      frequency: String(e.frequency || "").trim() || null,
      sortOrder: i,
    })),
  });

  revalidatePath(`/patients/${patientId}/physio`);
  revalidatePath(`/patients/${patientId}`);
  redirect(`/hep/${hep.id}`);
}

export async function shareHep(formData: FormData) {
  await requireRole(...ACTION_ROLES.shareHep);
  const id = String(formData.get("id") || "");
  if (!id) return;
  const hep = await prisma.homeExerciseProgram.findUnique({ where: { id } });
  if (!hep) return;
  await prisma.homeExerciseProgram.update({ where: { id }, data: { sharedAt: new Date() } });
  await sendMessageInternal(hep.patientId, "REPORT_SHARE", null, "home exercise program");
  revalidatePath(`/hep/${id}`);
  revalidatePath(`/patients/${hep.patientId}/physio`);
}

// ---- referral letters ----
export async function createReferral(formData: FormData) {
  await requireRole(...ACTION_ROLES.createReferral);
  const patientId = String(formData.get("patientId"));
  const referToName = String(formData.get("referToName") || "").trim();
  const reason = String(formData.get("reason") || "").trim();
  if (!patientId || !referToName || !reason) return;

  let providerId = String(formData.get("providerId") || "") || null;
  if (!providerId) {
    const doctor = await prisma.staff.findFirst({ where: { role: "OWNER_DOCTOR" } });
    providerId = doctor?.id ?? null;
  }
  if (!providerId) return;

  const visitId = String(formData.get("visitId") || "") || null;
  const referToFacility = String(formData.get("referToFacility") || "").trim() || null;
  const specialty = String(formData.get("specialty") || "").trim() || null;
  const urgency = String(formData.get("urgency") || "ROUTINE") === "URGENT" ? "URGENT" : "ROUTINE";
  const clinicalSummary = String(formData.get("clinicalSummary") || "").trim() || null;
  const medications = String(formData.get("medications") || "").trim() || null;

  const referral = await prisma.referral.create({
    data: {
      patientId,
      providerId,
      visitId: visitId || undefined,
      referToName,
      referToFacility,
      specialty,
      urgency,
      reason,
      clinicalSummary,
      medications,
    },
  });

  revalidatePath(`/patients/${patientId}`);
  redirect(`/referral/${referral.id}`);
}

// ---- imaging ----
export async function uploadStudy(formData: FormData) {
  await requireRole(...ACTION_ROLES.uploadStudy);
  const patientId = String(formData.get("patientId"));
  const bodyPart = String(formData.get("bodyPart") || "").trim();
  const view = String(formData.get("view") || "") || null;
  const side = String(formData.get("side") || "NA");
  const reportText = String(formData.get("reportText") || "") || null;
  if (!patientId || !bodyPart) return;

  // Store the image as a base64 data URL so it works on serverless (Vercel) with no
  // object storage. For production scale, swap this for Vercel Blob / S3 and store a URL.
  let imagePath: string | null = null;
  const file = formData.get("file") as File | null;
  if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = file.type || "image/jpeg";
    imagePath = `data:${mime};base64,${bytes.toString("base64")}`;
  }

  await prisma.imagingStudy.create({
    data: { patientId, bodyPart, view, side, reportText, reportStatus: "READY", imagePath },
  });
  revalidatePath("/imaging");
  revalidatePath(`/patients/${patientId}`);
}

export async function shareStudy(formData: FormData) {
  await requireRole(...ACTION_ROLES.shareStudy);
  const studyId = String(formData.get("studyId"));
  if (!studyId) return;
  const study = await prisma.imagingStudy.findUnique({ where: { id: studyId }, include: { patient: true } });
  if (!study) return;
  await prisma.imagingStudy.update({ where: { id: studyId }, data: { reportStatus: "SHARED", sharedAt: new Date() } });
  await sendMessageInternal(study.patientId, "REPORT_SHARE", null, `${study.bodyPart} X-ray`);
  revalidatePath("/imaging");
  revalidatePath(`/patients/${study.patientId}`);
}

// ---- imaging orders + AERB register (F-09 / F-12) ----
// Doctor places an imaging order (region / view / side); it lands in the technician worklist.
export async function createImagingOrder(formData: FormData) {
  await requireRole(...ACTION_ROLES.createImagingOrder);
  const patientId = String(formData.get("patientId"));
  const region = String(formData.get("region") || "").trim();
  if (!patientId || !region) return;

  const view = String(formData.get("view") || "").trim() || null;
  const side = String(formData.get("side") || "NA");
  const note = String(formData.get("note") || "").trim() || null;

  let orderedById = String(formData.get("orderedById") || "") || null;
  if (!orderedById) {
    const doctor = await prisma.staff.findFirst({ where: { role: "OWNER_DOCTOR" } });
    orderedById = doctor?.id ?? null;
  }
  if (!orderedById) return;

  // Link to the patient's most recent visit, if any ("linked to the visit/injury").
  const lastVisit = await prisma.visit.findFirst({ where: { patientId }, orderBy: { date: "desc" } });

  await prisma.imagingOrder.create({
    data: { patientId, orderedById, region, view, side, note, visitId: lastVisit?.id ?? undefined },
  });
  revalidatePath("/imaging");
  revalidatePath(`/patients/${patientId}`);
}

export async function cancelImagingOrder(formData: FormData) {
  await requireRole(...ACTION_ROLES.cancelImagingOrder);
  const id = String(formData.get("id") || "");
  if (!id) return;
  await prisma.imagingOrder.update({ where: { id }, data: { status: "CANCELLED" } });
  revalidatePath("/imaging");
}

// Technician captures an ordered study — attaches the image + exposure details; the order
// is fulfilled and the study lands in the log / AERB register.
export async function captureImagingStudy(formData: FormData) {
  await requireRole(...ACTION_ROLES.captureImagingStudy);
  const orderId = String(formData.get("orderId") || "");
  if (!orderId) return;
  const order = await prisma.imagingOrder.findUnique({ where: { id: orderId } });
  if (!order || order.status !== "ORDERED") return;

  const machineModel = String(formData.get("machineModel") || "").trim() || null;
  const kvpN = parseInt(String(formData.get("kvp") || ""), 10);
  const masN = parseInt(String(formData.get("mas") || ""), 10);
  const kvp = Number.isNaN(kvpN) ? null : kvpN;
  const mas = Number.isNaN(masN) ? null : masN;
  const operatorId = String(formData.get("operatorId") || "") || null;
  const reportText = String(formData.get("reportText") || "").trim() || null;

  // Base64 data URL — serverless-safe, no object storage (see uploadStudy).
  let imagePath: string | null = null;
  const file = formData.get("file") as File | null;
  if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = file.type || "image/jpeg";
    imagePath = `data:${mime};base64,${bytes.toString("base64")}`;
  }

  await prisma.imagingStudy.create({
    data: {
      patientId: order.patientId,
      visitId: order.visitId ?? undefined,
      orderId: order.id,
      bodyPart: order.region,
      view: order.view,
      side: order.side,
      reportText,
      reportStatus: reportText ? "READY" : "PENDING",
      imagePath,
      machineModel,
      kvp: kvp ?? undefined,
      mas: mas ?? undefined,
      operatorId: operatorId || undefined,
    },
  });
  await prisma.imagingOrder.update({ where: { id: order.id }, data: { status: "CAPTURED" } });
  revalidatePath("/imaging");
  revalidatePath("/imaging/register");
  revalidatePath(`/patients/${order.patientId}`);
}

// ---- messaging ----
async function sendMessageInternal(patientId: string, type: MessageType, appointmentId: string | null, detail?: string) {
  const [clinic, patient, appt] = await Promise.all([
    getClinic(),
    prisma.patient.findUnique({ where: { id: patientId } }),
    appointmentId ? prisma.appointment.findUnique({ where: { id: appointmentId } }) : Promise.resolve(null),
  ]);
  if (!patient || !clinic) return;

  const whenText = appt ? formatInTimeZone(new Date(appt.scheduledStart), CLINIC_TZ, "d MMM 'at' h:mm a") : "";
  const manageUrl = appt ? `${appBaseUrl()}/appt/${appt.id}` : undefined;
  const msg = buildMessage(type, {
    patientName: patient.name,
    clinicName: clinic.name,
    clinicPhone: clinic.phone,
    doctorName: clinic.doctorName,
    whenText,
    tokenNo: appt?.tokenNo ?? null,
    detail,
    manageUrl,
  });

  const provider = getProvider();
  const result = await provider.send(patient.phone, msg, patient.whatsappOptIn);

  await prisma.message.create({
    data: {
      patientId,
      appointmentId: appointmentId || undefined,
      channel: "WHATSAPP",
      type,
      body: msg.body,
      status: result.status,
      providerId: result.providerId ?? undefined,
      sentAt: result.ok ? new Date() : null,
    },
  });
}

export async function sendMessage(formData: FormData) {
  await requireRole(...ACTION_ROLES.sendMessage);
  const patientId = String(formData.get("patientId"));
  const type = String(formData.get("type") || "REMINDER_24H") as MessageType;
  const appointmentId = String(formData.get("appointmentId") || "") || null;
  const detail = String(formData.get("detail") || "") || undefined;
  if (!patientId) return;
  await sendMessageInternal(patientId, type, appointmentId, detail);
  revalidatePath("/messages");
  revalidatePath("/");
}

// ---- reschedule / cancel (F-03) ----
// Public, login-free: called from the patient's WhatsApp link page (/appt/[id]).
export async function respondToAppointment(formData: FormData) {
  const id = String(formData.get("id") || "");
  const action = String(formData.get("action") || "");
  const note = String(formData.get("note") || "").trim() || null;
  if (!id || !["CONFIRM", "RESCHEDULE", "CANCEL"].includes(action)) return;

  // Public, login-free path: no clinic in the session context, so use the unscoped base client.
  // The appointment id is a global cuid, so an unscoped lookup by id is safe here.
  const appt = await prismaBase.appointment.findUnique({ where: { id } });
  if (!appt) return;
  // Once the patient has arrived or the visit is over, the link is read-only.
  if (["CHECKED_IN", "IN_PROGRESS", "COMPLETED"].includes(appt.status)) return;

  const map: Record<string, { patientResponse: string; status: string; handled: boolean }> = {
    CONFIRM: { patientResponse: "CONFIRMED", status: "CONFIRMED", handled: true },
    RESCHEDULE: { patientResponse: "RESCHEDULE", status: "RESCHEDULED", handled: false },
    CANCEL: { patientResponse: "CANCELLED", status: "CANCELLED", handled: false },
  };
  const next = map[action];

  await prismaBase.appointment.update({
    where: { id },
    data: {
      status: next.status,
      patientResponse: next.patientResponse,
      responseNote: action === "CONFIRM" ? null : note,
      respondedAt: new Date(),
      requestHandled: next.handled,
    },
  });

  revalidatePath(`/appt/${id}`);
  revalidatePath("/");
}

// Desk marks a reschedule/cancel request as actioned (slot refilled / patient rebooked).
export async function markRequestHandled(formData: FormData) {
  await requireRole(...ACTION_ROLES.markRequestHandled);
  const id = String(formData.get("id") || "");
  if (!id) return;
  await prisma.appointment.update({ where: { id }, data: { requestHandled: true } });
  revalidatePath("/");
}

// ---- settings ----
export async function updateClinic(formData: FormData) {
  await requireRole(...ACTION_ROLES.updateClinic);
  const clinic = await getClinic();
  if (!clinic) return;
  await prisma.clinic.update({
    where: { id: clinic.id },
    data: {
      name: String(formData.get("name") || clinic.name),
      tagline: String(formData.get("tagline") || "") || null,
      address: String(formData.get("address") || "") || null,
      phone: String(formData.get("phone") || "") || null,
      doctorName: String(formData.get("doctorName") || "") || null,
      nmcRegNo: String(formData.get("nmcRegNo") || "") || null,
      logoInitials: String(formData.get("logoInitials") || clinic.logoInitials).slice(0, 3),
      gstRegistered: formData.get("gstRegistered") === "on",
      gstin: String(formData.get("gstin") || "") || null,
      aerbLicenceNo: String(formData.get("aerbLicenceNo") || "") || null,
      pharmacyEnabled: formData.get("pharmacyEnabled") === "on",
    },
  });
  revalidatePath("/", "layout");
  revalidatePath("/settings");
}

// ---- clinic type / specialty (Clinic OS) ----
// Switches the whole app's modules/menus/terminology; also resets the tagline to the
// specialty default so the re-skin is visible. (Single-clinic in Phase 1.)
export async function setSpecialty(formData: FormData) {
  await requireRole(...ACTION_ROLES.setSpecialty);
  const key = String(formData.get("specialty") || "ORTHO");
  const clinic = await getCurrentClinic();
  if (!clinic) return;
  const profile = specialtyProfile(key);
  await prisma.clinic.update({
    where: { id: clinic.id },
    data: { specialty: profile.key, tagline: profile.labels.tagline },
  });
  revalidatePath("/", "layout");
  revalidatePath("/settings");
}

// ---- staff account management (F-23 PR-C) ----
// All scoped to the signed-in clinic (the scoped `prisma` stamps/filters clinicId), so an owner
// can only manage their OWN clinic's staff. Phone is the primary login (WhatsApp OTP); email +
// password are an optional non-WhatsApp fallback. Phone + email are global login identities.
export async function createStaff(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  await requireRole(...ACTION_ROLES.createStaff);
  const name = String(formData.get("name") || "").trim();
  const role = String(formData.get("role") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!name || !role || !phone) return { ok: false, error: "Name, role and phone are required." };
  if (!ALL_ROLES.includes(role)) return { ok: false, error: "Pick a valid role." };
  if (phoneLast10(phone).length < 10) return { ok: false, error: "Enter a valid phone (WhatsApp) number." };
  if (await phoneTaken(phone)) return { ok: false, error: "That phone number is already in use." };
  // Email + password are optional, but go together (the password login keys on the email).
  if (email && !password) return { ok: false, error: "Set a password for the email login, or leave both blank." };
  if (password && !email) return { ok: false, error: "Add an email for the password login, or leave both blank." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (password && password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };
  if (email) {
    const existing = await prismaBase.staff.findFirst({ where: { email } });
    if (existing) return { ok: false, error: "That email is already in use." };
  }
  const passwordHash = password ? await bcrypt.hash(password, 10) : null;
  const isProvider = role === ROLES.OWNER_DOCTOR || role === ROLES.PHYSIO;
  await prisma.staff.create({ data: { name, role, phone, email: email || null, passwordHash, isProvider, active: true } });
  revalidatePath("/settings/staff");
  return { ok: true };
}

export async function setStaffActive(formData: FormData) {
  const u = await requireRole(...ACTION_ROLES.setStaffActive);
  const id = String(formData.get("id") || "");
  const active = String(formData.get("active") || "") === "true";
  if (!id) return;
  if (!active && id === u.staffId) return; // never let an owner deactivate (lock out) themselves
  // Scoped updateMany — the extension adds clinicId, so this can only touch THIS clinic's staff
  // (affects 0 rows for any other clinic's id, rather than throwing).
  await prisma.staff.updateMany({ where: { id }, data: { active } });
  revalidatePath("/settings/staff");
}

export async function resetStaffPassword(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  await requireRole(...ACTION_ROLES.resetStaffPassword);
  const id = String(formData.get("id") || "");
  const password = String(formData.get("password") || "");
  if (!id) return { ok: false, error: "Missing staff." };
  if (password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };
  const passwordHash = await bcrypt.hash(password, 10);
  const res = await prisma.staff.updateMany({ where: { id }, data: { passwordHash } });
  if (res.count === 0) return { ok: false, error: "Staff not found in this clinic." };
  revalidatePath("/settings/staff");
  return { ok: true };
}
