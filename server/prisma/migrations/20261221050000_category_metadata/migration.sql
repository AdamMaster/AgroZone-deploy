BEGIN;

CREATE TYPE "CategoryStatus" AS ENUM ('ACTIVE', 'HIDDEN', 'ARCHIVED');

ALTER TABLE "categories"
  ADD COLUMN "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "is_selectable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "redirect_to_category_id" TEXT,
  ADD COLUMN "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Preserve existing categories and selectability of the current tree.
UPDATE "categories" c
SET "is_selectable" = NOT EXISTS (
  SELECT 1 FROM "categories" child WHERE child."parent_id" = c."id"
);

-- Catalogue aliases present at the time of this migration.
UPDATE "categories" c SET "aliases" = data.aliases
FROM (VALUES
  ('cat_157gz92', ARRAY['Сельскохозяйственные животные, птица и аквакультура', 'Сельхозживотные']::text[]),
  ('cat_1jwshhn', ARRAY['Пчеловодство', 'Пчелопакеты', 'Пчеломатки']::text[]),
  ('cat_026yvmi', ARRAY['Другие с/х животные']::text[]),
  ('cat_1rb9vs9', ARRAY['Ветпрепараты', 'Ветеринарные препараты', 'Зоотовары']::text[]),
  ('cat_0gbvkad', ARRAY['Ветеринарные расходные материалы']::text[]),
  ('cat_16k707o', ARRAY['Корма и кормовые компоненты', 'Корма для животных']::text[]),
  ('cat_117k4fl', ARRAY['Корма для кошек, собак']::text[]),
  ('cat_1btmuyl', ARRAY['Для силосования']::text[]),
  ('cat_052ud0i', ARRAY['Продукты питания', 'Свежие продукты']::text[]),
  ('cat_08197mo', ARRAY['Агрокультуры', 'Сельхозпродукция и растительное сырьё', 'Сельхозсырьё и агрокультуры']::text[]),
  ('cat_1owojcn', ARRAY['Сельскохозяйственная техника']::text[]),
  ('cat_1fbekco', ARRAY['Сырьё животного происхождения', 'Техническое сырьё']::text[]),
  ('cat_0pypyaf', ARRAY['Земельные участки', 'Недвижимость', 'Земля']::text[]),
  ('cat_0gl7jms', ARRAY['Сельхозуслуги', 'Услуги для АПК']::text[])
) AS data(id, aliases)
WHERE c.id = data.id;

ALTER TABLE "categories"
  ADD CONSTRAINT "categories_redirect_to_category_id_fkey"
    FOREIGN KEY ("redirect_to_category_id") REFERENCES "categories"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "categories_version_positive_check" CHECK ("version" > 0),
  ADD CONSTRAINT "categories_redirect_not_self_check" CHECK ("redirect_to_category_id" IS DISTINCT FROM "id"),
  ADD CONSTRAINT "categories_selectable_active_check" CHECK (NOT "is_selectable" OR "status" = 'ACTIVE');

CREATE INDEX "categories_redirect_to_category_id_idx" ON "categories"("redirect_to_category_id");
COMMIT;
