-- CreateTable
CREATE TABLE "audit_log" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" INTEGER,
    "actorName" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "detail" JSONB,
    "ip" TEXT,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_log_at_idx" ON "audit_log"("at");

-- CreateIndex
CREATE INDEX "audit_log_action_at_idx" ON "audit_log"("action", "at");

-- CreateIndex
CREATE INDEX "audit_log_actorName_at_idx" ON "audit_log"("actorName", "at");

-- CreateIndex
CREATE INDEX "bin_location_idx" ON "bin"("location");

-- CreateIndex
CREATE INDEX "invoice_building_idx" ON "invoice"("building");

-- CreateIndex
CREATE INDEX "pickup_record_building_collectionDate_idx" ON "pickup_record"("building", "collectionDate");

-- CreateIndex
CREATE INDEX "pickup_record_driverName_collectionDate_idx" ON "pickup_record"("driverName", "collectionDate");

-- CreateIndex
CREATE INDEX "pickup_record_wasteStream_collectionDate_idx" ON "pickup_record"("wasteStream", "collectionDate");

-- CreateIndex
CREATE INDEX "task_done_dueDate_idx" ON "task"("done", "dueDate");
