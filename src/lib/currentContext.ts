import { cache } from "react";
import type { Clinic } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prismaBase } from "@/lib/dbBase";

// Clinic OS perf — ONE DB round-trip for the authenticated request. The signed-in Staff row
// and its Clinic are fetched TOGETHER (Prisma relation select), so getCurrentUser() and
// getClinicConfig() each read from this instead of making their own trip. Before this, every
// authenticated page did two sequential round-trips (staff, then clinic) to a DB that lives in
// a different region from the functions — now it does one. `cache()` dedupes within a single
// server request, shared across the root layout and the page it renders.
//
// Fallbacks preserve the previous getClinicConfig() behavior exactly:
//   - no / stale / inactive session  -> staff: null, clinic := the sole/first clinic
//   - active staff whose clinicId isn't backfilled yet -> clinic := the sole/first clinic
// The Staff row is the source of truth for the clinic (same principle as the login hardening
// in #15): we trust staff.clinic over any stale JWT claim.

export type CurrentStaff = {
  id: string;
  name: string;
  email: string | null;
  role: string;
  clinicId: string | null;
  active: boolean;
};

export type CurrentContext = { staff: CurrentStaff | null; clinic: Clinic | null };

export const getCurrentContext = cache(async (): Promise<CurrentContext> => {
  const session = await auth();
  const staffId = (session?.user as any)?.staffId as string | undefined;

  if (staffId) {
    const row = await prismaBase.staff.findUnique({
      where: { id: staffId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        clinicId: true,
        active: true,
        clinic: true, // the tenant root, in the SAME round-trip
      },
    });
    if (row?.active) {
      const { clinic, ...staff } = row;
      return { staff, clinic: clinic ?? (await prismaBase.clinic.findFirst()) };
    }
  }

  // No session, or a stale/inactive staffId: no user, fall back to the sole/first clinic so
  // any no-session rendering still has branding (the authed path redirects to /login anyway).
  return { staff: null, clinic: await prismaBase.clinic.findFirst() };
});
