import { AsyncLocalStorage } from "node:async_hooks";
import * as React from "react";
import { auth } from "@/lib/auth";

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

// Reads clinicId off the session JWT (no DB hit). Deduped per request. Returns null outside
// a request (seed/cron) — ALS must provide the clinic there instead.
const sessionClinicId = cache(async (): Promise<string | null> => {
  try {
    const session = await auth();
    return ((session?.user as any)?.clinicId as string | undefined) ?? null;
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
