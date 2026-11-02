-- Список уведомлений пользователя сортируется по дате (новые сверху), а
-- индекс был только (user_id, is_read): при большом числе уведомлений у
-- пользователя каждое открытие колокольчика сортировало их все.
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);
