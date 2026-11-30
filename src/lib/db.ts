import { prismaBase } from "@/lib/dbBase";
import { requireClinicId } from "@/lib/tenantContext";

// Clinic OS — tenant-scoped Prisma client (Phase 2). Every query on a tenant model is
// auto-filtered by the current clinic (from the session, or ALS for seed/tests), and every
// create/createMany/upsert gets clinicId stamped on. So no call-site can forget the filter,
// and one clinic can never read or write another clinic's rows. The tenant root `Clinic`
// itself is NOT scoped here (it's fetched by id). See CLINIC-OS-PLAN.md §3.2.
//
// Uses Prisma 5's extendedWhereUnique (GA) to add clinicId to findUnique/update/delete.

const TENANT_MODELS = new Set<string>([
  "Staff",
  "Patient",
  "Appointment",
  "Visit",
  "Prescription",
  "RxLine",
  "ImagingStudy",
  "ImagingOrder",
  "HomeExerciseProgram",
  "HepExercise",
  "PhysioPackage",
  "PhysioSession",
  "PhysioAssessment",
  "PhysioRomEntry",
  "Invoice",
  "InvoiceLine",
  "Payment",
  "Message",
  "Referral",
  "DentalChartEntry",
]);

// Operations whose `where` we constrain with clinicId.
const WHERE_OPS = new Set<string>([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
]);

export const prisma = prismaBase.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!model || !TENANT_MODELS.has(model)) return query(args);
        const clinicId = await requireClinicId();
        const a: any = args ?? {};

        if (WHERE_OPS.has(operation)) {
          a.where = { ...(a.where ?? {}), clinicId };
        }

        if (operation === "create") {
          a.data = { ...(a.data ?? {}), clinicId };
        } else if (operation === "createMany") {
          const d = a.data;
          a.data = Array.isArray(d) ? d.map((x: any) => ({ ...x, clinicId })) : { ...(d ?? {}), clinicId };
        } else if (operation === "upsert") {
          a.where = { ...(a.where ?? {}), clinicId };
          a.create = { ...(a.create ?? {}), clinicId };
        }

        return query(a);
      },
    },
  },
});
