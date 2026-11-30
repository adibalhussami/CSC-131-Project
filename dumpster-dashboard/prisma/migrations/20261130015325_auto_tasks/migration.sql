-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- AlterTable
ALTER TABLE "task" ADD COLUMN     "autoKey" TEXT,
ADD COLUMN     "autoRule" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "priority" "TaskPriority" NOT NULL DEFAULT 'NORMAL',
ADD COLUMN     "recordId" INTEGER,
ALTER COLUMN "notes" SET DATA TYPE VARCHAR(2000);

-- CreateIndex
CREATE INDEX "task_autoKey_done_idx" ON "task"("autoKey", "done");

-- CreateIndex
CREATE INDEX "task_recordId_idx" ON "task"("recordId");

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "pickup_record"("id") ON DELETE SET NULL ON UPDATE CASCADE;
