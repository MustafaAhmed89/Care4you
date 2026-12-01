import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prismaBase } from "@/lib/dbBase";
import { normalizePhone, buildMessage, getProvider } from "@/lib/messaging";
import { PRODUCT_NAME } from "@/lib/constants";

// Phone-OTP login core (Phase: phone-OTP auth). Shared by the requestOtp action
// (src/app/login/actions.ts) and the Auth.js "otp" provider (src/lib/auth.ts), so the flow is
// testable without a UI. WhatsApp-first: the mock provider (demo/dev) doesn't deliver, so the
// code is surfaced via `devCode` instead.

const CODE_TTL_MS = 10 * 60 * 1000; // code valid for 10 minutes
const MAX_ATTEMPTS = 5; // wrong-code tries before the code is locked
const RESEND_COOLDOWN_MS = 30 * 1000; // minimum gap between sends to one number
const DEMO = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

// Match on the last 10 digits so varied stored formats ("+91 98861 20001") and typed inputs
// ("9886120001", "+919886120001") line up. For real scale, store a normalised phone + index it.
export function phoneLast10(raw: string | null | undefined): string {
  return normalizePhone(raw ?? "").slice(-10);
}

// Is this phone already registered to a staff account (any clinic)? Phone is a global login
// identity, so signup / invite enforce uniqueness in app code (DB UNIQUE deferred, like email).
export async function phoneTaken(rawPhone: string, exceptId?: string): Promise<boolean> {
  const last10 = phoneLast10(rawPhone);
  if (last10.length < 10) return false;
  const rows = await prismaBase.staff.findMany({ where: { phone: { not: null } }, select: { id: true, phone: true } });
  return rows.some((s) => s.id !== exceptId && phoneLast10(s.phone) === last10);
}

function generateCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

// Resolve a Staff by phone across ALL clinics (login has no clinic in context; phone is the
// global identity). Small-scale findMany + normalise-match; see the note above for scale.
async function findStaffByPhone(raw: string) {
  const last10 = phoneLast10(raw);
  if (last10.length < 10) return null;
  const candidates = await prismaBase.staff.findMany({
    where: { active: true, phone: { not: null } },
    select: {
      id: true, name: true, email: true, role: true, clinicId: true, phone: true,
      otpHash: true, otpExpiresAt: true, otpAttempts: true, otpLastSentAt: true,
    },
  });
  return candidates.find((s) => phoneLast10(s.phone) === last10) ?? null;
}

export type RequestOtpResult = { ok: boolean; error?: string; devCode?: string };

// Generate + store (hashed) + send a login code for a phone number. Returns a GENERIC success
// when the number isn't registered, to avoid phone-number enumeration.
export async function createOtpForPhone(rawPhone: string): Promise<RequestOtpResult> {
  const input = (rawPhone ?? "").trim();
  if (phoneLast10(input).length < 10) return { ok: false, error: "Enter a valid phone number." };

  const staff = await findStaffByPhone(input);
  if (!staff || !staff.phone) return { ok: true }; // generic — don't reveal non-membership

  if (staff.otpLastSentAt && Date.now() - staff.otpLastSentAt.getTime() < RESEND_COOLDOWN_MS) {
    return { ok: false, error: "Please wait a few seconds before requesting another code." };
  }

  const code = generateCode();
  const otpHash = await bcrypt.hash(code, 10);
  await prismaBase.staff.update({
    where: { id: staff.id },
    data: { otpHash, otpExpiresAt: new Date(Date.now() + CODE_TTL_MS), otpAttempts: 0, otpLastSentAt: new Date() },
  });

  const clinic = staff.clinicId
    ? await prismaBase.clinic.findUnique({ where: { id: staff.clinicId }, select: { name: true } })
    : null;
  const msg = buildMessage("OTP", { patientName: "", clinicName: clinic?.name ?? PRODUCT_NAME, code });
  await getProvider().send(staff.phone, msg, true); // bypass the patient opt-in gate (self-service code)

  const res: RequestOtpResult = { ok: true };
  if (DEMO) res.devCode = code; // demo: show the code so the flow works without real delivery
  return res;
}

export type OtpUser = { id: string; name: string; email: string | null; role: string; clinicId: string | null };

// Verify a submitted code. On success the code is cleared (single-use) and lastLoginAt stamped.
// Returns the session user shape (same as the password provider) or null.
export async function verifyOtpForPhone(rawPhone: string, code: string): Promise<OtpUser | null> {
  const c = (code ?? "").trim();
  if (!/^\d{6}$/.test(c)) return null;

  const staff = await findStaffByPhone(rawPhone);
  if (!staff || !staff.otpHash || !staff.otpExpiresAt) return null;
  if (staff.otpExpiresAt.getTime() < Date.now()) return null; // expired
  if ((staff.otpAttempts ?? 0) >= MAX_ATTEMPTS) return null; // locked

  const ok = await bcrypt.compare(c, staff.otpHash);
  if (!ok) {
    await prismaBase.staff.update({ where: { id: staff.id }, data: { otpAttempts: { increment: 1 } } });
    return null;
  }

  await prismaBase.staff.update({
    where: { id: staff.id },
    data: { otpHash: null, otpExpiresAt: null, otpAttempts: 0, lastLoginAt: new Date() },
  });
  return { id: staff.id, name: staff.name, email: staff.email, role: staff.role, clinicId: staff.clinicId };
}
