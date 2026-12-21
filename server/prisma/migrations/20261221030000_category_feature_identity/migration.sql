-- Preserve existing IDs. Reject ambiguous duplicate keys instead of deleting records.
CREATE UNIQUE INDEX "category_features_categoryId_name_key" ON "category_features"("categoryId", "name");
