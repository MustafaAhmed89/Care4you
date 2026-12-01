import { AsyncLocalStorage } from "node:async_hooks";
import * as React from "react";
import { auth } from "@/lib/auth";
import { prismaBase } from "@/lib/dbBase";

// React.cache dedupes sessionClinicId within a single server request. Outside the Next
// runtime (CLI seed via tsx, isolation tests run with plain node) `React.cache` is absent,
// so fall back to a passthrough. Those paths set the clinic via runWithClinic (ALS) and
// never reach sessionClinicId, so losing dedup there is moot.
const cache = (React as any).cache ?? (<T,>(fn: T): T => fn);

// Clinic OS — the current clinic for tenant scoping, from two sources (in order):
//  1. AsyncLocalStorage — set explicitly via runWithClinic(). Used by the seed and by
//     isolation tests, which have no HTTP session.
//  2. The signed-in session — the normal request path (the JWT carries clinicId).
// The scoped Prisma client (src/lib/db.ts) calls requireClinicId() on every tenant query.
const als = new AsyncLocalStorage<{ clinicId: string }>();

// Run `fn` with an explicit clinic in context (no session needed). Everything the scoped
// `prisma` touches inside `fn` is filtered to / stamped with this clinicId. We await `fn`
// INSIDE the ALS scope so that even a lazy Prisma thenable returned by `fn` (e.g.
// `() => prisma.patient.create(...)` without an inner await) still executes with the context
// active — AsyncLocalStorage only covers async work that is started within the run() scope.
export function runWithClinic<T>(clinicId: string, fn: () => T | Promise<T>): Promise<T> {
  return als.run({ clinicId }, async () => await fn());
}

function alsClinicId(): string | null {
  return als.getStore()?.clinicId ?? null;
}

// Resolve the signed-in clinic for the request path. Prefers the JWT claim, then the Staff
// row, then (single-tenant transition) the sole clinic. Deduped per request. Returns null
// outside a request (seed/cron) — ALS (runWithClinic) provides the clinic there instead.
const sessionClinicId = cache(async (): Promise<string | null> => {
  try {
    const session = await auth();
    const user = session?.user as any;
    if (!user?.staffId) return null;
    // 1. Fast path: the clinic travels on the JWT.
    if (user.clinicId) return user.clinicId as string;
    // 2. JWT predates multi-tenancy (no clinicId claim) — resolve from the Staff row.
    const staff = await prismaBase.staff.findUnique({
      where: { id: user.staffId as string },
      select: { clinicId: true },
    });
    if (staff?.clinicId) return staff.clinicId;
    // 3. Transition safety: legacy / un-backfilled rows can have a NULL clinicId. If exactly
    //    one clinic exists, use it (single-tenant today); with several, fail closed rather
    //    than guess and risk crossing tenants.
    const clinics = await prismaBase.clinic.findMany({ select: { id: true }, take: 2 });
    return clinics.length === 1 ? clinics[0].id : null;
  } catch {
    return null;
  }
});

export async function currentClinicId(): Promise<string | null> {
  return alsClinicId() ?? (await sessionClinicId());
}

// Fail-closed: the scoped client throws if there is no clinic in context, rather than
// silently returning another clinic's data (or none). Public/seed/cron must use prismaBase.
export async function requireClinicId(): Promise<string> {
  const id = await currentClinicId();
  if (!id) {
    throw new Error(
      "[tenant] No clinic in context for a scoped query. Authenticated code runs with the " +
        "signed-in clinic; public/seed/cron paths must use prismaBase (unscoped) — see src/lib/dbBase.ts.",
    );
  }
  return id;
}
