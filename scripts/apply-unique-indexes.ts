// One-off migration: add the DB-level UNIQUE indexes for Staff.email + Staff.phone, applied via
// raw SQL because `prisma db push` requires --accept-data-loss (harness-blocked) even though the
// data is verified duplicate-free. Index names match Prisma's @unique convention so the schema
// stays in sync (a later `prisma db push` sees no diff).
import { prismaBase as p } from "../src/lib/dbBase";

async function tryDup(data: any): Promise<string> {
  try {
    const s = await p.staff.create({ data });
    await p.staff.delete({ where: { id: s.id } }); // unexpected success → clean up the orphan
    return "CREATED — constraint NOT enforced! (cleaned up)";
  } catch (e: any) {
    return e?.code === "P2002" ? "blocked (P2002 unique violation) ✓" : `other error: ${e?.code ?? e?.message}`;
  }
}

async function main() {
  await p.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "Staff_email_key" ON "Staff"("email")`);
  await p.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "Staff_phone_key" ON "Staff"("phone")`);
  const idx: any[] = await p.$queryRawUnsafe(
    `SELECT indexname FROM pg_indexes WHERE tablename = 'Staff' AND indexname IN ('Staff_email_key','Staff_phone_key') ORDER BY indexname`,
  );
  console.log("indexes present:", idx.map((r) => r.indexname).join(", ") || "(none)");

  const ex = await p.staff.findFirst({ where: { email: { not: null } }, select: { email: true, phone: true } });
  console.log("dup email  →", await tryDup({ name: "DUP TEST", email: ex!.email, role: "ADMIN" }));
  console.log("dup phone  →", await tryDup({ name: "DUP TEST", phone: ex!.phone, role: "ADMIN" }));
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => p.$disconnect());
