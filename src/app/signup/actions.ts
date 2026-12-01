"use server";

import bcrypt from "bcryptjs";
import { prismaBase } from "@/lib/dbBase";
import { runWithClinic } from "@/lib/tenantContext";
import { ROLES } from "@/lib/constants";
import { specialtyProfile, SPECIALTY_LABELS, type SpecialtyKey } from "@/lib/specialties";
import { seedSampleClinic } from "@/lib/sampleSeed";
import { phoneLast10, phoneTaken } from "@/lib/otp";

// Phase 3 — self-serve signup. PUBLIC (no session yet): a new clinic + its owner account are
// created on the UNSCOPED base client (there is no clinic in context during signup). Sample
// data is then seeded INTO the new clinic via runWithClinic so it lands on a populated
// dashboard. The client signs the owner in afterwards (mirrors LoginForm).

export type SignUpResult = { ok: true; email: string } | { ok: false; error: string };

const VALID_SPECIALTIES = Object.keys(SPECIALTY_LABELS) as SpecialtyKey[];

// 2–3 letter monogram for the clinic logo, from the clinic name.
function initialsFrom(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const raw = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "C").slice(0, 2);
  return raw.toUpperCase().slice(0, 3);
}

export async function signUp(formData: FormData): Promise<SignUpResult> {
  const clinicName = String(formData.get("clinicName") || "").trim();
  const ownerName = String(formData.get("ownerName") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const phone = String(formData.get("phone") || "").trim();
  const specialtyIn = String(formData.get("specialty") || "ORTHO").trim().toUpperCase();
  const specialty = (VALID_SPECIALTIES.includes(specialtyIn as SpecialtyKey) ? specialtyIn : "ORTHO") as SpecialtyKey;

  // --- validation ---
  if (!clinicName || !ownerName || !phone || !email || !password) return { ok: false, error: "Please fill in every field." };
  if (phoneLast10(phone).length < 10) return { ok: false, error: "Enter a valid phone (WhatsApp) number." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };

  // Phone + email are both global login identities. Enforce uniqueness in app code (DB UNIQUE
  // deferred). Unscoped lookups — no clinic in context during signup.
  if (await phoneTaken(phone)) return { ok: false, error: "That phone number is already registered — try signing in instead." };
  const existing = await prismaBase.staff.findFirst({ where: { email } });
  if (existing) return { ok: false, error: "An account with this email already exists — try signing in instead." };

  // --- create the tenant root (unscoped) ---
  const profile = specialtyProfile(specialty);
  const clinic = await prismaBase.clinic.create({
    data: {
      name: clinicName,
      specialty,
      tagline: profile.labels.tagline,
      logoInitials: initialsFrom(clinicName),
      doctorName: ownerName,
    },
  });

  // --- owner account (unscoped create; clinicId stamped explicitly) ---
  const passwordHash = await bcrypt.hash(password, 10);
  const owner = await prismaBase.staff.create({
    data: {
      clinicId: clinic.id,
      name: ownerName,
      role: ROLES.OWNER_DOCTOR,
      email,
      phone,
      passwordHash,
      isProvider: true,
      active: true,
    },
  });

  // --- sample data so the clinic looks alive (non-fatal if it fails) ---
  try {
    await runWithClinic(clinic.id, () => seedSampleClinic(clinic.id, owner.id, specialty));
  } catch (e) {
    console.error("[signup] sample seed failed for clinic", clinic.id, e);
  }

  return { ok: true, email };
}
