CREATE TABLE "draft_photo_deletions" (
  "id" TEXT PRIMARY KEY,
  "url" TEXT NOT NULL,
  "due_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "draft_photo_deletions_due_at_id_idx" ON "draft_photo_deletions"("due_at", "id");
