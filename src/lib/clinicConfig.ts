import { cache } from "react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { specialtyProfile, type SpecialtyProfile, type ModuleKey } from "@/lib/specialties";

// Clinic OS — resolve the active clinic's effective config (specialty profile + enabled
// modules). Multi-tenant (Phase 2): reads the signed-in clinic from the session and fetches
// THAT clinic. `Clinic` is the tenant root — fetched by id, not auto-scoped. Falls back to
// the first clinic only when there is no session (transition / single-clinic safety).
// `cache()` dedupes the work within a single server request.
export type ClinicConfig = {
  clinic: Awaited<ReturnType<typeof prisma.clinic.findFirst>>;
  profile: SpecialtyProfile;
  enabledModules: string[]; // module keys that are ON for this clinic
};

export const getClinicConfig = cache(async (): Promise<ClinicConfig> => {
  const session = await auth();
  const clinicId = ((session?.user as any)?.clinicId as string | undefined) ?? null;
  const clinic = clinicId
    ? await prisma.clinic.findUnique({ where: { id: clinicId } })
    : await prisma.clinic.findFirst();
  const profile = specialtyProfile(clinic?.specialty);
  const enabledModules = Object.entries(profile.modules)
    .filter(([, on]) => on)
    .map(([k]) => k);
  // Honor the legacy per-clinic pharmacy toggle as an override on top of the specialty.
  if (clinic?.pharmacyEnabled && !enabledModules.includes("pharmacy")) enabledModules.push("pharmacy");
  return { clinic, profile, enabledModules };
});

// The signed-in clinic, resolved from the session. Use this instead of prisma.clinic.findFirst()
// on authenticated pages/actions — once there are several clinics, findFirst returns an
// ARBITRARY one (wrong letterhead on a print page, or editing the wrong clinic).
export async function getCurrentClinic() {
  return (await getClinicConfig()).clinic;
}

export async function moduleIsEnabled(m: ModuleKey): Promise<boolean> {
  const { enabledModules } = await getClinicConfig();
  return enabledModules.includes(m);
}
