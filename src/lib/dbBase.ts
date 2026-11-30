import { PrismaClient } from "@prisma/client";

// UNSCOPED Prisma client — the base the tenant-scoped client (src/lib/db.ts) extends.
// Use this ONLY where there is no clinic to scope by:
//  - auth (login resolves the staff -> clinic; no clinic yet)
//  - the seed / reseed cron
//  - public, login-free flows (the /appt patient link + WhatsApp webhook resolve their
//    record directly by id, which is intentionally the "key")
// Normal authenticated app code must use the scoped `prisma` from @/lib/db so every query
// is filtered by the signed-in clinic.
const g = globalThis as unknown as { prismaBase?: PrismaClient };

export const prismaBase =
  g.prismaBase ??
  new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"] });

if (process.env.NODE_ENV !== "production") g.prismaBase = prismaBase;
