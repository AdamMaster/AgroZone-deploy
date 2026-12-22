ALTER TABLE "ad_import_rows"
    ADD COLUMN "images" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD CONSTRAINT "ad_import_rows_images_check" CHECK (
        cardinality("images") <= 15 AND ("submitted_at" IS NULL OR cardinality("images") = 0)
    );
