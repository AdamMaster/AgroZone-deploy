BEGIN;

-- Keep the mapping and affected rows stable for the duration of this migration.
LOCK TABLE category_features, ads IN SHARE ROW EXCLUSIVE MODE;

-- Snapshot the category-specific mappings before renaming any definitions.
CREATE TEMP TABLE feature_key_mapping ON COMMIT DROP AS
SELECT "categoryId" AS category_id, name AS old_key,
       CASE
         WHEN name = 'packaging_options' THEN 'packaging_type'
         WHEN name = 'new_or_used' THEN 'condition'
         WHEN name = 'country' AND label = 'Страна производства' THEN 'production_country'
         WHEN name = 'country' AND label = 'Страна происхождения' THEN 'origin_country'
       END AS new_key
FROM category_features
WHERE name IN ('packaging_options', 'new_or_used')
   OR (name = 'country' AND label IN ('Страна производства', 'Страна происхождения'));

-- Never overwrite different definitions or different saved values.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM feature_key_mapping m
    JOIN category_features f ON f."categoryId" = m.category_id AND f.name = m.new_key
  ) THEN
    RAISE EXCEPTION 'Conflicting category feature keys; resolve before applying migration';
  END IF;

  IF EXISTS (
    SELECT 1 FROM ads a JOIN feature_key_mapping m ON m.category_id = a.category_id
    CROSS JOIN (VALUES (''), ('__unit'), ('__sellerValue'), ('__sellerUnit')) AS s(suffix)
    WHERE a.features ? (m.old_key || s.suffix)
      AND a.features ? (m.new_key || s.suffix)
      AND a.features -> (m.old_key || s.suffix) IS DISTINCT FROM a.features -> (m.new_key || s.suffix)
  ) THEN
    RAISE EXCEPTION 'Conflicting saved feature values; resolve before applying migration';
  END IF;
END $$;

-- Preserve existing CategoryFeature IDs. JSON values and all auxiliary keys
-- are copied exactly, including scalar legacy packaging and arrays.
DO $$
DECLARE mapping record;
DECLARE suffix text;
BEGIN
  FOR mapping IN SELECT * FROM feature_key_mapping LOOP
    FOREACH suffix IN ARRAY ARRAY['', '__unit', '__sellerValue', '__sellerUnit'] LOOP
      UPDATE ads
      SET features = (features - (mapping.old_key || suffix))
        || jsonb_build_object(mapping.new_key || suffix, features -> (mapping.old_key || suffix))
      WHERE category_id = mapping.category_id AND features ? (mapping.old_key || suffix);
    END LOOP;

    UPDATE category_features SET name = mapping.new_key
    WHERE "categoryId" = mapping.category_id AND name = mapping.old_key;
  END LOOP;
END $$;

-- API and seed use one multi-select packaging definition.
UPDATE category_features
SET type = 'MULTI_SELECT', label = 'Упаковка и форма поставки'
WHERE name = 'packaging_type' AND type IN ('SELECT', 'MULTI_SELECT');

COMMIT;
