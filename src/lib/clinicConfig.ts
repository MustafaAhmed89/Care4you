import { cache } from "react";
import { prisma } from "@/lib/db";
import { specialtyProfile, type SpecialtyProfile, type ModuleKey } from "@/lib/specialties";

// Clinic OS — resolve the active clinic's effective config (specialty profile + enabled
// modules). `cache()` dedupes the DB read within a single server request, so the layout,
// page guards, and forms all share one lookup. Single-clinic for now (Phase 1); becomes
// per-tenant (scoped by the session's clinicId) in Phase 2 — see CLINIC-OS-PLAN.md.
export type ClinicConfig = {
  clinic: Awaited<ReturnType<typeof prisma.clinic.findFirst>>;
  profile: SpecialtyProfile;
  enabledModules: string[]; // module keys that are ON for this clinic
};

export const getClinicConfig = cache(async (): Promise<ClinicConfig> => {
  const clinic = await prisma.clinic.findFirst();
  const profile = specialtyProfile(clinic?.specialty);
  const enabledModules = Object.entries(profile.modules)
    .filter(([, on]) => on)
    .map(([k]) => k);
  // Honor the legacy per-clinic pharmacy toggle as an override on top of the specialty.
  if (clinic?.pharmacyEnabled && !enabledModules.includes("pharmacy")) enabledModules.push("pharmacy");
  return { clinic, profile, enabledModules };
});

export async function moduleIsEnabled(m: ModuleKey): Promise<boolean> {
  const { enabledModules } = await getClinicConfig();
  return enabledModules.includes(m);
}
