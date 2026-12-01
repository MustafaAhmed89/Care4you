import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prismaBase } from "@/lib/dbBase";
import { roleCan, type ResourceKey } from "@/lib/constants";
import { getClinicConfig } from "@/lib/clinicConfig";

// F-23 — real session helpers (replaces the demo `oc_role` cookie / role-switcher).
export type SessionUser = { staffId: string; role: string; name: string; email: string | null; clinicId: string | null };

// Resolve the signed-in user from the DB (cached per request). The Staff row is the source of
// truth: a session's staffId can be stale (the demo reseed recreates staff with new ids) and
// its JWT can predate multi-tenancy (no clinicId claim). Validating here means a stale session
// is treated as logged-out (→ /login) rather than 500-ing a tenant-scoped query downstream.
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const u = session?.user as any;
  if (!u?.staffId) return null;
  const staff = await prismaBase.staff.findUnique({
    where: { id: u.staffId as string },
    select: { id: true, name: true, email: true, role: true, clinicId: true, active: true },
  });
  if (!staff || !staff.active) return null;
  return { staffId: staff.id, role: staff.role, name: staff.name, email: staff.email, clinicId: staff.clinicId };
});

// Redirects to /login if not signed in.
export async function requireUser(): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

// Action gate (F-23 PR-B). Fail-closed: the signed-in user's role MUST be listed.
// Denied → redirect to /patients (a page every role can open, so never loops).
export async function requireRole(...roles: string[]): Promise<SessionUser> {
  const u = await requireUser();
  if (!roles.includes(u.role)) redirect("/patients");
  return u;
}

// Page gate (F-23 PR-B): enforce a resource's roles from the single RESOURCE_ROLES map.
export async function requireResource(resource: ResourceKey): Promise<SessionUser> {
  const u = await requireUser();
  if (!roleCan(u.role, resource)) redirect("/patients");
  // Clinic OS: the module must also be enabled for this clinic's specialty
  // (e.g. a Dental clinic has physio/HEP off). `patients`/`settings` are always on.
  const { enabledModules } = await getClinicConfig();
  if (!enabledModules.includes(resource)) redirect("/patients");
  return u;
}
