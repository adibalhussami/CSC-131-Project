// Runs before `prisma migrate deploy` on Vercel. If the buildings/photos
// migration was recorded as failed (it clashed with the survey-photos
// branch's pickup_photo table and was rolled back), mark it rolled back so the
// fixed version can be applied. Does nothing on any other database.
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const NAME = "20261129000000_buildings_photos_invoices_tasks";
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });

let failed = false;
try {
  const rows = await db.$queryRaw`
    SELECT 1 FROM "_prisma_migrations"
    WHERE migration_name = ${NAME} AND finished_at IS NULL AND rolled_back_at IS NULL`;
  failed = rows.length > 0;
} catch {
  // No migrations table yet (new database): nothing to recover.
} finally {
  await db.$disconnect();
}

if (failed) {
  console.log(`[migrate] ${NAME} was marked as failed; marking it rolled back so it can run again.`);
  execSync(`npx prisma migrate resolve --rolled-back ${NAME}`, { stdio: "inherit" });
}
