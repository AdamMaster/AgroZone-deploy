import { NotificationType } from '@/generated/prisma/client'

// О каких уведомлениях сообщаем ещё и push на телефон. Это решения
// модерации и события, которые продавец иначе заметил бы лишь при случайном
// заходе в приложение. Остальные остаются только в списке уведомлений:
// отзыв скрыт или опубликован — ответ на действие самого автора; сделка
// отмечена — не срочно, приглашение оценить дождётся в списке.
export const PUSH_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set([
  NotificationType.AD_REJECTED,
  NotificationType.AD_PUBLISHED,
  NotificationType.AD_DRAFT_EXPIRING,
  NotificationType.SELLER_WARNING,
  NotificationType.SELLER_ADS_SUSPENDED,
  NotificationType.SELLER_ADS_RESTORED,
  NotificationType.SELLER_REVIEW_RECEIVED,
  NotificationType.SELLER_REVIEW_REPLIED
])

// Нажатие на push открывает раздел «Уведомления» приложения: там событие
// выделено непрочитанным, и одним нажатием открывается нужное объявление,
// отзыв или страница продавца.
export const NOTIFICATIONS_PUSH_LINK = 'agrozone://profile/notifications'

// Текст события длиннее превью сообщения: в нём может быть причина отказа.
export const NOTIFICATION_PUSH_BODY_MAX_LENGTH = 240

// Сколько хранить уведомления (см. NotificationsRetentionWorker). Прочитанное
// через 3 месяца уже не нужно: событие давно в прошлом, объявление могли
// удалить. Непрочитанное держим дольше — пользователь мог долго не заходить,
// но полгода спустя и оно потеряло смысл. Без очистки таблица росла бы
// бесконечно: каждое событие (публикация, отклонение, отзывы, предупреждения
// о черновиках) оставалось навсегда.
export const NOTIFICATIONS_READ_RETENTION_DAYS = 90
export const NOTIFICATIONS_UNREAD_RETENTION_DAYS = 180
