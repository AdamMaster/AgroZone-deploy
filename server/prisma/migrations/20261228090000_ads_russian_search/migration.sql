-- Match the expression used by the catalog and autocomplete queries.
CREATE INDEX "ads_title_russian_fts" ON "ads"
  USING GIN (to_tsvector('pg_catalog.russian', coalesce("title", '')));

CREATE INDEX "ads_description_russian_fts" ON "ads"
  USING GIN (to_tsvector('pg_catalog.russian', coalesce("description", '')));
