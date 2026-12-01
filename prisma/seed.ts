// CLI seed entrypoint. Run: npm run seed  (or npm run reset)
import { prismaBase } from "../src/lib/dbBase";
import { seedDemo } from "../src/lib/seed";

// seedDemo manages its own clients (the unscoped base for the global reset + the tenant-scoped
// client under runWithClinic). The scoped client extends prismaBase, so both share one
// connection pool — disconnecting the base is enough to let the process exit.
seedDemo()
  .then((r) => console.log("✔ Seed complete:", r))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prismaBase.$disconnect());
