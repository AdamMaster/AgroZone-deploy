BEGIN;

CREATE TYPE "AdImportSource" AS ENUM ('MANUAL', 'PASTE', 'XLSX');

CREATE TABLE "ad_imports" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "source" "AdImportSource" NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0 CHECK ("revision" >= 0),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "ad_import_rows" (
    "id" TEXT PRIMARY KEY,
    "import_id" TEXT NOT NULL REFERENCES "ad_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "position" INTEGER NOT NULL CHECK ("position" > 0),
    "payload" JSONB NOT NULL CHECK (jsonb_typeof("payload") = 'object'),
    "submitted_at" TIMESTAMP(3),
    "ad_id" TEXT REFERENCES "ads"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CHECK ("ad_id" IS NULL OR "submitted_at" IS NOT NULL)
);

CREATE INDEX "ad_imports_user_id_updated_at_id_idx" ON "ad_imports"("user_id", "updated_at" DESC, "id");
CREATE UNIQUE INDEX "ad_import_rows_import_id_position_key" ON "ad_import_rows"("import_id", "position");
CREATE UNIQUE INDEX "ad_import_rows_ad_id_key" ON "ad_import_rows"("ad_id");

COMMIT;
