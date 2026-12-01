import { cache } from "react";
import type { Clinic } from "@prisma/client";
import { getCurrentContext } from "@/lib/currentContext";
import { specialtyProfile, type SpecialtyProfile, type ModuleKey } from "@/lib/specialties";

// Clinic OS — resolve the active clinic's effective config (specialty profile + enabled
// modules). Multi-tenant (Phase 2): the signed-in clinic comes from getCurrentContext(), which
// loads it alongside the Staff row in a single DB round-trip. `Clinic` is the tenant root
// (fetched by id, not auto-scoped); getCurrentContext() falls back to the sole/first clinic
// when there is no session. `cache()` dedupes the derivation within a single server request.
export type ClinicConfig = {
  clinic: Clinic | null;
  profile: SpecialtyProfile;
  enabledModules: string[]; // module keys that are ON for this clinic
};

export const getClinicConfig = cache(async (): Promise<ClinicConfig> => {
  const { clinic } = await getCurrentContext();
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
  return (await getCurrentContext()).clinic;
}

export async function moduleIsEnabled(m: ModuleKey): Promise<boolean> {
  const { enabledModules } = await getClinicConfig();
  return enabledModules.includes(m);
}
