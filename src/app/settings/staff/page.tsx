import { requireResource, getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import StaffManager from "@/components/StaffManager";

export const dynamic = "force-dynamic";

// F-23 PR-C — staff account management. Owner/admin only (via requireResource("settings")).
// The staff list is tenant-scoped (the scoped `prisma` filters by the signed-in clinic).
export default async function StaffPage() {
  await requireResource("settings");
  const user = await getCurrentUser();
  const staff = await prisma.staff.findMany({
    orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, role: true, phone: true, email: true, active: true },
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Staff & access" subtitle="Add team members, set roles, deactivate or reset passwords" />
      <StaffManager staff={staff} currentStaffId={user?.staffId ?? ""} />
    </div>
  );
}
