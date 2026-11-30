-- CreateTable
CREATE TABLE "custom_building" (
    "id" SERIAL NOT NULL,
    "building" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_building_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "removed_building" (
    "location" TEXT NOT NULL,
    "removedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "removed_building_pkey" PRIMARY KEY ("location")
);

-- CreateTable
-- A database that ran the survey-photos branch already has this table, with a
-- "contentType" column and one photo per pickup. Reuse it (keeping its photos)
-- and convert it to this shape: "mimeType", several photos per pickup.
CREATE TABLE IF NOT EXISTS "pickup_photo" (
    "id" SERIAL NOT NULL,
    "recordId" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pickup_photo_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'pickup_photo' AND column_name = 'contentType') THEN
    ALTER TABLE "pickup_photo" RENAME COLUMN "contentType" TO "mimeType";
  END IF;
END $$;

DROP INDEX IF EXISTS "pickup_photo_recordId_key";
ALTER TABLE "pickup_photo" DROP CONSTRAINT IF EXISTS "pickup_photo_recordId_fkey";

-- CreateTable
CREATE TABLE "invoice" (
    "id" SERIAL NOT NULL,
    "invoiceNumber" TEXT,
    "vendor" TEXT,
    "invoiceDate" TIMESTAMP(3) NOT NULL,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "building" TEXT,
    "wasteStream" "WasteStream",
    "amountUsd" DOUBLE PRECISION NOT NULL,
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "notes" VARCHAR(1000),
    "dueDate" TIMESTAMP(3),
    "building" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMP(3),
    "assigneeId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "custom_building_location_key" ON "custom_building"("location");

-- CreateIndex
CREATE INDEX "pickup_photo_recordId_idx" ON "pickup_photo"("recordId");

-- CreateIndex
CREATE INDEX "invoice_invoiceDate_idx" ON "invoice"("invoiceDate");

-- CreateIndex
CREATE INDEX "task_dueDate_idx" ON "task"("dueDate");

-- AddForeignKey
ALTER TABLE "pickup_photo" ADD CONSTRAINT "pickup_photo_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "pickup_record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
