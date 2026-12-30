ALTER TABLE "ads"
  ADD COLUMN "expiry_push_due_at" TIMESTAMP(3),
  ADD COLUMN "warning_email_due_at" TIMESTAMP(3),
  ADD COLUMN "warning_push_due_at" TIMESTAMP(3),
  ADD COLUMN "warning_for_expiry" TIMESTAMP(3);
