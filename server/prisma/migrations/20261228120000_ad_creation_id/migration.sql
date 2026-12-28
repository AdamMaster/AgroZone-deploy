ALTER TABLE "ads" ADD COLUMN "creation_id" UUID;
CREATE UNIQUE INDEX "ads_user_id_creation_id_key" ON "ads"("user_id", "creation_id");
